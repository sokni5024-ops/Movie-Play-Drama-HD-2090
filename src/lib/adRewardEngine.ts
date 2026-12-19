import type {
  AdRewardLuckCurve,
  AdRewardRandomConfig,
  AdRewardScheduleMode,
  ChannelSettings,
} from '../types/models';

export const DEFAULT_AD_REWARD_CUSTOM_VALUES: number[] = [
  0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05,
];

export const DEFAULT_AD_REWARD_RANDOM_CONFIG: AdRewardRandomConfig = {
  enabled: true,
  scheduleMode: 'daily_weekly',
  minCoins: 0.001,
  maxCoins: 0.05,
  luckCurve: 'conservative',
  customValues: [...DEFAULT_AD_REWARD_CUSTOM_VALUES],
  dailyVarianceEnabled: true,
  weeklyBoostEnabled: true,
  randomSeed: 777,
};

export interface AdRewardPresetItem {
  id: string;
  label: string;
  desc: string;
  recommended: boolean;
  coinsPerClick: number;
  dailyLimit: number;
  minViewSeconds: number;
  cooldownSeconds: number;
  randomConfig: AdRewardRandomConfig;
}

export const AD_REWARD_RECOMMENDED_PRESETS: AdRewardPresetItem[] = [
  {
    id: 'micro_daily_weekly',
    label: 'មីក្រូ Random ប្រចាំថ្ងៃ+អាទិត្យ',
    desc: '0.001 ~ 0.05 កាក់ (0.001, 0.002, 0.003, 0.01..0.05) · 10 ដង/ថ្ងៃ · មើល 5s',
    recommended: true,
    coinsPerClick: 0.05,
    dailyLimit: 10,
    minViewSeconds: 5,
    cooldownSeconds: 15,
    randomConfig: {
      enabled: true,
      scheduleMode: 'daily_weekly',
      minCoins: 0.001,
      maxCoins: 0.05,
      luckCurve: 'conservative',
      customValues: [0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05],
      dailyVarianceEnabled: true,
      weeklyBoostEnabled: true,
      randomSeed: 777,
    },
  },
  {
    id: 'lucky_balanced',
    label: 'សំណាងកណ្តាល (Balanced Lucky)',
    desc: '0.01 ~ 0.5 កាក់ (0.01, 0.02, 0.05, 0.1, 0.25, 0.5) · 10 ដង/ថ្ងៃ · មើល 5s',
    recommended: false,
    coinsPerClick: 0.5,
    dailyLimit: 10,
    minViewSeconds: 5,
    cooldownSeconds: 15,
    randomConfig: {
      enabled: true,
      scheduleMode: 'daily_weekly',
      minCoins: 0.01,
      maxCoins: 0.5,
      luckCurve: 'balanced',
      customValues: [0.01, 0.02, 0.03, 0.05, 0.1, 0.25, 0.5],
      dailyVarianceEnabled: true,
      weeklyBoostEnabled: true,
      randomSeed: 888,
    },
  },
  {
    id: 'jackpot_growth',
    label: 'រង្វាន់ខ្ពស់ Jackpot (High Luck)',
    desc: '0.05 ~ 2 កាក់ (0.05, 0.1, 0.2, 0.5, 1, 2) · 15 ដង/ថ្ងៃ · មើល 3s',
    recommended: false,
    coinsPerClick: 2,
    dailyLimit: 15,
    minViewSeconds: 3,
    cooldownSeconds: 10,
    randomConfig: {
      enabled: true,
      scheduleMode: 'daily_weekly',
      minCoins: 0.05,
      maxCoins: 2,
      luckCurve: 'generous',
      customValues: [0.05, 0.1, 0.2, 0.5, 1, 2],
      dailyVarianceEnabled: true,
      weeklyBoostEnabled: true,
      randomSeed: 999,
    },
  },
  {
    id: 'fixed_classic',
    label: 'ថេរធម្មតា (Fixed Classic)',
    desc: '+2 កាក់/Ads ថេរគ្រប់ផ្ទាំង · 10 ដង/ថ្ងៃ · មើល 5s · សម្រាក 15s',
    recommended: false,
    coinsPerClick: 2,
    dailyLimit: 10,
    minViewSeconds: 5,
    cooldownSeconds: 15,
    randomConfig: {
      enabled: false,
      scheduleMode: 'fixed',
      minCoins: 2,
      maxCoins: 2,
      luckCurve: 'balanced',
      customValues: [2],
      dailyVarianceEnabled: false,
      weeklyBoostEnabled: false,
      randomSeed: 100,
    },
  },
];

export type AdRewardLuckTier = 'micro' | 'small' | 'medium' | 'lucky' | 'jackpot';

export interface AdRewardRollResult {
  amount: number;
  isRandom: boolean;
  tier: AdRewardLuckTier;
  tierLabelKh: string;
  dayKey: string;
  weekKey: string;
  dayWaveLabelKh: string;
  weekWaveLabelKh: string;
  rangeMin: number;
  rangeMax: number;
}

export interface AdRewardDisplayMeta {
  isRandom: boolean;
  scheduleMode: AdRewardScheduleMode;
  scheduleLabelKh: string;
  minCoins: number;
  maxCoins: number;
  fixedCoins: number;
  rangeLabel: string;
  shortBadge: string;
  dayKey: string;
  weekKey: string;
  dayWaveLabelKh: string;
  weekWaveLabelKh: string;
  effectivePool: number[];
}

/** Round gold coins cleanly to 3 decimal places (0.001 precision) with zero float drift. */
export function roundCoins(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

/** Format whole or decimal coin amounts cleanly (e.g. 0.001, 0.05, 2, 1,250.35). */
export function formatCoinAmount(value: number): string {
  const safe = roundCoins(Number(value) || 0);
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (Number.isInteger(abs)) {
    return `${sign}${abs.toLocaleString('en-US')}`;
  }
  const fixed = abs.toFixed(3).replace(/\.?0+$/, '');
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = Number(intPart || '0').toLocaleString('en-US');
  return decPart ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** ISO 8601 week key in UTC (e.g. "2026-W51"). */
export function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Parse comma/space/newline separated numbers (supports shorthand like 0.001, 0.01, .02, 0.05). */
export function parseCustomCoinValuesInput(raw: string): number[] {
  const tokens = raw
    .split(/[\s,;|]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const unique = new Set<number>();
  for (const tok of tokens) {
    const parsed = Number(tok);
    if (Number.isFinite(parsed) && parsed >= 0.001 && parsed <= 10000) {
      unique.add(roundCoins(parsed));
    }
  }
  return Array.from(unique)
    .sort((a, b) => a - b)
    .slice(0, 24);
}

export function sanitizeAdRewardRandomConfig(
  raw: Partial<AdRewardRandomConfig> | undefined,
  fallbackFixedCoins = 2
): AdRewardRandomConfig {
  const base = raw || DEFAULT_AD_REWARD_RANDOM_CONFIG;
  const scheduleMode: AdRewardScheduleMode =
    base.scheduleMode === 'fixed' ||
    base.scheduleMode === 'daily' ||
    base.scheduleMode === 'weekly' ||
    base.scheduleMode === 'daily_weekly'
      ? base.scheduleMode
      : 'daily_weekly';

  const luckCurve: AdRewardLuckCurve =
    base.luckCurve === 'conservative' ||
    base.luckCurve === 'balanced' ||
    base.luckCurve === 'generous'
      ? base.luckCurve
      : 'conservative';

  const enabled = scheduleMode === 'fixed' ? false : base.enabled !== false;

  const rawMin = roundCoins(
    Math.max(0.001, Math.min(10000, Number(base.minCoins ?? fallbackFixedCoins) || 0.001))
  );
  const rawMax = roundCoins(
    Math.max(0.001, Math.min(10000, Number(base.maxCoins ?? fallbackFixedCoins) || rawMin))
  );
  const minCoins = Math.min(rawMin, rawMax);
  const maxCoins = Math.max(rawMin, rawMax);

  const cleanedPool = Array.isArray(base.customValues)
    ? Array.from(
        new Set(
          base.customValues
            .map((v) => roundCoins(Number(v)))
            .filter((v) => Number.isFinite(v) && v >= minCoins && v <= maxCoins)
        )
      )
        .sort((a, b) => a - b)
        .slice(0, 24)
    : [];

  const randomSeed = Math.max(
    1,
    Math.min(999999, Math.floor(Number(base.randomSeed ?? 777) || 777))
  );

  return {
    enabled,
    scheduleMode,
    minCoins,
    maxCoins,
    luckCurve,
    customValues: cleanedPool,
    dailyVarianceEnabled: base.dailyVarianceEnabled !== false,
    weeklyBoostEnabled: base.weeklyBoostEnabled !== false,
    randomSeed,
  };
}

/** Deterministic 32-bit FNV-1a hash -> [0, 1) unit float via Mulberry32 mixer. */
function hashToUnitFloat(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // Mulberry32 single step for crisp uniform dispersion
  let t = (h + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Generate clean stepped ladder if customValues is left empty. */
function buildAutoLadder(minCoins: number, maxCoins: number): number[] {
  if (maxCoins <= minCoins) return [roundCoins(minCoins)];
  const steps = 8;
  const set = new Set<number>([roundCoins(minCoins), roundCoins(maxCoins)]);
  for (let i = 1; i < steps - 1; i++) {
    const ratio = i / (steps - 1);
    // Slightly curved ladder so low decimals get fine granularity
    const val = roundCoins(minCoins + (maxCoins - minCoins) * Math.pow(ratio, 1.35));
    if (val >= minCoins && val <= maxCoins) set.add(val);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getCycleWaves(
  config: AdRewardRandomConfig,
  now = new Date()
): {
  dayKey: string;
  weekKey: string;
  dayBias: number;
  dayWaveLabelKh: string;
  weekBias: number;
  weekWaveLabelKh: string;
} {
  const dayKey = getUtcDateKey(now);
  const weekKey = getIsoWeekKey(now);
  const seed = config.randomSeed || 777;

  const dayRoll = hashToUnitFloat(`day-wave|${seed}|${dayKey}`);
  const weekRoll = hashToUnitFloat(`week-wave|${seed}|${weekKey}`);

  let dayBias = 1.0;
  let dayWaveLabelKh = 'ថ្ងៃធម្មតា (Normal Day)';
  if (config.dailyVarianceEnabled && (config.scheduleMode === 'daily' || config.scheduleMode === 'daily_weekly')) {
    if (dayRoll < 0.3) {
      dayBias = 1.38; // Higher exponent -> leans smaller (0.001..0.01)
      dayWaveLabelKh = 'ថ្ងៃសន្សំ (Micro Drops)';
    } else if (dayRoll < 0.72) {
      dayBias = 1.0;
      dayWaveLabelKh = 'ថ្ងៃស្តង់ដារ (Normal Luck)';
    } else if (dayRoll < 0.92) {
      dayBias = 0.78;
      dayWaveLabelKh = 'ថ្ងៃសំណាងល្អ (Lucky Day)';
    } else {
      dayBias = 0.62;
      dayWaveLabelKh = 'ថ្ងៃមហាសំណាង (Super Day)';
    }
  }

  let weekBias = 1.0;
  let weekWaveLabelKh = 'អាទិត្យធម្មតា (Standard Week)';
  if (config.weeklyBoostEnabled && (config.scheduleMode === 'weekly' || config.scheduleMode === 'daily_weekly')) {
    if (weekRoll < 0.32) {
      weekBias = 1.22;
      weekWaveLabelKh = 'អាទិត្យសន្សំ (Low Wave)';
    } else if (weekRoll < 0.74) {
      weekBias = 1.0;
      weekWaveLabelKh = 'អាទិត្យស្តង់ដារ (Normal Wave)';
    } else {
      weekBias = 0.76;
      weekWaveLabelKh = 'អាទិត្យសំណាងខ្ពស់ (Golden Week)';
    }
  }

  return { dayKey, weekKey, dayBias, dayWaveLabelKh, weekBias, weekWaveLabelKh };
}

export function getEffectiveAdRewardConfig(settings: ChannelSettings): {
  isRandom: boolean;
  fixedCoins: number;
  config: AdRewardRandomConfig;
  pool: number[];
} {
  const fixedCoins = roundCoins(
    Math.max(0.001, Math.min(10000, Number(settings.adRewardCoinsPerClick ?? 2) || 2))
  );

  // Backward-compatible: if an existing Firestore settings doc has no adRewardRandomConfig yet,
  // respect fixed mode so older configs behave consistently until Admin saves Random config.
  if (!settings.adRewardRandomConfig) {
    return {
      isRandom: false,
      fixedCoins,
      config: {
        ...DEFAULT_AD_REWARD_RANDOM_CONFIG,
        enabled: false,
        scheduleMode: 'fixed',
        minCoins: fixedCoins,
        maxCoins: fixedCoins,
        customValues: [fixedCoins],
      },
      pool: [fixedCoins],
    };
  }

  const config = sanitizeAdRewardRandomConfig(settings.adRewardRandomConfig, fixedCoins);
  const isRandom = config.enabled && config.scheduleMode !== 'fixed' && config.maxCoins > config.minCoins;
  const pool =
    config.customValues.length > 0
      ? config.customValues
      : buildAutoLadder(config.minCoins, config.maxCoins);

  return { isRandom, fixedCoins, config, pool };
}

export function getAdRewardDisplayMeta(
  settings: ChannelSettings,
  now = new Date()
): AdRewardDisplayMeta {
  const { isRandom, fixedCoins, config, pool } = getEffectiveAdRewardConfig(settings);
  const waves = getCycleWaves(config, now);

  const scheduleLabelKh =
    !isRandom
      ? 'ថេរ (Fixed)'
      : config.scheduleMode === 'daily'
      ? 'Random ប្រចាំថ្ងៃ'
      : config.scheduleMode === 'weekly'
      ? 'Random ប្រចាំអាទិត្យ'
      : 'Random ប្រចាំថ្ងៃ + អាទិត្យ';

  const minCoins = isRandom ? config.minCoins : fixedCoins;
  const maxCoins = isRandom ? config.maxCoins : fixedCoins;
  const rangeLabel = isRandom
    ? `${formatCoinAmount(minCoins)} ~ ${formatCoinAmount(maxCoins)}`
    : `+${formatCoinAmount(fixedCoins)}`;
  const shortBadge = isRandom
    ? `Random ${formatCoinAmount(minCoins)}~${formatCoinAmount(maxCoins)}`
    : `+${formatCoinAmount(fixedCoins)}`;

  return {
    isRandom,
    scheduleMode: isRandom ? config.scheduleMode : 'fixed',
    scheduleLabelKh,
    minCoins,
    maxCoins,
    fixedCoins,
    rangeLabel,
    shortBadge,
    dayKey: waves.dayKey,
    weekKey: waves.weekKey,
    dayWaveLabelKh: waves.dayWaveLabelKh,
    weekWaveLabelKh: waves.weekWaveLabelKh,
    effectivePool: pool,
  };
}

/**
 * Roll the Gold Coin reward for a specific User Account (`walletCode`), Ad (`adId`),
 * and daily click index (`clickIndex`) according to the active Daily/Weekly Random schedule.
 */
export function rollAdRewardForUser(params: {
  settings: ChannelSettings;
  walletCode: string;
  adId: string;
  clickIndex: number;
  now?: Date;
}): AdRewardRollResult {
  const now = params.now || new Date();
  const { isRandom, fixedCoins, config, pool } = getEffectiveAdRewardConfig(params.settings);
  const waves = getCycleWaves(config, now);

  if (!isRandom || pool.length <= 1) {
    const amount = isRandom ? pool[0] ?? config.minCoins : fixedCoins;
    return {
      amount: roundCoins(amount),
      isRandom: false,
      tier: 'medium',
      tierLabelKh: 'រង្វាន់ស្តង់ដារ',
      dayKey: waves.dayKey,
      weekKey: waves.weekKey,
      dayWaveLabelKh: waves.dayWaveLabelKh,
      weekWaveLabelKh: waves.weekWaveLabelKh,
      rangeMin: amount,
      rangeMax: amount,
    };
  }

  const cycleScope =
    config.scheduleMode === 'daily'
      ? waves.dayKey
      : config.scheduleMode === 'weekly'
      ? waves.weekKey
      : `${waves.dayKey}|${waves.weekKey}`;

  const cleanWallet = (params.walletCode || 'GUEST').trim().toUpperCase();
  const cleanAd = (params.adId || 'ad_default').trim().toLowerCase();
  const clickIdx = Math.max(0, Math.floor(params.clickIndex || 0));

  // Per-account luck aura for this cycle (gentle variation per user account!)
  const userAuraRoll = hashToUnitFloat(`user-aura|${config.randomSeed}|${cycleScope}|${cleanWallet}`);
  const userAuraBias = 0.8 + userAuraRoll * 0.45; // 0.80 (lucky user) .. 1.25 (quieter user)

  // Per-Ad luck aura for this cycle (some Ads drop more, some drop less!)
  const adAuraRoll = hashToUnitFloat(`ad-aura|${config.randomSeed}|${cycleScope}|${cleanAd}`);
  const adAuraBias = 0.78 + adAuraRoll * 0.5; // 0.78 (hot Ad) .. 1.28 (micro Ad)

  // Base exponent from Admin's luckCurve setting
  const baseExponent =
    config.luckCurve === 'conservative'
      ? 2.15
      : config.luckCurve === 'generous'
      ? 0.95
      : 1.45;

  // Combine Daily wave + Weekly wave + User account luck + Ad luck into effective skew
  const combinedExponent = Math.max(
    0.55,
    Math.min(3.8, baseExponent * waves.dayBias * waves.weekBias * userAuraBias * adAuraBias)
  );

  // Uniform random roll for this exact (cycle, wallet, ad, click)
  const u = hashToUnitFloat(
    `roll|${config.randomSeed}|${cycleScope}|${cleanWallet}|${cleanAd}|${clickIdx}`
  );
  const skewed = Math.pow(u, combinedExponent);

  const chosenIndex = Math.min(pool.length - 1, Math.floor(skewed * pool.length));
  const amount = roundCoins(pool[chosenIndex]);
  const relativePos = pool.length > 1 ? chosenIndex / (pool.length - 1) : 0.5;

  let tier: AdRewardLuckTier = 'small';
  let tierLabelKh = 'សំណាងធម្មតា';
  if (relativePos >= 0.92) {
    tier = 'jackpot';
    tierLabelKh = 'JACKPOT សំណាងធំ!';
  } else if (relativePos >= 0.72) {
    tier = 'lucky';
    tierLabelKh = 'សំណាងពិសេស!';
  } else if (relativePos >= 0.45) {
    tier = 'medium';
    tierLabelKh = 'សំណាងល្អ';
  } else if (relativePos >= 0.2) {
    tier = 'small';
    tierLabelKh = 'សំណាងធម្មតា';
  } else {
    tier = 'micro';
    tierLabelKh = 'សំណាងមីក្រូ';
  }

  return {
    amount,
    isRandom: true,
    tier,
    tierLabelKh,
    dayKey: waves.dayKey,
    weekKey: waves.weekKey,
    dayWaveLabelKh: waves.dayWaveLabelKh,
    weekWaveLabelKh: waves.weekWaveLabelKh,
    rangeMin: config.minCoins,
    rangeMax: config.maxCoins,
  };
}

export interface AdRewardPreviewRow {
  adLabel: string;
  userA: AdRewardRollResult;
  userB: AdRewardRollResult;
}

/** Generate a compact preview matrix for the Admin panel showing per-Ad & per-User variation. */
export function buildAdminRandomPreview(params: {
  config: AdRewardRandomConfig;
  fixedCoins: number;
  now?: Date;
}): {
  waves: ReturnType<typeof getCycleWaves>;
  rows: AdRewardPreviewRow[];
  pool: number[];
} {
  const now = params.now || new Date();
  const fakeSettings = {
    adRewardCoinsPerClick: params.fixedCoins,
    adRewardRandomConfig: params.config,
  } as ChannelSettings;

  const { config, pool } = getEffectiveAdRewardConfig(fakeSettings);
  const waves = getCycleWaves(config, now);
  const sampleAds = [
    { id: 'ad_banner_1', label: 'Banner Ad #1' },
    { id: 'ad_sponsor_2', label: 'Sponsor Ad #2' },
    { id: 'ad_promo_3', label: 'Promo Video #3' },
    { id: 'ad_distro_4', label: 'DistroKid Ad #4' },
  ];

  const rows: AdRewardPreviewRow[] = sampleAds.map((ad, idx) => ({
    adLabel: ad.label,
    userA: rollAdRewardForUser({
      settings: fakeSettings,
      walletCode: 'GLD-USER-1042',
      adId: ad.id,
      clickIndex: idx,
      now,
    }),
    userB: rollAdRewardForUser({
      settings: fakeSettings,
      walletCode: 'GLD-USER-8891',
      adId: ad.id,
      clickIndex: idx,
      now,
    }),
  }));

  return { waves, rows, pool };
}
