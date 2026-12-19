/**
 * 100% Free Image Handling:
 * - Supports Direct Image URLs (https://, /src/assets/...)
 * - Supports Local File Uploads with automatic client-side canvas compression (WebP/JPEG Base64 < 260KB)
 * - Preserves Animated .gif files directly as Base64 without flattening animation frames
 */

import { resolveWebsiteLogoPreset } from './websiteLogoPresets';

const MAX_BASE64_LENGTH = 360_000; // safely below 450,000 Firestore rule cap & 1MB doc limit

export function sanitizeExternalUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function extractYouTubeVideoId(raw: string | undefined | null): string | null {
  const safe = sanitizeExternalUrl(raw);
  if (!safe || safe.startsWith('/')) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    let candidate = '';

    if (host === 'youtu.be') {
      candidate = url.pathname.split('/').filter(Boolean)[0] || '';
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const parts = url.pathname.split('/').filter(Boolean);
      if (url.searchParams.get('v')) {
        candidate = url.searchParams.get('v') || '';
      } else if (
        parts.length >= 2 &&
        ['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0].toLowerCase())
      ) {
        candidate = parts[1];
      }
    }

    const cleaned = candidate.replace(/[^a-zA-Z0-9_-]/g, '');
    return cleaned.length === 11 ? cleaned : null;
  } catch {
    return null;
  }
}

export function normalizeEmbedUrl(raw: string | undefined | null): string {
  const safe = sanitizeExternalUrl(raw);
  if (!safe || safe.startsWith('/')) return '';

  // 1. YouTube (watch, youtu.be, shorts, live, m.youtube.com, embed)
  const ytId = extractYouTubeVideoId(safe);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?rel=0&modestbranding=1&playsinline=1`;
  }

  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);

    // 2. Vimeo
    if (host === 'vimeo.com' && parts[0] && /^\d+$/.test(parts[0])) {
      return `https://player.vimeo.com/video/${parts[0]}`;
    }
    if (host === 'player.vimeo.com' && parts[0] === 'video' && parts[1]) {
      return safe;
    }

    // 3. Google Drive file preview
    if (host === 'drive.google.com') {
      const dIndex = parts.indexOf('d');
      if (dIndex >= 0 && parts[dIndex + 1]) {
        return `https://drive.google.com/file/d/${parts[dIndex + 1]}/preview`;
      }
    }

    // 4. TikTok video embed
    if (host === 'tiktok.com' || host === 'm.tiktok.com') {
      const videoIdx = parts.indexOf('video');
      if (videoIdx >= 0 && parts[videoIdx + 1] && /^\d+$/.test(parts[videoIdx + 1])) {
        return `https://www.tiktok.com/embed/v2/${parts[videoIdx + 1]}`;
      }
      if (parts[0] === 'embed') return safe;
    }

    // 5. Explicit embed / player URLs from other providers
    if (
      url.pathname.toLowerCase().includes('/embed') ||
      host.startsWith('player.')
    ) {
      return safe;
    }
  } catch {
    return '';
  }

  return '';
}

export function resolvePromoVideoMedia(promo: {
  embedUrl?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
}): { embedUrl: string; videoUrl: string; thumbnailUrl: string } {
  const safeVideo = sanitizeExternalUrl(promo.videoUrl);
  const resolvedEmbed =
    normalizeEmbedUrl(promo.embedUrl) || normalizeEmbedUrl(promo.videoUrl);
  const ytId = extractYouTubeVideoId(promo.embedUrl) || extractYouTubeVideoId(promo.videoUrl);
  const safeThumb =
    sanitizeImageSrc(promo.thumbnailUrl) ||
    (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : '');

  return {
    embedUrl: resolvedEmbed,
    videoUrl: safeVideo || sanitizeExternalUrl(promo.embedUrl),
    thumbnailUrl: safeThumb,
  };
}


export function extractGoogleDriveFileId(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const pathMatch = url.pathname.match(/\/(?:file\/d|d)\/([a-zA-Z0-9_-]{10,})/);
      if (pathMatch?.[1]) return pathMatch[1];
      const qId = url.searchParams.get('id');
      if (qId && /^[a-zA-Z0-9_-]{10,}$/.test(qId)) return qId;
    }
    if (host === 'lh3.googleusercontent.com') {
      const m = url.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
      if (m?.[1]) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeDirectImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;

  // 1. Google Drive file share/view/open/uc URLs -> direct high-res thumbnail URL
  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`;
  }

  // 2. YouTube video URLs -> direct thumbnail
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    // 3. Dropbox share links -> direct raw image
    if (host === 'dropbox.com' || host === 'dl.dropboxusercontent.com') {
      url.searchParams.delete('dl');
      url.searchParams.set('raw', '1');
      return url.toString();
    }

    // 4. Imgur page URL (imgur.com/AbCdEfG) -> direct image (i.imgur.com/AbCdEfG.jpg)
    if (host === 'imgur.com' || host === 'm.imgur.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length === 1 && /^[a-zA-Z0-9]{5,12}$/.test(parts[0])) {
        return `https://i.imgur.com/${parts[0]}.jpg`;
      }
    }

    // 5. GitHub blob URL -> raw.githubusercontent.com
    if (host === 'github.com' && url.pathname.includes('/blob/')) {
      return trimmed
        .replace('https://github.com/', 'https://raw.githubusercontent.com/')
        .replace('/blob/', '/');
    }

    return url.toString();
  } catch {
    return trimmed;
  }
}

export function sanitizeImageSrc(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const presetSvg = resolveWebsiteLogoPreset(trimmed);
  if (presetSvg) return presetSvg;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) return trimmed;
  if (trimmed.startsWith('data:image/')) {
    const allowedPrefixes = [
      'data:image/jpeg;base64,',
      'data:image/jpg;base64,',
      'data:image/png;base64,',
      'data:image/webp;base64,',
      'data:image/gif;base64,',
    ];
    if (allowedPrefixes.some((p) => trimmed.toLowerCase().startsWith(p))) {
      return trimmed;
    }
    return '';
  }
  const safeUrl = sanitizeExternalUrl(trimmed);
  if (!safeUrl) return '';
  return normalizeDirectImageUrl(safeUrl);
}

/**
 * Returns an ordered list of direct renderable URLs for resilient thumbnail display
 * (especially helpful for Google Drive / Google User Content / Imgur links).
 */
export function getImageFallbackCandidates(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const primary = sanitizeImageSrc(trimmed);
  if (!primary) return [];

  const candidates: string[] = [primary];
  const driveId = extractGoogleDriveFileId(trimmed) || extractGoogleDriveFileId(primary);
  if (driveId) {
    const extras = [
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`,
      `https://lh3.googleusercontent.com/d/${driveId}=w1200`,
      `https://drive.google.com/uc?export=view&id=${driveId}`,
    ];
    for (const u of extras) {
      if (!candidates.includes(u)) candidates.push(u);
    }
  }

  // If Imgur normalized to .jpg, also allow .png and .webp fallback
  if (/^https:\/\/i\.imgur\.com\/[a-zA-Z0-9]+\.jpg$/i.test(primary)) {
    const base = primary.slice(0, -4);
    candidates.push(`${base}.png`, `${base}.webp`);
  }

  // Keep raw external URL as final fallback if normalization changed it
  const rawSafe = sanitizeExternalUrl(trimmed);
  if (rawSafe && !candidates.includes(rawSafe)) {
    candidates.push(rawSafe);
  }

  return candidates;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function compressImageFileForFirestore(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; maxBase64Chars?: number }
): Promise<{ dataUrl: string; byteSize: number; wasCompressed: boolean; isGif: boolean }> {
  const maxWidth = options?.maxWidth ?? 960;
  const maxHeight = options?.maxHeight ?? 960;
  const maxChars = Math.min(options?.maxBase64Chars ?? MAX_BASE64_LENGTH, 420_000);

  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (.jpg, .png, .webp, or .gif).');
  }

  // Preserve Animated GIF frames directly if within Firestore free-tier size cap
  if (file.type === 'image/gif') {
    const rawDataUrl = await readFileAsDataUrl(file);
    if (rawDataUrl.length > maxChars) {
      throw new Error(
        `Animated GIF is too large (${Math.round(rawDataUrl.length / 1024)} KB) for Spark Free Firestore. Please use a GIF under 300 KB or paste a Direct Image URL.`
      );
    }
    return {
      dataUrl: rawDataUrl,
      byteSize: rawDataUrl.length,
      wasCompressed: false,
      isGif: true,
    };
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  let quality = 0.82;
  let currentWidth = width;
  let currentHeight = height;
  let output = '';

  for (let attempt = 0; attempt < 6; attempt++) {
    canvas.width = currentWidth;
    canvas.height = currentHeight;
    ctx.clearRect(0, 0, currentWidth, currentHeight);
    ctx.drawImage(img, 0, 0, currentWidth, currentHeight);

    output = canvas.toDataURL('image/webp', quality);
    if (!output.startsWith('data:image/webp')) {
      output = canvas.toDataURL('image/jpeg', quality);
    }

    if (output.length <= maxChars) {
      break;
    }

    quality = Math.max(0.38, quality - 0.12);
    currentWidth = Math.max(320, Math.round(currentWidth * 0.82));
    currentHeight = Math.max(180, Math.round(currentHeight * 0.82));
  }

  if (output.length > maxChars) {
    throw new Error(
      'Image is still larger than the Spark Free Plan document cap after compression. Try a smaller image or paste a Direct Image URL.'
    );
  }

  return {
    dataUrl: output,
    byteSize: output.length,
    wasCompressed: true,
    isGif: false,
  };
}
