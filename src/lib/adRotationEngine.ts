import { DEFAULT_AD_ROTATION_CONFIG } from './seedData';
import { resolveDynamicRotatedCampaignTitle } from './campaignNameGenerator';
import type { AdItem, AdRotationConfig, SponsorItem } from '../types/models';

export function normalizeAdRotationConfig(raw?: Partial<AdRotationConfig>): AdRotationConfig {
  const merged = { ...DEFAULT_AD_ROTATION_CONFIG, ...(raw || {}) };
  return {
    enabled: merged.enabled !== false,
    intervalMinutes: Math.max(1, Math.min(1440, Math.floor(Number(merged.intervalMinutes) || 5))),
    mode: merged.mode === 'sequential' ? 'sequential' : 'random',
    applyToAds: merged.applyToAds !== false,
    applyToSponsors: merged.applyToSponsors !== false,
    applyToDistroKid: merged.applyToDistroKid !== false,
    rotateImages: merged.rotateImages !== false,
    rotateLinks: merged.rotateLinks !== false,
  };
}

export function getRotationEpoch(
  rawConfig?: Partial<AdRotationConfig>,
  nowMs = Date.now()
): { epoch: number; secondsUntilNext: number; intervalMinutes: number } {
  const config = normalizeAdRotationConfig(rawConfig);
  const intervalMs = config.intervalMinutes * 60 * 1000;
  const epoch = Math.floor(nowMs / intervalMs);
  const elapsed = nowMs % intervalMs;
  const secondsUntilNext = Math.max(1, Math.ceil((intervalMs - elapsed) / 1000));
  return { epoch, secondsUntilNext, intervalMinutes: config.intervalMinutes };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickFromPool(
  primary: string | undefined,
  pool: string[] | undefined,
  mode: 'random' | 'sequential',
  epoch: number,
  salt: string
): string {
  const candidates: string[] = [];
  if (primary && primary.trim()) candidates.push(primary.trim());
  if (Array.isArray(pool)) {
    for (const item of pool) {
      const cleaned = typeof item === 'string' ? item.trim() : '';
      if (cleaned && !candidates.includes(cleaned)) {
        candidates.push(cleaned);
      }
    }
  }
  if (candidates.length === 0) return primary || '';
  if (candidates.length === 1) return candidates[0];

  if (mode === 'sequential') {
    return candidates[Math.abs(epoch + hashSeed(salt)) % candidates.length];
  }
  const rng = mulberry32(hashSeed(`${salt}:${epoch}`));
  return candidates[Math.floor(rng() * candidates.length)];
}

export function resolveRotatedAd(
  ad: AdItem,
  rawConfig: Partial<AdRotationConfig> | undefined,
  epoch: number,
  slotSalt = 'ad'
): AdItem {
  const config = normalizeAdRotationConfig(rawConfig);
  if (!config.enabled || !config.applyToAds) return ad;

  const hasPool = (ad.imagePool?.length || 0) > 0 || (ad.linkPool?.length || 0) > 0;
  const nextImage = config.rotateImages
    ? pickFromPool(ad.imageUrl, ad.imagePool, config.mode, epoch, `${slotSalt}:img:${ad.id}`)
    : ad.imageUrl;
  const nextUrl = config.rotateLinks
    ? pickFromPool(ad.targetUrl, ad.linkPool, config.mode, epoch, `${slotSalt}:url:${ad.id}`)
    : ad.targetUrl;

  if (!hasPool && nextImage === ad.imageUrl && nextUrl === ad.targetUrl) return ad;

  const nextTitle = hasPool
    ? resolveDynamicRotatedCampaignTitle({
        kind: 'ads',
        baseTitle: ad.title,
        activeUrl: nextUrl || ad.targetUrl,
        activeImage: nextImage || '',
        placement: ad.placement,
        epoch,
        itemId: ad.id,
        hasPool,
      })
    : ad.title;

  return {
    ...ad,
    title: nextTitle,
    imageUrl: nextImage,
    targetUrl: nextUrl || ad.targetUrl,
  };
}

export function resolveRotatedSponsor(
  sponsor: SponsorItem,
  rawConfig: Partial<AdRotationConfig> | undefined,
  epoch: number,
  slotSalt = 'sponsor'
): SponsorItem {
  const config = normalizeAdRotationConfig(rawConfig);
  if (!config.enabled || !config.applyToSponsors) return sponsor;

  const hasPool = (sponsor.imagePool?.length || 0) > 0 || (sponsor.linkPool?.length || 0) > 0;
  const nextImage = config.rotateImages
    ? pickFromPool(sponsor.imageUrl, sponsor.imagePool, config.mode, epoch, `${slotSalt}:img:${sponsor.id}`)
    : sponsor.imageUrl;
  const nextUrl = config.rotateLinks
    ? pickFromPool(sponsor.targetUrl, sponsor.linkPool, config.mode, epoch, `${slotSalt}:url:${sponsor.id}`)
    : sponsor.targetUrl;

  if (!hasPool && nextImage === sponsor.imageUrl && nextUrl === sponsor.targetUrl) return sponsor;

  const nextName = hasPool
    ? resolveDynamicRotatedCampaignTitle({
        kind: 'sponsors',
        baseTitle: sponsor.name,
        activeUrl: nextUrl || sponsor.targetUrl,
        activeImage: nextImage || '',
        placement: sponsor.placement,
        sponsorTier: sponsor.tier,
        epoch,
        itemId: sponsor.id,
        hasPool,
      })
    : sponsor.name;

  return {
    ...sponsor,
    name: nextName,
    imageUrl: nextImage,
    targetUrl: nextUrl || sponsor.targetUrl,
  };
}

export function rotateCollectionOrder<T extends { id: string }>(
  items: T[],
  rawConfig: Partial<AdRotationConfig> | undefined,
  epoch: number,
  slotSalt: string,
  targetKind: 'ads' | 'sponsors' | 'distrokid'
): T[] {
  if (items.length <= 1) return items;
  const config = normalizeAdRotationConfig(rawConfig);
  if (!config.enabled) return items;
  if (targetKind === 'ads' && !config.applyToAds) return items;
  if (targetKind === 'sponsors' && !config.applyToSponsors) return items;
  if (targetKind === 'distrokid' && !config.applyToDistroKid) return items;

  const copy = [...items];
  if (config.mode === 'sequential') {
    const offset = Math.abs(epoch) % copy.length;
    return [...copy.slice(offset), ...copy.slice(0, offset)];
  }

  // Deterministic Fisher-Yates shuffle for this epoch so order switches cleanly every N minutes
  const rng = mulberry32(hashSeed(`${slotSalt}:${targetKind}:${epoch}`));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}
