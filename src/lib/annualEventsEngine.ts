import { DEFAULT_ANNUAL_COIN_GIVEAWAY, DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT } from './seedData';
import type {
  AnnualCoinGiveawayConfig,
  AnnualGiveawayRound,
  AnnualSubscriptionDiscountConfig,
  UserWallet,
} from '../types/models';

export interface EvaluatedAnnualSubDiscount {
  status: 'disabled' | 'upcoming' | 'active';
  year: number;
  startMs: number;
  endMs: number;
  discountPercent: number;
  originalPrice: number;
  finalPrice: number;
  savingsAmount: number;
  config: AnnualSubscriptionDiscountConfig;
}

export interface EvaluatedAnnualGiveaway {
  status: 'disabled' | 'upcoming' | 'due_now' | 'completed_this_year';
  targetYear: number;
  scheduledAtMs: number;
  nextScheduledAtMs: number;
  latestRound: AnnualGiveawayRound | null;
  config: AnnualCoinGiveawayConfig;
}

export interface PlannedGiveawayAllocation {
  walletCode: string;
  shortCode: string;
  amount: number;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function seededRandom01(seedInput: number): number {
  let x = Math.imul(seedInput ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

function secureRandom01(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

export function normalizeAnnualSubDiscount(
  raw?: Partial<AnnualSubscriptionDiscountConfig> | null
): AnnualSubscriptionDiscountConfig {
  const base = DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT;
  const minPct = clampInt(raw?.randomMinPercent ?? base.randomMinPercent, base.randomMinPercent, 5, 80);
  const maxPct = Math.max(
    minPct,
    clampInt(raw?.randomMaxPercent ?? base.randomMaxPercent, base.randomMaxPercent, 5, 90)
  );
  return {
    enabled: raw?.enabled ?? base.enabled,
    title: (raw?.title || base.title).trim().slice(0, 140) || base.title,
    discountMode:
      raw?.discountMode === 'custom_percent' ||
      raw?.discountMode === 'random_range' ||
      raw?.discountMode === 'recommended_auto'
        ? raw.discountMode
        : base.discountMode,
    customPercent: clampInt(raw?.customPercent ?? base.customPercent, base.customPercent, 1, 90),
    randomMinPercent: minPct,
    randomMaxPercent: maxPct,
    durationHours: clampInt(raw?.durationHours ?? base.durationHours, base.durationHours, 1, 744),
    eventMonth: clampInt(raw?.eventMonth ?? base.eventMonth, base.eventMonth, 1, 12),
    eventDay: clampInt(raw?.eventDay ?? base.eventDay, base.eventDay, 1, 31),
    eventHour: clampInt(raw?.eventHour ?? base.eventHour, base.eventHour, 0, 23),
    eventMinute: clampInt(raw?.eventMinute ?? base.eventMinute, base.eventMinute, 0, 59),
    randomSeed: clampInt(raw?.randomSeed ?? base.randomSeed, base.randomSeed, 1, 999999999),
  };
}

function buildAnnualWindow(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  durationHours: number
): { startMs: number; endMs: number } {
  // Clamp day to valid days in the target month
  const maxDayInMonth = new Date(year, month, 0).getDate();
  const safeDay = Math.min(day, maxDayInMonth);
  const start = new Date(year, month - 1, safeDay, hour, minute, 0, 0).getTime();
  const end = start + durationHours * 60 * 60 * 1000;
  return { startMs: start, endMs: end };
}

function resolveDiscountPercentForYear(config: AnnualSubscriptionDiscountConfig, year: number): number {
  if (config.discountMode === 'custom_percent') {
    return clampInt(config.customPercent, 35, 1, 90);
  }
  const minPct = Math.min(config.randomMinPercent, config.randomMaxPercent);
  const maxPct = Math.max(config.randomMinPercent, config.randomMaxPercent);
  if (minPct === maxPct) return minPct;

  const r = seededRandom01(year * 7919 + config.randomSeed * 31 + 17);
  if (config.discountMode === 'recommended_auto') {
    // Pick clean 5% increments within [minPct, maxPct]
    const steps: number[] = [];
    const startStep = Math.ceil(minPct / 5) * 5;
    for (let p = startStep; p <= maxPct; p += 5) {
      steps.push(p);
    }
    if (steps.length > 0) {
      return steps[Math.floor(r * steps.length) % steps.length];
    }
  }
  return minPct + Math.floor(r * (maxPct - minPct + 1));
}

export function evaluateAnnualSubscriptionDiscount(
  rawConfig: Partial<AnnualSubscriptionDiscountConfig> | undefined | null,
  baseMonthlyPrice: number,
  nowMs = Date.now()
): EvaluatedAnnualSubDiscount {
  const config = normalizeAnnualSubDiscount(rawConfig);
  const originalPrice = Math.max(0, Number(baseMonthlyPrice) || 0);
  const nowYear = new Date(nowMs).getFullYear();

  const candidates = [nowYear - 1, nowYear, nowYear + 1].map((yr) => ({
    year: yr,
    ...buildAnnualWindow(
      yr,
      config.eventMonth,
      config.eventDay,
      config.eventHour,
      config.eventMinute,
      config.durationHours
    ),
  }));

  const activeWindow = candidates.find((c) => nowMs >= c.startMs && nowMs < c.endMs);
  const upcomingWindow = candidates.find((c) => c.startMs > nowMs) || candidates[candidates.length - 1];

  const chosen = activeWindow || upcomingWindow;
  const discountPercent = resolveDiscountPercentForYear(config, chosen.year);

  if (!config.enabled) {
    return {
      status: 'disabled',
      year: chosen.year,
      startMs: chosen.startMs,
      endMs: chosen.endMs,
      discountPercent,
      originalPrice,
      finalPrice: originalPrice,
      savingsAmount: 0,
      config,
    };
  }

  const finalPrice =
    originalPrice > 0
      ? Math.max(0.01, Math.round(originalPrice * (1 - discountPercent / 100) * 100) / 100)
      : 0;
  const savingsAmount = Math.max(0, Math.round((originalPrice - finalPrice) * 100) / 100);

  return {
    status: activeWindow ? 'active' : 'upcoming',
    year: chosen.year,
    startMs: chosen.startMs,
    endMs: chosen.endMs,
    discountPercent,
    originalPrice,
    finalPrice: activeWindow ? finalPrice : originalPrice,
    savingsAmount: activeWindow ? savingsAmount : 0,
    config,
  };
}

export function normalizeAnnualGiveaway(
  raw?: Partial<AnnualCoinGiveawayConfig> | null
): AnnualCoinGiveawayConfig {
  const base = DEFAULT_ANNUAL_COIN_GIVEAWAY;
  const totalPoolCoins = clampInt(raw?.totalPoolCoins ?? base.totalPoolCoins, base.totalPoolCoins, 1, 100000000);
  const winnerCount = clampInt(raw?.winnerCount ?? base.winnerCount, base.winnerCount, 1, 5000);
  const minCoinsPerWinner = clampInt(
    raw?.minCoinsPerWinner ?? base.minCoinsPerWinner,
    base.minCoinsPerWinner,
    1,
    1000000
  );
  return {
    enabled: raw?.enabled ?? base.enabled,
    title: (raw?.title || base.title).trim().slice(0, 140) || base.title,
    totalPoolCoins,
    winnerCount,
    minCoinsPerWinner,
    eventMonth: clampInt(raw?.eventMonth ?? base.eventMonth, base.eventMonth, 1, 12),
    eventDay: clampInt(raw?.eventDay ?? base.eventDay, base.eventDay, 1, 31),
    eventHour: clampInt(raw?.eventHour ?? base.eventHour, base.eventHour, 0, 23),
    eventMinute: clampInt(raw?.eventMinute ?? base.eventMinute, base.eventMinute, 0, 59),
    autoRunOnOpen: raw?.autoRunOnOpen !== false,
    messageTemplate: (raw?.messageTemplate || base.messageTemplate).trim().slice(0, 320) || base.messageTemplate,
  };
}

export function evaluateAnnualGiveawaySchedule(
  rawConfig: Partial<AnnualCoinGiveawayConfig> | undefined | null,
  completedRounds: AnnualGiveawayRound[],
  nowMs = Date.now()
): EvaluatedAnnualGiveaway {
  const config = normalizeAnnualGiveaway(rawConfig);
  const nowYear = new Date(nowMs).getFullYear();
  const sortedRounds = [...completedRounds].sort((a, b) => (b.executedAtMs || 0) - (a.executedAtMs || 0));
  const latestRound = sortedRounds[0] || null;
  const completedYearSet = new Set(completedRounds.map((r) => r.year));

  const thisYearStart = buildAnnualWindow(
    nowYear,
    config.eventMonth,
    config.eventDay,
    config.eventHour,
    config.eventMinute,
    24
  ).startMs;
  const nextYearStart = buildAnnualWindow(
    nowYear + 1,
    config.eventMonth,
    config.eventDay,
    config.eventHour,
    config.eventMinute,
    24
  ).startMs;

  if (!config.enabled) {
    return {
      status: 'disabled',
      targetYear: nowMs >= thisYearStart ? nowYear + 1 : nowYear,
      scheduledAtMs: nowMs >= thisYearStart ? nextYearStart : thisYearStart,
      nextScheduledAtMs: nextYearStart,
      latestRound,
      config,
    };
  }

  // Check if previous year's Dec 31 draw was within the last 7 days and not yet executed
  const prevYearStart = buildAnnualWindow(
    nowYear - 1,
    config.eventMonth,
    config.eventDay,
    config.eventHour,
    config.eventMinute,
    24
  ).startMs;
  if (
    nowMs >= prevYearStart &&
    nowMs - prevYearStart <= 7 * 24 * 60 * 60 * 1000 &&
    !completedYearSet.has(nowYear - 1)
  ) {
    return {
      status: 'due_now',
      targetYear: nowYear - 1,
      scheduledAtMs: prevYearStart,
      nextScheduledAtMs: thisYearStart,
      latestRound,
      config,
    };
  }

  if (nowMs >= thisYearStart) {
    if (completedYearSet.has(nowYear)) {
      return {
        status: 'completed_this_year',
        targetYear: nowYear + 1,
        scheduledAtMs: nextYearStart,
        nextScheduledAtMs: nextYearStart,
        latestRound,
        config,
      };
    }
    return {
      status: 'due_now',
      targetYear: nowYear,
      scheduledAtMs: thisYearStart,
      nextScheduledAtMs: nextYearStart,
      latestRound,
      config,
    };
  }

  return {
    status: 'upcoming',
    targetYear: nowYear,
    scheduledAtMs: thisYearStart,
    nextScheduledAtMs: thisYearStart,
    latestRound,
    config,
  };
}

/**
 * Randomly selects winners and partitions 100% of totalPoolCoins across them
 * with varied random amounts (some receive more, some less) so exact remainder is 0.
 */
export function generateRandomGiveawayDistribution(
  wallets: UserWallet[],
  rawConfig: Partial<AnnualCoinGiveawayConfig>
): {
  allocations: PlannedGiveawayAllocation[];
  totalPoolCoins: number;
  totalDistributedCoins: number;
  eligibleCount: number;
} {
  const config = normalizeAnnualGiveaway(rawConfig);
  const eligible = wallets.filter(
    (w) =>
      w &&
      !w.isWalletFrozen &&
      typeof w.walletCode === 'string' &&
      w.walletCode.trim().length > 0 &&
      typeof w.shortCode === 'string' &&
      /^[0-9]{4}$/.test(w.shortCode)
  );

  const pool = Math.max(0, Math.floor(config.totalPoolCoins));
  if (eligible.length === 0 || pool <= 0) {
    return {
      allocations: [],
      totalPoolCoins: pool,
      totalDistributedCoins: 0,
      eligibleCount: eligible.length,
    };
  }

  // Fisher-Yates shuffle eligible wallets
  const shuffled = [...eligible];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(secureRandom01() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const maxAffordableWinners = Math.min(shuffled.length, config.winnerCount, pool);
  const selected = shuffled.slice(0, maxAffordableWinners);
  const count = selected.length;

  const effectiveMin = Math.max(
    1,
    Math.min(config.minCoinsPerWinner, Math.floor(pool / count))
  );
  const remaining = pool - effectiveMin * count;

  // Generate skewed positive random weights so awards naturally vary (some big, some medium, some small)
  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < count; i++) {
    const u = Math.max(0.0001, Math.min(0.9999, secureRandom01()));
    // Exponential-like weight gives exciting natural spread
    const w = Math.pow(-Math.log(1 - u), 1.15);
    weights.push(w);
    weightSum += w;
  }

  const amounts = new Array<number>(count).fill(effectiveMin);
  if (remaining > 0 && weightSum > 0) {
    let distributedExtra = 0;
    for (let i = 0; i < count; i++) {
      const share = Math.floor((weights[i] / weightSum) * remaining);
      amounts[i] += share;
      distributedExtra += share;
    }
    let leftover = remaining - distributedExtra;
    while (leftover > 0) {
      const idx = Math.floor(secureRandom01() * count);
      amounts[idx] += 1;
      leftover -= 1;
    }
  }

  // Shuffle amounts across winners to remove any ordering bias
  for (let i = amounts.length - 1; i > 0; i--) {
    const j = Math.floor(secureRandom01() * (i + 1));
    [amounts[i], amounts[j]] = [amounts[j], amounts[i]];
  }

  const allocations: PlannedGiveawayAllocation[] = selected.map((w, idx) => ({
    walletCode: w.walletCode,
    shortCode: w.shortCode!,
    amount: amounts[idx],
  }));

  const totalDistributedCoins = allocations.reduce((acc, a) => acc + a.amount, 0);

  return {
    allocations,
    totalPoolCoins: pool,
    totalDistributedCoins,
    eligibleCount: eligible.length,
  };
}

export function formatAnnualCountdownKhmer(targetMs: number, nowMs = Date.now()): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days} ថ្ងៃ ${hours} ម៉ោង ${mins} នាទី`;
  if (hours > 0) return `${hours} ម៉ោង ${mins} នាទី ${secs} វិ.`;
  return `${mins} នាទី ${secs} វិ.`;
}

export function formatAnnualScheduleDate(
  month: number,
  day: number,
  hour: number,
  minute: number
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${pad(day)}/${pad(month)} · ${pad(h12)}:${pad(minute)} ${suffix}`;
}
