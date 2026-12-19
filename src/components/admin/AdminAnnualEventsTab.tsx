import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Coins,
  Crown,
  Gift,
  Hash,
  PartyPopper,
  RefreshCw,
  Save,
  Shuffle,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  evaluateAnnualGiveawaySchedule,
  evaluateAnnualSubscriptionDiscount,
  formatAnnualCountdownKhmer,
  formatAnnualScheduleDate,
  generateRandomGiveawayDistribution,
  normalizeAnnualGiveaway,
  normalizeAnnualSubDiscount,
} from '../../lib/annualEventsEngine';
import { executeAnnualGiveawayAdmin, saveChannelSettings } from '../../lib/firestoreService';
import {
  RECOMMENDED_ANNUAL_GIVEAWAY_PRESETS,
  RECOMMENDED_ANNUAL_SUB_PRESETS,
} from '../../lib/seedData';
import type {
  AnnualCoinGiveawayConfig,
  AnnualGiveawayRound,
  AnnualSubscriptionDiscountConfig,
  ChannelSettings,
  UserWallet,
} from '../../types/models';

interface AdminAnnualEventsTabProps {
  settings: ChannelSettings;
  wallets: UserWallet[];
  giveawayRounds: AnnualGiveawayRound[];
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export const AdminAnnualEventsTab: React.FC<AdminAnnualEventsTabProps> = ({
  settings,
  wallets,
  giveawayRounds,
  onNotify,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subConfig, setSubConfig] = useState<AnnualSubscriptionDiscountConfig>(() =>
    normalizeAnnualSubDiscount(settings.annualSubscriptionDiscount)
  );
  const [giveawayConfig, setGiveawayConfig] = useState<AnnualCoinGiveawayConfig>(() =>
    normalizeAnnualGiveaway(settings.annualCoinGiveaway)
  );
  const [saving, setSaving] = useState(false);
  const [runningDraw, setRunningDraw] = useState(false);
  const [previewTick, setPreviewTick] = useState(0);

  useEffect(() => {
    setSubConfig(normalizeAnnualSubDiscount(settings.annualSubscriptionDiscount));
    setGiveawayConfig(normalizeAnnualGiveaway(settings.annualCoinGiveaway));
  }, [settings.annualSubscriptionDiscount, settings.annualCoinGiveaway]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const evalSub = useMemo(
    () => evaluateAnnualSubscriptionDiscount(subConfig, settings.monthlyVipPrice, nowMs),
    [subConfig, settings.monthlyVipPrice, nowMs]
  );
  const evalGiveaway = useMemo(
    () => evaluateAnnualGiveawaySchedule(giveawayConfig, giveawayRounds, nowMs),
    [giveawayConfig, giveawayRounds, nowMs]
  );

  // Live simulation preview of how 100% of totalPoolCoins splits randomly across winners
  const sampleSplit = useMemo(() => {
    void previewTick;
    const mockOrRealWallets: UserWallet[] =
      wallets.filter((w) => !w.isWalletFrozen && w.shortCode).length > 0
        ? wallets
        : Array.from({ length: Math.min(20, Math.max(5, giveawayConfig.winnerCount)) }, (_, i) => ({
            id: `sim_${i}`,
            walletCode: `SIM-${i}`,
            shortCode: String(1000 + ((i * 733) % 9000)),
            deviceId: `sim_${i}`,
            balance: 0,
            totalEarned: 0,
            totalSpent: 0,
            referralCount: 0,
            unlockedItems: [],
            recentTransactions: [],
          }));
    return generateRandomGiveawayDistribution(mockOrRealWallets, giveawayConfig);
  }, [wallets, giveawayConfig, previewTick]);

  const eligibleUserCount = useMemo(
    () => wallets.filter((w) => !w.isWalletFrozen).length,
    [wallets]
  );

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveChannelSettings({
        ...settings,
        annualSubscriptionDiscount: normalizeAnnualSubDiscount(subConfig),
        annualCoinGiveaway: normalizeAnnualGiveaway(giveawayConfig),
      });
      onNotify('បានរក្សាទុកការកំណត់ Event ប្រចាំឆ្នាំទាំងពីរជោគជ័យ!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save annual event settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExecuteGiveawayNow = async () => {
    if (eligibleUserCount === 0) {
      onNotify('មិនទាន់មានអ្នកប្រើប្រាស់ក្នុងប្រព័ន្ធសម្រាប់ចាប់រង្វាន់ទេ។', 'error');
      return;
    }
    setRunningDraw(true);
    try {
      const targetYear = evalGiveaway.targetYear || new Date().getFullYear();
      const round = await executeAnnualGiveawayAdmin({
        config: giveawayConfig,
        wallets,
        year: targetYear,
      });
      onNotify(
        `ចែកកាក់មាសប្រចាំឆ្នាំ ${round.year} ជោគជ័យ! សរុប ${round.totalDistributedCoins.toLocaleString()} ${coinLabel} ជូនអ្នកឈ្នះ ${round.actualWinnerCount} នាក់ (Pop-Up លោតជូនពួកគាត់ភ្លាមៗ)!`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'មិនអាចដំណើរការចែកកាក់មាសប្រចាំឆ្នាំបានទេ។', 'error');
    } finally {
      setRunningDraw(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveAll} className="space-y-6">
        {/* ==================== SECTION 1: ANNUAL MONTHLY VIP DISCOUNT ==================== */}
        <section className="rounded-2xl border border-amber-500/35 bg-white dark:bg-[#17212B] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  ១. Event បញ្ចុះតម្លៃ Subscription VIP ប្រចាំខែចុងឆ្នាំ (រៀងរាល់ 31 ធ្នូ · ម៉ោង 12:00 PM)
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                កំណត់ % បញ្ចុះតម្លៃដោយសេរី, Random ស្វ័យប្រវត្តិ ឬតាមការ Recommended ហើយវានឹងដំណើរការដោយស្វ័យប្រវត្តិរៀងរាល់ឆ្នាំ!
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={subConfig.enabled}
                onChange={(e) => setSubConfig({ ...subConfig, enabled: e.target.checked })}
                className="h-4 w-4 accent-amber-500"
              />
              បើក Event ប្រចាំឆ្នាំ
            </label>
          </div>

          {/* Live Status Preview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-50 dark:bg-[#0E1621] p-3.5 border border-slate-200 dark:border-white/10">
            <div>
              <div className="text-[11px] text-slate-500">ស្ថានភាពបច្ចុប្បន្ន</div>
              <div className="mt-0.5 text-sm font-bold text-amber-600 dark:text-amber-300">
                {evalSub.status === 'active'
                  ? `កំពុងដំណើរការ LIVE (-${evalSub.discountPercent}%)`
                  : evalSub.status === 'upcoming'
                    ? `ជិតដល់ថ្ងៃចុងឆ្នាំ (${evalSub.year})`
                    : 'បានបិទបណ្តោះអាសន្ន'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                {formatAnnualScheduleDate(
                  subConfig.eventMonth,
                  subConfig.eventDay,
                  subConfig.eventHour,
                  subConfig.eventMinute
                )}{' '}
                ({subConfig.durationHours}h)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">តម្លៃ Monthly VIP ពេល Event</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-base font-mono font-black text-emerald-600 dark:text-emerald-400">
                  {Math.max(
                    0.01,
                    Math.round(settings.monthlyVipPrice * (1 - evalSub.discountPercent / 100) * 100) / 100
                  )}{' '}
                  {settings.monthlyVipCurrency || 'USD'}
                </span>
                <span className="text-xs font-mono line-through text-slate-400">
                  {settings.monthlyVipPrice} {settings.monthlyVipCurrency || 'USD'}
                </span>
                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  -{evalSub.discountPercent}%
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {evalSub.status === 'active' ? 'នៅសល់ពេលបញ្ចប់' : 'រាប់ថយក្រោយដល់ថ្ងៃបើក'}
              </div>
              <div className="mt-0.5 text-sm font-mono font-bold text-[#0088CC] dark:text-[#2AABEE]">
                {formatAnnualCountdownKhmer(
                  evalSub.status === 'active' ? evalSub.endMs : evalSub.startMs,
                  nowMs
                )}
              </div>
            </div>
          </div>

          {/* Recommended Presets */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              ជ្រើសរើសតាមការ Recommended រហ័ស:
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {RECOMMENDED_ANNUAL_SUB_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSubConfig((prev) => normalizeAnnualSubDiscount({ ...prev, ...preset.patch }))}
                  className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-amber-500/60 p-3 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{preset.label}</span>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300 shrink-0">
                      {preset.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Detailed Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">ចំណងជើង Event</span>
              <input
                type="text"
                value={subConfig.title}
                onChange={(e) => setSubConfig({ ...subConfig, title: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">របៀបកំណត់ % បញ្ចុះតម្លៃ</span>
              <select
                value={subConfig.discountMode}
                onChange={(e) =>
                  setSubConfig({
                    ...subConfig,
                    discountMode: e.target.value as AnnualSubscriptionDiscountConfig['discountMode'],
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2"
              >
                <option value="recommended_auto">Recommended Auto Random (លេខគត់ 5% ស្អាត)</option>
                <option value="random_range">Random % ដោយស្វ័យប្រវត្តិក្នុងចន្លោះ Min–Max</option>
                <option value="custom_percent">កំណត់ % ដោយសេរី (Custom Fixed %)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {subConfig.discountMode === 'custom_percent' ? (
              <label className="space-y-1 col-span-2">
                <span className="font-semibold text-slate-700 dark:text-slate-300">បញ្ចុះតម្លៃ (%)</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={subConfig.customPercent}
                  onChange={(e) =>
                    setSubConfig({ ...subConfig, customPercent: Math.max(1, Math.min(90, Number(e.target.value) || 1)) })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono font-bold"
                />
              </label>
            ) : (
              <>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Min %</span>
                  <input
                    type="number"
                    min={5}
                    max={80}
                    value={subConfig.randomMinPercent}
                    onChange={(e) =>
                      setSubConfig({ ...subConfig, randomMinPercent: Math.max(5, Math.min(80, Number(e.target.value) || 5)) })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Max %</span>
                  <input
                    type="number"
                    min={5}
                    max={90}
                    value={subConfig.randomMaxPercent}
                    onChange={(e) =>
                      setSubConfig({ ...subConfig, randomMaxPercent: Math.max(5, Math.min(90, Number(e.target.value) || 5)) })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono"
                  />
                </label>
              </>
            )}

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">ខែ / ថ្ងៃ</span>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={subConfig.eventMonth}
                  onChange={(e) => setSubConfig({ ...subConfig, eventMonth: Number(e.target.value) || 12 })}
                  className="w-1/2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-2 py-2 font-mono text-center"
                  title="Month (12 = Dec)"
                />
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={subConfig.eventDay}
                  onChange={(e) => setSubConfig({ ...subConfig, eventDay: Number(e.target.value) || 31 })}
                  className="w-1/2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-2 py-2 font-mono text-center"
                  title="Day (31)"
                />
              </div>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">ម៉ោង (24h)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={subConfig.eventHour}
                onChange={(e) => setSubConfig({ ...subConfig, eventHour: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">រយៈពេល (ម៉ោង)</span>
              <input
                type="number"
                min={1}
                max={744}
                value={subConfig.durationHours}
                onChange={(e) => setSubConfig({ ...subConfig, durationHours: Number(e.target.value) || 24 })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono"
              />
            </label>
          </div>
        </section>

        {/* ==================== SECTION 2: ANNUAL GOLD COIN GIVEAWAY ==================== */}
        <section className="rounded-2xl border border-[#2AABEE]/35 bg-white dark:bg-[#17212B] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <PartyPopper className="w-5 h-5 text-[#2AABEE]" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  ២. កម្មវិធីចែកកាក់មាសប្រចាំឆ្នាំចុងឆ្នាំ (31 ធ្នូ · ម៉ោង 12:00 ថ្ងៃត្រង់)
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Admin ដាក់ចំនួនកាក់មាសសរុប និងកំណត់ចំនួនអ្នកឈ្នះ — ប្រព័ន្ធ Random ចែកកាក់អោយអ្នកឈ្នះតាមកូដ ៤ ខ្ទង់ (ខ្លះបានច្រើន ខ្លះបានតិច) អស់ 100% គ្មានសល់ និងលោត Pop-Up ជូនអ្នកឈ្នះចុចទទួល!
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={giveawayConfig.enabled}
                onChange={(e) => setGiveawayConfig({ ...giveawayConfig, enabled: e.target.checked })}
                className="h-4 w-4 accent-[#2AABEE]"
              />
              បើកកម្មវិធីចែកកាក់ប្រចាំឆ្នាំ
            </label>
          </div>

          {/* Presets */}
          <div className="flex flex-wrap gap-2">
            {RECOMMENDED_ANNUAL_GIVEAWAY_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setGiveawayConfig((prev) => ({
                    ...prev,
                    totalPoolCoins: p.pool,
                    winnerCount: p.winners,
                    minCoinsPerWinner: p.minCoins,
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-[#2AABEE] px-3 py-1.5 text-xs font-semibold"
              >
                <Coins className="w-3.5 h-3.5 text-amber-500" />
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                ចំនួន{coinLabel}ដាក់ចែកសរុប (Pool)
              </span>
              <input
                type="number"
                min={1}
                max={100000000}
                value={giveawayConfig.totalPoolCoins}
                onChange={(e) =>
                  setGiveawayConfig({ ...giveawayConfig, totalPoolCoins: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full rounded-xl border border-amber-500/40 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono text-sm font-black text-amber-600 dark:text-amber-300"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                ចំនួនអ្នកឈ្នះ Random (នាក់)
              </span>
              <input
                type="number"
                min={1}
                max={500}
                value={giveawayConfig.winnerCount}
                onChange={(e) =>
                  setGiveawayConfig({ ...giveawayConfig, winnerCount: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono text-sm font-bold"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                កាក់អប្បបរមាក្នុង ១ នាក់
              </span>
              <input
                type="number"
                min={1}
                max={1000000}
                value={giveawayConfig.minCoinsPerWinner}
                onChange={(e) =>
                  setGiveawayConfig({ ...giveawayConfig, minCoinsPerWinner: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono text-sm"
              />
            </label>

            <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 p-2.5 flex flex-col justify-center">
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#2AABEE]" /> អ្នកប្រើប្រាស់សរុប
              </span>
              <span className="text-base font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {eligibleUserCount} នាក់
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">ចំណងជើងកម្មវិធី</span>
              <input
                type="text"
                value={giveawayConfig.title}
                onChange={(e) => setGiveawayConfig({ ...giveawayConfig, title: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">សារជូនដំណឹងលើ Pop-Up អ្នកឈ្នះ</span>
              <input
                type="text"
                value={giveawayConfig.messageTemplate}
                onChange={(e) => setGiveawayConfig({ ...giveawayConfig, messageTemplate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2"
              />
            </label>
          </div>

          {/* Live Random Split Simulation Preview */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Shuffle className="w-4 h-4 text-[#2AABEE]" />
                គំរូការចែក Random 100% នៃ {giveawayConfig.totalPoolCoins.toLocaleString()} {coinLabel} (សល់ 0)
              </div>
              <button
                type="button"
                onClick={() => setPreviewTick((t) => t + 1)}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-semibold"
              >
                <RefreshCw className="w-3 h-3" />
                សាក Random ម្តងទៀត
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sampleSplit.allocations.slice(0, 14).map((a, idx) => (
                <span
                  key={`${a.shortCode}_${idx}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono text-[11px] text-amber-700 dark:text-amber-300"
                >
                  #{a.shortCode}: <strong>+{a.amount.toLocaleString()}</strong>
                </span>
              ))}
              {sampleSplit.allocations.length > 14 && (
                <span className="px-2 py-1 text-[11px] text-slate-500">
                  +{sampleSplit.allocations.length - 14} នាក់ទៀត...
                </span>
              )}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
              សរុបចែកចេញ: {sampleSplit.totalDistributedCoins.toLocaleString()} / {sampleSplit.totalPoolCoins.toLocaleString()} {coinLabel} (ចែកអស់ 100%)
            </div>
          </div>

          {/* Save + Run Giveaway Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#2AABEE]" />
              {evalGiveaway.status === 'due_now' ? (
                <span className="font-bold text-amber-500">
                  ដល់ម៉ោងចែកកាក់មាសប្រចាំឆ្នាំ {evalGiveaway.targetYear} ហើយ!
                </span>
              ) : (
                <span>
                  កាលវិភាគបន្ទាប់ ({evalGiveaway.targetYear}):{' '}
                  <strong className="font-mono">
                    {formatAnnualScheduleDate(
                      giveawayConfig.eventMonth,
                      giveawayConfig.eventDay,
                      giveawayConfig.eventHour,
                      giveawayConfig.eventMinute
                    )}
                  </strong>{' '}
                  ({formatAnnualCountdownKhmer(evalGiveaway.scheduledAtMs, nowMs)})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ទាំងអស់'}
              </button>

              <button
                type="button"
                disabled={runningDraw || eligibleUserCount === 0}
                onClick={() => void handleExecuteGiveawayNow()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:brightness-110 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-md disabled:opacity-50"
              >
                <Gift className="w-4 h-4" />
                {runningDraw
                  ? 'កំពុង Random & ផ្ញើកាក់មាស...'
                  : `ចែក ${giveawayConfig.totalPoolCoins.toLocaleString()} ${coinLabel} ឥឡូវនេះ (Random Draw)`}
              </button>
            </div>
          </div>
        </section>
      </form>

      {/* ==================== PAST GIVEAWAY ROUNDS HISTORY ==================== */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          ប្រវត្តិការចែកកាក់មាសប្រចាំឆ្នាំ ({giveawayRounds.length})
        </h3>
        {giveawayRounds.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            មិនទាន់មានកំណត់ត្រាចាប់រង្វាន់ប្រចាំឆ្នាំនៅឡើយទេ។
          </p>
        ) : (
          <div className="space-y-3">
            {giveawayRounds.map((round) => (
              <div
                key={round.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      ឆ្នាំ {round.year} · {round.title}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-300">
                    {round.totalDistributedCoins.toLocaleString()} {coinLabel} · {round.actualWinnerCount} អ្នកឈ្នះ
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {round.winners.slice(0, 24).map((w) => (
                    <span
                      key={w.transferId}
                      className="inline-flex items-center gap-1 rounded bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 px-2 py-0.5 font-mono text-[11px]"
                    >
                      <Hash className="w-3 h-3 text-amber-500" />
                      {w.shortCode}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        +{w.amount.toLocaleString()}
                      </strong>
                    </span>
                  ))}
                  {round.winners.length > 24 && (
                    <span className="text-[11px] text-slate-500">+{round.winners.length - 24} នាក់ទៀត</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
