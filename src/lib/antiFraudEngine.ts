import type { AntiFraudConfig, FraudGuardRecord, UserWallet } from '../types/models';
import { DEFAULT_ANTI_FRAUD_CONFIG } from './seedData';

export interface ClientFraudProfile {
  deviceType: 'Mobile Phone' | 'Tablet' | 'Computer / Laptop';
  osName: string;
  browserName: string;
  userAgent: string;
  screenInfo: string;
  timezone: string;
  ipAddress: string;
  country: string;
  isp: string;
  asn: string;
  fingerprintHash: string;
  isVpn: boolean;
  isVps: boolean;
  isHeadless: boolean;
  timezoneMismatch: boolean;
  gpuRenderer: string;
}

export interface FraudEvaluationResult {
  isFraud: boolean;
  riskScore: number;
  isVpn: boolean;
  isVps: boolean;
  isHeadless: boolean;
  isSameDeviceOrFp: boolean;
  isSameIp: boolean;
  reasons: string[];
  warningMessage: string;
}

const IP_CACHE_KEY = 'mpdhd_antifraud_ip_cache_v1';
const IP_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes per session

const VPS_DATACENTER_KEYWORDS = [
  'digitalocean',
  'amazon',
  'aws',
  'ec2',
  'google cloud',
  'gcp',
  'microsoft azure',
  'azure',
  'vultr',
  'linode',
  'akamai connected cloud',
  'hetzner',
  'ovh',
  'contabo',
  'oracle cloud',
  'alibaba cloud',
  'tencent cloud',
  'scaleway',
  'kamatera',
  'choopa',
  'datacamp',
  'm247',
  'leaseweb',
  'hostinger',
  'bluehost',
  'godaddy',
  'namecheap',
  'datacenter',
  'data center',
  'hosting',
  'vps',
  'virtual private server',
  'dedicated server',
  'colocation',
  'serverius',
  'psychz',
  'quadranet',
  'rackspace',
  'ibm cloud',
  'softlayer',
];

const VPN_PROXY_KEYWORDS = [
  'vpn',
  'proxy',
  'nordvpn',
  'expressvpn',
  'surfshark',
  'protonvpn',
  'proton ag',
  'mullvad',
  'cyberghost',
  'private internet access',
  'pia ',
  'windscribe',
  'tunnelbear',
  'ipvanish',
  'vyprvpn',
  'hidemyass',
  'hotspot shield',
  'cloudflare warp',
  '1.1.1.1',
  'tor exit',
  'tor node',
  'anonymizer',
  'purevpn',
  'ivpn',
  'zenmate',
  'urban vpn',
  'psiphon',
  'opera vpn',
  'hola',
  'packetstream',
  'brightdata',
  'luminati',
  'oxylabs',
  'smartproxy',
  'iproyal',
];

const VM_GPU_RENDERER_KEYWORDS = [
  'swiftshader',
  'llvmpipe',
  'mesa offscreen',
  'software rasterizer',
  'vmware',
  'virtualbox',
  'vbox',
  'qemu',
  'parallels',
  'microsoft basic render',
  'hyper-v',
  'citrix',
  'remote desktop',
  'chromium headless',
];

function detectDeviceAndOs(ua: string): {
  deviceType: 'Mobile Phone' | 'Tablet' | 'Computer / Laptop';
  osName: string;
} {
  const lower = ua.toLowerCase();
  const isTablet =
    /ipad|tablet|playbook|silk/i.test(ua) ||
    (/android/i.test(ua) && !/mobile/i.test(ua)) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isMobile =
    !isTablet &&
    /iphone|ipod|android.*mobile|windows phone|blackberry|bb10|opera mini|iemobile|mobile/i.test(ua);

  const deviceType: 'Mobile Phone' | 'Tablet' | 'Computer / Laptop' = isTablet
    ? 'Tablet'
    : isMobile
      ? 'Mobile Phone'
      : 'Computer / Laptop';

  let osName = 'Unknown OS';
  if (/iphone|ipad|ipod/i.test(ua)) {
    const match = ua.match(/OS (\d+[_\d]*)/i);
    osName = match ? `iOS ${match[1].replace(/_/g, '.')}` : 'iOS';
  } else if (/android/i.test(ua)) {
    const match = ua.match(/Android\s([\d.]+)/i);
    osName = match ? `Android ${match[1]}` : 'Android';
  } else if (/windows nt 10\.0/i.test(lower)) {
    osName = 'Windows 10/11';
  } else if (/windows nt/i.test(lower)) {
    osName = 'Windows';
  } else if (/mac os x/i.test(lower)) {
    const match = ua.match(/Mac OS X\s([\d_]+)/i);
    osName = match ? `macOS ${match[1].replace(/_/g, '.')}` : 'macOS';
  } else if (/cros/i.test(lower)) {
    osName = 'ChromeOS';
  } else if (/linux/i.test(lower)) {
    osName = 'Linux';
  }

  return { deviceType, osName };
}

function detectBrowser(ua: string): string {
  const lower = ua.toLowerCase();
  if (/telegram/i.test(ua)) return 'Telegram In-App';
  if (/fban|fbav/i.test(ua)) return 'Facebook In-App';
  if (/instagram/i.test(ua)) return 'Instagram In-App';
  if (/tiktok/i.test(ua)) return 'TikTok In-App';
  if (/edg\//i.test(ua)) return 'Microsoft Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/samsungbrowser/i.test(lower)) return 'Samsung Internet';
  if (/ucbrowser/i.test(lower)) return 'UC Browser';
  if (/firefox|fxios/i.test(ua)) return 'Mozilla Firefox';
  if (
    typeof (navigator as unknown as { brave?: unknown }).brave !== 'undefined' ||
    /brave/i.test(lower)
  ) {
    return 'Brave Browser';
  }
  if (/crios|chrome/i.test(ua) && !/edg\//i.test(ua)) return 'Google Chrome';
  if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) return 'Apple Safari';
  return 'Other Browser';
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 240, 48);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('MPDHD-AF-2026-KH', 8, 8);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.beginPath();
    ctx.arc(196, 24, 14, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL().slice(-64);
  } catch {
    return 'canvas-err';
  }
}

function getWebGlRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const vendor = String(gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL) || '');
      const renderer = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
      return `${vendor} | ${renderer}`.trim().slice(0, 140);
    }
    return String(gl.getParameter(gl.RENDERER) || 'webgl');
  } catch {
    return 'webgl-err';
  }
}

function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashFingerprint(raw: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(raw);
      const buf = await crypto.subtle.digest('SHA-256', data);
      const bytes = Array.from(new Uint8Array(buf));
      return bytes.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    }
  } catch {
    // Fallback below
  }
  return fnv1a64Hex(raw);
}

interface IpIntelResult {
  ip: string;
  country: string;
  isp: string;
  asn: string;
  ipTimezone: string;
  apiFlagVpn: boolean;
  apiFlagVps: boolean;
}

async function fetchIpIntelligence(): Promise<IpIntelResult> {
  try {
    const cachedRaw = sessionStorage.getItem(IP_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { savedAt: number; data: IpIntelResult };
      if (parsed && parsed.data && Date.now() - parsed.savedAt < IP_CACHE_TTL_MS) {
        return parsed.data;
      }
    }
  } catch {
    // Ignore sessionStorage errors
  }

  const fallback: IpIntelResult = {
    ip: 'unknown',
    country: 'Unknown',
    isp: 'Unknown',
    asn: '',
    ipTimezone: '',
    apiFlagVpn: false,
    apiFlagVps: false,
  };

  // Source 1: ipwho.is (HTTPS, free, CORS-friendly, includes connection.isp/org + security/type)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://ipwho.is/', { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const d = (await res.json()) as {
        success?: boolean;
        ip?: string;
        country?: string;
        connection?: { isp?: string; org?: string; asn?: number; domain?: string };
        timezone?: { id?: string };
        security?: { vpn?: boolean; proxy?: boolean; tor?: boolean; hosting?: boolean };
      };
      if (d && d.ip) {
        const ispStr = [d.connection?.isp, d.connection?.org].filter(Boolean).join(' / ') || 'Unknown';
        const result: IpIntelResult = {
          ip: String(d.ip).trim().slice(0, 60),
          country: String(d.country || 'Unknown').slice(0, 60),
          isp: ispStr.slice(0, 140),
          asn: d.connection?.asn ? `AS${d.connection.asn}` : '',
          ipTimezone: String(d.timezone?.id || ''),
          apiFlagVpn: Boolean(d.security?.vpn || d.security?.proxy || d.security?.tor),
          apiFlagVps: Boolean(d.security?.hosting),
        };
        try {
          sessionStorage.setItem(IP_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: result }));
        } catch {
          // ignore
        }
        return result;
      }
    }
  } catch {
    // Try Source 2
  }

  // Source 2: ipapi.co
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3200);
    const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const d = (await res.json()) as {
        ip?: string;
        country_name?: string;
        org?: string;
        asn?: string;
        timezone?: string;
      };
      if (d && d.ip) {
        const result: IpIntelResult = {
          ip: String(d.ip).trim().slice(0, 60),
          country: String(d.country_name || 'Unknown').slice(0, 60),
          isp: String(d.org || 'Unknown').slice(0, 140),
          asn: String(d.asn || ''),
          ipTimezone: String(d.timezone || ''),
          apiFlagVpn: false,
          apiFlagVps: false,
        };
        try {
          sessionStorage.setItem(IP_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: result }));
        } catch {
          // ignore
        }
        return result;
      }
    }
  } catch {
    // Try Source 3
  }

  // Source 3: ipify.org
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    const res = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const d = (await res.json()) as { ip?: string };
      if (d && d.ip) {
        const result: IpIntelResult = {
          ...fallback,
          ip: String(d.ip).trim().slice(0, 60),
        };
        try {
          sessionStorage.setItem(IP_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: result }));
        } catch {
          // ignore
        }
        return result;
      }
    }
  } catch {
    // Offline or blocked
  }

  return fallback;
}

export function sanitizeGuardKey(prefix: 'fp' | 'ip', raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  return `${prefix}_${cleaned || 'unknown'}`;
}

export async function collectClientFraudProfile(): Promise<ClientFraudProfile> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const { deviceType, osName } = detectDeviceAndOs(ua);
  const browserName = detectBrowser(ua);
  const screenInfo =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio || 1}x(${window.screen.colorDepth || 24}b)`
      : 'unknown';
  const timezone =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'
      : 'unknown';
  const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const deviceMem =
    typeof navigator !== 'undefined'
      ? Number((navigator as unknown as { deviceMemory?: number }).deviceMemory || 0)
      : 0;
  const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const lang = typeof navigator !== 'undefined' ? navigator.language || '' : '';

  const gpuRenderer = getWebGlRenderer();
  const canvasSig = getCanvasSignature();

  // Hardware + rendering fingerprint (persists across cleared cache / Incognito on the same machine)
  const rawFpString = [
    deviceType,
    osName,
    platform,
    screenInfo,
    timezone,
    String(hwCores),
    String(deviceMem),
    String(maxTouch),
    gpuRenderer,
    canvasSig,
  ].join('||');

  const fingerprintHash = await hashFingerprint(rawFpString);

  // Detect Headless / Automated Browser
  const navAny = (typeof navigator !== 'undefined' ? navigator : {}) as unknown as {
    webdriver?: boolean;
    languages?: string[];
  };
  const winAny = (typeof window !== 'undefined' ? window : {}) as unknown as {
    _phantom?: unknown;
    __nightmare?: unknown;
    callPhantom?: unknown;
  };
  const isHeadless = Boolean(
    navAny.webdriver ||
      /headlesschrome|phantomjs|slimerjs|puppeteer|playwright|selenium/i.test(ua) ||
      winAny._phantom ||
      winAny.__nightmare ||
      winAny.callPhantom ||
      (Array.isArray(navAny.languages) && navAny.languages.length === 0)
  );

  // Fetch IP intelligence
  const ipIntel = await fetchIpIntelligence();
  const orgLower = `${ipIntel.isp} ${ipIntel.asn}`.toLowerCase();
  const gpuLower = gpuRenderer.toLowerCase();

  const matchesVpsKeyword = VPS_DATACENTER_KEYWORDS.some((kw) => orgLower.includes(kw));
  const matchesVmGpu = VM_GPU_RENDERER_KEYWORDS.some((kw) => gpuLower.includes(kw));
  const matchesVpnKeyword = VPN_PROXY_KEYWORDS.some((kw) => orgLower.includes(kw));

  const timezoneMismatch = Boolean(
    ipIntel.ipTimezone &&
      timezone &&
      timezone !== 'unknown' &&
      ipIntel.ipTimezone.toLowerCase() !== timezone.toLowerCase() &&
      // Only consider cross-region mismatch (e.g. Asia/Phnom_Penh vs Europe/Amsterdam or America/New_York)
      ipIntel.ipTimezone.split('/')[0] !== timezone.split('/')[0]
  );

  const isVps = Boolean(ipIntel.apiFlagVps || matchesVpsKeyword || matchesVmGpu);
  const isVpn = Boolean(ipIntel.apiFlagVpn || matchesVpnKeyword || timezoneMismatch);

  return {
    deviceType,
    osName,
    browserName,
    userAgent: ua.slice(0, 380),
    screenInfo,
    timezone,
    ipAddress: ipIntel.ip,
    country: ipIntel.country,
    isp: ipIntel.isp,
    asn: ipIntel.asn,
    fingerprintHash,
    isVpn,
    isVps,
    isHeadless,
    timezoneMismatch,
    gpuRenderer,
  };
}

export function evaluateReferralFraud(params: {
  config?: AntiFraudConfig;
  profile: ClientFraudProfile;
  currentDeviceId: string;
  currentWalletCode: string;
  referrerWallet: UserWallet | null;
  existingFpGuard: FraudGuardRecord | null;
  existingIpGuard: FraudGuardRecord | null;
}): FraudEvaluationResult {
  const cfg: AntiFraudConfig = {
    ...DEFAULT_ANTI_FRAUD_CONFIG,
    ...(params.config || {}),
  };

  if (!cfg.enabled) {
    return {
      isFraud: false,
      riskScore: 0,
      isVpn: params.profile.isVpn,
      isVps: params.profile.isVps,
      isHeadless: params.profile.isHeadless,
      isSameDeviceOrFp: false,
      isSameIp: false,
      reasons: [],
      warningMessage: '',
    };
  }

  const reasons: string[] = [];
  let riskScore = 0;
  let isSameDeviceOrFp = false;
  let isSameIp = false;

  // 1. Referrer wallet is already blocked or frozen by Admin
  if (params.referrerWallet?.isReferralBlocked || params.referrerWallet?.isWalletFrozen) {
    riskScore += 90;
    reasons.push('កាបូបអ្នកណែនាំត្រូវបាន Admin បិទសិទ្ធិ Invite ឬបង្កកកាបូប');
  }

  // 2. Direct self-invite check (same Device ID or same Hardware/Browser Fingerprint as inviter)
  if (
    params.referrerWallet &&
    (params.referrerWallet.deviceId === params.currentDeviceId ||
      (params.referrerWallet.lastFingerprintHash &&
        params.referrerWallet.lastFingerprintHash === params.profile.fingerprintHash))
  ) {
    isSameDeviceOrFp = true;
    if (cfg.blockSameFingerprint) {
      riskScore += 55;
      reasons.push(
        `ប្រើឧបករណ៍ ឬ Browser ដដែល (${params.profile.deviceType} · ${params.profile.osName} · ${params.profile.browserName}) ដើម្បី Invite ខ្លួនឯង`
      );
    }
  }

  // 3. Hardware/Browser Fingerprint already claimed a referral previously (catches Incognito / cleared cache / switching browser on same phone or PC)
  if (
    params.existingFpGuard &&
    params.existingFpGuard.firstWalletCode !== params.currentWalletCode
  ) {
    isSameDeviceOrFp = true;
    if (cfg.blockSameFingerprint) {
      riskScore += 50;
      reasons.push(
        `រកឃើញ Device/Hardware Fingerprint ដដែល (${params.profile.deviceType} · ${params.profile.osName}) ធ្លាប់ប្រើជាមួយកាបូប ${params.existingFpGuard.firstWalletCode}`
      );
    }
  }

  // 4. Same Public IP Address as inviter OR IP guard already registered
  const hasRealIp =
    Boolean(params.profile.ipAddress) &&
    params.profile.ipAddress !== 'unknown' &&
    params.profile.ipAddress !== '127.0.0.1';

  if (hasRealIp) {
    const sameAsInviterIp =
      Boolean(params.referrerWallet?.lastIpAddress) &&
      params.referrerWallet?.lastIpAddress === params.profile.ipAddress;
    const sameAsGuardIp =
      Boolean(params.existingIpGuard) &&
      params.existingIpGuard?.firstWalletCode !== params.currentWalletCode;

    if (sameAsInviterIp || sameAsGuardIp) {
      isSameIp = true;
      if (cfg.blockSameIp) {
        riskScore += 45;
        reasons.push(
          `រកឃើញ IP Address ដដែល (${params.profile.ipAddress}) — សង្ស័យក្លែងបន្លំបើកគណនីច្រើនលើអ៊ីនធឺណិតតែមួយ`
        );
      }
    }
  }

  // 5. VPN / Proxy / Timezone spoof detection
  if (params.profile.isVpn && cfg.blockVpnProxy) {
    riskScore += 45;
    reasons.push(
      params.profile.timezoneMismatch
        ? `រកឃើញការប្រើ VPN / Proxy (IP: ${params.profile.ipAddress} · ${params.profile.country} មិនត្រូវគ្នាជាមួយ Timezone ឧបករណ៍)`
        : `រកឃើញការប្រើប្រាស់ VPN / Proxy (${params.profile.isp || params.profile.ipAddress})`
    );
  }

  // 6. VPS / Cloud Datacenter / Virtual Machine detection
  if (params.profile.isVps && cfg.blockVpsDatacenter) {
    riskScore += 50;
    reasons.push(
      `រកឃើញការប្រើប្រាស់ VPS / Cloud Server ឬ Virtual Machine (${params.profile.isp || params.profile.gpuRenderer})`
    );
  }

  // 7. Headless Browser / Automation Bot detection
  if (params.profile.isHeadless && cfg.blockBotHeadless) {
    riskScore += 60;
    reasons.push('រកឃើញ Browser ស្វ័យប្រវត្តិ (Headless / Bot / Automation Script)');
  }

  const finalScore = Math.min(100, riskScore);
  const isFraud = reasons.length > 0;

  return {
    isFraud,
    riskScore: finalScore,
    isVpn: params.profile.isVpn,
    isVps: params.profile.isVps,
    isHeadless: params.profile.isHeadless,
    isSameDeviceOrFp,
    isSameIp,
    reasons,
    warningMessage: isFraud ? cfg.defaultWarningMessage : '',
  };
}
