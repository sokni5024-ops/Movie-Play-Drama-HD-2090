import type { AdPlacement, SponsorTier } from '../types/models';

const USED_NAMES_STORAGE_KEY = 'mpd_used_campaign_names_v1';
const MAX_PERSISTED_NAMES = 3000;

export interface CampaignNameGenOptions {
  kind: 'ads' | 'sponsors';
  urls?: string[];
  imageHints?: string[];
  placement?: AdPlacement;
  sponsorTier?: SponsorTier;
  existingNames?: Iterable<string>;
  batchUsed?: Set<string>;
  seedSalt?: string;
}

const GENERIC_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'shorturl.at',
  'cutt.ly',
  'rb.gy',
  'rebrand.ly',
  'linktr.ee',
  'drive.google.com',
  'docs.google.com',
  'terabox.com',
  '1024terabox.com',
  'example.com',
  'example-ad-1.com',
  'example-ad-2.com',
  'localhost',
]);

const GENERIC_FILENAME_TOKENS = new Set([
  'img',
  'image',
  'photo',
  'pic',
  'picture',
  'banner',
  'ad',
  'ads',
  'sponsor',
  'screenshot',
  'screen',
  'untitled',
  'unnamed',
  'file',
  'download',
  'copy',
  'final',
  'new',
  'edit',
  'tmp',
  'temp',
  'web',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'hd',
  '4k',
]);

const CATEGORY_RULES: Array<{
  pattern: RegExp;
  adThemes: string[];
  sponsorThemes: string[];
}> = [
  {
    pattern: /distrokid|spotify|apple\.com\/music|soundcloud|music|song|album|track|audio|beat|remix/i,
    adThemes: ['Music Release Promo', 'New Track Spotlight', 'Hit Single Showcase', 'Audio Drop Feature'],
    sponsorThemes: ['Music Label Partner', 'Sound & Audio Sponsor', 'Featured Artist Partner'],
  },
  {
    pattern: /shopee|lazada|amazon|ebay|aliexpress|store|shop|mall|sale|deal|discount|promo|market|fashion/i,
    adThemes: ['Flash Deal Spotlight', 'Mega Sale Showcase', 'Smart Shopper Promo', 'Hot Offer Banner'],
    sponsorThemes: ['Retail Partner', 'Shopping Brand Sponsor', 'Official Store Partner'],
  },
  {
    pattern: /game|gaming|esport|mlbb|pubg|freefire|steam|epicgames|play|arcade|arena|quest|rpg/i,
    adThemes: ['Gaming Arena Promo', 'Pro Gamer Spotlight', 'Top-Up & Play Feature', 'Esports Highlight'],
    sponsorThemes: ['Gaming Hub Partner', 'Esports Official Sponsor', 'Pro Play Partner'],
  },
  {
    pattern: /telegram|t\.me|whatsapp|wa\.me|facebook|fb\.com|tiktok|youtube|youtu\.be|instagram|discord/i,
    adThemes: ['Social Channel Boost', 'Community Spotlight', 'Trending Creator Promo', 'Live Channel Feature'],
    sponsorThemes: ['Creator Network Partner', 'Media Channel Sponsor', 'Social Community Partner'],
  },
  {
    pattern: /vpn|cloud|host|server|app|tech|ai|software|tool|digital|dev|saas|cyber|mobile/i,
    adThemes: ['Tech & App Spotlight', 'Smart Digital Promo', 'Next-Gen Tool Feature', 'Cloud Boost Banner'],
    sponsorThemes: ['Technology Partner', 'Digital Solutions Sponsor', 'Innovation Partner'],
  },
  {
    pattern: /bank|aba|wing|acleda|pay|wallet|crypto|binance|trade|invest|finance|coin|usd|khqr/i,
    adThemes: ['Smart Finance Promo', 'Fast Pay Spotlight', 'Digital Wallet Feature', 'Trusted Service Banner'],
    sponsorThemes: ['Financial Partner', 'Trusted Pay Sponsor', 'Premier Service Partner'],
  },
  {
    pattern: /movie|drama|cinema|film|series|anime|stream|tv|hd|watch|entertainment/i,
    adThemes: ['Cinema Premiere Promo', 'Drama HD Spotlight', 'Stream Highlight Banner', 'Featured Series Promo'],
    sponsorThemes: ['Cinema Network Partner', 'Entertainment Sponsor', 'HD Stream Partner'],
  },
];

const AD_CREATIVE_PREFIXES = [
  'Prime',
  'Nova',
  'Apex',
  'Pulse',
  'Spark',
  'Elite',
  'Aura',
  'Vibe',
  'Zenith',
  'Orbit',
  'Prism',
  'Crest',
  'Lumina',
  'Summit',
  'Velvet',
  'Kinetic',
  'radiant',
  'Horizon',
  'Stellar',
  'Vivid',
  'Cobalt',
  'Amber',
  'Emerald',
  'Metro',
].map((w) => w.charAt(0).toUpperCase() + w.slice(1));

const AD_PLACEMENT_LABELS: Record<AdPlacement, string[]> = {
  pre_link: ['Pre-Link Showcase', 'Direct Watch Promo', 'Gateway Spotlight'],
  top_banner: ['Top Banner Feature', 'Header Spotlight', 'Prime Banner Promo'],
  in_feed: ['Feed Spotlight', 'Channel Stream Promo', 'Story Break Feature'],
  sticky_bottom: ['Floating Bar Promo', 'Bottom Ribbon Offer', 'Quick Action Banner'],
  popup: ['Featured Popup Deal', 'Special Window Promo', 'VIP Highlight Offer'],
};

const SPONSOR_TIER_LABELS: Record<SponsorTier, string[]> = {
  platinum: ['Platinum Sponsor', 'Premier Alliance', 'Diamond Partner'],
  gold: ['Gold Sponsor', 'Featured Partner', 'Signature Sponsor'],
  silver: ['Silver Sponsor', 'Verified Partner', 'Channel Supporter'],
  partner: ['Official Partner', 'Community Sponsor', 'Media Alliance'],
};

const FALLBACK_AD_THEMES = [
  'Featured Banner Promo',
  'Special Brand Offer',
  'Exclusive Deal Spotlight',
  'Trending Showcase',
  'Partner Discovery Ad',
  'Daily Highlight Promo',
  'Smart Choice Banner',
  'Premium Campaign',
];

const FALLBACK_SPONSOR_THEMES = [
  'Official Channel Sponsor',
  'Trusted Brand Partner',
  'Featured Media Sponsor',
  'Exclusive Channel Partner',
  'Premier Brand Showcase',
];

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function loadPersistedUsedNames(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(USED_NAMES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((s): s is string => typeof s === 'string').map(normalizeKey));
    }
  } catch {
    // Ignore storage read failures
  }
  return new Set();
}

function savePersistedUsedName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(USED_NAMES_STORAGE_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const key = normalizeKey(name);
    if (!list.includes(key)) {
      list.push(key);
      const trimmed = list.length > MAX_PERSISTED_NAMES ? list.slice(-MAX_PERSISTED_NAMES) : list;
      window.localStorage.setItem(USED_NAMES_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function randomCode(length = 4): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[randomInt(alphabet.length)];
  }
  return out;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function titleCaseToken(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9\u1780-\u17FF]+/g, ' ').trim();
  if (!clean) return '';
  return clean
    .split(/\s+/)
    .slice(0, 3)
    .map((word) => {
      if (word.length <= 2 && /^[a-z]+$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function extractBrandFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || GENERIC_HOSTS.has(host)) {
      // Try first meaningful path segment (e.g. t.me/brandname)
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (seg.length >= 3 && seg.length <= 24 && !/^\d+$/.test(seg)) {
        return titleCaseToken(seg);
      }
      return '';
    }
    const parts = host.split('.').filter(Boolean);
    const root = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    if (!root || root.length < 2 || /^\d+$/.test(root)) return '';
    return titleCaseToken(root);
  } catch {
    return '';
  }
}

function extractThemeFromImageHint(hint: string): string {
  const baseName = hint
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[a-z0-9]{2,5}$/i, '') || '';
  if (!baseName) return '';
  const words = baseName
    .split(/[-_.\s]+/)
    .map((w) => w.trim())
    .filter(
      (w) =>
        w.length >= 2 &&
        !/^\d+$/.test(w) &&
        !GENERIC_FILENAME_TOKENS.has(w.toLowerCase()) &&
        !/^[a-f0-9]{8,}$/i.test(w)
    );
  if (words.length === 0) return '';
  return words
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function detectCategoryTheme(
  kind: 'ads' | 'sponsors',
  urls: string[],
  imageHints: string[],
  picker: (len: number) => number
): string {
  const combined = [...urls.slice(0, 20), ...imageHints.slice(0, 20)].join(' ');
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(combined)) {
      const pool = kind === 'ads' ? rule.adThemes : rule.sponsorThemes;
      return pool[picker(pool.length)];
    }
  }
  const fallback = kind === 'ads' ? FALLBACK_AD_THEMES : FALLBACK_SPONSOR_THEMES;
  return fallback[picker(fallback.length)];
}

/**
 * Generates a brand-new, context-matched, never-duplicated Campaign Name for an Ad or Sponsor.
 * Works seamlessly whether importing 1 link or thousands of links & banners.
 */
export function generateUniqueCampaignName(options: CampaignNameGenOptions): string {
  const used = loadPersistedUsedNames();
  if (options.existingNames) {
    for (const existing of options.existingNames) {
      if (existing) used.add(normalizeKey(existing));
    }
  }
  if (options.batchUsed) {
    for (const b of options.batchUsed) {
      used.add(normalizeKey(b));
    }
  }

  const urls = (options.urls || []).filter(Boolean);
  const imageHints = (options.imageHints || []).filter(Boolean);

  // Extract brand from a sample of URLs (prefer matching target URL if provided)
  const brands = Array.from(
    new Set(urls.slice(0, 30).map(extractBrandFromUrl).filter(Boolean))
  );
  const hintTopics = Array.from(
    new Set(imageHints.slice(0, 30).map(extractThemeFromImageHint).filter(Boolean))
  );

  const placementPool = options.placement
    ? AD_PLACEMENT_LABELS[options.placement] || AD_PLACEMENT_LABELS.in_feed
    : AD_PLACEMENT_LABELS.in_feed;
  const tierPool = options.sponsorTier
    ? SPONSOR_TIER_LABELS[options.sponsorTier] || SPONSOR_TIER_LABELS.gold
    : SPONSOR_TIER_LABELS.gold;

  for (let attempt = 0; attempt < 24; attempt++) {
    const brand = brands.length > 0 ? brands[randomInt(brands.length)] : '';
    const hint = hintTopics.length > 0 ? hintTopics[randomInt(hintTopics.length)] : '';
    const categoryTheme = detectCategoryTheme(options.kind, urls, imageHints, randomInt);
    const prefix = AD_CREATIVE_PREFIXES[randomInt(AD_CREATIVE_PREFIXES.length)];
    const slotLabel =
      options.kind === 'sponsors'
        ? tierPool[randomInt(tierPool.length)]
        : placementPool[randomInt(placementPool.length)];
    const tag = randomCode(attempt < 8 ? 4 : 5);

    let candidate = '';
    if (brand && hint && brand.toLowerCase() !== hint.toLowerCase()) {
      candidate = `${brand} ${hint} · ${tag}`;
    } else if (brand) {
      candidate = `${brand} ${categoryTheme} · ${tag}`;
    } else if (hint) {
      candidate = `${hint} ${slotLabel} · ${tag}`;
    } else if (options.kind === 'sponsors') {
      candidate = `${prefix} ${slotLabel} · ${tag}`;
    } else {
      candidate = `${prefix} ${categoryTheme} · ${tag}`;
    }

    const cleaned = candidate.replace(/\s+/g, ' ').trim().slice(0, 110);
    const key = normalizeKey(cleaned);
    if (!used.has(key)) {
      used.add(key);
      options.batchUsed?.add(key);
      savePersistedUsedName(cleaned);
      return cleaned;
    }
  }

  // Guaranteed unique fallback even under extreme bulk volume
  const uniqueFallback = `${options.kind === 'sponsors' ? 'Partner' : 'Campaign'} ${randomCode(6)}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
  options.batchUsed?.add(normalizeKey(uniqueFallback));
  savePersistedUsedName(uniqueFallback);
  return uniqueFallback;
}

/**
 * Generates N guaranteed-unique campaign names for a bulk batch of banner/link chunks.
 */
export function generateUniqueCampaignNameBatch(
  chunks: Array<{ urls?: string[]; imageHints?: string[] }>,
  baseOptions: Omit<CampaignNameGenOptions, 'urls' | 'imageHints' | 'batchUsed'>
): string[] {
  const batchUsed = new Set<string>();
  return chunks.map((chunk, idx) =>
    generateUniqueCampaignName({
      ...baseOptions,
      urls: chunk.urls,
      imageHints: chunk.imageHints,
      batchUsed,
      seedSalt: `${baseOptions.seedSalt || 'batch'}_${idx}`,
    })
  );
}

/**
 * Produces a deterministic, unique, context-matched display title for each rotated
 * (imageUrl, targetUrl, epoch) pair so multi-banner / multi-link auto-rotating Ads & Sponsors
 * display a fresh, matching campaign title on every rotation without extra Firestore writes.
 */
export function resolveDynamicRotatedCampaignTitle(params: {
  kind: 'ads' | 'sponsors';
  baseTitle: string;
  activeUrl: string;
  activeImage: string;
  placement?: AdPlacement;
  sponsorTier?: SponsorTier;
  epoch: number;
  itemId: string;
  hasPool: boolean;
}): string {
  if (!params.hasPool) return params.baseTitle;

  const seedStr = `${params.itemId}:${params.epoch}:${params.activeUrl}:${params.activeImage.slice(0, 48)}`;
  const h = deterministicHash(seedStr);
  const pick = (len: number) => (len <= 1 ? 0 : h % len);

  const brand = extractBrandFromUrl(params.activeUrl);
  const imageHint = !params.activeImage.startsWith('data:')
    ? extractThemeFromImageHint(params.activeImage)
    : '';
  const categoryTheme = detectCategoryTheme(
    params.kind,
    params.activeUrl ? [params.activeUrl] : [],
    imageHint ? [imageHint] : [],
    pick
  );
  const prefix = AD_CREATIVE_PREFIXES[(h >>> 4) % AD_CREATIVE_PREFIXES.length];
  const tierPool = params.sponsorTier
    ? SPONSOR_TIER_LABELS[params.sponsorTier] || SPONSOR_TIER_LABELS.gold
    : SPONSOR_TIER_LABELS.gold;
  const placementPool = params.placement
    ? AD_PLACEMENT_LABELS[params.placement] || AD_PLACEMENT_LABELS.in_feed
    : AD_PLACEMENT_LABELS.in_feed;

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code =
    alphabet[h % alphabet.length] +
    alphabet[(h >>> 5) % alphabet.length] +
    alphabet[(h >>> 10) % alphabet.length] +
    alphabet[(h >>> 15) % alphabet.length];

  if (brand && imageHint && brand.toLowerCase() !== imageHint.toLowerCase()) {
    return `${brand} ${imageHint} · ${code}`;
  }
  if (brand) {
    return `${brand} ${categoryTheme} · ${code}`;
  }
  if (imageHint) {
    const label =
      params.kind === 'sponsors' ? tierPool[pick(tierPool.length)] : placementPool[pick(placementPool.length)];
    return `${imageHint} ${label} · ${code}`;
  }
  if (params.kind === 'sponsors') {
    return `${prefix} ${tierPool[pick(tierPool.length)]} · ${code}`;
  }
  return `${prefix} ${categoryTheme} · ${code}`;
}
