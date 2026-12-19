import type {
  VideoDownloaderAccessMode,
  VideoDownloaderConfig,
} from '../types/models';

export const DEFAULT_VIDEO_DOWNLOADER_URL =
  'https://aistudio.google.com/apps/305cd7fa-1456-44b6-a798-536be44d8c7e?fullscreenApplet=true&showAssistant=true&showPreview=true';

export const DEFAULT_VIDEO_DOWNLOADER_CONFIG: VideoDownloaderConfig = {
  enabled: true,
  isHidden: false,
  title: 'NTB Downloader',
  subtitle: 'ឧបករណ៍ទាញយកវីដេអូសុវត្ថិភាព · Protected Tool',
  buttonLabel: 'Downloader',
  accessMode: 'public',
  pinHash: '',
  hideUrlBar: true,
  stripAssistantParams: true,
  blockContextMenu: true,
  blurOnInactive: true,
  showInHeader: true,
  showInSidebar: true,
  privacyNotice:
    'តំណប្រភព និងទិន្នន័យឯកជនភាពត្រូវបានការពារ និងលាក់បាំងដោយប្រព័ន្ធ Privacy Shield។',
  dailyUserLimitEnabled: false,
  dailyMaxUsers: 100,
  vipBypassDailyLimit: true,
};

const VALID_ACCESS_MODES = new Set<VideoDownloaderAccessMode>([
  'public',
  'vip_only',
  'pin_lock',
  'admin_only',
]);

const PIN_SALT_PREFIX = 'ntb_vd_shield_v1:';

export function normalizeVideoDownloaderConfig(
  raw?: Partial<VideoDownloaderConfig> | null
): VideoDownloaderConfig {
  const base = raw || {};
  const accessMode: VideoDownloaderAccessMode =
    base.accessMode && VALID_ACCESS_MODES.has(base.accessMode)
      ? base.accessMode
      : 'public';

  return {
    enabled: base.enabled !== false,
    isHidden: Boolean(base.isHidden),
    title:
      typeof base.title === 'string' && base.title.trim()
        ? base.title.trim().slice(0, 80)
        : DEFAULT_VIDEO_DOWNLOADER_CONFIG.title,
    subtitle:
      typeof base.subtitle === 'string' && base.subtitle.trim()
        ? base.subtitle.trim().slice(0, 160)
        : DEFAULT_VIDEO_DOWNLOADER_CONFIG.subtitle,
    buttonLabel:
      typeof base.buttonLabel === 'string' && base.buttonLabel.trim()
        ? base.buttonLabel.trim().slice(0, 40)
        : DEFAULT_VIDEO_DOWNLOADER_CONFIG.buttonLabel,
    accessMode,
    pinHash:
      typeof base.pinHash === 'string' && /^[a-f0-9]{64}$/i.test(base.pinHash.trim())
        ? base.pinHash.trim().toLowerCase()
        : '',
    hideUrlBar: base.hideUrlBar !== false,
    stripAssistantParams: base.stripAssistantParams !== false,
    blockContextMenu: base.blockContextMenu !== false,
    blurOnInactive: base.blurOnInactive !== false,
    showInHeader: base.showInHeader !== false,
    showInSidebar: base.showInSidebar !== false,
    privacyNotice:
      typeof base.privacyNotice === 'string' && base.privacyNotice.trim()
        ? base.privacyNotice.trim().slice(0, 300)
        : DEFAULT_VIDEO_DOWNLOADER_CONFIG.privacyNotice,
    dailyUserLimitEnabled: Boolean(base.dailyUserLimitEnabled),
    dailyMaxUsers:
      typeof base.dailyMaxUsers === 'number' && Number.isFinite(base.dailyMaxUsers)
        ? Math.min(100000, Math.max(1, Math.round(base.dailyMaxUsers)))
        : 100,
    vipBypassDailyLimit: base.vipBypassDailyLimit !== false,
  };
}

/**
 * Strictly validates downloader target URLs to allow only HTTPS external links
 * (blocks javascript:, data:, file:, ftp:, and unsafe plaintext schemes).
 */
export function sanitizeDownloaderTargetUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 1000) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Builds the protected launch URL, optionally stripping AI Studio editor query params
 * (`showAssistant`, `showPreview`) so visitors only see the clean fullscreen app.
 */
export function buildProtectedLaunchUrl(
  rawUrl: string,
  stripAssistantParams: boolean
): string {
  const safe = sanitizeDownloaderTargetUrl(rawUrl);
  if (!safe) return '';
  if (!stripAssistantParams) return safe;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host === 'aistudio.google.com' || host.endsWith('.aistudio.google.com')) {
      parsed.searchParams.delete('showAssistant');
      parsed.searchParams.delete('showPreview');
      parsed.searchParams.set('fullscreenApplet', 'true');
    }
    return parsed.toString();
  } catch {
    return safe;
  }
}

/**
 * Detects AI Studio editor/applet URLs whose response headers normally block
 * cross-origin iframe embedding in desktop and mobile browsers.
 */
export function isAiStudioEditorUrl(rawUrl: string): boolean {
  const safe = sanitizeDownloaderTargetUrl(rawUrl);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    return host === 'aistudio.google.com' || host.endsWith('.aistudio.google.com');
  } catch {
    return false;
  }
}

/**
 * Masks the middle/tail of a URL for private Admin display previews.
 */
export function maskUrlForPreview(rawUrl: string): string {
  const safe = sanitizeDownloaderTargetUrl(rawUrl);
  if (!safe) return '••••••••••••';
  try {
    const parsed = new URL(safe);
    const seg = parsed.pathname.split('/').filter(Boolean);
    if (seg.length === 0) return `${parsed.protocol}//${parsed.hostname}/••••`;
    const first = seg[0].slice(0, 6);
    return `${parsed.protocol}//${parsed.hostname}/${first}••••••`;
  } catch {
    return 'https://••••••••••';
  }
}

/**
 * Computes a salted SHA-256 hex digest for the optional Downloader PIN lock
 * so raw passcodes are never saved in Firestore.
 */
export async function hashDownloaderPin(pin: string): Promise<string> {
  const clean = (pin || '').trim();
  if (!clean) return '';
  const data = new TextEncoder().encode(`${PIN_SALT_PREFIX}${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyDownloaderPin(
  pin: string,
  expectedHash: string
): Promise<boolean> {
  const target = (expectedHash || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(target)) return false;
  const candidate = await hashDownloaderPin(pin);
  if (candidate.length !== target.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) {
    diff |= candidate.charCodeAt(i) ^ target.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Launches a validated HTTPS URL in a new tab without using window.open and
 * without exposing the raw URL on hover or in the page DOM / Referer header.
 */
export function launchProtectedExternalTab(rawUrl: string): boolean {
  const safe = sanitizeDownloaderTargetUrl(rawUrl);
  if (!safe || typeof document === 'undefined') return false;
  const anchor = document.createElement('a');
  anchor.href = safe;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer nofollow';
  anchor.referrerPolicy = 'no-referrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return true;
}
