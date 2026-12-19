import { generateDocumentId } from './deviceVip';
import { sanitizeImageSrc } from './imageUtils';
import type { Episode, VideoProvider } from '../types/models';

export interface ParsedTitleResult {
  khmerTitle: string;
  englishTitle: string;
  missingEnglish: boolean;
  year?: number;
  quality?: string;
}

export interface SmartMovieParseResult {
  khmerTitle: string;
  englishTitle: string;
  missingEnglish: boolean;
  year?: number;
  quality?: string;
  thumbnail?: string;
  type: 'movie' | 'series';
  provider: VideoProvider;
  primaryUrl: string;
  episodes: Episode[];
  detectedFolderUrl?: string;
  stats: {
    videoCount: number;
    thumbnailFound: boolean;
    source: 'paste' | 'cloud_folder';
    providerLabel: string;
  };
}

const KHMER_DIGITS: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

export function normalizeKhmerDigits(text: string): string {
  return text.replace(/[០-៩]/g, (ch) => KHMER_DIGITS[ch] ?? ch);
}

export function detectVideoProvider(url: string): VideoProvider {
  const lower = url.toLowerCase();
  if (lower.includes('drive.google.com') || lower.includes('docs.google.com')) {
    return 'google_drive';
  }
  if (
    lower.includes('terabox.com') ||
    lower.includes('1024terabox.com') ||
    lower.includes('teraboxapp.com') ||
    lower.includes('terabox.app') ||
    lower.includes('freeterabox.com') ||
    lower.includes('4funbox.com') ||
    lower.includes('mirrobox.com') ||
    lower.includes('nephobox.com')
  ) {
    return 'terabox';
  }
  return 'external';
}

export function isCloudFolderUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  if (/^https?:\/\/drive\.google\.com\/drive\/(u\/\d+\/)?folders\/[a-zA-Z0-9_-]{8,}/i.test(lower)) {
    return true;
  }
  if (/^https?:\/\/drive\.google\.com\/folderview\?.*id=[a-zA-Z0-9_-]{8,}/i.test(lower)) {
    return true;
  }
  return false;
}

export function isTeraBoxShareUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return /^https?:\/\/(www\.)?(1024terabox|terabox|teraboxapp|freeterabox|4funbox|mirrobox|nephobox)\.(com|app)\/(s\/|sharing\/link)/i.test(
    lower
  );
}

function isLikelyThumbnailUrl(url: string, surroundingLine: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerLine = surroundingLine.toLowerCase();

  // Explicit label on the same line
  if (/(thumb|thumbnail|poster|cover|image|photo|banner|រូបភាព|រូប|ផុស្ទ័រ)\s*[:=\-–]?/i.test(lowerLine)) {
    return true;
  }
  // Image file extension in URL path
  if (/\.(jpg|jpeg|png|webp|gif|avif)(\?|#|$)/i.test(lowerUrl)) {
    return true;
  }
  // Known image hosting / Drive thumbnail URLs
  if (
    lowerUrl.includes('drive.google.com/thumbnail') ||
    lowerUrl.includes('lh3.googleusercontent.com') ||
    lowerUrl.includes('i.imgur.com') ||
    lowerUrl.includes('imgur.com/') ||
    lowerUrl.includes('i.ibb.co') ||
    lowerUrl.includes('postimg.cc') ||
    lowerUrl.includes('img.youtube.com/vi/') ||
    lowerUrl.includes('i.ytimg.com/vi/') ||
    lowerUrl.includes('res.cloudinary.com')
  ) {
    return true;
  }
  return false;
}

export function splitKhmerAndEnglishTitle(rawInput: string): ParsedTitleResult {
  let cleaned = normalizeKhmerDigits(rawInput || '')
    .replace(/\.(mp4|mkv|mov|avi|webm|m4v|zip|rar)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract Year if present
  let year: number | undefined;
  const yearMatch = cleaned.match(/(?:^|[\s([\-–])((?:19|20)\d{2})(?:[\s)\]\-–]|$)/);
  if (yearMatch?.[1]) {
    const parsedYear = Number(yearMatch[1]);
    if (parsedYear >= 1950 && parsedYear <= 2099) {
      year = parsedYear;
    }
  }

  // Extract Quality badge if present
  let quality: string | undefined;
  const qualityMatch = cleaned.match(/\b(4K(?:\s*UHD)?|2160p|1080p(?:\s*Full\s*HD)?|720p(?:\s*HD)?|Full\s*HD|HD|HDR)\b/i);
  if (qualityMatch?.[1]) {
    quality = qualityMatch[1].replace(/\s+/g, ' ').trim();
  }

  // Strip common technical/noise tags from title parsing
  cleaned = cleaned
    .replace(/\[(full\s*hd|hd|1080p|720p|4k|khmer\s*dub|sub|eng\s*sub|kh\s*sub)\]/gi, ' ')
    .replace(/\((full\s*hd|hd|1080p|720p|4k|khmer\s*dub|sub|eng\s*sub|kh\s*sub)\)/gi, ' ')
    .replace(/\b(1080p|720p|2160p|4K|Full\s*HD|WEB-DL|BluRay|HDRip|x264|x265)\b/gi, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/\[(?:19|20)\d{2}\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove explicit prefixes like "Title:" / "ចំណងជើង:"
  cleaned = cleaned.replace(/^(title|name|movie|series|រឿង|ចំណងជើង)\s*[:=\-–]\s*/i, '').trim();

  const hasKhmer = /[\u1780-\u17FF]/.test(cleaned);
  const hasLatin = /[A-Za-z]{2,}/.test(cleaned);

  if (hasKhmer && hasLatin) {
    // Try splitting by explicit separators first (|, -, –, —, /, (), [])
    const parts = cleaned
      .split(/\s*(?:\||—|–|\/|\s-\s)\s*/)
      .map((p) => p.trim())
      .filter(Boolean);

    const khParts: string[] = [];
    const enParts: string[] = [];

    if (parts.length >= 2) {
      for (const p of parts) {
        const pKh = /[\u1780-\u17FF]/.test(p);
        const pEn = /[A-Za-z]{2,}/.test(p);
        if (pKh && !pEn) {
          khParts.push(p);
        } else if (pEn && !pKh) {
          enParts.push(p);
        } else {
          // Mixed single chunk: extract Khmer runs and Latin runs cleanly
          const khOnly = p.replace(/[A-Za-z()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
          const enOnly = p.replace(/[\u1780-\u17FF\u19E0-\u19FF]+/g, ' ').replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
          if (khOnly) khParts.push(khOnly);
          if (/[A-Za-z]{2,}/.test(enOnly)) enParts.push(enOnly);
        }
      }
    } else {
      // Check parenthesized English title e.g. "ផ្កាឈូកមាស (Golden Lotus)"
      const parenEn = cleaned.match(/\(([A-Za-z0-9\s':,&!?.-]{2,})\)/);
      if (parenEn?.[1]) {
        enParts.push(parenEn[1].trim());
        const rest = cleaned.replace(parenEn[0], ' ').replace(/\s+/g, ' ').trim();
        if (rest) khParts.push(rest);
      } else {
        const khOnly = cleaned.replace(/[A-Za-z]+/g, ' ').replace(/\s+/g, ' ').trim();
        const enOnly = cleaned.replace(/[\u1780-\u17FF\u19E0-\u19FF]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (khOnly) khParts.push(khOnly);
        if (/[A-Za-z]{2,}/.test(enOnly)) enParts.push(enOnly);
      }
    }

    const khmerTitle = khParts.join(' ').replace(/^[\s\-–|:()]+|[\s\-–|:()]+$/g, '').trim();
    const englishTitle = enParts.join(' ').replace(/^[\s\-–|:()]+|[\s\-–|:()]+$/g, '').trim();

    return {
      khmerTitle,
      englishTitle,
      missingEnglish: englishTitle.length === 0,
      year,
      quality,
    };
  }

  if (hasKhmer && !hasLatin) {
    return {
      khmerTitle: cleaned,
      englishTitle: '',
      missingEnglish: true,
      year,
      quality,
    };
  }

  return {
    khmerTitle: '',
    englishTitle: cleaned,
    missingEnglish: cleaned.length === 0,
    year,
    quality,
  };
}

export function extractEpisodeNumber(text: string): number | null {
  const norm = normalizeKhmerDigits(text || '');
  const patterns = [
    /(?:ភាគទី|ភាគ|ក)\s*(\d{1,4})/i,
    /(?:episode|ep\.?|part|pt\.?)\s*[-_#:.]?\s*(\d{1,4})/i,
    /\bS\d{1,2}\s*E(\d{1,4})\b/i,
    /\bE(\d{1,4})\b/i,
    /[\[\(\s_-](\d{1,3})[\]\)\s._-]/,
    /^(\d{1,3})(?:\s*[.\-_)])/,
    /(\d{1,3})\.(?:mp4|mkv|mov|avi|webm|m4v)$/i,
  ];
  for (const re of patterns) {
    const m = norm.match(re);
    if (m?.[1]) {
      const num = parseInt(m[1], 10);
      if (Number.isFinite(num) && num > 0 && num <= 2000) {
        return num;
      }
    }
  }
  return null;
}

interface RawVideoCandidate {
  url: string;
  labelText: string;
  epNumber: number | null;
  orderIndex: number;
  provider: VideoProvider;
}

export function parseSmartMoviePaste(rawText: string): SmartMovieParseResult {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const urlRegex = /https?:\/\/[^\s"'<>]+/gi;
  const titleLines: string[] = [];
  const videoCandidates: RawVideoCandidate[] = [];
  const seenUrls = new Set<string>();
  let thumbnail = '';
  let detectedFolderUrl = '';

  for (const line of lines) {
    const matches = line.match(urlRegex);
    if (!matches || matches.length === 0) {
      // Skip noise lines that are purely episode headers without titles if we already have a title
      if (titleLines.length < 3 && !/^(links?|urls?|episodes?|ភាគ)\s*[:：]?$/i.test(line)) {
        titleLines.push(line);
      }
      continue;
    }

    const lineWithoutUrls = line.replace(urlRegex, ' ').replace(/\s+/g, ' ').trim();

    for (const rawUrl of matches) {
      const cleanedUrl = rawUrl.replace(/[),.;]+$/, '').trim();
      if (!cleanedUrl || seenUrls.has(cleanedUrl)) continue;
      seenUrls.add(cleanedUrl);

      if (isCloudFolderUrl(cleanedUrl) && !detectedFolderUrl) {
        detectedFolderUrl = cleanedUrl;
        continue;
      }

      if (!thumbnail && isLikelyThumbnailUrl(cleanedUrl, lineWithoutUrls)) {
        thumbnail = sanitizeImageSrc(cleanedUrl);
        continue;
      }

      const provider = detectVideoProvider(cleanedUrl);
      const epNumber = extractEpisodeNumber(lineWithoutUrls);
      videoCandidates.push({
        url: cleanedUrl,
        labelText: lineWithoutUrls,
        epNumber,
        orderIndex: videoCandidates.length,
        provider,
      });
    }

    // If a single line has BOTH a movie title and the very first video URL (and no episode label), use the text as title
    if (
      titleLines.length === 0 &&
      lineWithoutUrls.length >= 2 &&
      !/^(thumb|thumbnail|poster|cover|រូបភាព|រូប)/i.test(lineWithoutUrls) &&
      extractEpisodeNumber(lineWithoutUrls) === null
    ) {
      titleLines.push(lineWithoutUrls);
    }
  }

  // Merge up to 2 title lines (e.g. Line 1 Khmer, Line 2 English)
  const combinedTitleInput = titleLines.slice(0, 2).join(' | ');
  const parsedTitle = splitKhmerAndEnglishTitle(combinedTitleInput);

  // If 2 or more video links → auto-switch to Series + auto-number + sort naturally
  if (videoCandidates.length >= 2) {
    const sorted = [...videoCandidates].sort((a, b) => {
      if (a.epNumber !== null && b.epNumber !== null) {
        return a.epNumber - b.epNumber || a.orderIndex - b.orderIndex;
      }
      if (a.epNumber !== null) return -1;
      if (b.epNumber !== null) return 1;
      return a.orderIndex - b.orderIndex;
    });

    const episodes: Episode[] = sorted.map((cand, idx) => {
      const epNum = cand.epNumber ?? idx + 1;
      const cleanLabel =
        cand.labelText && cand.labelText.length >= 2 && cand.labelText.length <= 80
          ? cand.labelText
          : `រឿងភាគ ភាគទី ${epNum}`;
      return {
        id: generateDocumentId('ep'),
        episodeNumber: epNum,
        title: cleanLabel,
        primaryUrl: cand.url,
        backupUrl: '',
        provider: cand.provider,
        duration: '45m',
        isVipOnly: false,
        coinPrice: 0,
      };
    });

    const mainProvider = episodes[0]?.provider || 'google_drive';
    return {
      khmerTitle: parsedTitle.khmerTitle,
      englishTitle: parsedTitle.englishTitle,
      missingEnglish: parsedTitle.missingEnglish,
      year: parsedTitle.year,
      quality: parsedTitle.quality,
      thumbnail: thumbnail || undefined,
      type: 'series',
      provider: mainProvider,
      primaryUrl: episodes[0]?.primaryUrl || '',
      episodes,
      detectedFolderUrl: detectedFolderUrl || undefined,
      stats: {
        videoCount: episodes.length,
        thumbnailFound: Boolean(thumbnail),
        source: 'paste',
        providerLabel: mainProvider === 'google_drive' ? 'Google Drive' : mainProvider === 'terabox' ? 'TeraBox' : 'External',
      },
    };
  }

  // Single movie link (or 0 video links with folder detected)
  const single = videoCandidates[0];
  const provider: VideoProvider = single?.provider || 'google_drive';
  return {
    khmerTitle: parsedTitle.khmerTitle,
    englishTitle: parsedTitle.englishTitle,
    missingEnglish: parsedTitle.missingEnglish,
    year: parsedTitle.year,
    quality: parsedTitle.quality,
    thumbnail: thumbnail || undefined,
    type: 'movie',
    provider,
    primaryUrl: single?.url || '',
    episodes: [],
    detectedFolderUrl: detectedFolderUrl || (single && isTeraBoxShareUrl(single.url) ? single.url : undefined),
    stats: {
      videoCount: single ? 1 : 0,
      thumbnailFound: Boolean(thumbnail),
      source: 'paste',
      providerLabel: provider === 'google_drive' ? 'Google Drive' : provider === 'terabox' ? 'TeraBox' : 'External',
    },
  };
}

export async function scanCloudFolderForMovie(folderUrl: string): Promise<SmartMovieParseResult> {
  const res = await fetch('/api/scan-cloud-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: folderUrl.trim() }),
  });

  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    provider?: 'google_drive' | 'terabox';
    folderTitle?: string;
    videos?: Array<{ id: string; name: string; url: string; thumbnailUrl?: string }>;
    images?: Array<{ id: string; name: string; url: string; thumbnailUrl?: string }>;
  };

  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'មិនអាចស្កេន Cloud Folder បានទេ។');
  }

  const provider: VideoProvider = data.provider === 'terabox' ? 'terabox' : 'google_drive';
  const videos = Array.isArray(data.videos) ? data.videos : [];
  const images = Array.isArray(data.images) ? data.images : [];
  const folderTitleRaw = (data.folderTitle || '').trim();

  // Extract Khmer & English title from folder name (or first video filename if folder title empty)
  const titleSource = folderTitleRaw || (videos[0]?.name || '');
  const parsedTitle = splitKhmerAndEnglishTitle(titleSource);

  // Pick poster/thumbnail from folder images (prefer names containing poster/cover/thumb)
  const preferredPoster =
    images.find((img) => /(poster|thumb|cover|banner|main)/i.test(img.name)) || images[0];
  const thumbnail = preferredPoster
    ? sanitizeImageSrc(preferredPoster.url)
    : videos[0]?.thumbnailUrl
      ? sanitizeImageSrc(videos[0].thumbnailUrl)
      : undefined;

  if (videos.length >= 2) {
    const decorated = videos.map((v, idx) => ({
      ...v,
      epNum: extractEpisodeNumber(v.name),
      idx,
    }));

    decorated.sort((a, b) => {
      if (a.epNum !== null && b.epNum !== null) {
        return a.epNum - b.epNum || a.idx - b.idx;
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    const episodes: Episode[] = decorated.map((v, idx) => {
      const epNumber = v.epNum ?? idx + 1;
      const cleanName = v.name.replace(/\.(mp4|mkv|mov|avi|webm|m4v|ts|flv)$/i, '').trim();
      return {
        id: generateDocumentId('ep'),
        episodeNumber: epNumber,
        title: cleanName ? `ភាគទី ${epNumber} · ${cleanName.slice(0, 50)}` : `រឿងភាគ ភាគទី ${epNumber}`,
        primaryUrl: v.url,
        backupUrl: '',
        provider,
        duration: '45m',
        isVipOnly: false,
        coinPrice: 0,
      };
    });

    return {
      khmerTitle: parsedTitle.khmerTitle,
      englishTitle: parsedTitle.englishTitle,
      missingEnglish: parsedTitle.missingEnglish,
      year: parsedTitle.year,
      quality: parsedTitle.quality,
      thumbnail,
      type: 'series',
      provider,
      primaryUrl: episodes[0]?.primaryUrl || '',
      episodes,
      stats: {
        videoCount: episodes.length,
        thumbnailFound: Boolean(thumbnail),
        source: 'cloud_folder',
        providerLabel: provider === 'google_drive' ? 'Google Drive Folder' : 'TeraBox Folder',
      },
    };
  }

  return {
    khmerTitle: parsedTitle.khmerTitle,
    englishTitle: parsedTitle.englishTitle,
    missingEnglish: parsedTitle.missingEnglish,
    year: parsedTitle.year,
    quality: parsedTitle.quality,
    thumbnail,
    type: 'movie',
    provider,
    primaryUrl: videos[0]?.url || '',
    episodes: [],
    stats: {
      videoCount: videos.length,
      thumbnailFound: Boolean(thumbnail),
      source: 'cloud_folder',
      providerLabel: provider === 'google_drive' ? 'Google Drive Folder' : 'TeraBox Folder',
    },
  };
}
