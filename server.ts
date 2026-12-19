import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { createExtractorFromData } from 'node-unrar-js';
import {
  isAllowedDownloaderMediaHost,
  resolveDouyinOrTikTokUrl,
} from './src/server/downloaderCore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_CLOUD_HOSTS = new Set([
  'drive.google.com',
  'terabox.com',
  'www.terabox.com',
  '1024terabox.com',
  'www.1024terabox.com',
  'teraboxapp.com',
  'www.teraboxapp.com',
  'terabox.app',
  'freeterabox.com',
  'www.freeterabox.com',
  '4funbox.com',
  'www.4funbox.com',
  'mirrobox.com',
  'www.mirrobox.com',
  'nephobox.com',
  'www.nephobox.com',
]);

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm', '.m4v', '.ts', '.flv', '.wmv', '.3gp']);
const TEXT_EXTENSIONS = new Set(['.txt', '.csv']);

// Server-only ephemeral HMAC secret for signed short-lived video stream URLs
const VIDEO_STREAM_SECRET =
  process.env.VIDEO_STREAM_SECRET && process.env.VIDEO_STREAM_SECRET.trim().length >= 16
    ? process.env.VIDEO_STREAM_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;
const SAFE_RANGE_REGEX = /^bytes=\d+-\d*$/;

interface CachedDriveStreamTarget {
  url: string;
  cookieHeader: string;
  source: 'direct_download' | 'transcoded_mp4';
  contentType?: string;
  expiresAt: number;
}
const driveConfirmCache = new Map<string, CachedDriveStreamTarget>();

function isAllowedGoogleVideoStreamHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'drive.usercontent.google.com' ||
    host === 'drive.google.com' ||
    host === 'docs.google.com'
  ) {
    return true;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.googleusercontent\.com$/.test(host)) {
    return true;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.googlevideo\.com$/.test(host)) {
    return true;
  }
  return false;
}

function validateAllowedVideoStreamUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!isAllowedGoogleVideoStreamHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function signVideoStreamToken(driveId: string, ttlMs = 2 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const payload = `${driveId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', VIDEO_STREAM_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyVideoStreamToken(token: string): { driveId: string } | null {
  if (!token || token.length > 260) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [driveId, expStr, providedSig] = parts;
  if (!DRIVE_ID_REGEX.test(driveId)) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  const expectedSig = crypto
    .createHmac('sha256', VIDEO_STREAM_SECRET)
    .update(`${driveId}.${expStr}`)
    .digest('base64url');
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { driveId };
}

function inferVideoContentType(upstreamType: string | null, contentDisposition: string | null): string {
  const lower = (upstreamType || '').toLowerCase().split(';')[0].trim();
  if (lower.startsWith('video/') && lower !== 'video/x-matroska') return lower;
  const disp = (contentDisposition || '').toLowerCase();
  if (disp.includes('.webm')) return 'video/webm';
  if (disp.includes('.ogg') || disp.includes('.ogv')) return 'video/ogg';
  if (disp.includes('.mov')) return 'video/quicktime';
  if (disp.includes('.m4v') || disp.includes('.mp4')) return 'video/mp4';
  // Serve MKV/octet-stream as video/mp4 so mobile Chrome/Safari attempts hardware H.264 decode
  return 'video/mp4';
}

function mergeCookieStrings(existing: string, incoming: string): string {
  const map = new Map<string, string>();
  for (const src of [existing, incoming]) {
    if (!src) continue;
    for (const part of src.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) map.set(k, v);
      }
    }
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function extractSetCookieHeader(headers: Headers): string {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(headers)
      : headers.get('set-cookie')
        ? [headers.get('set-cookie') as string]
        : [];
  const pairs: string[] = [];
  for (const item of rawList) {
    const first = item.split(';')[0]?.trim();
    if (first && first.includes('=')) {
      pairs.push(first);
    }
  }
  return pairs.join('; ');
}

function readHtmlAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = tag.match(re);
  if (!m) return null;
  return decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '');
}

function parseDriveConfirmForm(html: string, fallbackBaseUrl: string): string | null {
  // 1. Match <form ...> with id="download-form" OR action pointing to /download or /uc (quoted or unquoted)
  const formTags = html.match(/<form\b[^>]*>/gi) || [];
  let actionUrl = fallbackBaseUrl;
  for (const tag of formTags) {
    const idAttr = readHtmlAttr(tag, 'id') || '';
    const actionAttr = readHtmlAttr(tag, 'action') || '';
    if (
      idAttr.toLowerCase() === 'download-form' ||
      /drive\.usercontent\.google\.com\/download|\/uc\b/i.test(actionAttr)
    ) {
      if (actionAttr) actionUrl = actionAttr;
      break;
    }
  }

  const parsedAction = validateAllowedVideoStreamUrl(
    actionUrl.startsWith('/') ? `https://drive.usercontent.google.com${actionUrl}` : actionUrl
  );
  if (!parsedAction) return null;

  // 2. Extract all hidden inputs regardless of attribute order or quotes
  const inputTags = html.match(/<input\b[^>]*>/gi) || [];
  let foundConfirmOrUuid = false;
  for (const tag of inputTags) {
    const typeAttr = (readHtmlAttr(tag, 'type') || '').toLowerCase();
    if (typeAttr !== 'hidden') continue;
    const nameAttr = readHtmlAttr(tag, 'name') || '';
    const valAttr = readHtmlAttr(tag, 'value') ?? '';
    if (['id', 'export', 'confirm', 'uuid', 'at', 'authuser'].includes(nameAttr)) {
      parsedAction.searchParams.set(nameAttr, valAttr);
      if (nameAttr === 'confirm' || nameAttr === 'uuid') foundConfirmOrUuid = true;
    }
  }
  if (foundConfirmOrUuid) {
    return parsedAction.toString();
  }

  // 3. Fallback: match href="/uc?export=download&amp;confirm=..." or direct uuid= token in HTML
  const ucLinkMatch = html.match(/href\s*=\s*["']?([^"'\s>]*\/uc\?[^"'\s>]*confirm=[^"'\s>]+)["']?/i);
  if (ucLinkMatch?.[1]) {
    const rawHref = decodeHtmlEntities(ucLinkMatch[1]);
    const abs = rawHref.startsWith('http') ? rawHref : `https://drive.google.com${rawHref}`;
    const valid = validateAllowedVideoStreamUrl(abs);
    if (valid) return valid.toString();
  }

  const uuidMatch = html.match(/\buuid\b[^a-zA-Z0-9_-]{1,12}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (uuidMatch?.[1]) {
    parsedAction.searchParams.set('confirm', 't');
    parsedAction.searchParams.set('uuid', uuidMatch[1]);
    return parsedAction.toString();
  }

  return null;
}

function unescapeGoogleScriptString(raw: string): string {
  return raw
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\u003a/gi, ':')
    .replace(/\\u003f/gi, '?')
    .replace(/\\u0025/gi, '%')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"');
}

function extractTranscodedMp4FromDriveHtml(html: string): string | null {
  const unescaped = unescapeGoogleScriptString(html);
  // Look for progressive muxed H.264+AAC MP4 videoplayback URLs (itag=22 720p, itag=18 360p, itag=37 1080p)
  const candidates: Array<{ priority: number; url: string }> = [];
  const urlRegex = /https:\/\/[a-z0-9.-]+\.googlevideo\.com\/videoplayback\?[^"'\s\\<>]+/gi;
  let m: RegExpExecArray | null;
  while ((m = urlRegex.exec(unescaped)) !== null) {
    let rawUrl = decodeHtmlEntities(m[0]).replace(/[,;)}\]]+$/, '');
    try {
      if (rawUrl.includes('%3A%2F%2F') || rawUrl.includes('%3F')) {
        rawUrl = decodeURIComponent(rawUrl);
      }
    } catch {
      // Keep rawUrl
    }
    const valid = validateAllowedVideoStreamUrl(rawUrl);
    if (!valid) continue;
    const itag = valid.searchParams.get('itag') || '';
    const mime = (valid.searchParams.get('mime') || '').toLowerCase();
    // Only pick muxed video+audio progressive MP4 streams (18 = 360p, 22 = 720p, 37 = 1080p)
    if (itag === '22') {
      candidates.push({ priority: 1, url: valid.toString() });
    } else if (itag === '37') {
      candidates.push({ priority: 2, url: valid.toString() });
    } else if (itag === '18') {
      candidates.push({ priority: 3, url: valid.toString() });
    } else if (mime.includes('video/mp4') && !valid.searchParams.get('aitags')) {
      candidates.push({ priority: 4, url: valid.toString() });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.url || null;
}

async function openGoogleDriveVideoStream(
  initialUrl: string,
  rangeHeader: string | undefined,
  cookieHeader: string,
  signal: AbortSignal
): Promise<{ response: Response; finalUrl: string; cookies: string }> {
  let currentUrl = initialUrl;
  let cookies = cookieHeader;

  for (let hop = 0; hop < 8; hop++) {
    const validated = validateAllowedVideoStreamUrl(currentUrl);
    if (!validated) {
      throw new Error(`Blocked non-allowlisted video stream redirect host: ${currentUrl.slice(0, 80)}`);
    }

    const reqHeaders: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
    };
    if (rangeHeader && SAFE_RANGE_REGEX.test(rangeHeader)) {
      reqHeaders.Range = rangeHeader;
    }
    if (cookies) {
      reqHeaders.Cookie = cookies;
    }

    const upstream = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: reqHeaders,
    });

    const newCookie = extractSetCookieHeader(upstream.headers);
    if (newCookie) {
      cookies = mergeCookieStrings(cookies, newCookie);
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      const loc = upstream.headers.get('location');
      upstream.body?.cancel().catch(() => {});
      if (!loc) {
        return { response: upstream, finalUrl: currentUrl, cookies };
      }
      currentUrl = new URL(loc, validated.toString()).toString();
      continue;
    }

    return { response: upstream, finalUrl: currentUrl, cookies };
  }

  throw new Error('Too many redirects while opening video stream.');
}

function setCachedDriveTarget(driveId: string, entry: CachedDriveStreamTarget): void {
  if (driveConfirmCache.size >= 120) {
    const oldestKey = driveConfirmCache.keys().next().value;
    if (oldestKey) driveConfirmCache.delete(oldestKey);
  }
  driveConfirmCache.set(driveId, entry);
}

async function resolveGoogleDriveStreamTarget(
  driveId: string,
  signal: AbortSignal
): Promise<
  | { ok: true; target: CachedDriveStreamTarget }
  | { ok: false; reason: string; detail: string }
> {
  const now = Date.now();
  const existing = driveConfirmCache.get(driveId);
  if (existing && existing.expiresAt > now) {
    return { ok: true, target: existing };
  }

  const probeRange = 'bytes=0-65535';
  const defaultDownloadBase = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;

  // Stage 1: Try direct Google Drive download (drive.usercontent.google.com + confirm form handling)
  const stage1Urls = [
    defaultDownloadBase,
    `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(driveId)}`,
  ];

  let lastReason = 'not_streamable';
  let lastDetail = '';

  for (const candidateUrl of stage1Urls) {
    try {
      const probe = await openGoogleDriveVideoStream(candidateUrl, probeRange, '', signal);
      const ct = (probe.response.headers.get('content-type') || '').toLowerCase();

      if ((probe.response.ok || probe.response.status === 206) && !ct.includes('text/html') && !ct.includes('application/json')) {
        const resolvedType = inferVideoContentType(
          probe.response.headers.get('content-type'),
          probe.response.headers.get('content-disposition')
        );
        probe.response.body?.cancel().catch(() => {});
        const target: CachedDriveStreamTarget = {
          url: probe.finalUrl,
          cookieHeader: probe.cookies,
          source: 'direct_download',
          contentType: resolvedType,
          expiresAt: Date.now() + 8 * 60 * 1000,
        };
        setCachedDriveTarget(driveId, target);
        return { ok: true, target };
      }

      if (ct.includes('text/html')) {
        const htmlText = (await probe.response.text()).slice(0, 180_000);
        // Check for download_warning cookie or HTML confirm form
        let confirmedUrl = parseDriveConfirmForm(htmlText, defaultDownloadBase);
        if (!confirmedUrl) {
          const warnMatch = probe.cookies.match(/download_warning_[^=]+=(\w+)/i);
          if (warnMatch?.[1]) {
            confirmedUrl = `https://drive.google.com/uc?export=download&confirm=${encodeURIComponent(warnMatch[1])}&id=${encodeURIComponent(driveId)}`;
          }
        }

        if (confirmedUrl) {
          const probe2 = await openGoogleDriveVideoStream(confirmedUrl, probeRange, probe.cookies, signal);
          const ct2 = (probe2.response.headers.get('content-type') || '').toLowerCase();
          if ((probe2.response.ok || probe2.response.status === 206) && !ct2.includes('text/html') && !ct2.includes('application/json')) {
            const resolvedType = inferVideoContentType(
              probe2.response.headers.get('content-type'),
              probe2.response.headers.get('content-disposition')
            );
            probe2.response.body?.cancel().catch(() => {});
            const target: CachedDriveStreamTarget = {
              url: probe2.finalUrl,
              cookieHeader: probe2.cookies,
              source: 'direct_download',
              contentType: resolvedType,
              expiresAt: Date.now() + 8 * 60 * 1000,
            };
            setCachedDriveTarget(driveId, target);
            return { ok: true, target };
          }
          probe2.response.body?.cancel().catch(() => {});
        }

        if (/too many users have viewed or downloaded|quota exceeded/i.test(htmlText)) {
          lastReason = 'quota_exceeded';
          lastDetail = 'Google Drive download quota exceeded for this file.';
        } else if (/accounts\.google\.com|ServiceLogin|Sign in/i.test(htmlText)) {
          lastReason = 'private_file';
          lastDetail = 'Google Drive file requires sign-in (not shared as Anyone with the link).';
        } else {
          lastReason = 'html_interstitial';
          lastDetail = `Drive returned HTML (${probe.response.status}) without direct download token.`;
        }
      } else {
        probe.response.body?.cancel().catch(() => {});
        lastReason = `http_${probe.response.status}`;
        lastDetail = `Drive returned HTTP ${probe.response.status}`;
      }
    } catch (err) {
      if (signal.aborted) throw err;
      lastReason = 'network_or_redirect';
      lastDetail = err instanceof Error ? err.message : 'Network error';
    }
  }

  // Stage 2: Fallback to server-side transcoded H.264 MP4 stream from Drive /preview or /view page
  for (const pageUrl of [
    `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`,
    `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/view`,
  ]) {
    try {
      const pageRes = await openGoogleDriveVideoStream(pageUrl, undefined, '', signal);
      const html = (await pageRes.response.text()).slice(0, 650_000);
      const mp4Url = extractTranscodedMp4FromDriveHtml(html);
      if (mp4Url) {
        const testMp4 = await openGoogleDriveVideoStream(mp4Url, probeRange, pageRes.cookies, signal);
        const ct = (testMp4.response.headers.get('content-type') || '').toLowerCase();
        if ((testMp4.response.ok || testMp4.response.status === 206) && !ct.includes('text/html')) {
          testMp4.response.body?.cancel().catch(() => {});
          const target: CachedDriveStreamTarget = {
            url: testMp4.finalUrl,
            cookieHeader: testMp4.cookies,
            source: 'transcoded_mp4',
            contentType: 'video/mp4',
            expiresAt: Date.now() + 10 * 60 * 1000,
          };
          setCachedDriveTarget(driveId, target);
          return { ok: true, target };
        }
        testMp4.response.body?.cancel().catch(() => {});
      }
    } catch (err) {
      if (signal.aborted) throw err;
    }
  }

  return { ok: false, reason: lastReason, detail: lastDetail };
}

interface ScannedCloudFile {
  id: string;
  name: string;
  url: string;
  thumbnailUrl?: string;
  kind: 'video' | 'image' | 'other';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .trim();
}

function classifyByFilename(name: string): 'video' | 'image' | 'other' {
  const lower = name.toLowerCase().trim();
  const ext = path.extname(lower);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (/\b(thumb|thumbnail|poster|cover|banner)\b/i.test(lower) && !ext) return 'image';
  return 'other';
}

function validateAllowedCloudUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_CLOUD_HOSTS.has(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function safeAllowlistedFetch(
  initialUrl: string,
  headers: Record<string, string> = {},
  maxBytes = 5 * 1024 * 1024,
  timeoutMs = 12000
): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop < 4; hop++) {
    const validated = validateAllowedCloudUrl(currentUrl);
    if (!validated) {
      throw new Error('URL host is not in the allowed Google Drive / TeraBox list.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(validated.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9,km;q=0.8',
          ...headers,
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) {
          return { ok: false, status: res.status, text: '', finalUrl: currentUrl };
        }
        const nextUrl = new URL(loc, validated.toString()).toString();
        currentUrl = nextUrl;
        continue;
      }

      const contentLen = Number(res.headers.get('content-length') || '0');
      if (contentLen > maxBytes) {
        throw new Error('Remote response exceeds safe size limit.');
      }

      const reader = res.body?.getReader();
      if (!reader) {
        const text = await res.text();
        return { ok: res.ok, status: res.status, text: text.slice(0, maxBytes), finalUrl: currentUrl };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value);
        }
      }
      const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      return { ok: res.ok, status: res.status, text: merged.toString('utf8'), finalUrl: currentUrl };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while scanning cloud folder.');
}

function extractGoogleDriveFolderId(url: URL): string | null {
  const pathMatch = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]{10,120})/);
  if (pathMatch?.[1]) return pathMatch[1];
  const idParam = url.searchParams.get('id');
  if (idParam && /^[a-zA-Z0-9_-]{10,120}$/.test(idParam)) return idParam;
  return null;
}

async function scanGoogleDriveFolder(folderId: string): Promise<{
  provider: 'google_drive';
  folderTitle: string;
  videos: ScannedCloudFile[];
  images: ScannedCloudFile[];
  totalFiles: number;
}> {
  const embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
  const resp = await safeAllowlistedFetch(embedUrl);

  if (!resp.ok || !resp.text) {
    throw new Error('មិនអាចអាន Google Drive Folder បានទេ។ សូមប្រាកដថា Folder ត្រូវបាន Share ជា "Anyone with the link"។');
  }

  const html = resp.text;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  let folderTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '';
  folderTitle = folderTitle.replace(/\s*[-–|]\s*Google Drive\s*$/i, '').trim();

  // Also check if public folder page has a cleaner og:title if embedded title is generic
  if (!folderTitle || /^google drive$/i.test(folderTitle)) {
    try {
      const mainRes = await safeAllowlistedFetch(`https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`);
      const ogTitle = mainRes.text.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i);
      if (ogTitle?.[1]) {
        folderTitle = decodeHtmlEntities(ogTitle[1]).replace(/\s*[-–|]\s*Google Drive\s*$/i, '').trim();
      }
    } catch {
      // Non-critical fallback
    }
  }

  const videos: ScannedCloudFile[] = [];
  const images: ScannedCloudFile[] = [];
  const seenIds = new Set<string>();

  // Parse entries from embeddedfolderview HTML: id="entry-<FILE_ID>" ... class="flip-entry-title">FILENAME</div>
  const entryRegex = /id=["']entry-([a-zA-Z0-9_-]{10,120})["'][\s\S]{0,1800}?class=["'][^"']*flip-entry-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(html)) !== null) {
    const fileId = match[1];
    if (!fileId || seenIds.has(fileId) || fileId === folderId) continue;
    seenIds.add(fileId);

    const rawName = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ''));
    if (!rawName) continue;

    // Inspect surrounding snippet for Drive mime hints if file has no extension
    const snippetStart = Math.max(0, match.index - 200);
    const snippetEnd = Math.min(html.length, match.index + match[0].length + 400);
    const snippet = html.slice(snippetStart, snippetEnd);

    let kind = classifyByFilename(rawName);
    if (kind === 'other') {
      if (/icon_11_image|image_list|googleusercontent\.com\/.*=s/i.test(snippet) && !/video/i.test(snippet)) {
        kind = 'image';
      } else if (/icon_11_video|video_list|\/file\/d\//i.test(snippet)) {
        kind = 'video';
      }
    }

    if (kind === 'image') {
      images.push({
        id: fileId,
        name: rawName,
        url: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`,
        thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`,
        kind: 'image',
      });
    } else if (kind === 'video') {
      videos.push({
        id: fileId,
        name: rawName,
        url: `https://drive.google.com/file/d/${fileId}/view`,
        thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
        kind: 'video',
      });
    }
  }

  // Secondary fallback parser for href="/file/d/<ID>/view" anchors in case Drive markup shifts
  if (videos.length === 0 && images.length === 0) {
    const linkRegex = /href=["']https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,120})\/view[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((match = linkRegex.exec(html)) !== null) {
      const fileId = match[1];
      if (!fileId || seenIds.has(fileId) || fileId === folderId) continue;
      seenIds.add(fileId);
      const rawName = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, '')) || `Video ${videos.length + 1}`;
      const kind = classifyByFilename(rawName);
      if (kind === 'image') {
        images.push({
          id: fileId,
          name: rawName,
          url: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`,
          thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`,
          kind: 'image',
        });
      } else {
        videos.push({
          id: fileId,
          name: rawName,
          url: `https://drive.google.com/file/d/${fileId}/view`,
          thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
          kind: 'video',
        });
      }
    }
  }

  return {
    provider: 'google_drive',
    folderTitle,
    videos,
    images,
    totalFiles: videos.length + images.length,
  };
}

function extractTeraBoxShortUrl(url: URL): string | null {
  const sMatch = url.pathname.match(/\/s\/([a-zA-Z0-9_-]{6,64})/);
  if (sMatch?.[1]) return sMatch[1];
  const surl = url.searchParams.get('surl');
  if (surl && /^[a-zA-Z0-9_-]{6,64}$/.test(surl)) return surl;
  return null;
}

async function scanTeraBoxFolder(url: URL): Promise<{
  provider: 'terabox';
  folderTitle: string;
  videos: ScannedCloudFile[];
  images: ScannedCloudFile[];
  totalFiles: number;
}> {
  const rawShort = extractTeraBoxShortUrl(url);
  if (!rawShort) {
    throw new Error('តំណ TeraBox មិនត្រឹមត្រូវ (ត្រូវមាន /s/xxxx ឬ ?surl=xxxx)។');
  }

  // TeraBox share/list API expects shorturl without leading '1' sometimes; try both forms safely
  const shortCandidates = rawShort.startsWith('1') && rawShort.length > 8 ? [rawShort.slice(1), rawShort] : [rawShort];
  const host = url.hostname.toLowerCase();
  const baseDomain = host.includes('1024terabox') ? 'https://www.1024terabox.com' : 'https://www.terabox.com';

  let folderTitle = '';
  const videos: ScannedCloudFile[] = [];
  const images: ScannedCloudFile[] = [];

  for (const surl of shortCandidates) {
    const apiUrl = `${baseDomain}/share/list?app_id=250528&shorturl=${encodeURIComponent(surl)}&root=1&page=1&num=200`;
    try {
      const resp = await safeAllowlistedFetch(apiUrl, {
        Accept: 'application/json, text/plain, */*',
        Referer: `${baseDomain}/sharing/link?surl=${encodeURIComponent(surl)}`,
      });
      if (!resp.ok || !resp.text) continue;
      const parsed = JSON.parse(resp.text) as {
        errno?: number;
        title?: string;
        list?: Array<{
          fs_id?: number | string;
          server_filename?: string;
          isdir?: number | string;
          path?: string;
          thumbs?: { url3?: string; url2?: string; url1?: string };
        }>;
      };

      if (parsed.title && !folderTitle) {
        folderTitle = String(parsed.title).trim();
      }
      const list = Array.isArray(parsed.list) ? parsed.list : [];
      if (list.length === 0) continue;

      // If root contains a single subfolder, grab its name as folderTitle and inspect inside
      if (list.length === 1 && Number(list[0].isdir) === 1 && list[0].path) {
        folderTitle = folderTitle || String(list[0].server_filename || '').trim();
        const subUrl = `${baseDomain}/share/list?app_id=250528&shorturl=${encodeURIComponent(surl)}&dir=${encodeURIComponent(list[0].path)}&page=1&num=200`;
        try {
          const subResp = await safeAllowlistedFetch(subUrl, {
            Accept: 'application/json, text/plain, */*',
            Referer: `${baseDomain}/sharing/link?surl=${encodeURIComponent(surl)}`,
          });
          const subParsed = JSON.parse(subResp.text) as { list?: typeof list };
          if (Array.isArray(subParsed.list) && subParsed.list.length > 0) {
            for (const entry of subParsed.list) {
              if (Number(entry.isdir) === 1) continue;
              const name = String(entry.server_filename || '').trim();
              if (!name) continue;
              const fid = String(entry.fs_id || `${videos.length + images.length + 1}`);
              const thumb = entry.thumbs?.url3 || entry.thumbs?.url2 || entry.thumbs?.url1 || '';
              const shareItemUrl = `${baseDomain}/sharing/link?surl=${encodeURIComponent(surl)}&fsid=${encodeURIComponent(fid)}`;
              const kind = classifyByFilename(name);
              if (kind === 'image') {
                images.push({
                  id: fid,
                  name,
                  url: thumb || shareItemUrl,
                  thumbnailUrl: thumb || undefined,
                  kind: 'image',
                });
              } else if (kind === 'video') {
                videos.push({
                  id: fid,
                  name,
                  url: shareItemUrl,
                  thumbnailUrl: thumb || undefined,
                  kind: 'video',
                });
              }
            }
          }
        } catch {
          // Ignore subfolder fetch error
        }
      } else {
        for (const entry of list) {
          if (Number(entry.isdir) === 1) {
            if (!folderTitle && entry.server_filename) {
              folderTitle = String(entry.server_filename).trim();
            }
            continue;
          }
          const name = String(entry.server_filename || '').trim();
          if (!name) continue;
          const fid = String(entry.fs_id || `${videos.length + images.length + 1}`);
          const thumb = entry.thumbs?.url3 || entry.thumbs?.url2 || entry.thumbs?.url1 || '';
          const shareItemUrl = `${baseDomain}/sharing/link?surl=${encodeURIComponent(surl)}&fsid=${encodeURIComponent(fid)}`;
          const kind = classifyByFilename(name);
          if (kind === 'image') {
            images.push({
              id: fid,
              name,
              url: thumb || shareItemUrl,
              thumbnailUrl: thumb || undefined,
              kind: 'image',
            });
          } else if (kind === 'video') {
            videos.push({
              id: fid,
              name,
              url: shareItemUrl,
              thumbnailUrl: thumb || undefined,
              kind: 'video',
            });
          }
        }
      }

      if (videos.length > 0 || images.length > 0 || folderTitle) break;
    } catch {
      // Try next candidate
    }
  }

  // Fallback: fetch public share page title if JSON API blocked by region/cookie
  if (!folderTitle && videos.length === 0 && images.length === 0) {
    try {
      const pageResp = await safeAllowlistedFetch(url.toString());
      const titleMatch = pageResp.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch?.[1]) {
        folderTitle = decodeHtmlEntities(titleMatch[1])
          .replace(/\s*[-–|]\s*(TeraBox|1024TeraBox).*$/i, '')
          .trim();
      }
    } catch {
      // ignore
    }
  }

  return {
    provider: 'terabox',
    folderTitle,
    videos,
    images,
    totalFiles: videos.length + images.length,
  };
}

function getSafeImageMimeType(filename: string): string | null {
  const ext = path.extname(filename.toLowerCase());
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return null;
}

function isSafeArchiveEntryPath(entryName: string): boolean {
  if (!entryName || entryName.length > 260) return false;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false;
  if (entryName.includes('..') || entryName.includes('\0')) return false;
  // Skip macOS metadata files
  if (entryName.includes('__MACOSX/') || path.basename(entryName).startsWith('._')) return false;
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use('/api/scan-cloud-folder', express.json({ limit: '64kb' }));
  app.use('/api/video-session', express.json({ limit: '16kb' }));

  // Mint short-lived HMAC-signed stream URL & pre-resolve Google Drive stream target
  app.post('/api/video-session', async (req, res) => {
    const driveId = typeof req.body?.driveId === 'string' ? req.body.driveId.trim() : '';
    if (!DRIVE_ID_REGEX.test(driveId)) {
      res.status(400).json({ ok: false, error: 'Invalid Google Drive file ID.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    try {
      const resolved = await resolveGoogleDriveStreamTarget(driveId, controller.signal);
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      res.setHeader('Cache-Control', 'no-store');
      if (!resolved.ok) {
        console.warn('[video-session] Drive direct stream unavailable:', resolved.reason, resolved.detail);
        res.status(422).json({
          ok: false,
          reason: resolved.reason,
          error: resolved.detail || 'Direct stream unavailable for this Google Drive file.',
        });
        return;
      }

      const token = signVideoStreamToken(driveId);
      res.json({
        ok: true,
        source: resolved.target.source,
        streamUrl: `/api/stream-video?t=${encodeURIComponent(token)}`,
      });
    } catch (err) {
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      res.status(504).json({
        ok: false,
        reason: 'timeout',
        error: err instanceof Error ? err.message : 'Unable to prepare video stream.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  // HTTP Range-capable video streaming proxy for Google Drive public files (enables mobile Play + Auto-Play)
  app.get('/api/stream-video', async (req, res) => {
    const token = typeof req.query.t === 'string' ? req.query.t : '';
    const verified = verifyVideoStreamToken(token);
    if (!verified) {
      res.status(403).json({ ok: false, error: 'Expired or invalid video stream token.' });
      return;
    }

    const { driveId } = verified;
    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : undefined;
    const safeRange = rawRange && SAFE_RANGE_REGEX.test(rawRange) ? rawRange : undefined;

    const controller = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    try {
      let resolved = await resolveGoogleDriveStreamTarget(driveId, controller.signal);
      if (!resolved.ok) {
        res.status(422).json({ ok: false, reason: resolved.reason, error: resolved.detail });
        return;
      }

      let opened = await openGoogleDriveVideoStream(
        resolved.target.url,
        safeRange,
        resolved.target.cookieHeader,
        controller.signal
      );
      let contentType = (opened.response.headers.get('content-type') || '').toLowerCase();

      // If cached Google signed URL expired mid-playback, evict cache and re-resolve once cleanly
      if (
        (!opened.response.ok && opened.response.status !== 206) ||
        contentType.includes('text/html') ||
        contentType.includes('application/json')
      ) {
        opened.response.body?.cancel().catch(() => {});
        driveConfirmCache.delete(driveId);
        resolved = await resolveGoogleDriveStreamTarget(driveId, controller.signal);
        if (!resolved.ok) {
          res.status(422).json({ ok: false, reason: resolved.reason, error: resolved.detail });
          return;
        }
        opened = await openGoogleDriveVideoStream(
          resolved.target.url,
          safeRange,
          resolved.target.cookieHeader,
          controller.signal
        );
        contentType = (opened.response.headers.get('content-type') || '').toLowerCase();
      }

      if (!opened.response.ok && opened.response.status !== 206) {
        opened.response.body?.cancel().catch(() => {});
        res.status(502).json({ ok: false, error: 'Upstream video stream returned an error.' });
        return;
      }

      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        opened.response.body?.cancel().catch(() => {});
        res.status(422).json({ ok: false, error: 'Google Drive returned a webpage instead of video bytes.' });
        return;
      }

      const resolvedContentType =
        resolved.target.contentType ||
        inferVideoContentType(
          opened.response.headers.get('content-type'),
          opened.response.headers.get('content-disposition')
        );

      res.status(opened.response.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', resolvedContentType);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Accept-Ranges', opened.response.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const contentLen = opened.response.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      const contentRange = opened.response.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (req.method === 'HEAD') {
        opened.response.body?.cancel().catch(() => {});
        res.end();
        return;
      }

      const reader = opened.response.body?.getReader();
      if (!reader) {
        res.end();
        return;
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (controller.signal.aborted || res.destroyed) {
          reader.cancel().catch(() => {});
          break;
        }
        if (value && value.byteLength > 0) {
          const canContinue = res.write(Buffer.from(value));
          if (!canContinue) {
            await new Promise<void>((resolve) => {
              const onDone = () => {
                res.off('drain', onDone);
                res.off('close', onDone);
                resolve();
              };
              res.once('drain', onDone);
              res.once('close', onDone);
            });
          }
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (clientDisconnected || res.headersSent || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to stream video.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.post('/api/scan-cloud-folder', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl || rawUrl.length > 1000) {
        res.status(400).json({ ok: false, error: 'សូមបញ្ចូលតំណ Google Drive ឬ TeraBox Folder ត្រឹមត្រូវ។' });
        return;
      }

      const parsed = validateAllowedCloudUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({
          ok: false,
          error: 'អនុញ្ញាតតែតំណ HTTPS របស់ Google Drive ឬ TeraBox ប៉ុណ្ណោះ។',
        });
        return;
      }

      const host = parsed.hostname.toLowerCase();
      if (host === 'drive.google.com') {
        const folderId = extractGoogleDriveFolderId(parsed);
        if (!folderId) {
          res.status(400).json({
            ok: false,
            error: 'រកមិនឃើញ Google Drive Folder ID ទេ (ឧទាហរណ៍: https://drive.google.com/drive/folders/...)។',
          });
          return;
        }
        const result = await scanGoogleDriveFolder(folderId);
        res.json({ ok: true, ...result });
        return;
      }

      const result = await scanTeraBoxFolder(parsed);
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'មិនអាចស្កេន Cloud Folder បានទេ។';
      res.status(422).json({ ok: false, error: message });
    }
  });

  app.post(
    '/api/extract-rar',
    express.raw({ type: 'application/octet-stream', limit: '25mb' }),
    async (req, res) => {
      try {
        const bodyBuf = req.body;
        if (!Buffer.isBuffer(bodyBuf) || bodyBuf.byteLength === 0) {
          res.status(400).json({ ok: false, error: 'ឯកសារ .rar ទទេ ឬមិនត្រឹមត្រូវ។' });
          return;
        }
        if (bodyBuf.byteLength > 25 * 1024 * 1024) {
          res.status(413).json({ ok: false, error: 'ឯកសារ .rar ធំជាង 25MB ។ សូមបំបែកជាផ្នែកតូចៗ។' });
          return;
        }

        const arrayBuf = new Uint8Array(bodyBuf).buffer;
        const extractor = await createExtractorFromData({ data: arrayBuf });
        const extracted = extractor.extract();

        const images: Array<{ name: string; mimeType: string; dataUrl: string }> = [];
        const textContents: string[] = [];
        let skippedCount = 0;
        const MAX_FILES = 80;
        const MAX_SINGLE_FILE_BYTES = 4 * 1024 * 1024;
        const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024;
        let totalImageBytes = 0;

        for (const file of extracted.files) {
          if (file.fileHeader.flags.directory) continue;
          const entryName = file.fileHeader.name || '';
          if (!isSafeArchiveEntryPath(entryName)) {
            skippedCount++;
            continue;
          }
          const bytes = file.extraction;
          if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_SINGLE_FILE_BYTES) {
            skippedCount++;
            continue;
          }

          const baseName = path.basename(entryName);
          const ext = path.extname(baseName.toLowerCase());
          const imgMime = getSafeImageMimeType(baseName);

          if (imgMime) {
            if (images.length >= MAX_FILES || totalImageBytes + bytes.byteLength > MAX_TOTAL_IMAGE_BYTES) {
              skippedCount++;
              continue;
            }
            totalImageBytes += bytes.byteLength;
            const b64 = Buffer.from(bytes).toString('base64');
            images.push({
              name: baseName,
              mimeType: imgMime,
              dataUrl: `data:${imgMime};base64,${b64}`,
            });
          } else if (TEXT_EXTENSIONS.has(ext) && textContents.length < 20) {
            const text = Buffer.from(bytes).toString('utf8').slice(0, 500000);
            if (text.trim()) {
              textContents.push(text);
            }
          } else {
            skippedCount++;
          }
        }

        res.json({
          ok: true,
          images,
          textContents,
          skippedCount,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? `មិនអាចពន្លាឯកសារ .rar បានទេ (${err.message})។ សូមប្រាកដថាឯកសារមិនជាប់ Password។`
            : 'មិនអាចពន្លាឯកសារ .rar បានទេ។';
        res.status(422).json({ ok: false, error: message });
      }
    }
  );

  // ==================== BUILT-IN LIVE VIDEO DOWNLOADER API (DOUYIN DIRECT + TIKTOK) ====================
  app.post('/api/downloader/resolve', express.json({ limit: '16kb' }), async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ ok: false, error: 'តំណវីដេអូមិនត្រឹមត្រូវទេ។' });
      return;
    }

    try {
      const item = await resolveDouyinOrTikTokUrl(rawUrl);
      res.json({ ok: true, item });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'មិនអាចដោះស្រាយតំណវីដេអូបានទេ។ សូមពិនិត្យតំណម្តងទៀត។';
      const isBadInput = /គាំទ្រតែ|មិនត្រឹមត្រូវ/.test(msg);
      res.status(isBadInput ? 400 : 422).json({ ok: false, error: msg });
    }
  });

  app.get('/api/downloader/file', async (req, res) => {
    const rawTarget = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : 'ntb-video';
    const ext = req.query.ext === 'mp3' ? 'mp3' : 'mp4';
    let parsedTarget: URL;
    try {
      parsedTarget = new URL(rawTarget);
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid media URL.' });
      return;
    }

    if (
      parsedTarget.protocol !== 'https:' ||
      !isAllowedDownloaderMediaHost(parsedTarget.hostname)
    ) {
      res.status(403).json({ ok: false, error: 'Disallowed media host.' });
      return;
    }

    const safeBase =
      rawName
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 64) || 'ntb-media';
    const isDownload = req.query.inline !== '1';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      };
      const reqRange = req.headers.range;
      if (typeof reqRange === 'string' && SAFE_RANGE_REGEX.test(reqRange)) {
        upstreamHeaders.Range = reqRange;
      }

      const upstream = await fetch(parsedTarget.toString(), {
        headers: upstreamHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(502).send('Failed to fetch media stream.');
        return;
      }

      if (upstream.url) {
        try {
          const finalUrl = new URL(upstream.url);
          if (
            finalUrl.protocol !== 'https:' ||
            !isAllowedDownloaderMediaHost(finalUrl.hostname)
          ) {
            res.status(403).send('Disallowed redirect host.');
            return;
          }
        } catch {
          res.status(403).send('Invalid redirect URL.');
          return;
        }
      }

      const upstreamType = upstream.headers.get('content-type') || '';
      const cl = upstream.headers.get('content-length');
      const cr = upstream.headers.get('content-range');
      res.status(upstream.status);
      if (ext === 'mp3') {
        res.setHeader(
          'Content-Type',
          upstreamType.startsWith('audio/') ? upstreamType : 'audio/mpeg'
        );
      } else {
        res.setHeader(
          'Content-Type',
          upstreamType.startsWith('video/') ? upstreamType : 'video/mp4'
        );
      }
      res.setHeader('Accept-Ranges', 'bytes');
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeBase}.${ext}"`
      );

      if (!upstream.body) {
        res.end();
        return;
      }

      const { Readable } = await import('stream');
      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) res.status(502).send('Download stream failed.');
    } finally {
      clearTimeout(timer);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
