// Shared Douyin & TikTok watermark-free resolver helper (used by both Express server.ts and Vercel /api)
export interface ResolvedDownloaderItem {
  id: string;
  title: string;
  author: string;
  authorAvatar: string;
  cover: string;
  duration: number;
  playUrl: string;
  hdPlayUrl: string;
  musicUrl: string;
  sizeBytes: number;
  sourceUrl: string;
}

export const ALLOWED_DOWNLOADER_SOURCE_HOSTS = new Set([
  'v.douyin.com',
  'www.douyin.com',
  'douyin.com',
  'iesdouyin.com',
  'www.iesdouyin.com',
  'm.douyin.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'www.tiktok.com',
  'tiktok.com',
  'm.tiktok.com',
]);

export function isAllowedDownloaderMediaHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'tikwm.com' ||
    h.endsWith('.tikwm.com') ||
    h.endsWith('.tiktokcdn.com') ||
    h.endsWith('.tiktokcdn-us.com') ||
    h.endsWith('.tiktokv.com') ||
    h.endsWith('.tiktokv.us') ||
    h.endsWith('.douyinvod.com') ||
    h.endsWith('.douyinpic.com') ||
    h.endsWith('.byteoversea.com') ||
    h.endsWith('.ibytedtos.com') ||
    h.endsWith('.ibyteimg.com') ||
    h.endsWith('.byteimg.com') ||
    h.endsWith('.pstatp.com') ||
    h.endsWith('.zjcdn.com') ||
    h.endsWith('.snssdk.com') ||
    h.endsWith('.amemv.com') ||
    h.endsWith('.musical.ly')
  );
}

export function sanitizeDownloaderHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = trimmed.startsWith('/') ? `https://www.tikwm.com${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function isDouyinSourceHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.includes('douyin.com') || h.includes('iesdouyin.com');
}

function extractDouyinVideoIdFromUrl(rawUrl: string): string {
  const m =
    rawUrl.match(/\/(?:video|note|share\/video)\/(\d{8,25})/) ||
    rawUrl.match(/[?&](?:modal_id|aweme_id|item_ids)=(\d{8,25})/);
  return m ? m[1] : '';
}

async function resolveDouyinDirect(parsedSource: URL): Promise<ResolvedDownloaderItem> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    // Step 1: Follow short-link redirect strictly within Douyin hosts
    let awemeId = extractDouyinVideoIdFromUrl(parsedSource.toString());
    if (!awemeId) {
      const headRes = await fetch(parsedSource.toString(), {
        method: 'GET',
        headers: { 'User-Agent': MOBILE_UA, Accept: 'text/html' },
        redirect: 'manual',
        signal: controller.signal,
      });
      const loc = headRes.headers.get('location') || '';
      awemeId = extractDouyinVideoIdFromUrl(loc);
      if (!awemeId && loc) {
        try {
          const nextParsed = new URL(loc, parsedSource.toString());
          if (
            nextParsed.protocol === 'https:' &&
            isDouyinSourceHost(nextParsed.hostname)
          ) {
            const followRes = await fetch(nextParsed.toString(), {
              method: 'GET',
              headers: { 'User-Agent': MOBILE_UA, Accept: 'text/html' },
              redirect: 'follow',
              signal: controller.signal,
            });
            awemeId = extractDouyinVideoIdFromUrl(followRes.url || '');
            if (!awemeId) {
              const body = await followRes.text();
              const parsedFromHtml = parseDouyinShareHtml(body, parsedSource.toString());
              if (parsedFromHtml) return parsedFromHtml;
            }
          }
        } catch {
          // fall through
        }
      }
    }

    if (!awemeId) {
      throw new Error('រកមិនឃើញលេខសម្គាល់វីដេអូ Douyin ពីតំណនេះទេ។');
    }

    // Step 2: Fetch SSR share page HTML directly from iesdouyin.com
    const shareUrl = `https://www.iesdouyin.com/share/video/${encodeURIComponent(awemeId)}/`;
    const shareRes = await fetch(shareUrl, {
      method: 'GET',
      headers: {
        'User-Agent': MOBILE_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!shareRes.ok) {
      throw new Error(`មិនអាចទាញព័ត៌មានពី Douyin បានទេ (HTTP ${shareRes.status})។`);
    }

    const html = await shareRes.text();
    const parsed = parseDouyinShareHtml(html, parsedSource.toString(), awemeId);
    if (!parsed) {
      throw new Error('Douyin បានផ្លាស់ប្តូរទម្រង់ ឬវីដេអូនេះត្រូវបានដាក់ឯកជន។');
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

function parseDouyinShareHtml(
  html: string,
  sourceUrl: string,
  fallbackId = ''
): ResolvedDownloaderItem | null {
  const routerMatch = html.match(/window\._ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
  if (!routerMatch) return null;

  let routerData: {
    loaderData?: Record<
      string,
      {
        videoInfoRes?: {
          item_list?: Array<{
            aweme_id?: string;
            desc?: string;
            duration?: number;
            author?: {
              nickname?: string;
              unique_id?: string;
              avatar_thumb?: { url_list?: string[] };
            };
            video?: {
              duration?: number;
              cover?: { url_list?: string[] };
              origin_cover?: { url_list?: string[] };
              play_addr?: { uri?: string; url_list?: string[] };
            };
            music?: {
              play_url?: { url_list?: string[] };
            };
          }>;
        };
      }
    >;
  };

  try {
    routerData = JSON.parse(routerMatch[1]);
  } catch {
    return null;
  }

  const pageNode = Object.values(routerData.loaderData || {}).find(
    (v) => v && typeof v === 'object' && v.videoInfoRes
  );
  const item = pageNode?.videoInfoRes?.item_list?.[0];
  if (!item) return null;

  const rawVidUri = (item.video?.play_addr?.uri || '').trim();
  const rawPlayList = item.video?.play_addr?.url_list || [];
  let playUrl = '';
  let hdPlayUrl = '';

  if (rawVidUri && /^[a-zA-Z0-9_-]{8,120}$/.test(rawVidUri)) {
    playUrl = `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(
      rawVidUri
    )}&ratio=720p&line=0`;
    hdPlayUrl = `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(
      rawVidUri
    )}&ratio=1080p&line=0`;
  } else if (rawPlayList.length > 0) {
    const cleaned = rawPlayList[0].replace('/playwm/', '/play/');
    playUrl = sanitizeDownloaderHttpsUrl(cleaned);
    hdPlayUrl = playUrl;
  }

  if (!playUrl && !hdPlayUrl) return null;

  const rawDur =
    typeof item.video?.duration === 'number'
      ? item.video.duration
      : typeof item.duration === 'number'
      ? item.duration
      : 0;
  const durationSec = rawDur > 1000 ? Math.round(rawDur / 1000) : Math.round(rawDur);

  const coverRaw =
    item.video?.cover?.url_list?.[0] || item.video?.origin_cover?.url_list?.[0] || '';
  const avatarRaw = item.author?.avatar_thumb?.url_list?.[0] || '';
  const musicRaw = item.music?.play_url?.url_list?.[0] || '';

  return {
    id: String(item.aweme_id || fallbackId || Date.now()),
    title: (item.desc || 'Douyin Video').slice(0, 220),
    author: (item.author?.nickname || item.author?.unique_id || 'Douyin Creator').slice(0, 80),
    authorAvatar: sanitizeDownloaderHttpsUrl(avatarRaw),
    cover: sanitizeDownloaderHttpsUrl(coverRaw),
    duration: Math.max(0, durationSec),
    playUrl,
    hdPlayUrl,
    musicUrl: sanitizeDownloaderHttpsUrl(musicRaw),
    sizeBytes: 0,
    sourceUrl,
  };
}

async function resolveViaTikWm(parsedSource: URL): Promise<ResolvedDownloaderItem> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const formBody = new URLSearchParams({
      url: parsedSource.toString(),
      hd: '1',
    });
    const upstream = await fetch('https://www.tikwm.com/api/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json',
        'User-Agent': DESKTOP_UA,
      },
      body: formBody.toString(),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      throw new Error(`មិនអាចភ្ជាប់ម៉ាស៊ីនទាញយកបានទេ (HTTP ${upstream.status})។`);
    }

    const payload = (await upstream.json()) as {
      code?: number;
      msg?: string;
      data?: {
        id?: string;
        title?: string;
        cover?: string;
        origin_cover?: string;
        duration?: number;
        play?: string;
        hdplay?: string;
        size?: number;
        hd_size?: number;
        music?: string;
        author?: { nickname?: string; unique_id?: string; avatar?: string };
      };
    };

    if (payload.code !== 0 || !payload.data) {
      throw new Error(payload.msg || 'មិនអាចស្វែងរកវីដេអូគ្មាន Logo ពីតំណនេះបានទេ។');
    }

    const d = payload.data;
    const playUrl = sanitizeDownloaderHttpsUrl(d.play);
    const hdPlayUrl = sanitizeDownloaderHttpsUrl(d.hdplay) || playUrl;
    if (!playUrl && !hdPlayUrl) {
      throw new Error('រកមិនឃើញឯកសារវីដេអូសម្រាប់ទាញយកទេ។');
    }

    return {
      id: String(d.id || Date.now()),
      title: (d.title || 'TikTok Video').slice(0, 220),
      author: (d.author?.nickname || d.author?.unique_id || 'Creator').slice(0, 80),
      authorAvatar: sanitizeDownloaderHttpsUrl(d.author?.avatar),
      cover: sanitizeDownloaderHttpsUrl(d.cover) || sanitizeDownloaderHttpsUrl(d.origin_cover),
      duration: typeof d.duration === 'number' && d.duration >= 0 ? d.duration : 0,
      playUrl,
      hdPlayUrl,
      musicUrl: sanitizeDownloaderHttpsUrl(d.music),
      sizeBytes:
        typeof d.hd_size === 'number' && d.hd_size > 0
          ? d.hd_size
          : typeof d.size === 'number' && d.size > 0
          ? d.size
          : 0,
      sourceUrl: parsedSource.toString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveDouyinOrTikTokUrl(rawUrl: string): Promise<ResolvedDownloaderItem> {
  let parsedSource: URL;
  try {
    parsedSource = new URL(rawUrl.trim());
  } catch {
    throw new Error('ទម្រង់តំណ URL មិនត្រឹមត្រូវទេ។');
  }

  if (
    parsedSource.protocol !== 'https:' ||
    !ALLOWED_DOWNLOADER_SOURCE_HOSTS.has(parsedSource.hostname.toLowerCase())
  ) {
    throw new Error('គាំទ្រតែតំណ Douyin និង TikTok ផ្លូវការប៉ុណ្ណោះ។');
  }

  if (isDouyinSourceHost(parsedSource.hostname)) {
    try {
      return await resolveDouyinDirect(parsedSource);
    } catch (directErr) {
      try {
        return await resolveViaTikWm(parsedSource);
      } catch {
        throw directErr;
      }
    }
  }

  return await resolveViaTikWm(parsedSource);
}
