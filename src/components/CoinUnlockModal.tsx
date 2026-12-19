import React, { useState } from 'react';
import { Coins, CreditCard, Crown, Flame, LockOpen, Sparkles, UserPlus, X } from 'lucide-react';
import type { ChannelSettings, UserWallet, WatchTarget } from '../types/models';

interface CoinUnlockModalProps {
  target: WatchTarget | null;
  wallet: UserWallet | null;
  settings: ChannelSettings;
  onClose: () => void;
  onConfirmUnlock: (target: WatchTarget) => Promise<void>;
  onOpenTopUp: () => void;
  onOpenEarnAds: () => void;
  onOpenInvite: () => void;
  onOpenVip: () => void;
}

export const CoinUnlockModal: React.FC<CoinUnlockModalProps> = ({
  target,
  wallet,
  settings,
  onClose,
  onConfirmUnlock,
  onOpenTopUp,
  onOpenEarnAds,
  onOpenInvite,
  onOpenVip,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!target) return null;

  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const cost = Math.max(1, Math.floor(Number(target.coinPrice) || 0));
  const originalCost = target.originalCoinPrice && target.originalCoinPrice > cost ? target.originalCoinPrice : null;
  const savedCoins = originalCost ? originalCost - cost : 0;
  const balance = wallet?.balance || 0;
  const hasEnough = balance >= cost;
  const shortfall = Math.max(0, cost - balance);
  const rewardPerFriend = Math.max(0, Number(settings.referralRewardCoins ?? 10) || 0);
  const adRewardPerClick = Math.max(1, Math.floor(Number(settings.adRewardCoinsPerClick ?? 2) || 2));
  const adRewardEnabled = settings.adRewardEnabled !== false;
  const topUpEnabled = settings.coinTopUpEnabled !== false;

  const handleUnlock = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirmUnlock(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Unlock video with Gold Coins"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ដោះសោដោយ{coinLabel}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {originalCost && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400">
                <Flame className="w-4 h-4" />
                Event បញ្ចុះតម្លៃ {target.discountLabel || ''}
              </span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                សន្សំបាន {savedCoins.toLocaleString()} {coinLabel}
              </span>
            </div>
          )}

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              វីដេអូដែលត្រូវដោះសោ (Video)
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              {target.episodeTitle ? `${target.movieTitle} · ${target.episodeTitle}` : target.movieTitle}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div
              className={`rounded-xl border p-3 ${
                originalCost
                  ? 'border-rose-500/35 bg-rose-500/10'
                  : 'border-amber-500/35 bg-amber-500/10'
              }`}
            >
              <div
                className={`text-[11px] ${
                  originalCost ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-300'
                }`}
              >
                {originalCost ? 'តម្លៃ Event (Sale Price)' : 'តម្លៃដោះសោ (Price)'}
              </div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 flex items-center justify-center gap-1.5 ${
                  originalCost ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {originalCost && (
                  <span className="text-xs line-through opacity-60 text-slate-500 dark:text-slate-400">
                    {originalCost.toLocaleString()}
                  </span>
                )}
                <span>
                  {cost.toLocaleString()} {coinLabel}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">សមតុល្យអ្នក (Balance)</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                  hasEnough ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                }`}
              >
                {balance.toLocaleString()} {coinLabel}
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          {hasEnough ? (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                បន្ទាប់ពីដោះសោ សមតុល្យនៅសល់៖{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {(balance - cost).toLocaleString()} {coinLabel}
                </strong>
                ។ អ្នកអាចទស្សនារឿងនេះបានរហូត!
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnlock()}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold transition-colors disabled:opacity-50"
              >
                <LockOpen className="w-4 h-4" />
                {busy
                  ? 'Unlocking...'
                  : `ដោះសោឥឡូវនេះ (-${cost.toLocaleString()} ${coinLabel})`}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 text-center">
                {coinLabel}មិនគ្រប់គ្រាន់ទេ! អ្នកត្រូវការ{' '}
                <strong className="font-mono">{shortfall.toLocaleString()} {coinLabel}</strong> បន្ថែមទៀត។
              </div>
              {topUpEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTopUp();
                  }}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-bold transition-colors"
                >
                  <CreditCard className="w-4 h-4" />
                  បញ្ចូល{coinLabel} (Top-Up KHQR)
                </button>
              )}
              {adRewardEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEarnAds();
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  រក{coinLabel}ឥតគិតថ្លៃពីការមើល Ads (+{adRewardPerClick} {coinLabel}/ដង)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInvite();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs sm:text-sm font-bold transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                ណែនាំមិត្តភក្តិដើម្បីរក{coinLabel} (+{rewardPerFriend} {coinLabel}/ម្នាក់)
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVip();
                }}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold transition-colors"
              >
                <Crown className="w-4 h-4" />
                ឬ ទិញ VIP ដើម្បីមើលរឿងទាំងអស់ដោយឥតគិតកាក់
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
