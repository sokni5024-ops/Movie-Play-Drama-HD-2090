import type { ContentProtectionConfig, SecurityAlertEventType, VideoProvider } from '../types/models';

export interface WatchPassToken {
  movieId: string;
  episodeId: string;
  source: 'pre_link' | 'vip' | 'coin_unlocked' | 'free_direct';
  issuedAt: number;
  expiresAt: number;
  signature: string;
}

export interface ProtectionViolationEvent {
  eventType: Extract<SecurityAlertEventType, 'piracy_download_tool' | 'screen_capture' | 'ad_bypass'>;
  reason: string;
  detail?: string;
}

export interface ProtectedEmbedInfo {
  mode: 'iframe_drive' | 'iframe_embed' | 'native_video' | 'guarded_external';
  src: string;
  isGoogleDrive: boolean;
  driveFileId?: string;
}

// Per-session ephemeral secret (kept strictly in closure memory, never persisted to localStorage)
const SESSION_SECRET = (() => {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `mpd_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
})();

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function issueWatchPassToken(params: {
  movieId: string;
  episodeId?: string;
  source: WatchPassToken['source'];
  ttlMs?: number;
}): WatchPassToken {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + (params.ttlMs ?? 30 * 60 * 1000);
  const episodeId = params.episodeId || '';
  const payload = `${params.movieId}|${episodeId}|${params.source}|${issuedAt}|${expiresAt}|${SESSION_SECRET}`;
  return {
    movieId: params.movieId,
    episodeId,
    source: params.source,
    issuedAt,
    expiresAt,
    signature: fnv1aHex(payload),
  };
}

export function verifyWatchPassToken(
  token: WatchPassToken | null | undefined,
  expectedMovieId: string,
  expectedEpisodeId?: string
): boolean {
  if (!token || typeof token !== 'object') return false;
  if (token.movieId !== expectedMovieId) return false;
  if ((token.episodeId || '') !== (expectedEpisodeId || '')) return false;
  const now = Date.now();
  if (now > token.expiresAt || token.issuedAt > now + 15000) return false;
  const payload = `${token.movieId}|${token.episodeId || ''}|${token.source}|${token.issuedAt}|${token.expiresAt}|${SESSION_SECRET}`;
  return token.signature === fnv1aHex(payload);
}

export function buildProtectedEmbedInfo(
  rawUrl: string,
  provider: VideoProvider,
  options?: { autoPlay?: boolean }
): ProtectedEmbedInfo {
  const autoPlay = options?.autoPlay !== false;
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { mode: 'guarded_external', src: '', isGoogleDrive: false };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { mode: 'guarded_external', src: '', isGoogleDrive: false };
    }

    const host = parsed.hostname.toLowerCase();

    // Google Drive file link → supports both direct HTML5 Auto-Play stream (via driveFileId) & /preview fallback
    if (
      host.includes('drive.google.com') ||
      host.includes('docs.google.com') ||
      host === 'drive.usercontent.google.com' ||
      provider === 'google_drive'
    ) {
      const dMatch = parsed.pathname.match(/\/(?:file\/d|d)\/([a-zA-Z0-9_-]{10,120})/);
      const idParam = parsed.searchParams.get('id');
      const fileId = dMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]{10,120}$/.test(idParam) ? idParam : '');
      if (fileId) {
        return {
          mode: 'iframe_drive',
          src: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
          isGoogleDrive: true,
          driveFileId: fileId,
        };
      }
    }

    // YouTube → privacy-enhanced embed with Auto-Play support
    if (host === 'youtu.be' || host.endsWith('.youtube.com') || host === 'youtube.com') {
      let ytId = '';
      if (host === 'youtu.be') {
        ytId = parsed.pathname.replace(/^\//, '').split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        ytId = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        ytId = parsed.pathname.split('/')[2] || '';
      } else {
        ytId = parsed.searchParams.get('v') || '';
      }
      if (/^[a-zA-Z0-9_-]{11}$/.test(ytId)) {
        const autoParams = autoPlay ? '&autoplay=1&playsinline=1' : '&playsinline=1';
        return {
          mode: 'iframe_embed',
          src: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1${autoParams}`,
          isGoogleDrive: false,
        };
      }
    }

    // Vimeo embed with Auto-Play support
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      const vmMatch = parsed.pathname.match(/\/(\d{5,15})/);
      if (vmMatch?.[1]) {
        const autoParams = autoPlay ? '&autoplay=1&playsinline=1' : '&playsinline=1';
        return {
          mode: 'iframe_embed',
          src: `https://player.vimeo.com/video/${vmMatch[1]}?dnt=1${autoParams}`,
          isGoogleDrive: false,
        };
      }
    }

    // Direct HTML5 stream (MP4 / WebM / OGG / M4V)
    if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(parsed.pathname)) {
      return {
        mode: 'native_video',
        src: parsed.toString(),
        isGoogleDrive: false,
      };
    }

    // TeraBox & other external cloud pages often block framing with X-Frame-Options
    return {
      mode: 'guarded_external',
      src: parsed.toString(),
      isGoogleDrive: false,
    };
  } catch {
    return { mode: 'guarded_external', src: '', isGoogleDrive: false };
  }
}

export function detectDownloadToolsAndExtensions(): { detected: boolean; toolName: string } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { detected: false, toolName: '' };
  }

  const ua = (navigator.userAgent || '').toLowerCase();
  const scraperSignals: Array<[RegExp, string]> = [
    [/yt-dlp|youtube-dl/i, 'yt-dlp / youtube-dl'],
    [/internet download manager|\bidm\b/i, 'Internet Download Manager (IDM)'],
    [/free download manager|\bfdm\b/i, 'Free Download Manager (FDM)'],
    [/\baria2\b|\bwget\b|\bcurl\b|\bhttrack\b/i, 'CLI Downloader (aria2/wget/curl)'],
    [/jdownloader|flashget|eagleget|neatdownloadmanager/i, 'External Download Accelerator'],
  ];

  for (const [pattern, name] of scraperSignals) {
    if (pattern.test(ua)) {
      return { detected: true, toolName: name };
    }
  }

  // Scan known browser video downloader extension DOM markers (IDM, Video DownloadHelper, CocoCut, SaveFrom, XDM)
  const extensionSelectors: Array<[string, string]> = [
    ['[id*="idm-download"], [class*="idm_download"], #IDM_Download_Panel', 'IDM Browser Extension'],
    ['[id*="vdh-"], [class*="vdh-"], [data-vdh]', 'Video DownloadHelper Extension'],
    ['[id*="cococut"], [class*="cococut"]', 'CocoCut Video Downloader'],
    ['[id*="savefrom"], [class*="sf-helper"]', 'SaveFrom Helper Extension'],
    ['[id*="fdm-"], [class*="fdm-download"]', 'FDM Browser Extension'],
    ['[id*="xdm-"], [class*="xdm-download"]', 'XDM Download Extension'],
  ];

  for (const [selector, name] of extensionSelectors) {
    try {
      if (document.querySelector(selector)) {
        return { detected: true, toolName: name };
      }
    } catch {
      // Ignore selector error
    }
  }

  // Check injected window globals used by downloader extensions
  const win = window as unknown as Record<string, unknown>;
  if (win.__IDM_EXTENSION__ || win.__VDH__ || win.__COCOCUT__ || win.saveFromHelper) {
    return { detected: true, toolName: 'Video Downloader Browser Extension' };
  }

  return { detected: false, toolName: '' };
}

export function createTamperSafeClock() {
  const startPerf = typeof performance !== 'undefined' ? performance.now() : 0;
  const startWall = Date.now();
  let lastPerf = startPerf;
  let lastWall = startWall;

  return {
    checkTick(): { tampered: boolean; reason: string } {
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now() - startWall;
      const nowWall = Date.now();
      const dPerf = nowPerf - lastPerf;
      const dWall = nowWall - lastWall;
      lastPerf = nowPerf;
      lastWall = nowWall;

      // Negative clock jump or massive speedup (>4x wall-clock vs monotonic perf clock)
      if (dWall < -4000) {
        return { tampered: true, reason: 'រកឃើញការកែម៉ោងប្រព័ន្ធ (System Clock Rollback Bypass)' };
      }
      if (dPerf > 300 && dWall > 4000 && dWall / Math.max(1, dPerf) > 4.5) {
        return { tampered: true, reason: 'រកឃើញកម្មវិធីបង្កើនល្បឿន Timer (Timer Speed-Hack Bypass)' };
      }
      return { tampered: false, reason: '' };
    },
    elapsedMs(): number {
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now() - startWall;
      return Math.max(0, nowPerf - startPerf);
    },
  };
}

export function installGlobalProtectionGuards(
  config: ContentProtectionConfig,
  options: {
    skipForAdmin?: boolean;
    onViolation: (ev: ProtectionViolationEvent) => void;
    onPrivacyCurtain?: (active: boolean) => void;
  }
): () => void {
  if (!config.enabled || options.skipForAdmin || typeof window === 'undefined') {
    return () => {};
  }

  let lastEmitAt = 0;
  const emit = (ev: ProtectionViolationEvent) => {
    const now = Date.now();
    if (now - lastEmitAt < 1800) return;
    lastEmitAt = now;
    options.onViolation(ev);
  };

  // 1. Keyboard interception: PrintScreen, Mac screenshots, Win+Shift+S, DevTools, Save, View-Source, Print
  const handleKeyDown = (e: KeyboardEvent) => {
    const key = (e.key || '').toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (config.blockScreenCapture) {
      const isPrintScreen = key === 'printscreen' || e.code === 'PrintScreen';
      const isMacShot = e.metaKey && e.shiftKey && (key === '3' || key === '4' || key === '5' || key === '6');
      const isWinSnip = e.metaKey && e.shiftKey && key === 's';
      const isPrint = ctrlOrMeta && key === 'p';

      if (isPrintScreen || isMacShot || isWinSnip || isPrint) {
        e.preventDefault();
        e.stopPropagation();
        options.onPrivacyCurtain?.(true);
        // Clear clipboard best-effort on PrintScreen
        try {
          if (isPrintScreen && navigator.clipboard && navigator.clipboard.writeText) {
            void navigator.clipboard.writeText('Protected content — Screen capture disabled.');
          }
        } catch {
          // ignore
        }
        emit({
          eventType: 'screen_capture',
          reason: isPrint
            ? 'ព្យាយាមបោះពុម្ព/រក្សាទុកទំព័រ (Ctrl+P Screen/Print Capture)'
            : 'ព្យាយាមថតអេក្រង់ (Screenshot / Screen Capture Hotkey)',
        });
        return;
      }
    }

    if (config.blockDownloadTools) {
      const isDevTools =
        key === 'f12' ||
        (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k'));
      const isSaveOrSource = ctrlOrMeta && (key === 's' || key === 'u');

      if (isDevTools || isSaveOrSource) {
        e.preventDefault();
        e.stopPropagation();
        emit({
          eventType: 'piracy_download_tool',
          reason: isDevTools
            ? 'ព្យាយាមបើក DevTools ដើម្បីទាញយកតំណវីដេអូ (F12 / Inspect Blocked)'
            : 'ព្យាយាមរក្សាទុកទំព័រ ឬមើលកូដប្រភព (Ctrl+S / Ctrl+U Blocked)',
        });
      }
    }
  };

  // 2. Context menu protection on media/video areas
  const handleContextMenu = (e: MouseEvent) => {
    if (!config.blockDownloadTools) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Allow right-click on standard text inputs / textareas
    if (target.closest('input, textarea, [contenteditable="true"]')) return;
    if (target.closest('video, iframe, [data-protected-media="true"], img')) {
      e.preventDefault();
      emit({
        eventType: 'piracy_download_tool',
        reason: 'ព្យាយាមចុច Right-Click ដើម្បីទាញយកវីដេអូ ឬរូបភាព (Context Menu Blocked)',
      });
    }
  };

  // 3. Intercept browser Screen Recording API (getDisplayMedia)
  let originalGetDisplayMedia: MediaDevices['getDisplayMedia'] | null = null;
  if (
    config.blockScreenCapture &&
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function'
  ) {
    originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    try {
      navigator.mediaDevices.getDisplayMedia = async () => {
        options.onPrivacyCurtain?.(true);
        emit({
          eventType: 'screen_capture',
          reason: 'រកឃើញការព្យាយាមថតវីដេអូអេក្រង់តាម Browser (Screen Recording API Blocked)',
        });
        throw new DOMException('Screen recording is blocked for protected video content.', 'NotAllowedError');
      };
    } catch {
      originalGetDisplayMedia = null;
    }
  }

  // 4. Periodic downloader extension scan (lightweight, every 8 seconds)
  let extScanTimer: number | null = null;
  if (config.blockDownloadTools) {
    const runScan = () => {
      const check = detectDownloadToolsAndExtensions();
      if (check.detected) {
        emit({
          eventType: 'piracy_download_tool',
          reason: `រកឃើញកម្មវិធីទាញយកវីដេអូ៖ ${check.toolName}`,
        });
      }
    };
    runScan();
    extScanTimer = window.setInterval(runScan, 12000);
  }

  // 5. DevTools docked viewport delta check (desktop only, gentle threshold > 210px)
  let devToolsTimer: number | null = null;
  if (config.blockDownloadTools) {
    devToolsTimer = window.setInterval(() => {
      if (window.innerWidth < 640) return; // skip mobile keyboards
      const widthGap = Math.abs((window.outerWidth || 0) - window.innerWidth);
      const heightGap = Math.abs((window.outerHeight || 0) - window.innerHeight);
      if ((window.outerWidth > 0 && widthGap > 240) || (window.outerHeight > 0 && heightGap > 240)) {
        emit({
          eventType: 'piracy_download_tool',
          reason: 'រកឃើញការបើក Browser DevTools ដើម្បីត្រួតពិនិត្យតំណវីដេអូ (DevTools Detected)',
        });
      }
    }, 6000);
  }

  window.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('contextmenu', handleContextMenu, true);

  return () => {
    window.removeEventListener('keydown', handleKeyDown, true);
    window.removeEventListener('contextmenu', handleContextMenu, true);
    if (extScanTimer) window.clearInterval(extScanTimer);
    if (devToolsTimer) window.clearInterval(devToolsTimer);
    if (originalGetDisplayMedia && navigator.mediaDevices) {
      try {
        navigator.mediaDevices.getDisplayMedia = originalGetDisplayMedia;
      } catch {
        // ignore
      }
    }
  };
}
