import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Dices,
  Disc3,
  ExternalLink,
  Film,
  Gift,
  Hash,
  History,
  KeyRound,
  Megaphone,
  Play,
  QrCode,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  claimAdRewardCoins,
  ensureUserWalletAndClaimReferral,
  lookupWalletByCode,
  submitCoinTopUpRequest,
} from '../lib/firestoreService';
import {
  buildChannelInviteLink,
  getLastAdRewardMs,
  savePendingTopUpRequestId,
  saveWalletCode,
  setLastAdRewardMs,
} from '../lib/deviceVip';
import { sanitizeExternalUrl, sanitizeImageSrc } from '../lib/imageUtils';
import { getTodayDateKey } from '../lib/quotaGuard';
import { RECOMMENDED_COIN_TOPUP_PACKAGES } from '../lib/seedData';
import { formatCoinAmount, getAdRewardDisplayMeta } from '../lib/adRewardEngine';
import { isItemScheduledNow } from './AdCreativeSlot';
import { ImageSourceInput } from './ImageSourceInput';
import { SocialInviteShareBar } from './SocialInviteShareBar';
import type {
  AdItem,
  ChannelSettings,
  CoinTopUpPackage,
  CoinTopUpRequestItem,
  DistroKidPromoCard,
  Movie,
  PromoVideoItem,
  SponsorItem,
  UserWallet,
} from '../types/models';

export type WalletModalTab = 'topup' | 'earn_ads' | 'invite' | 'report' | 'restore';

interface AdMissionItem {
  id: string;
  kind: 'ad' | 'sponsor' | 'promo' | 'distrokid';
  badge: string;
  title: string;
  subtitle: string;
  url: string;
  imageUrl?: string;
  raw: AdItem | SponsorItem | PromoVideoItem | DistroKidPromoCard;
}

interface CoinWalletModalProps {
  isOpen: boolean;
  initialTab?: WalletModalTab;
  onClose: () => void;
  settings: ChannelSettings;
  deviceId: string;
  walletCode: string;
  wallet: UserWallet | null;
  movies: Movie[];
  ads: AdItem[];
  sponsors: SponsorItem[];
  promoVideos: PromoVideoItem[];
  distroKidCards: DistroKidPromoCard[];
  pendingTopUpRequest: CoinTopUpRequestItem | null;
  onPendingTopUpRequestIdChange: (id: string | null) => void;
  onWalletUpdated: (nextWallet: UserWallet) => void;
  onWalletCodeChange: (nextCode: string, restoredWallet: UserWallet) => void;
  onSelectMovieId: (movieId: string) => void;
  onClickAd: (ad: AdItem) => void;
  onClickSponsor: (sponsor: SponsorItem) => void;
  onClickPromo: (promo: PromoVideoItem) => void;
  onClickDistroKidCard: (card: DistroKidPromoCard) => void;
  pendingGiftsCount?: number;
  onOpenGiftClaimModal?: () => void;
}

export const CoinWalletModal: React.FC<CoinWalletModalProps> = ({
  isOpen,
  initialTab = 'topup',
  onClose,
  settings,
  deviceId,
  walletCode,
  wallet,
  movies,
  ads,
  sponsors,
  promoVideos,
  distroKidCards,
  pendingTopUpRequest,
  onPendingTopUpRequestIdChange,
  onWalletUpdated,
  onWalletCodeChange,
  onSelectMovieId,
  onClickAd,
  onClickSponsor,
  onClickPromo,
  onClickDistroKidCard,
  pendingGiftsCount = 0,
  onOpenGiftClaimModal,
}) => {
  const [tab, setTab] = useState<WalletModalTab>(initialTab);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedShortCode, setCopiedShortCode] = useState(false);

  // Restore wallet state
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);

  // Top-Up KHQR state
  const [topUpMode, setTopUpMode] = useState<'package' | 'custom'>('package');
  const [selectedPackId, setSelectedPackId] = useState<string>('');
  const [customCoins, setCustomCoins] = useState<number>(100);
  const [receiptImage, setReceiptImage] = useState('');
  const [topUpNote, setTopUpNote] = useState('');
  const [submittingTopUp, setSubmittingTopUp] = useState(false);
  const [topUpError, setTopUpError] = useState<string | null>(null);
  const [topUpSubmittedMsg, setTopUpSubmittedMsg] = useState<string | null>(null);

  // Earn Coins from Ads state
  const [activeMissionId, setActiveMissionId] = useState<string | null>(null);
  const [missionWaitLeft, setMissionWaitLeft] = useState<number>(0);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);
  const [adRewardFeedback, setAdRewardFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [clockMs, setClockMs] = useState(() => Date.now());

  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const referralEnabled = settings.referralEnabled !== false;
  const rewardCoins = Math.max(0, Number(settings.referralRewardCoins ?? 10) || 0);
  const welcomeCoins = Math.max(0, Number(settings.referralWelcomeCoins ?? 0) || 0);

  // Top-Up settings
  const topUpEnabled = settings.coinTopUpEnabled !== false;
  const topUpCurrency = settings.coinTopUpCurrency || settings.monthlyVipCurrency || 'USD';
  const customRate = Math.max(1, Number(settings.coinTopUpCustomRatePerUnit ?? 50) || 50);
  const minCustomCoins = Math.max(1, Number(settings.coinTopUpMinCustomCoins ?? 20) || 20);
  const packages: CoinTopUpPackage[] = useMemo(() => {
    const raw = Array.isArray(settings.coinTopUpPackages) && settings.coinTopUpPackages.length > 0
      ? settings.coinTopUpPackages
      : RECOMMENDED_COIN_TOPUP_PACKAGES;
    return raw.filter((p) => p && p.coins > 0);
  }, [settings.coinTopUpPackages]);

  // Ad Reward settings (Fixed or Daily/Weekly Auto-Random)
  const adRewardEnabled = settings.adRewardEnabled !== false;
  const adRewardMeta = useMemo(() => getAdRewardDisplayMeta(settings), [settings]);
  const adRewardPerClick = adRewardMeta.fixedCoins;
  const adRewardDailyLimit = Math.max(1, Math.floor(Number(settings.adRewardDailyLimit ?? 10) || 10));
  const adRewardCooldownSec = Math.max(0, Math.floor(Number(settings.adRewardCooldownSeconds ?? 15) || 0));
  const adRewardMinViewSec = Math.max(0, Math.floor(Number(settings.adRewardMinViewSeconds ?? 5) || 0));

  const todayKey = getTodayDateKey();
  const adRewardTodayCount = wallet?.adRewardDateKey === todayKey ? wallet.adRewardDailyCount || 0 : 0;
  const dailyLimitReached = adRewardTodayCount >= adRewardDailyLimit;

  const lastClaimMs = getLastAdRewardMs();
  const cooldownRemainingSec =
    adRewardCooldownSec > 0 && lastClaimMs > 0
      ? Math.max(0, Math.ceil((lastClaimMs + adRewardCooldownSec * 1000 - clockMs) / 1000))
      : 0;

  // Build clickable Ad Missions from all active ads, sponsors, promo videos, and DistroKid cards
  const adMissions = useMemo<AdMissionItem[]>(() => {
    const items: AdMissionItem[] = [];

    ads.forEach((ad) => {
      if (!ad.isActive || !isItemScheduledNow(ad.startDate, ad.endDate)) return;
      const safeUrl = ad.targetUrl !== '#vip' ? sanitizeExternalUrl(ad.targetUrl) : '';
      if (!safeUrl) return;
      items.push({
        id: `ad_${ad.id}`,
        kind: 'ad',
        badge: 'Sponsored Ad',
        title: ad.title,
        subtitle: ad.ctaText || 'ចុចមើលផ្ទាំងផ្សព្វផ្សាយ',
        url: safeUrl,
        imageUrl: ad.imageUrl,
        raw: ad,
      });
    });

    sponsors.forEach((sp) => {
      if (!sp.isActive) return;
      const safeUrl = sanitizeExternalUrl(sp.targetUrl);
      if (!safeUrl) return;
      items.push({
        id: `sp_${sp.id}`,
        kind: 'sponsor',
        badge: `${sp.tier.toUpperCase()} Sponsor`,
        title: sp.name,
        subtitle: sp.tagline || 'ដៃគូឧបត្ថម្ភផ្លូវការ',
        url: safeUrl,
        imageUrl: sp.imageUrl,
        raw: sp,
      });
    });

    promoVideos.forEach((pr) => {
      if (!pr.isActive) return;
      const safeUrl = sanitizeExternalUrl(pr.videoUrl);
      if (!safeUrl) return;
      items.push({
        id: `pr_${pr.id}`,
        kind: 'promo',
        badge: 'Promo Video',
        title: pr.title,
        subtitle: pr.description || 'ទស្សនាវីដេអូផ្សព្វផ្សាយ',
        url: safeUrl,
        imageUrl: pr.thumbnailUrl,
        raw: pr,
      });
    });

    distroKidCards.forEach((dk) => {
      if (!dk.isActive || !isItemScheduledNow(dk.startDate, dk.endDate)) return;
      const safeUrl =
        sanitizeExternalUrl(dk.primaryUrl) ||
        sanitizeExternalUrl(dk.spotifyUrl) ||
        sanitizeExternalUrl(dk.youtubeUrl);
      if (!safeUrl) return;
      items.push({
        id: `dk_${dk.id}`,
        kind: 'distrokid',
        badge: dk.badgeText || 'DISTROKID',
        title: dk.title,
        subtitle: dk.artistName || 'DistroKid Promo Card',
        url: safeUrl,
        imageUrl: dk.imageUrl,
        raw: dk,
      });
    });

    return items;
  }, [ads, sponsors, promoVideos, distroKidCards]);

  // Reset modal transient states on open
  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setRestoreError(null);
    setRestoreSuccess(null);
    setTopUpError(null);
    setTopUpSubmittedMsg(null);
    setAdRewardFeedback(null);
    setCustomCoins((prev) => Math.max(minCustomCoins, prev));
    if (packages.length > 0) {
      const rec = packages.find((p) => p.isRecommended) || packages[0];
      setSelectedPackId((curr) => (packages.some((p) => p.id === curr) ? curr : rec.id));
    }
  }, [isOpen, initialTab, packages, minCustomCoins]);

  // Countdown tick for Ad Mission verification & cooldown
  useEffect(() => {
    if (!isOpen || tab !== 'earn_ads') return;
    const timer = window.setInterval(() => {
      setClockMs(Date.now());
      setMissionWaitLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const balance = wallet?.balance || 0;
  const totalEarned = wallet?.totalEarned || 0;
  const totalSpent = wallet?.totalSpent || 0;
  const referralCount = wallet?.referralCount || 0;
  const unlockedItems = wallet?.unlockedItems || [];
  const transactions = wallet?.recentTransactions || [];

  const inviteLink = buildChannelInviteLink(walletCode, settings.publicChannelUrl);

  const selectedPackage = packages.find((p) => p.id === selectedPackId) || packages[0];
  const computedCustomAmount = Number(
    (Math.max(minCustomCoins, Math.floor(Number(customCoins) || minCustomCoins)) / customRate).toFixed(2)
  );
  const activeTopUpCoins =
    topUpMode === 'package' && selectedPackage
      ? selectedPackage.coins
      : Math.max(minCustomCoins, Math.floor(Number(customCoins) || minCustomCoins));
  const activeTopUpBonus = topUpMode === 'package' && selectedPackage ? selectedPackage.bonusCoins || 0 : 0;
  const activeTopUpAmount =
    topUpMode === 'package' && selectedPackage ? selectedPackage.price : computedCustomAmount;
  const activeTopUpLabel =
    topUpMode === 'package' && selectedPackage
      ? selectedPackage.label
      : `Custom ${activeTopUpCoins.toLocaleString()} ${coinLabel}`;
  const paymentQrSrc = sanitizeImageSrc(settings.paymentQrUrl);

  const handleCopyInviteLink = () => {
    void navigator.clipboard.writeText(inviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: settings.channelName,
          text: `Watch free HD movies & series on ${settings.channelName}!`,
          url: inviteLink,
        });
        return;
      } catch {
        // User cancelled share; fall through to copy
      }
    }
    handleCopyInviteLink();
  };

  const handleCopyWalletCode = () => {
    void navigator.clipboard.writeText(walletCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRestoreWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = restoreInput.trim().toUpperCase();
    if (!cleaned) return;
    setRestoreBusy(true);
    setRestoreError(null);
    setRestoreSuccess(null);
    try {
      const found = await lookupWalletByCode(cleaned);
      if (!found) {
        setRestoreError('Wallet code not found. Double-check your code (e.g. GLD-XXXX-XXXX).');
        return;
      }
      saveWalletCode(found.walletCode);
      onWalletCodeChange(found.walletCode, found);
      setRestoreInput('');
      setRestoreSuccess(
        `Restored wallet ${found.walletCode} (${formatCoinAmount(found.balance)} ${coinLabel})!`
      );
    } catch {
      setRestoreError('Could not restore wallet right now. Please try again.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleSubmitTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topUpEnabled) return;
    if (!receiptImage.trim()) {
      setTopUpError('សូម Upload រូបវិក្កយបត្រផ្ទេរប្រាក់ (KHQR Receipt) ជាមុនសិន។');
      return;
    }
    if (topUpMode === 'custom' && activeTopUpCoins < minCustomCoins) {
      setTopUpError(`ចំនួនកាក់អប្បបរមាគឺ ${minCustomCoins.toLocaleString()} ${coinLabel}។`);
      return;
    }
    setSubmittingTopUp(true);
    setTopUpError(null);
    setTopUpSubmittedMsg(null);
    try {
      // Ensure wallet document exists before submitting top-up
      if (!wallet) {
        const initRes = await ensureUserWalletAndClaimReferral({
          walletCode,
          deviceId,
          referrerCode: null,
          settings,
        });
        if (initRes.wallet) onWalletUpdated(initRes.wallet);
      }

      const requestId = await submitCoinTopUpRequest({
        walletCode,
        deviceId,
        packageId: topUpMode === 'package' && selectedPackage ? selectedPackage.id : 'custom',
        packageLabel: activeTopUpLabel,
        coins: activeTopUpCoins,
        bonusCoins: activeTopUpBonus,
        amount: activeTopUpAmount,
        currency: topUpCurrency,
        receiptImage: receiptImage.trim(),
        note: topUpNote.trim(),
      });
      savePendingTopUpRequestId(requestId);
      onPendingTopUpRequestIdChange(requestId);
      setReceiptImage('');
      setTopUpNote('');
      setTopUpSubmittedMsg(
        `បានផ្ញើវិក្កយបត្របញ្ចូល ${(activeTopUpCoins + activeTopUpBonus).toLocaleString()} ${coinLabel} ជោគជ័យ! សូមរង់ចាំ Admin អនុម័ត កាក់នឹងចូលកាបូបអ្នកដោយស្វ័យប្រវត្តិ។`
      );
    } catch (err) {
      setTopUpError(err instanceof Error ? err.message : 'Unable to submit top-up request right now.');
    } finally {
      setSubmittingTopUp(false);
    }
  };

  const handleStartAdMission = (mission: AdMissionItem) => {
    // Track ad click analytics
    if (mission.kind === 'ad') onClickAd(mission.raw as AdItem);
    else if (mission.kind === 'sponsor') onClickSponsor(mission.raw as SponsorItem);
    else if (mission.kind === 'promo') onClickPromo(mission.raw as PromoVideoItem);
    else onClickDistroKidCard(mission.raw as DistroKidPromoCard);

    setAdRewardFeedback(null);
    setActiveMissionId(mission.id);
    setMissionWaitLeft(adRewardMinViewSec);
  };

  const handleClaimAdMission = async (mission: AdMissionItem) => {
    if (!adRewardEnabled || dailyLimitReached || cooldownRemainingSec > 0 || missionWaitLeft > 0) return;
    setClaimingMissionId(mission.id);
    setAdRewardFeedback(null);
    try {
      let currentWallet = wallet;
      if (!currentWallet) {
        const ensured = await ensureUserWalletAndClaimReferral({
          walletCode,
          deviceId,
          referrerCode: null,
          settings,
        });
        currentWallet = ensured.wallet;
      }
      if (!currentWallet) {
        throw new Error('មិនអាចភ្ជាប់កាបូបកាក់មាសបានទេ។ សូមពិនិត្យអ៊ីនធឺណិតរបស់អ្នក។');
      }

      const { wallet: updated, roll } = await claimAdRewardCoins({
        wallet: currentWallet,
        settings,
        adTitle: mission.title,
        adId: mission.id,
      });
      setLastAdRewardMs(Date.now());
      setClockMs(Date.now());
      onWalletUpdated(updated);
      setActiveMissionId(null);
      setAdRewardFeedback({
        type: 'ok',
        text: roll.isRandom
          ? `🎉 ${roll.tierLabelKh} — អ្នកទទួលបាន +${formatCoinAmount(roll.amount)} ${coinLabel} ពីការមើល "${mission.title}"!`
          : `អបអរសាទរ! អ្នកទទួលបាន +${formatCoinAmount(roll.amount)} ${coinLabel} ពីការមើល "${mission.title}" ជោគជ័យ!`,
      });
    } catch (err) {
      setAdRewardFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចទទួលកាក់មាសបានទេ សូមសាកល្បងម្តងទៀត។',
      });
    } finally {
      setClaimingMissionId(null);
    }
  };

  const resolveUnlockedLabel = (key: string): { movieId: string; label: string } => {
    if (key.startsWith('movie:')) {
      const movieId = key.slice('movie:'.length);
      const found = movies.find((m) => m.id === movieId);
      return {
        movieId,
        label: found ? found.khmerTitle || found.title : `Movie (${movieId})`,
      };
    }
    if (key.startsWith('ep:')) {
      const rest = key.slice('ep:'.length);
      const sep = rest.indexOf(':');
      const movieId = sep >= 0 ? rest.slice(0, sep) : rest;
      const epId = sep >= 0 ? rest.slice(sep + 1) : '';
      const found = movies.find((m) => m.id === movieId);
      const ep = found?.episodes?.find((e) => e.id === epId);
      return {
        movieId,
        label: found
          ? `${found.khmerTitle || found.title}${ep ? ` · ${ep.title}` : ''}`
          : `Episode (${epId})`,
      };
    }
    return { movieId: '', label: key };
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gold Coin Wallet, Top-Up and Earn from Ads"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                កាបូប{coinLabel} · Top-Up &amp; រកកាក់ពី Ads
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Wallet {walletCode} · Top-Up KHQR · Earn from Ads · Usage Report
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Gold Balance Hero Card */}
          <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/15 via-amber-500/5 to-transparent p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-amber-800 dark:text-amber-300">
                  សមតុល្យ{coinLabel}បច្ចុប្បន្ន · Current Balance
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCoinAmount(balance)}
                  </span>
                  <span className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                    {coinLabel}
                  </span>
                </div>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-md shrink-0">
                <Coins className="w-6 h-6" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-amber-500/20 text-center">
              <div className="rounded-xl bg-white/75 dark:bg-[#0E1621]/70 p-2.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">មិត្តភក្តិបានណែនាំ</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {referralCount.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-white/75 dark:bg-[#0E1621]/70 p-2.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">ទទួលបានសរុប</div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  +{formatCoinAmount(totalEarned)}
                </div>
              </div>
              <div className="rounded-xl bg-white/75 dark:bg-[#0E1621]/70 p-2.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">បានប្រើសរុប</div>
                <div className="text-sm font-bold font-mono tabular-nums text-rose-500 mt-0.5">
                  -{formatCoinAmount(totalSpent)}
                </div>
              </div>
            </div>

            {/* Unique Random 4-Digit User Code Card */}
            <div className="rounded-xl border border-[#2AABEE]/35 bg-white/85 dark:bg-[#0E1621]/90 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0088CC] dark:text-[#2AABEE]">
                  <Hash className="w-3.5 h-3.5" />
                  <span>លេខកូដ ៤ ខ្ទង់ផ្ទាល់ខ្លួន (Unique 4-Digit User ID)</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  ប្រព័ន្ធបង្កើតដោយចៃដន្យមិនដូចគ្នាសម្រាប់មនុស្សម្នាក់ៗ — ប្រើសម្រាប់ទទួល{coinLabel}ពី Admin និងកម្មវិធីចែកកាក់ប្រចាំឆ្នាំ។
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-lg bg-[#0D1117] border border-[#F59E0B]/40 font-mono text-base font-black tracking-[0.2em] text-[#FBBF24]">
                  {wallet?.shortCode || '....'}
                </span>
                {wallet?.shortCode && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(wallet.shortCode || '');
                      setCopiedShortCode(true);
                      window.setTimeout(() => setCopiedShortCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2AABEE] hover:bg-[#38BDF8] text-[#0D1117] text-xs font-bold transition-colors"
                  >
                    {copiedShortCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedShortCode ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </div>

            {pendingGiftsCount > 0 && onOpenGiftClaimModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGiftClaimModal();
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-emerald-500/15 px-3.5 py-2.5 text-left transition hover:brightness-110"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                  <Gift className="w-4 h-4 text-amber-500 shrink-0" />
                  អ្នកមានប្រអប់សារកាដូ{coinLabel} ({pendingGiftsCount}) កំពុងរង់ចាំទទួល!
                </span>
                <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 shrink-0">
                  បើកទទួលឥឡូវ
                </span>
              </button>
            )}
          </div>

          {/* Admin Anti-Fraud Warning / Restriction Notice */}
          {(wallet?.warningMessage || wallet?.isWalletFrozen || wallet?.isReferralBlocked) && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-rose-800 dark:text-rose-200">
                  {wallet?.isWalletFrozen
                    ? 'កាបូបត្រូវបានបង្កក (Wallet Frozen)'
                    : wallet?.isReferralBlocked
                      ? 'សិទ្ធិទទួលកាក់ពី Invite Friends ត្រូវបានបិទ'
                      : `សារព្រមានពី Admin Manager (${wallet?.warningCount || 1})`}
                </div>
                {wallet?.warningMessage && (
                  <p className="text-rose-900/90 dark:text-rose-100/90 leading-relaxed">
                    {wallet.warningMessage}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 5 Clean Navigation Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 overflow-x-auto">
            {(
              [
                { id: 'topup', label: 'បញ្ចូលកាក់ (Top-Up)', icon: <CreditCard className="w-3.5 h-3.5" /> },
                { id: 'earn_ads', label: 'រកកាក់ពី Ads', icon: <Sparkles className="w-3.5 h-3.5" /> },
                { id: 'invite', label: 'ណែនាំមិត្ត', icon: <UserPlus className="w-3.5 h-3.5" /> },
                { id: 'report', label: 'របាយការណ៍', icon: <History className="w-3.5 h-3.5" /> },
                { id: 'restore', label: 'កូដកាបូប', icon: <KeyRound className="w-3.5 h-3.5" /> },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex-1 min-w-fit inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? item.id === 'topup'
                      ? 'bg-amber-500 text-slate-950'
                      : item.id === 'earn_ads'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#0088CC] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* ==================== TAB 1: TOP-UP GOLD COINS (KHQR) ==================== */}
          {tab === 'topup' && (
            <div className="space-y-4">
              {/* Live Pending / Approved / Rejected Top-Up Request Status */}
              {pendingTopUpRequest && (
                <div
                  className={`rounded-2xl border p-4 space-y-2 ${
                    pendingTopUpRequest.status === 'pending'
                      ? 'border-[#2AABEE]/40 bg-[#2AABEE]/10'
                      : pendingTopUpRequest.status === 'approved'
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-rose-500/40 bg-rose-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {pendingTopUpRequest.status === 'pending' ? (
                        <Clock className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
                      ) : pendingTopUpRequest.status === 'approved' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <X className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span>
                        {pendingTopUpRequest.status === 'pending'
                          ? 'កំពុងរង់ចាំ Admin ពិនិត្យវិក្កយបត្រ Top-Up'
                          : pendingTopUpRequest.status === 'approved'
                          ? 'Top-Up ត្រូវបានអនុម័តជោគជ័យ!'
                          : 'សំណើ Top-Up មិនត្រូវបានអនុម័ត'}
                      </span>
                    </div>
                    {pendingTopUpRequest.status !== 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          savePendingTopUpRequestId(null);
                          onPendingTopUpRequestIdChange(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-white/10 text-[11px] font-semibold"
                      >
                        បញ្ចូលថ្មី
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    កញ្ចប់៖ <strong>{pendingTopUpRequest.packageLabel}</strong> · ចំនួនសរុប{' '}
                    <strong className="font-mono text-amber-600 dark:text-amber-300">
                      +{(pendingTopUpRequest.coins + (pendingTopUpRequest.bonusCoins || 0)).toLocaleString()} {coinLabel}
                    </strong>{' '}
                    ({pendingTopUpRequest.amount} {pendingTopUpRequest.currency})
                  </p>
                  {pendingTopUpRequest.status === 'pending' && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ពេល Admin ចុច Approve កាក់មាសនឹងចូលកាបូប <span className="font-mono font-bold">{walletCode}</span> របស់អ្នកដោយស្វ័យប្រវត្តិ។
                    </p>
                  )}
                  {pendingTopUpRequest.adminNote && pendingTopUpRequest.status !== 'pending' && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      កំណត់ចំណាំ Admin: {pendingTopUpRequest.adminNote}
                    </p>
                  )}
                </div>
              )}

              {!topUpEnabled ? (
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-6 text-center space-y-2">
                  <CreditCard className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    មុខងារ Top-Up {coinLabel} ត្រូវបានផ្អាកបណ្តោះអាសន្ន
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    អ្នកនៅតែអាចរក{coinLabel}ឥតគិតថ្លៃបានតាមរយៈការមើល Ads ឬណែនាំមិត្តភក្តិ។
                  </p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmitTopUp(e)} className="space-y-4">
                  {/* Step 1: Choose Recommended Package OR Custom Coin Amount */}
                  <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          ១. ជ្រើសរើសកញ្ចប់ ឬកំណត់ចំនួន{coinLabel}ដោយសេរី
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          ទម្រង់បង់ប្រាក់ដូច VIP KHQR — ស្កេនបង់ប្រាក់ រួចផ្ញើរូបវិក្កយបត្រ។
                        </p>
                      </div>
                      <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => setTopUpMode('package')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                            topUpMode === 'package'
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          កញ្ចប់ណែនាំ
                        </button>
                        <button
                          type="button"
                          onClick={() => setTopUpMode('custom')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                            topUpMode === 'custom'
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          កំណត់ដោយសេរី
                        </button>
                      </div>
                    </div>

                    {topUpMode === 'package' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {packages.map((pack) => {
                          const isSelected = selectedPackage?.id === pack.id;
                          return (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => setSelectedPackId(pack.id)}
                              className={`relative text-left p-3.5 rounded-xl border transition-all ${
                                isSelected
                                  ? 'border-amber-500 bg-amber-500/12 ring-2 ring-amber-500/30'
                                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B] hover:border-amber-500/50'
                              }`}
                            >
                              {pack.isRecommended && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold mb-1.5">
                                  <Star className="w-3 h-3 fill-current" />
                                  Recommended
                                </span>
                              )}
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {pack.label}
                                  </div>
                                  <div className="mt-0.5 flex items-baseline gap-1.5">
                                    <span className="text-base font-mono font-bold text-amber-600 dark:text-amber-400">
                                      {pack.coins.toLocaleString()}
                                    </span>
                                    {pack.bonusCoins > 0 && (
                                      <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                        +{pack.bonusCoins.toLocaleString()} Bonus
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-sm font-mono font-bold text-slate-900 dark:text-white">
                                    {pack.price} {topUpCurrency}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    សរុប {(pack.coins + (pack.bonusCoins || 0)).toLocaleString()} {coinLabel}
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                          <label className="flex-1 space-y-1 text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              បញ្ចូលចំនួន{coinLabel}ដែលចង់ទិញ (អប្បបរមា {minCustomCoins})
                            </span>
                            <input
                              type="number"
                              min={minCustomCoins}
                              max={1000000}
                              value={customCoins}
                              onChange={(e) => setCustomCoins(Math.max(1, Number(e.target.value) || 0))}
                              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0E1621] text-base font-mono font-bold text-slate-900 dark:text-white"
                            />
                          </label>
                          <div className="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-center sm:text-right shrink-0">
                            <div className="text-[10px] text-amber-800 dark:text-amber-300">
                              ទឹកប្រាក់ត្រូវផ្ទេរ ({customRate} {coinLabel} = 1 {topUpCurrency})
                            </div>
                            <div className="text-lg font-mono font-bold text-slate-900 dark:text-white">
                              {computedCustomAmount.toLocaleString()} {topUpCurrency}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {[minCustomCoins, 50, 100, 250, 500, 1000]
                            .filter((v, i, arr) => v >= minCustomCoins && arr.indexOf(v) === i)
                            .map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setCustomCoins(preset)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                                  customCoins === preset
                                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {preset.toLocaleString()} {coinLabel}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 2: Scan KHQR & Upload Receipt */}
                  <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                        <span>២. ស្កេន KHQR បង់ប្រាក់ រួចផ្ញើវិក្កយបត្រ</span>
                      </h3>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold">
                        {activeTopUpAmount} {topUpCurrency}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
                      {paymentQrSrc ? (
                        <img
                          src={paymentQrSrc}
                          alt="Channel KHQR Payment Code"
                          referrerPolicy="no-referrer"
                          className="w-40 h-40 object-contain rounded-xl bg-white p-2 border border-slate-200 dark:border-white/10 shrink-0"
                        />
                      ) : (
                        <div className="w-36 h-36 rounded-xl bg-slate-200 dark:bg-white/5 flex flex-col items-center justify-center text-slate-500 text-xs text-center p-3 shrink-0">
                          <QrCode className="w-8 h-8 mb-1 opacity-60" />
                          <span>Admin hasn&apos;t set KHQR yet</span>
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                        {settings.paymentAccountName && (
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            ឈ្មោះគណនី៖ {settings.paymentAccountName}
                          </div>
                        )}
                        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {settings.paymentInstructions ||
                            'ស្កេន KHQR បង់ប្រាក់តាមទឹកប្រាក់ខាងលើ រួច Upload រូបវិក្កយបត្រដើម្បីទទួលកាក់មាសចូលកាបូប។'}
                        </div>
                        <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-mono bg-white dark:bg-[#0E1621] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10">
                          <span className="text-slate-500">Wallet:</span>
                          <strong className="text-slate-900 dark:text-white">{walletCode}</strong>
                          <span className="text-slate-400">·</span>
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            +{(activeTopUpCoins + activeTopUpBonus).toLocaleString()} {coinLabel}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <ImageSourceInput
                      label="រូបភាពវិក្កយបត្រផ្ទេរប្រាក់ (Upload KHQR Receipt Screenshot) *"
                      value={receiptImage}
                      onChange={setReceiptImage}
                      maxWidth={900}
                      maxHeight={1200}
                      helperText="ប្រព័ន្ធបង្រួមទំហំរូបដោយស្វ័យប្រវត្តិ (Free Plan Optimized)។"
                    />

                    <input
                      type="text"
                      maxLength={240}
                      value={topUpNote}
                      onChange={(e) => setTopUpNote(e.target.value)}
                      placeholder="កំណត់ចំណាំបន្ថែម (ឧ. ឈ្មោះអ្នកផ្ទេរ ឬលេខទូរស័ព្ទ - ជម្រើសបន្ថែម)"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B]"
                    />

                    {topUpError && <p className="text-xs text-rose-500 font-medium">{topUpError}</p>}
                    {topUpSubmittedMsg && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                        {topUpSubmittedMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingTopUp || !receiptImage.trim()}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold shadow-md transition-colors disabled:opacity-50"
                    >
                      <CreditCard className="w-4 h-4" />
                      {submittingTopUp
                        ? 'កំពុងផ្ញើវិក្កយបត្រ...'
                        : `ផ្ញើវិក្កយបត្របញ្ចូល ${(activeTopUpCoins + activeTopUpBonus).toLocaleString()} ${coinLabel} (${activeTopUpAmount} ${topUpCurrency})`}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ==================== TAB 2: EARN GOLD COINS FROM ADS ==================== */}
          {tab === 'earn_ads' && (
            <div className="space-y-4">
              {/* Daily Progress & Rules Summary */}
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        រក{coinLabel}ឥតគិតថ្លៃដោយការចុចមើល Ads លើវេបសាយ
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {adRewardMeta.isRandom ? (
                          <>
                            ចុចមើលផ្ទាំង Ads ខាងក្រោម ១ ដង ទទួលបានរង្វាន់ Random{' '}
                            <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                              {adRewardMeta.rangeLabel} {coinLabel}
                            </strong>{' '}
                            ({adRewardMeta.scheduleLabelKh} · អតិបរមា {adRewardDailyLimit} ដង/ថ្ងៃ)
                          </>
                        ) : (
                          <>
                            ចុចមើលផ្ទាំង Ads ខាងក្រោម ១ ដង ទទួលបាន{' '}
                            <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                              +{formatCoinAmount(adRewardPerClick)} {coinLabel}
                            </strong>{' '}
                            (អតិបរមា {adRewardDailyLimit} ដង/ថ្ងៃ)
                          </>
                        )}
                      </p>
                      {adRewardMeta.isRandom && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0E1621] text-emerald-700 dark:text-emerald-300 font-semibold">
                            <Dices className="w-3 h-3" />
                            Ads នីមួយៗ និងគណនីនីមួយៗ ទទួលរង្វាន់ខុសគ្នាតាមសំណាង
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold">
                            {adRewardMeta.dayWaveLabelKh}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-white/85 dark:bg-[#0E1621]/85 border border-emerald-500/30 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 self-start sm:self-auto shrink-0">
                    ថ្ងៃនេះ: {adRewardTodayCount} / {adRewardDailyLimit}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full rounded-full bg-white/70 dark:bg-[#0E1621] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{
                      width: `${Math.min(100, (adRewardTodayCount / adRewardDailyLimit) * 100)}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span>
                    របៀបរកកាក់៖ ចុច <strong>«មើល Ads»</strong> → រង់ចាំ {adRewardMinViewSec}s → ចុច{' '}
                    <strong>
                      {adRewardMeta.isRandom
                        ? `«បើកសំណាង Random ${coinLabel}»`
                        : `«ទទួល +${formatCoinAmount(adRewardPerClick)} ${coinLabel}»`}
                    </strong>
                  </span>
                  {cooldownRemainingSec > 0 && !dailyLimitReached && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono font-bold">
                      <Timer className="w-3 h-3" />
                      សម្រាក {cooldownRemainingSec}s
                    </span>
                  )}
                </div>
              </div>

              {adRewardFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                    adRewardFeedback.type === 'ok'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {adRewardFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <X className="w-4 h-4 shrink-0" />
                  )}
                  <span>{adRewardFeedback.text}</span>
                </div>
              )}

              {!adRewardEnabled ? (
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-6 text-center text-xs text-slate-500">
                  កម្មវិធីរក{coinLabel}ពីការមើល Ads ត្រូវបានបិទបណ្តោះអាសន្នដោយ Admin។
                </div>
              ) : dailyLimitReached ? (
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-amber-500 mx-auto" />
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    អ្នកបានបំពេញភារកិច្ចមើល Ads គ្រប់ {adRewardDailyLimit}/{adRewardDailyLimit} ដងសម្រាប់ថ្ងៃនេះហើយ!
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    សូមត្រឡប់មករកកាក់បន្ថែមនៅថ្ងៃស្អែក ឬណែនាំមិត្តភក្តិ / Top-Up ដើម្បីទទួល{coinLabel}ភ្លាមៗ។
                  </p>
                </div>
              ) : adMissions.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-6 text-center text-xs text-slate-500">
                  មិនទាន់មានផ្ទាំង Ads សកម្មនៅឡើយទេ។ សូមរក{coinLabel}តាមរយៈការណែនាំមិត្តភក្តិ ឬ Top-Up!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adMissions.map((mission) => {
                    const isActiveMission = activeMissionId === mission.id;
                    const readyToClaim = isActiveMission && missionWaitLeft === 0;
                    const isClaiming = claimingMissionId === mission.id;
                    const safeThumb = sanitizeImageSrc(mission.imageUrl);

                    return (
                      <div
                        key={mission.id}
                        className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          readyToClaim
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : isActiveMission
                            ? 'border-[#2AABEE] bg-[#2AABEE]/5'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-12 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0">
                            {safeThumb ? (
                              <img
                                src={safeThumb}
                                alt={mission.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : mission.kind === 'distrokid' ? (
                              <Disc3 className="w-5 h-5 text-emerald-500" />
                            ) : mission.kind === 'promo' ? (
                              <Play className="w-5 h-5 text-rose-500" />
                            ) : mission.kind === 'sponsor' ? (
                              <ShieldCheck className="w-5 h-5 text-amber-500" />
                            ) : (
                              <Megaphone className="w-5 h-5 text-[#0088CC]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                                {mission.badge}
                              </span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                                {adRewardMeta.shortBadge} {coinLabel}
                              </span>
                            </div>
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                              {mission.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {mission.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {readyToClaim ? (
                            <button
                              type="button"
                              disabled={isClaiming || cooldownRemainingSec > 0}
                              onClick={() => void handleClaimAdMission(mission)}
                              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition-colors disabled:opacity-50"
                            >
                              {adRewardMeta.isRandom ? (
                                <Dices className="w-4 h-4" />
                              ) : (
                                <Coins className="w-4 h-4" />
                              )}
                              {isClaiming
                                ? 'កំពុងបញ្ចូល...'
                                : cooldownRemainingSec > 0
                                ? `រង់ចាំ ${cooldownRemainingSec}s`
                                : adRewardMeta.isRandom
                                ? `បើកសំណាង ${coinLabel}`
                                : `ទទួល +${formatCoinAmount(adRewardPerClick)} ${coinLabel}`}
                            </button>
                          ) : isActiveMission ? (
                            <button
                              type="button"
                              disabled
                              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] text-xs font-mono font-bold cursor-wait"
                            >
                              <Timer className="w-4 h-4 animate-spin" />
                              ផ្ទៀងផ្ទាត់ {missionWaitLeft}s...
                            </button>
                          ) : (
                            <a
                              href={mission.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleStartAdMission(mission)}
                              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold transition-colors"
                            >
                              <span>មើល Ads</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: INVITE FRIENDS ==================== */}
          {tab === 'invite' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {referralEnabled
                        ? `ណែនាំមិត្តភក្តិ ១ នាក់ ទទួលបាន +${rewardCoins} ${coinLabel}`
                        : 'កម្មវិធីណែនាំមិត្តភក្តិត្រូវបានផ្អាកបណ្តោះអាសន្ន'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {referralEnabled
                        ? `ចែករំលែកតំណភ្ជាប់ផ្ទាល់ខ្លួនរបស់អ្នកទៅមិត្តភក្តិ។ ពេលមិត្តភក្តិថ្មីចូលមើលតាមតំណនេះ អ្នកនឹងទទួលបាន +${rewardCoins} ${coinLabel} ដោយស្វ័យប្រវត្តិ ដើម្បីដោះសោរឿងជាប់កាក់មាស!${
                            welcomeCoins > 0
                              ? ` (មិត្តភក្តិថ្មីក៏ទទួលបាន +${welcomeCoins} ${coinLabel} ផងដែរ!)`
                              : ''
                          }`
                        : 'Admin has paused referral rewards temporarily. You can still earn Gold Coins from Ads or Top-Up.'}
                    </p>
                  </div>
                </div>

                {/* Personal Referral Link */}
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    តំណភ្ជាប់ណែនាំមិត្តភក្តិរបស់អ្នក (Your Invite Link)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={inviteLink}
                      className="flex-1 min-w-0 px-3 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B] text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold shrink-0 min-h-[42px]"
                    >
                      {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copiedLink ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  {/* Live Updates Sync Guarantee for Old, New & Chained Share Links */}
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex items-start gap-2 text-[11px] text-emerald-800 dark:text-emerald-200 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>ភ្ជាប់ Update ផ្ទាល់ដោយស្វ័យប្រវត្តិ៖</strong> មិនថាតំណ Link ចាស់ ថ្មី ឬ Link ដែលមិត្តភក្តិ Share បន្តបន្ទាប់គ្នាទេ រាល់អ្នកចូលមើលទាំងអស់សុទ្ធតែទទួលបានរឿងថ្មីៗ និងការជូនដំណឹង Update ពី Admin ភ្លាមៗដូចគ្នា!
                    </span>
                  </div>

                  {/* Social Quick Share Grid: Facebook / Telegram / WhatsApp / X */}
                  <div className="pt-2 space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      ចែករំលែករហ័សតាមបណ្តាញសង្គម (Share Directly)
                    </div>
                    <SocialInviteShareBar
                      inviteLink={inviteLink}
                      channelName={settings.channelName}
                      rewardCoins={rewardCoins}
                      coinLabel={coinLabel}
                      welcomeCoins={welcomeCoins}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-bold transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    ចែករំលែកតាមកម្មវិធីផ្សេងទៀត (More Share Options)
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#0E1621]/50 p-3.5 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  របៀបទទួលបាន{coinLabel} (How it works):
                </div>
                <p>1. ចុចប៊ូតុង Facebook, Telegram, WhatsApp, X ឬ Copy តំណភ្ជាប់ផ្ញើទៅមិត្តភក្តិ។</p>
                <p>2. ពេលមិត្តភក្តិថ្មីបើកវេបសាយតាមតំណរបស់អ្នក កាក់មាសនឹងចូលកាបូបអ្នកភ្លាមៗដោយស្វ័យប្រវត្តិ។</p>
                <p>3. ប្រើ{coinLabel}ដើម្បីដោះសោរឿង ឬភាគរឿងដែលជាប់កាក់មាស ហើយទស្សនាបានរហូត!</p>
              </div>
            </div>
          )}

          {/* ==================== TAB 4: USAGE REPORT & TRANSACTION HISTORY ==================== */}
          {tab === 'report' && (
            <div className="space-y-4">
              {/* Unlocked Videos Summary */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                    <span>វីដេអូដែលអ្នកបានដោះសោ ({unlockedItems.length})</span>
                  </h3>
                  <span className="text-[11px] text-slate-500">Unlocked Videos</span>
                </div>
                {unlockedItems.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    មិនទាន់មានវីដេអូដែលបានដោះសោដោយ{coinLabel}នៅឡើយទេ។
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {unlockedItems.map((key) => {
                      const info = resolveUnlockedLabel(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            if (info.movieId) {
                              onClose();
                              onSelectMovieId(info.movieId);
                            }
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#17212B] hover:border-[#2AABEE]/50 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {info.label}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                            Watch →
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Transaction History Ledger */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-amber-500" />
                    <span>របាយការណ៍ប្រើប្រាស់{coinLabel} (Usage Report)</span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    {transactions.length} records
                  </span>
                </div>

                {transactions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    មិនទាន់មានប្រវត្តិចំណូល ឬចំណាយ{coinLabel}នៅឡើយទេ។ ចាប់ផ្តើមមើល Ads, ណែនាំមិត្តភក្តិ ឬ Top-Up!
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-64 overflow-y-auto">
                    {transactions.map((tx) => {
                      const isPositive = tx.amount >= 0;
                      return (
                        <div
                          key={tx.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isPositive
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {isPositive ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {tx.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {tx.type === 'coin_topup'
                                  ? 'បញ្ចូលកាក់មាស (Top-Up)'
                                  : tx.type === 'ad_reward'
                                  ? 'រង្វាន់មើល Ads'
                                  : tx.type === 'referral_reward'
                                  ? 'ណែនាំមិត្តភក្តិ'
                                  : tx.type === 'welcome_bonus'
                                  ? 'កាដូស្វាគមន៍'
                                  : tx.type === 'video_unlock'
                                  ? 'ដោះសោវីដេអូ'
                                  : tx.type === 'admin_grant'
                                  ? 'Admin បន្ថែមកាក់'
                                  : 'កែតម្រូវដោយ Admin'}
                                {' · '}
                                {new Date(tx.createdAtMs).toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            </div>
                          </div>
                          <div
                            className={`text-xs font-mono font-bold whitespace-nowrap shrink-0 ${
                              isPositive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-500'
                            }`}
                          >
                            {isPositive ? `+${formatCoinAmount(tx.amount)}` : formatCoinAmount(tx.amount)} {coinLabel}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 5: WALLET RECOVERY CODE ==================== */}
          {tab === 'restore' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  កូដកាបូបផ្ទាល់ខ្លួនរបស់អ្នក (Your Wallet Recovery Code)
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  រក្សាទុកកូដនេះដើម្បីស្តារ{coinLabel} និងវីដេអូដែលបានដោះសោឡើងវិញ ប្រសិនបើអ្នកប្តូរទូរស័ព្ទ ឬលុប Cache (មិនចាំបាច់បង្កើតគណនីទេ)។
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 font-mono text-sm font-bold text-slate-900 dark:text-white tracking-wider">
                    {walletCode}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyWalletCode}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-white/10 text-white text-xs font-semibold shrink-0"
                  >
                    {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleRestoreWallet}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  ស្តារកាបូបពីឧបករណ៍ផ្សេង (Restore Existing Wallet)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={restoreInput}
                    onChange={(e) => setRestoreInput(e.target.value.toUpperCase())}
                    placeholder="GLD-XXXX-XXXX"
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono uppercase rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B]"
                  />
                  <button
                    type="submit"
                    disabled={restoreBusy || !restoreInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    {restoreBusy ? 'Checking...' : 'Restore'}
                  </button>
                </div>
                {restoreError && <p className="text-xs text-rose-500">{restoreError}</p>}
                {restoreSuccess && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    {restoreSuccess}
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
