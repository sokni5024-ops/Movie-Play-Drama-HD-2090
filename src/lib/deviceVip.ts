import type { LocalVipSession } from '../types/models';

const DEVICE_ID_KEY = 'cinestream_device_id_v1';
const VIP_SESSION_KEY = 'cinestream_vip_session_v1';
const PENDING_REQUEST_KEY = 'cinestream_pending_vip_request_v1';
const LAST_SEEN_ANNOUNCEMENT_KEY = 'cinestream_last_seen_announcement_v1';
const THEME_KEY = 'cinestream_theme_v1';
const WALLET_CODE_KEY = 'cinestream_wallet_code_v1';
const REFERRAL_CLAIMED_KEY = 'cinestream_referral_claimed_v1';
const PENDING_TOPUP_REQUEST_KEY = 'cinestream_pending_topup_request_v1';
const LAST_AD_REWARD_MS_KEY = 'cinestream_last_ad_reward_ms_v1';
const BROWSER_NOTIF_ENABLED_KEY = 'cinestream_browser_notif_enabled_v1';
const INVITE_ORIGIN_REF_KEY = 'cinestream_invite_origin_ref_v1';

function randomAlphanumeric(length: number, alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const fresh = `dev_${randomAlphanumeric(20)}`;
    localStorage.setItem(DEVICE_ID_KEY, fresh);
    return fresh;
  } catch {
    return `dev_${randomAlphanumeric(20)}`;
  }
}

export function generateDocumentId(prefix = 'doc'): string {
  return `${prefix}_${Date.now().toString(36)}_${randomAlphanumeric(10)}`;
}

export function generateVipRecoveryCode(): string {
  const digits = randomAlphanumeric(4, '0123456789');
  const suffix = randomAlphanumeric(2, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  return `VIP-${digits}-${suffix}`;
}

export function generateWalletCode(): string {
  const part1 = randomAlphanumeric(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  const part2 = randomAlphanumeric(4, '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ');
  return `GLD-${part1}-${part2}`;
}

export function getOrCreateWalletCode(): string {
  try {
    const existing = localStorage.getItem(WALLET_CODE_KEY);
    if (existing && /^[A-Z0-9-]{4,40}$/.test(existing)) {
      return existing;
    }
    const fresh = generateWalletCode();
    localStorage.setItem(WALLET_CODE_KEY, fresh);
    return fresh;
  } catch {
    return generateWalletCode();
  }
}

export function saveWalletCode(code: string): void {
  try {
    const cleaned = code.trim().toUpperCase();
    if (/^[A-Z0-9-]{4,40}$/.test(cleaned)) {
      localStorage.setItem(WALLET_CODE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasLocalReferralBeenProcessed(): boolean {
  try {
    return localStorage.getItem(REFERRAL_CLAIMED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLocalReferralProcessed(): void {
  try {
    localStorage.setItem(REFERRAL_CLAIMED_KEY, '1');
  } catch {
    // ignore
  }
}

export function buildVideoUnlockKey(movieId: string, episodeId?: string): string {
  return episodeId ? `ep:${movieId}:${episodeId}` : `movie:${movieId}`;
}

export function getStoredVipSession(): LocalVipSession | null {
  try {
    const raw = localStorage.getItem(VIP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalVipSession;
    if (!parsed || !parsed.vipCode || !parsed.expiresAtMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredVipSession(session: LocalVipSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(VIP_SESSION_KEY);
    } else {
      localStorage.setItem(VIP_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function getPendingVipRequestId(): string | null {
  try {
    return localStorage.getItem(PENDING_REQUEST_KEY);
  } catch {
    return null;
  }
}

export function savePendingVipRequestId(requestId: string | null): void {
  try {
    if (!requestId) {
      localStorage.removeItem(PENDING_REQUEST_KEY);
    } else {
      localStorage.setItem(PENDING_REQUEST_KEY, requestId);
    }
  } catch {
    // ignore
  }
}

export function getPendingTopUpRequestId(): string | null {
  try {
    return localStorage.getItem(PENDING_TOPUP_REQUEST_KEY);
  } catch {
    return null;
  }
}

export function savePendingTopUpRequestId(requestId: string | null): void {
  try {
    if (!requestId) {
      localStorage.removeItem(PENDING_TOPUP_REQUEST_KEY);
    } else {
      localStorage.setItem(PENDING_TOPUP_REQUEST_KEY, requestId);
    }
  } catch {
    // ignore
  }
}

export function getLastAdRewardMs(): number {
  try {
    return Number(localStorage.getItem(LAST_AD_REWARD_MS_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function setLastAdRewardMs(ms: number): void {
  try {
    localStorage.setItem(LAST_AD_REWARD_MS_KEY, String(ms));
  } catch {
    // ignore
  }
}

export function getLastSeenAnnouncementMs(): number {
  try {
    return Number(localStorage.getItem(LAST_SEEN_ANNOUNCEMENT_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function setLastSeenAnnouncementMs(ms: number): void {
  try {
    localStorage.setItem(LAST_SEEN_ANNOUNCEMENT_KEY, String(ms));
  } catch {
    // ignore
  }
}

export function getBrowserNotifEnabled(): boolean {
  try {
    return localStorage.getItem(BROWSER_NOTIF_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBrowserNotifEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(BROWSER_NOTIF_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function recordInviteOriginRef(refCode: string): void {
  try {
    const cleaned = refCode.trim().toUpperCase();
    if (cleaned && /^[A-Z0-9-]{4,40}$/.test(cleaned)) {
      localStorage.setItem(INVITE_ORIGIN_REF_KEY, cleaned);
    }
  } catch {
    // ignore
  }
}

export function getInviteOriginRef(): string | null {
  try {
    return localStorage.getItem(INVITE_ORIGIN_REF_KEY);
  } catch {
    return null;
  }
}

export function extractReferralCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const direct =
      searchParams.get('ref') ||
      searchParams.get('invite') ||
      searchParams.get('r') ||
      '';
    if (direct.trim()) return direct.trim().toUpperCase();

    // Also support hash-based old links like #/?ref=GLD-XXXX or #ref=GLD-XXXX
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = hashParams.get('ref') || hashParams.get('invite') || '';
      if (fromHash.trim()) return fromHash.trim().toUpperCase();
    } else if (hash.toLowerCase().startsWith('#ref=')) {
      const fromDirectHash = hash.slice(5).trim();
      if (fromDirectHash) return fromDirectHash.toUpperCase();
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export function buildChannelInviteLink(walletCode: string, publicChannelUrl?: string): string {
  const fallbackOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const rawBase = (publicChannelUrl || '').trim();
  let base = fallbackOrigin;
  if (rawBase) {
    try {
      const parsed = new URL(rawBase.startsWith('http') ? rawBase : `https://${rawBase}`);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        base = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      base = fallbackOrigin;
    }
  }
  return `${base}/?ref=${encodeURIComponent(walletCode)}`;
}

export function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function persistTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function formatRemainingCountdown(expiresAtMs: number, nowMs: number): string {
  const diff = Math.max(0, expiresAtMs - nowMs);
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  }
  return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
}
