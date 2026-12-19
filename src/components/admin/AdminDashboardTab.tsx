import React, { useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Database,
  Film,
  MousePointerClick,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  saveChannelSettings,
  seedStarterChannelData,
  syncQuotaMetricToFirestore,
} from '../../lib/firestoreService';
import {
  clearAllCachedCollections,
  computeQuotaSummary,
  formatBytes,
  resetDailyQuotaCounters,
  SPARK_LIMITS,
  type DailyQuotaUsage,
} from '../../lib/quotaGuard';
import type {
  AdItem,
  ChannelSettings,
  Movie,
  PromoVideoItem,
  SponsorItem,
  VipPassItem,
  VipRequestItem,
} from '../../types/models';

interface AdminDashboardTabProps {
  settings: ChannelSettings;
  movies: Movie[];
  ads: AdItem[];
  sponsors: SponsorItem[];
  promoVideos: PromoVideoItem[];
  vipRequests: VipRequestItem[];
  vipPasses: VipPassItem[];
  quotaUsage: DailyQuotaUsage;
  estimatedStorageBytes: number;
  onJumpToVip: () => void;
  onJumpToPostMovie: () => void;
}

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  settings,
  movies,
  ads,
  sponsors,
  promoVideos,
  vipRequests,
  vipPasses,
  quotaUsage,
  estimatedStorageBytes,
  onJumpToVip,
  onJumpToPostMovie,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const summary = computeQuotaSummary(
    { ...quotaUsage, estimatedStorageBytes },
    settings.safeModeAutoThreshold
  );

  const nowMs = Date.now();
  const activeVipsCount = vipPasses.filter(
    (p) => p.status === 'active' && p.expiresAtMs > nowMs
  ).length;
  const pendingPaymentsCount = vipRequests.filter((r) => r.status === 'pending').length;
  const totalClicks =
    ads.reduce((s, a) => s + (a.clicks || 0), 0) +
    sponsors.reduce((s, sp) => s + (sp.clicks || 0), 0) +
    promoVideos.reduce((s, p) => s + (p.clicks || 0), 0);

  const effectiveSafeMode = settings.safeModeEnabled || summary.autoSafeModeTriggered;

  const handleToggleSafeMode = async () => {
    setBusyAction('safemode');
    setFeedback(null);
    try {
      await saveChannelSettings({
        ...settings,
        safeModeEnabled: !settings.safeModeEnabled,
      });
      setFeedback(
        !settings.safeModeEnabled
          ? 'Quota Safe Mode enabled: view/click writes paused & visitors switched to cached read-only mode.'
          : 'Manual Safe Mode disabled: real-time listeners and counters resumed.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update Safe Mode.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleThresholdUpdate = async (threshold: number, cacheTtlMinutes: number) => {
    setBusyAction('threshold');
    try {
      await saveChannelSettings({
        ...settings,
        safeModeAutoThreshold: threshold,
        cacheTtlMinutes,
      });
      setFeedback(`Auto-pause threshold saved (${threshold}% · ${cacheTtlMinutes}m cache TTL).`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update threshold.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncQuota = async () => {
    setBusyAction('sync');
    try {
      await syncQuotaMetricToFirestore(estimatedStorageBytes, settings.safeModeAutoThreshold);
      setFeedback('Daily quota snapshot synced to Firestore quota_metrics.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to sync quota metric.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeedStarter = async () => {
    setBusyAction('seed');
    setFeedback(null);
    try {
      await seedStarterChannelData();
      setFeedback(
        'Starter Khmer/English cinema catalog (4 movies/series, 2 ads, 1 sponsor, 1 promo video, 2 notifications) published to Firestore!'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to load starter catalog.');
    } finally {
      setBusyAction(null);
    }
  };

  const barColor = (pct: number) => {
    if (pct >= 95) return 'bg-rose-500';
    if (pct >= 85) return 'bg-orange-500';
    if (pct >= 70) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="space-y-6">
      {/* Permanent Spark Free Plan Protection Banner */}
      <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
          <div>
            <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Spark Free Plan Protection Active — No Auto-Upgrade / No Billing
            </div>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
              Strictly client-side Firestore SDK + Base64 compressed imagery + GitHub Actions free backups. Zero Cloud Functions or Blaze billing APIs.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onJumpToPostMovie}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            Post Movie / Series
          </button>
          <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            $0.00 / mo
          </span>
        </div>
      </div>

      {/* Automatic 70% / 85% / 95% Threshold Warning Alerts */}
      {summary.alertLevel === 'critical_95' && (
        <div className="rounded-2xl border border-rose-500/45 bg-rose-500/15 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-rose-900 dark:text-rose-200">
            <strong>95% Critical Quota Alert — Automatic Safe Mode Engaged:</strong> Daily Spark Free Plan usage reached{' '}
            <span className="font-mono font-bold">{summary.maxPct.toFixed(1)}%</span>. View/click writes and receipt uploads are paused automatically, and public feeds are served from localStorage cache.
          </div>
        </div>
      )}

      {summary.alertLevel === 'urgent_85' && (
        <div className="rounded-2xl border border-orange-500/45 bg-orange-500/15 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-orange-900 dark:text-orange-200">
            <strong>85% Urgent Quota Alert:</strong> Daily estimated usage reached{' '}
            <span className="font-mono font-bold">{summary.maxPct.toFixed(1)}%</span>. Limit heavy writes and keep Quota Safe Mode enabled until midnight Pacific reset.
          </div>
        </div>
      )}

      {summary.alertLevel === 'warn_70' && (
        <div className="rounded-2xl border border-amber-500/45 bg-amber-500/15 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>70% Caution Warning:</strong> Estimated Spark Free Plan quota reached{' '}
            <span className="font-mono font-bold">{summary.maxPct.toFixed(1)}%</span>. Client caching is reducing redundant reads.
          </div>
        </div>
      )}

      {/* 1-Click Starter Catalog CTA when Firestore is empty */}
      {movies.length === 0 && (
        <div className="rounded-2xl border border-[#2AABEE]/40 bg-[#2AABEE]/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
              <span>Your Firestore Channel Is Empty</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Publish the starter Khmer &amp; English movies, series episodes, Pre-Link Ad, Sponsor, and Notification Bell alerts to Firestore in 1 click.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction === 'seed'}
            onClick={handleSeedStarter}
            className="px-4 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {busyAction === 'seed' ? 'Publishing...' : 'Publish Starter Catalog'}
          </button>
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onJumpToPostMovie}
          className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-[#2AABEE]/50 p-4 space-y-1.5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Movies &amp; Series</span>
            <Film className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {movies.length.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#0088CC] dark:text-[#2AABEE] font-medium">
            + Post new movie / series →
          </div>
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active VIP Passes</span>
            <Crown className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {activeVipsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {vipPasses.length} total codes issued
          </div>
        </div>

        <button
          type="button"
          onClick={onJumpToVip}
          className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-[#2AABEE]/50 p-4 space-y-1.5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pending QR Payments</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                pendingPaymentsCount > 0 ? 'text-rose-500' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {pendingPaymentsCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-[#0088CC] dark:text-[#2AABEE] font-medium">
            {pendingPaymentsCount > 0 ? 'Review receipts now →' : 'All caught up'}
          </div>
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Monetization Clicks</span>
            <MousePointerClick className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {totalClicks.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {ads.length} ads · {sponsors.length} sponsors · {promoVideos.length} promos
          </div>
        </div>
      </div>

      {/* Live Spark Quota Guard & Circuit Breaker Panel */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
              <span>Firebase Spark Free-Tier Quota Guard ({summary.usage.dateKey})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tracks daily estimated Reads, Writes, Deletes, and Storage with automatic circuit breaker at 70% / 85% / 95%.
            </p>
          </div>

          <button
            type="button"
            disabled={busyAction === 'safemode'}
            onClick={handleToggleSafeMode}
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              effectiveSafeMode
                ? 'bg-rose-500 hover:bg-rose-600 text-white'
                : 'bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white'
            }`}
          >
            {effectiveSafeMode ? 'Safe Mode: ON (Click to Resume)' : 'Enable Quota Safe Mode'}
          </button>
        </div>

        {/* 4 Progress Bars */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              label: 'Daily Reads',
              used: summary.usage.reads.toLocaleString(),
              cap: SPARK_LIMITS.READS_PER_DAY.toLocaleString(),
              pct: summary.readsPct,
            },
            {
              label: 'Daily Writes',
              used: summary.usage.writes.toLocaleString(),
              cap: SPARK_LIMITS.WRITES_PER_DAY.toLocaleString(),
              pct: summary.writesPct,
            },
            {
              label: 'Daily Deletes',
              used: summary.usage.deletes.toLocaleString(),
              cap: SPARK_LIMITS.DELETES_PER_DAY.toLocaleString(),
              pct: summary.deletesPct,
            },
            {
              label: 'Estimated Storage',
              used: formatBytes(estimatedStorageBytes),
              cap: '1.00 GB',
              pct: summary.storagePct,
            },
          ].map((meter) => (
            <div key={meter.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {meter.label}
                </span>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {meter.used} / {meter.cap} ({meter.pct.toFixed(1)}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-200 dark:bg-[#0E1621] overflow-hidden relative">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColor(meter.pct)}`}
                  style={{ width: `${Math.max(2, meter.pct)}%` }}
                />
                {/* 70 / 85 / 95 tick markers */}
                <span className="absolute top-0 bottom-0 left-[70%] w-px bg-amber-500/60" />
                <span className="absolute top-0 bottom-0 left-[85%] w-px bg-orange-500/60" />
                <span className="absolute top-0 bottom-0 left-[95%] w-px bg-rose-500/70" />
              </div>
            </div>
          ))}
        </div>

        {/* Auto-Pause Circuit Breaker Settings */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <span>Auto-Pause at:</span>
              <select
                value={settings.safeModeAutoThreshold}
                onChange={(e) =>
                  void handleThresholdUpdate(Number(e.target.value), settings.cacheTtlMinutes || 20)
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] font-mono"
              >
                <option value={70}>70% (Conservative)</option>
                <option value={80}>80%</option>
                <option value={85}>85% (Recommended)</option>
                <option value={90}>90%</option>
                <option value={95}>95% (Critical Only)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <span>Safe Mode Cache TTL:</span>
              <select
                value={settings.cacheTtlMinutes || 20}
                onChange={(e) =>
                  void handleThresholdUpdate(settings.safeModeAutoThreshold, Number(e.target.value))
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] font-mono"
              >
                <option value={15}>15 minutes</option>
                <option value={20}>20 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction === 'sync'}
              onClick={handleSyncQuota}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync to Firestore
            </button>
            <button
              type="button"
              onClick={() => {
                clearAllCachedCollections();
                setFeedback('Cleared localStorage catalog caches.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-medium"
            >
              Clear Cache
            </button>
            <button
              type="button"
              onClick={() => {
                resetDailyQuotaCounters();
                setFeedback('Reset local daily counter estimate.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Reset Local Counter
            </button>
          </div>
        </div>

        {feedback && (
          <div className="text-xs text-[#0088CC] dark:text-[#2AABEE] font-medium">{feedback}</div>
        )}
      </div>
    </div>
  );
};
