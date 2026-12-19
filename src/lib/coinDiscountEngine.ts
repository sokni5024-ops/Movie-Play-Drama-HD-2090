import { DEFAULT_COIN_DISCOUNT_EVENT } from './seedData';
import type { CoinDiscountEventConfig, Movie } from '../types/models';

export const KHMER_MONTH_NAMES = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
] as const;

export interface RecommendedEventPreset {
  id: string;
  nameKh: string;
  nameEn: string;
  summaryKh: string;
  patch: Partial<CoinDiscountEventConfig>;
}

export const RECOMMENDED_EVENT_PRESETS: RecommendedEventPreset[] = [
  {
    id: 'monthly_payday',
    nameKh: 'ប្រចាំខែ ស្តង់ដារ (Recommended)',
    nameEn: 'Monthly Auto-Cycle',
    summaryKh: 'បញ្ចុះ 20%–50% (Random) · ដំណើរការ 3 ថ្ងៃ រៀងរាល់ខែ/ឆ្នាំបន្តបន្ទាប់ដោយស្វ័យប្រវត្តិ · រើស 3 រឿង Random',
    patch: {
      title: 'Event បញ្ចុះតម្លៃកាក់មាសប្រចាំខែ',
      durationHours: 72,
      recurrence: 'monthly_auto',
      cooldownHours: 0,
      targetMode: 'all_coin_movies',
      autoRandomEnabled: true,
      randomPickCount: 3,
      discountMode: 'recommended_auto',
      recommendedMinPercent: 20,
      recommendedMaxPercent: 50,
    },
  },
  {
    id: 'weekly_weekend',
    nameKh: 'Flash Sale ចុងសប្តាហ៍',
    nameEn: 'Weekly Auto-Cycle',
    summaryKh: 'បញ្ចុះ 30% · ដំណើរការ 48 ម៉ោង រៀងរាល់សប្តាហ៍ដោយស្វ័យប្រវត្តិ · រើស 2 រឿង Random',
    patch: {
      title: 'Weekend Flash Sale កាក់មាស',
      durationHours: 48,
      recurrence: 'weekly_auto',
      cooldownHours: 0,
      targetMode: 'all_coin_movies',
      autoRandomEnabled: true,
      randomPickCount: 2,
      discountMode: 'custom_percent',
      discountPercent: 30,
    },
  },
  {
    id: 'daily_rotation',
    nameKh: 'ប្តូររឿង Random រៀងរាល់ថ្ងៃ',
    nameEn: 'Daily 24h Non-Stop',
    summaryKh: 'បញ្ចុះ 20%–40% (Random) · ផុតកំណត់ 24 ម៉ោង ចាប់ផ្តើមថ្មីភ្លាមៗបន្តបន្ទាប់រហូត · រើស 2 រឿង Random',
    patch: {
      title: 'Daily Deal បញ្ចុះតម្លៃកាក់មាសប្រចាំថ្ងៃ',
      durationHours: 24,
      recurrence: 'interval_auto',
      cooldownHours: 0,
      targetMode: 'all_coin_movies',
      autoRandomEnabled: true,
      randomPickCount: 2,
      discountMode: 'recommended_auto',
      recommendedMinPercent: 20,
      recommendedMaxPercent: 40,
    },
  },
  {
    id: 'mega_monthly_50',
    nameKh: 'Mega Sale 50% ប្រចាំខែ',
    nameEn: 'Mega 50% Monthly',
    summaryKh: 'បញ្ចុះ 50% · ដំណើរការ 5 ថ្ងៃ រៀងរាល់ខែ/ឆ្នាំ · រើស 5 រឿង Random',
    patch: {
      title: 'Mega Sale កាក់មាស 50% OFF',
      durationHours: 120,
      recurrence: 'monthly_auto',
      cooldownHours: 0,
      targetMode: 'all_coin_movies',
      autoRandomEnabled: true,
      randomPickCount: 5,
      discountMode: 'custom_percent',
      discountPercent: 50,
    },
  },
];

export interface UpcomingCyclePreview {
  cycleIndex: number;
  roundNumber: number;
  monthYearLabel: string;
  startMs: number;
  endMs: number;
  discountBadgeText: string;
  movieIds: string[];
  movieTitles: string[];
  isLiveNow: boolean;
}

export interface ResolvedCoinDiscountEvent {
  config: CoinDiscountEventConfig;
  status: 'disabled' | 'no_eligible_movies' | 'active' | 'upcoming' | 'ended';
  cycleIndex: number;
  roundNumber: number;
  monthYearLabel: string;
  cycleStartMs: number;
  cycleEndMs: number;
  nextCycleStartMs: number | null;
  nextCycleEndMs: number | null;
  discountedMovieIds: Set<string>;
  discountedMovies: Movie[];
  effectiveDiscountMode: 'percent' | 'fixed';
  effectiveDiscountValue: number;
  discountBadgeText: string;
  upcomingCycles: UpcomingCyclePreview[];
}

export interface CoinPriceResult {
  hasDiscount: boolean;
  originalPrice: number;
  finalPrice: number;
  savedCoins: number;
  discountBadge: string;
}

export function hasMovieCoinPrice(movie: Movie): boolean {
  if ((Number(movie.coinPrice) || 0) > 0) return true;
  return (movie.episodes || []).some((ep) => (Number(ep.coinPrice) || 0) > 0);
}

export function normalizeEventConfig(raw?: Partial<CoinDiscountEventConfig> | null): CoinDiscountEventConfig {
  const merged: CoinDiscountEventConfig = {
    ...DEFAULT_COIN_DISCOUNT_EVENT,
    ...(raw || {}),
  };
  const minRec = Math.max(5, Math.min(80, Math.floor(Number(merged.recommendedMinPercent) || 20)));
  const maxRec = Math.max(minRec, Math.min(90, Math.floor(Number(merged.recommendedMaxPercent) || 50)));
  return {
    enabled: Boolean(merged.enabled),
    title: (merged.title || DEFAULT_COIN_DISCOUNT_EVENT.title).trim().slice(0, 120),
    startDateIso: (merged.startDateIso || '').trim(),
    durationHours: Math.max(1, Math.min(744, Math.floor(Number(merged.durationHours) || 72))),
    recurrence: (['monthly_auto', 'weekly_auto', 'interval_auto', 'once'] as const).includes(
      merged.recurrence
    )
      ? merged.recurrence
      : 'monthly_auto',
    cooldownHours: Math.max(0, Math.min(8760, Math.floor(Number(merged.cooldownHours) || 0))),
    targetMode: merged.targetMode === 'selected_movies' ? 'selected_movies' : 'all_coin_movies',
    selectedMovieIds: Array.isArray(merged.selectedMovieIds)
      ? merged.selectedMovieIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [],
    autoRandomEnabled: Boolean(merged.autoRandomEnabled),
    randomPickCount: Math.max(1, Math.min(50, Math.floor(Number(merged.randomPickCount) || 3))),
    randomSeed: Math.max(1, Math.min(999999999, Math.floor(Number(merged.randomSeed) || 202612))),
    discountMode: (['recommended_auto', 'custom_percent', 'custom_fixed'] as const).includes(
      merged.discountMode
    )
      ? merged.discountMode
      : 'recommended_auto',
    discountPercent: Math.max(1, Math.min(90, Math.floor(Number(merged.discountPercent) || 30))),
    discountFixedCoins: Math.max(1, Math.min(100000, Math.floor(Number(merged.discountFixedCoins) || 5))),
    recommendedMinPercent: minRec,
    recommendedMaxPercent: maxRec,
  };
}

export function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function formatKhmerMonthYear(ms: number): string {
  const d = new Date(ms);
  const monthName = KHMER_MONTH_NAMES[d.getMonth()] || '';
  return `${monthName} ${d.getFullYear()}`;
}

export function formatEventDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function formatEventCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

/**
 * Safely adds months across years while preserving time of day and clamping end-of-month dates
 * (e.g., Jan 31 + 1 month => Feb 28/29 instead of overflowing into March).
 */
function addMonthsSafe(baseMs: number, monthsToAdd: number): number {
  const base = new Date(baseMs);
  const targetTotalMonths = base.getFullYear() * 12 + base.getMonth() + monthsToAdd;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonth = ((targetTotalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(base.getDate(), lastDayOfTargetMonth);
  const next = new Date(
    targetYear,
    targetMonth,
    clampedDay,
    base.getHours(),
    base.getMinutes(),
    base.getSeconds(),
    0
  );
  return next.getTime();
}

function getCycleWindow(
  anchorStartMs: number,
  config: CoinDiscountEventConfig,
  cycleIndex: number
): { startMs: number; endMs: number } {
  const durationMs = config.durationHours * 3_600_000;
  if (config.recurrence === 'once' || cycleIndex <= 0) {
    return { startMs: anchorStartMs, endMs: anchorStartMs + durationMs };
  }
  if (config.recurrence === 'monthly_auto') {
    const startMs = addMonthsSafe(anchorStartMs, cycleIndex);
    return { startMs, endMs: startMs + durationMs };
  }
  if (config.recurrence === 'weekly_auto') {
    const weekMs = 7 * 24 * 3_600_000;
    const startMs = anchorStartMs + cycleIndex * weekMs;
    return { startMs, endMs: startMs + durationMs };
  }
  // interval_auto: runs durationHours, pauses cooldownHours, then starts fresh cycle forever
  const stepMs = Math.max(3_600_000, (config.durationHours + config.cooldownHours) * 3_600_000);
  const startMs = anchorStartMs + cycleIndex * stepMs;
  return { startMs, endMs: startMs + durationMs };
}

/**
 * Fast deterministic seeded PRNG (Mulberry32) so every viewer device computes the exact
 * same auto-generated random movies & recommended discount for every cycle/month/year
 * with ZERO Cloud Functions and ZERO extra Firestore writes.
 */
function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashCycleSeed(baseSeed: number, cycleIndex: number, salt: number): number {
  let h = (baseSeed ^ (cycleIndex * 2654435761) ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

const RECOMMENDED_DISCOUNT_TIERS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 75, 80];

function computeCycleDiscount(
  config: CoinDiscountEventConfig,
  cycleIndex: number,
  coinLabel: string
): { mode: 'percent' | 'fixed'; value: number; badgeText: string } {
  if (config.discountMode === 'custom_fixed') {
    const val = Math.max(1, config.discountFixedCoins);
    return { mode: 'fixed', value: val, badgeText: `-${val} ${coinLabel}` };
  }
  if (config.discountMode === 'custom_percent') {
    const pct = Math.max(1, Math.min(90, config.discountPercent));
    return { mode: 'percent', value: pct, badgeText: `-${pct}%` };
  }
  // recommended_auto: deterministically pick a smart attractive discount tier for this cycle
  const minP = config.recommendedMinPercent;
  const maxP = Math.max(minP, config.recommendedMaxPercent);
  const candidates = RECOMMENDED_DISCOUNT_TIERS.filter((t) => t >= minP && t <= maxP);
  const pool = candidates.length > 0 ? candidates : [minP];
  const rng = createSeededRng(hashCycleSeed(config.randomSeed, cycleIndex, 0x9e3779b9));
  const picked = pool[Math.floor(rng() * pool.length)] ?? minP;
  return { mode: 'percent', value: picked, badgeText: `-${picked}%` };
}

function pickMoviesForCycle(
  pool: Movie[],
  config: CoinDiscountEventConfig,
  cycleIndex: number
): Movie[] {
  if (pool.length === 0) return [];
  // Sort deterministically by movie ID so client catalog order never alters random generation
  const sortedPool = [...pool].sort((a, b) => a.id.localeCompare(b.id));
  if (!config.autoRandomEnabled || config.randomPickCount >= sortedPool.length) {
    return sortedPool;
  }

  const rng = createSeededRng(hashCycleSeed(config.randomSeed, cycleIndex, 0x85ebca6b));
  const shuffled = [...sortedPool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  return shuffled.slice(0, Math.min(config.randomPickCount, shuffled.length));
}

function resolveCurrentCycleIndex(
  anchorStartMs: number,
  config: CoinDiscountEventConfig,
  nowMs: number
): { currentIndex: number; status: 'active' | 'upcoming' | 'ended' } {
  const durationMs = config.durationHours * 3_600_000;

  if (nowMs < anchorStartMs) {
    return { currentIndex: 0, status: 'upcoming' };
  }

  if (config.recurrence === 'once') {
    if (nowMs <= anchorStartMs + durationMs) {
      return { currentIndex: 0, status: 'active' };
    }
    return { currentIndex: 0, status: 'ended' };
  }

  if (config.recurrence === 'weekly_auto') {
    const weekMs = 7 * 24 * 3_600_000;
    const idx = Math.floor((nowMs - anchorStartMs) / weekMs);
    const win = getCycleWindow(anchorStartMs, config, idx);
    if (nowMs >= win.startMs && nowMs <= win.endMs) {
      return { currentIndex: idx, status: 'active' };
    }
    return { currentIndex: idx + 1, status: 'upcoming' };
  }

  if (config.recurrence === 'interval_auto') {
    const stepMs = Math.max(3_600_000, (config.durationHours + config.cooldownHours) * 3_600_000);
    const idx = Math.floor((nowMs - anchorStartMs) / stepMs);
    const win = getCycleWindow(anchorStartMs, config, idx);
    if (nowMs >= win.startMs && nowMs <= win.endMs) {
      return { currentIndex: idx, status: 'active' };
    }
    return { currentIndex: idx + 1, status: 'upcoming' };
  }

  // monthly_auto: jump directly near current month difference, then fine-tune safely
  const anchor = new Date(anchorStartMs);
  const now = new Date(nowMs);
  let idx = Math.max(
    0,
    (now.getFullYear() - anchor.getFullYear()) * 12 + (now.getMonth() - anchor.getMonth()) - 1
  );

  for (let guard = 0; guard < 36; guard++) {
    const win = getCycleWindow(anchorStartMs, config, idx);
    if (nowMs < win.startMs) {
      return { currentIndex: idx, status: 'upcoming' };
    }
    if (nowMs >= win.startMs && nowMs <= win.endMs) {
      return { currentIndex: idx, status: 'active' };
    }
    idx++;
  }

  return { currentIndex: idx, status: 'upcoming' };
}

export function evaluateCoinDiscountEvent(
  rawConfig: Partial<CoinDiscountEventConfig> | undefined | null,
  movies: Movie[],
  nowMs: number,
  coinLabel = 'កាក់មាស'
): ResolvedCoinDiscountEvent {
  const config = normalizeEventConfig(rawConfig);

  const parsedAnchor = config.startDateIso ? Date.parse(config.startDateIso) : NaN;
  const anchorStartMs = Number.isFinite(parsedAnchor) ? parsedAnchor : nowMs;

  // Candidate pool: ONLY movies that actually have Gold Coin pricing (on movie or episodes)
  const coinMovies = movies.filter(hasMovieCoinPrice);
  const selectedSet = new Set(config.selectedMovieIds);
  const pool =
    config.targetMode === 'selected_movies'
      ? coinMovies.filter((m) => selectedSet.has(m.id))
      : coinMovies;

  const { currentIndex, status: timeStatus } = resolveCurrentCycleIndex(anchorStartMs, config, nowMs);
  const currentWindow = getCycleWindow(anchorStartMs, config, currentIndex);
  const nextWindow =
    config.recurrence === 'once' ? null : getCycleWindow(anchorStartMs, config, currentIndex + 1);

  const cycleDiscount = computeCycleDiscount(config, currentIndex, coinLabel);
  const pickedMovies = pickMoviesForCycle(pool, config, currentIndex);

  // Build next 6 auto-generated cycle previews (shows upcoming months/years seamlessly!)
  const previewCount = config.recurrence === 'once' ? 1 : 6;
  const upcomingCycles: UpcomingCyclePreview[] = [];
  for (let offset = 0; offset < previewCount; offset++) {
    const cIdx = currentIndex + offset;
    const win = getCycleWindow(anchorStartMs, config, cIdx);
    const disc = computeCycleDiscount(config, cIdx, coinLabel);
    const picks = pickMoviesForCycle(pool, config, cIdx);
    upcomingCycles.push({
      cycleIndex: cIdx,
      roundNumber: cIdx + 1,
      monthYearLabel: formatKhmerMonthYear(win.startMs),
      startMs: win.startMs,
      endMs: win.endMs,
      discountBadgeText: disc.badgeText,
      movieIds: picks.map((m) => m.id),
      movieTitles: picks.map((m) => m.khmerTitle || m.title),
      isLiveNow: config.enabled && pool.length > 0 && nowMs >= win.startMs && nowMs <= win.endMs,
    });
  }

  let finalStatus: ResolvedCoinDiscountEvent['status'] = timeStatus;
  if (!config.enabled) {
    finalStatus = 'disabled';
  } else if (pool.length === 0) {
    finalStatus = 'no_eligible_movies';
  }

  return {
    config,
    status: finalStatus,
    cycleIndex: currentIndex,
    roundNumber: currentIndex + 1,
    monthYearLabel: formatKhmerMonthYear(currentWindow.startMs),
    cycleStartMs: currentWindow.startMs,
    cycleEndMs: currentWindow.endMs,
    nextCycleStartMs:
      timeStatus === 'upcoming'
        ? currentWindow.startMs
        : nextWindow
        ? nextWindow.startMs
        : null,
    nextCycleEndMs:
      timeStatus === 'upcoming'
        ? currentWindow.endMs
        : nextWindow
        ? nextWindow.endMs
        : null,
    discountedMovieIds: new Set(finalStatus === 'active' ? pickedMovies.map((m) => m.id) : []),
    discountedMovies: finalStatus === 'active' ? pickedMovies : [],
    effectiveDiscountMode: cycleDiscount.mode,
    effectiveDiscountValue: cycleDiscount.value,
    discountBadgeText: cycleDiscount.badgeText,
    upcomingCycles,
  };
}

export function computeDiscountedCoinPrice(
  basePrice: number,
  resolvedEvent: ResolvedCoinDiscountEvent | null | undefined,
  movieId: string
): CoinPriceResult {
  const cleanBase = Math.max(0, Math.floor(Number(basePrice) || 0));
  if (
    cleanBase <= 0 ||
    !resolvedEvent ||
    resolvedEvent.status !== 'active' ||
    !resolvedEvent.discountedMovieIds.has(movieId)
  ) {
    return {
      hasDiscount: false,
      originalPrice: cleanBase,
      finalPrice: cleanBase,
      savedCoins: 0,
      discountBadge: '',
    };
  }

  let discounted = cleanBase;
  if (resolvedEvent.effectiveDiscountMode === 'fixed') {
    discounted = Math.max(1, cleanBase - resolvedEvent.effectiveDiscountValue);
  } else {
    discounted = Math.max(
      1,
      Math.round(cleanBase * (1 - resolvedEvent.effectiveDiscountValue / 100))
    );
    if (cleanBase > 1 && discounted >= cleanBase) {
      discounted = cleanBase - 1;
    }
  }

  const saved = Math.max(0, cleanBase - discounted);
  return {
    hasDiscount: saved > 0,
    originalPrice: cleanBase,
    finalPrice: discounted,
    savedCoins: saved,
    discountBadge: resolvedEvent.discountBadgeText,
  };
}
