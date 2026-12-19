import JSZip from 'jszip';
import {
  compressImageFileForFirestore,
  extractGoogleDriveFileId,
  sanitizeExternalUrl,
  sanitizeImageSrc,
} from './imageUtils';

export interface ExtractedBulkMedia {
  images: string[]; // Direct URLs or compressed data:image/* strings
  imageNames?: string[]; // Original filenames / hints aligned 1:1 with images
  links: string[]; // Target ad/sponsor http(s) URLs
  skippedCount: number;
  sourceLabel: string;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif)$/i;
const TEXT_EXT_REGEX = /\.(txt|csv)$/i;

export function extractUrlsFromText(rawText: string): string[] {
  const matches = (rawText || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const cleaned = sanitizeExternalUrl(raw.replace(/[),.;]+$/, '').trim());
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      unique.push(cleaned);
    }
  }
  return unique;
}

function isCloudFolderUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com') {
      return (
        /\/folders\/[a-zA-Z0-9_-]{8,}/.test(parsed.pathname) ||
        parsed.pathname.toLowerCase().includes('/embeddedfolderview')
      );
    }
    if (
      host.includes('terabox') ||
      host.includes('4funbox') ||
      host.includes('mirrobox') ||
      host.includes('nephobox')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function deriveImageHintFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const driveId = extractGoogleDriveFileId(rawUrl);
    if (driveId) return `Drive Banner ${driveId.slice(0, 6)}`;
    const seg = parsed.pathname.split('/').filter(Boolean).pop() || parsed.hostname;
    return decodeURIComponent(seg).slice(0, 60) || 'Banner Image';
  } catch {
    return 'Banner Image';
  }
}

/**
 * Splits any pasted image link input (1 link or unlimited lines) into:
 * - Direct image URLs / Google Drive single-file image URLs (works 100% client-side on any host)
 * - Cloud folder URLs (Google Drive folders / TeraBox folders requiring folder scanner)
 */
export function extractImageLinksAndFoldersFromText(rawText: string): {
  directImages: string[];
  directImageNames: string[];
  folderUrls: string[];
} {
  const urls = extractUrlsFromText(rawText);
  const directImages: string[] = [];
  const directImageNames: string[] = [];
  const folderUrls: string[] = [];
  const seenImages = new Set<string>();

  for (const url of urls) {
    if (isCloudFolderUrl(url)) {
      folderUrls.push(url);
      continue;
    }
    const normalized = sanitizeImageSrc(url);
    if (normalized && !seenImages.has(normalized)) {
      seenImages.add(normalized);
      directImages.push(normalized);
      directImageNames.push(deriveImageHintFromUrl(url));
    }
  }

  return { directImages, directImageNames, folderUrls };
}

export async function compressDataUrlForFirestore(
  dataUrl: string,
  maxWidth = 860,
  maxHeight = 480
): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return sanitizeImageSrc(dataUrl);
  // Keep small animated GIFs intact under 350KB
  if (dataUrl.startsWith('data:image/gif') && dataUrl.length < 360000) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height), 1);
      const targetW = Math.max(1, Math.round(img.width * ratio));
      const targetH = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl.slice(0, 440000));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      let out = canvas.toDataURL('image/webp', 0.72);
      if (!out.startsWith('data:image/webp') || out.length > 140000) {
        out = canvas.toDataURL('image/jpeg', 0.68);
      }
      resolve(out);
    };
    img.onerror = () => resolve(dataUrl.slice(0, 440000));
    img.src = dataUrl;
  });
}

export async function extractFromTextFile(file: File): Promise<ExtractedBulkMedia> {
  const text = await file.text();
  const links = extractUrlsFromText(text);
  return {
    images: [],
    imageNames: [],
    links,
    skippedCount: 0,
    sourceLabel: file.name,
  };
}

export async function extractFromLocalFolderFiles(fileList: FileList | File[]): Promise<ExtractedBulkMedia> {
  const files = Array.from(fileList);
  const images: string[] = [];
  const imageNames: string[] = [];
  const links: string[] = [];
  let skippedCount = 0;

  // Sort naturally so banner order is predictable
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  for (const file of files) {
    if (file.name.startsWith('.') || file.name.startsWith('._')) {
      skippedCount++;
      continue;
    }
    if (IMAGE_EXT_REGEX.test(file.name) || file.type.startsWith('image/')) {
      try {
        const res = await compressImageFileForFirestore(file, {
          maxWidth: 860,
          maxHeight: 480,
          maxBase64Chars: 140_000,
        });
        if (res?.dataUrl) {
          images.push(res.dataUrl);
          imageNames.push(file.name);
        }
      } catch {
        skippedCount++;
      }
    } else if (TEXT_EXT_REGEX.test(file.name) || file.type === 'text/plain') {
      try {
        const txt = await file.text();
        for (const u of extractUrlsFromText(txt)) {
          if (!links.includes(u)) links.push(u);
        }
      } catch {
        skippedCount++;
      }
    } else {
      skippedCount++;
    }
  }

  return {
    images,
    imageNames,
    links,
    skippedCount,
    sourceLabel: `Local Folder (${files.length} files)`,
  };
}

/**
 * Extracts 1 or unlimited selected image files (works cleanly on mobile photo gallery & desktop).
 */
export async function extractFromSelectedImages(
  fileList: FileList | File[]
): Promise<ExtractedBulkMedia> {
  const files = Array.from(fileList);
  const res = await extractFromLocalFolderFiles(files);
  return {
    ...res,
    sourceLabel:
      files.length === 1 ? files[0].name : `${res.images.length} រូបភាព (Unlimited Upload)`,
  };
}

export async function extractFromZipFile(file: File): Promise<ExtractedBulkMedia> {
  const zip = await JSZip.loadAsync(file);
  const images: string[] = [];
  const imageNames: string[] = [];
  const links: string[] = [];
  let skippedCount = 0;

  const entries = Object.values(zip.files).filter(
    (entry) =>
      !entry.dir &&
      !entry.name.includes('__MACOSX/') &&
      !entry.name.includes('..') &&
      !entry.name.split('/').pop()?.startsWith('._')
  );

  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  for (const entry of entries) {
    const baseName = entry.name.split('/').pop() || entry.name;
    if (IMAGE_EXT_REGEX.test(baseName)) {
      try {
        const blob = await entry.async('blob');
        const ext = baseName.split('.').pop()?.toLowerCase() || 'jpg';
        const mime =
          ext === 'png'
            ? 'image/png'
            : ext === 'webp'
              ? 'image/webp'
              : ext === 'gif'
                ? 'image/gif'
                : 'image/jpeg';
        const imgFile = new File([blob], baseName, { type: mime });
        const res = await compressImageFileForFirestore(imgFile, {
          maxWidth: 860,
          maxHeight: 480,
          maxBase64Chars: 140_000,
        });
        if (res?.dataUrl) {
          images.push(res.dataUrl);
          imageNames.push(baseName);
        }
      } catch {
        skippedCount++;
      }
    } else if (TEXT_EXT_REGEX.test(baseName)) {
      try {
        const text = await entry.async('string');
        for (const u of extractUrlsFromText(text)) {
          if (!links.includes(u)) links.push(u);
        }
      } catch {
        skippedCount++;
      }
    } else {
      skippedCount++;
    }
  }

  return {
    images,
    imageNames,
    links,
    skippedCount,
    sourceLabel: file.name,
  };
}

export async function extractFromRarFile(file: File): Promise<ExtractedBulkMedia> {
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('ឯកសារ .rar ធំជាង 25MB ។ សូមបំបែកជាផ្នែកតូចៗ (ក្រោម 25MB)។');
  }
  const buffer = await file.arrayBuffer();
  const res = await fetch('/api/extract-rar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: buffer,
  });

  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    images?: Array<{ name: string; mimeType: string; dataUrl: string }>;
    textContents?: string[];
    skippedCount?: number;
  };

  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'មិនអាចពន្លាឯកសារ .rar បានទេ។');
  }

  const images: string[] = [];
  const imageNames: string[] = [];
  for (const img of data.images || []) {
    const compressed = await compressDataUrlForFirestore(img.dataUrl, 860, 480);
    if (compressed) {
      images.push(compressed);
      imageNames.push(img.name || '');
    }
  }

  const links: string[] = [];
  for (const text of data.textContents || []) {
    for (const u of extractUrlsFromText(text)) {
      if (!links.includes(u)) links.push(u);
    }
  }

  return {
    images,
    imageNames,
    links,
    skippedCount: data.skippedCount || 0,
    sourceLabel: file.name,
  };
}

export async function scanCloudFolderForBanners(inputText: string): Promise<ExtractedBulkMedia> {
  const { directImages, directImageNames, folderUrls } = extractImageLinksAndFoldersFromText(inputText);

  // If user pasted 1 or unlimited direct image URLs / Google Drive single image links, handle 100% client-side!
  if (folderUrls.length === 0) {
    if (directImages.length > 0) {
      return {
        images: directImages,
        imageNames: directImageNames,
        links: [],
        skippedCount: 0,
        sourceLabel:
          directImages.length === 1
            ? 'Direct Image Link'
            : `${directImages.length} Image Links`,
      };
    }
    throw new Error(
      'សូម Paste តំណរូបភាព (https://... ឬ Google Drive File/Folder Link) ឱ្យបានត្រឹមត្រូវ។'
    );
  }

  const allImages = [...directImages];
  const allImageNames = [...directImageNames];
  const seen = new Set(allImages);
  let lastFolderTitle = '';
  let folderErrors: string[] = [];

  for (const folderUrl of folderUrls) {
    try {
      const res = await fetch('/api/scan-cloud-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: folderUrl.trim() }),
      });

      const rawBody = await res.text();
      if (!rawBody || !rawBody.trim()) {
        folderErrors.push(
          'Server ស្កេន Folder មិនដំណើរការលើ Host នេះទេ — សូមប្រើប៊ូតុង "Upload រូបភាព (Unlimited)", "Upload .ZIP" ឬ Paste តំណរូបភាព Google Drive ផ្ទាល់!'
        );
        continue;
      }

      let data: {
        ok?: boolean;
        error?: string;
        provider?: string;
        folderTitle?: string;
        images?: Array<{ id: string; name: string; url: string }>;
      };
      try {
        data = JSON.parse(rawBody);
      } catch {
        folderErrors.push(
          'Host នេះមិនគាំទ្រការស្កេន Folder ដោយផ្ទាល់ទេ (Static Host) — សូមប្រើ "Upload រូបភាព (Unlimited)" ឬ "Upload .ZIP" ឬ Paste តំណរូបភាពផ្ទាល់ជំនួស!'
        );
        continue;
      }

      if (!res.ok || !data.ok) {
        folderErrors.push(data.error || 'មិនអាចស្កេន Cloud Folder រូបភាពបានទេ។');
        continue;
      }

      if (data.folderTitle) lastFolderTitle = data.folderTitle;
      for (const img of data.images || []) {
        const sanitized = sanitizeImageSrc(img.url);
        if (sanitized && !seen.has(sanitized)) {
          seen.add(sanitized);
          allImages.push(sanitized);
          allImageNames.push(img.name || data.folderTitle || '');
        }
      }
    } catch {
      folderErrors.push(
        'មិនអាចភ្ជាប់ទៅ Server ស្កេន Folder បានទេ — សូមប្រើ "Upload រូបភាព (Unlimited)" ឬ Paste តំណរូបភាពផ្ទាល់ជំនួស!'
      );
    }
  }

  if (allImages.length === 0 && folderErrors.length > 0) {
    throw new Error(folderErrors[0]);
  }

  return {
    images: allImages,
    imageNames: allImageNames,
    links: [],
    skippedCount: 0,
    sourceLabel: lastFolderTitle || (folderUrls.length > 0 ? 'Cloud Folder' : 'Direct Image Links'),
  };
}
