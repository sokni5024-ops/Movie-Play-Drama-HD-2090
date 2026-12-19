import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Dices,
  Eye,
  Film,
  Gift,
  Hash,
  History,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  adjustUserWalletCoinsAdmin,
  approveCoinTopUpRequestAdmin,
  formatRelativeDate,
  lookupWalletByShortCode,
  rejectCoinTopUpRequestAdmin,
  saveChannelSettings,
  sendCoinsByShortCodeAdmin,
} from '../../lib/firestoreService';
import { sanitizeImageSrc } from '../../lib/imageUtils';
import { RECOMMENDED_COIN_TOPUP_PACKAGES } from '../../lib/seedData';
import {
  AD_REWARD_RECOMMENDED_PRESETS,
  buildAdminRandomPreview,
  DEFAULT_AD_REWARD_RANDOM_CONFIG,
  formatCoinAmount,
  parseCustomCoinValuesInput,
  roundCoins,
  sanitizeAdRewardRandomConfig,
} from '../../lib/adRewardEngine';
import type {
  AdRewardLuckCurve,
  AdRewardRandomConfig,
  AdRewardScheduleMode,
  ChannelSettings,
  CoinTopUpPackage,
  CoinTopUpRequestItem,
  CoinTransferItem,
  ReferralRecord,
  UserWallet,
} from '../../types/models';

interface AdminCoinsTabProps {
  settings: ChannelSettings;
  wallets: UserWallet[];
  referrals: ReferralRecord[];
  coinTopUpRequests: CoinTopUpRequestItem[];
  coinTransfers?: CoinTransferItem[];
  onJumpToMovies?: () => void;
}

const REWARD_PRESETS = [5, 10, 20, 50, 100];

const SCHEDULE_MODE_OPTIONS: Array<{
  id: AdRewardScheduleMode;
  label: string;
  sub: string;
  badge?: string;
}> = [
  {
    id: 'daily_weekly',
    label: 'Random ប្រចាំថ្ងៃ + អាទិត្យ',
    sub: 'ប្តូររលកសំណាងស្វ័យប្រវត្តិទាំងថ្ងៃ និងអាទិត្យ',
    badge: 'ណែនាំ',
  },
  {
    id: 'daily',
    label: 'Random ប្រចាំថ្ងៃ',
    sub: 'ប្តូរសំណាងថ្មីជារៀងរាល់ថ្ងៃ (២៤ម៉ោង)',
  },
  {
    id: 'weekly',
    label: 'Random ប្រចាំអាទិត្យ',
    sub: 'ប្តូរសំណាងថ្មីជារៀងរាល់សប្តាហ៍ (៧ថ្ងៃ)',
  },
  {
    id: 'fixed',
    label: 'ថេរធម្មតា (Fixed)',
    sub: 'ទទួលចំនួនកាក់ថេរដូចគ្នាគ្រប់ Ads',
  },
];

const LUCK_CURVE_OPTIONS: Array<{
  id: AdRewardLuckCurve;
  label: string;
  desc: string;
}> = [
  {
    id: 'conservative',
    label: 'សន្សំ (ចេញតូចច្រើន)',
    desc: 'ភាគច្រើនចេញ 0.001–0.01 ហើយម្តងម្កាលចេញធំ',
  },
  {
    id: 'balanced',
    label: 'កណ្តាល (Balanced)',
    desc: 'លាយស្មើគ្នារវាងកាក់តូច កណ្តាល និងសំណាងធំ',
  },
  {
    id: 'generous',
    label: 'សប្បុរស (High Luck)',
    desc: 'ឱកាសចេញកាក់កណ្តាល និង Jackpot ខ្ពស់ជាងមុន',
  },
];

export const AdminCoinsTab: React.FC<AdminCoinsTabProps> = ({
  settings,
  wallets,
  referrals,
  coinTopUpRequests,
  coinTransfers = [],
  onJumpToMovies,
}) => {
  const pendingTopUpCount = useMemo(
    () => coinTopUpRequests.filter((r) => r.status === 'pending').length,
    [coinTopUpRequests]
  );

  const [subTab, setSubTab] = useState<'topups' | 'send_4digit' | 'settings' | 'wallets'>(
    pendingTopUpCount > 0 ? 'topups' : 'send_4digit'
  );

  // Admin-Only 4-Digit Coin Send State
  const [sendShortCode, setSendShortCode] = useState('');
  const [sendAmount, setSendAmount] = useState<number>(50);
  const [sendTitle, setSendTitle] = useState('កាដូកាក់មាសពី Admin Manager');
  const [sendMessage, setSendMessage] = useState(
    'សូមអបអរសាទរ! Admin បានផ្ញើកាក់មាសជូនអ្នក។ សូមចុចប៊ូតុងទទួលយកឥឡូវនេះ!'
  );
  const [lookedUpWallet, setLookedUpWallet] = useState<UserWallet | null>(null);
  const [lookingUpShortCode, setLookingUpShortCode] = useState(false);
  const [sendingGift, setSendingGift] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Top-Up Requests Queue state
  const [topUpFilter, setTopUpFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [processingTopUpId, setProcessingTopUpId] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<string | null>(null);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // Unified Gold Coin, Top-Up Packages & Ad-Reward Settings state
  const [referralEnabled, setReferralEnabled] = useState(settings.referralEnabled !== false);
  const [rewardCoins, setRewardCoins] = useState(settings.referralRewardCoins ?? 10);
  const [welcomeCoins, setWelcomeCoins] = useState(settings.referralWelcomeCoins ?? 0);
  const [coinLabel, setCoinLabel] = useState(settings.coinLabel || 'កាក់មាស');

  // Top-Up Config
  const [coinTopUpEnabled, setCoinTopUpEnabled] = useState(settings.coinTopUpEnabled !== false);
  const [coinTopUpCurrency, setCoinTopUpCurrency] = useState(
    settings.coinTopUpCurrency || settings.monthlyVipCurrency || 'USD'
  );
  const [customRatePerUnit, setCustomRatePerUnit] = useState(settings.coinTopUpCustomRatePerUnit ?? 50);
  const [minCustomCoins, setMinCustomCoins] = useState(settings.coinTopUpMinCustomCoins ?? 20);
  const [topUpPackages, setTopUpPackages] = useState<CoinTopUpPackage[]>(
    Array.isArray(settings.coinTopUpPackages) && settings.coinTopUpPackages.length > 0
      ? settings.coinTopUpPackages
      : RECOMMENDED_COIN_TOPUP_PACKAGES
  );

  // Earn Coins from Ads Config (Fixed + Daily/Weekly Auto-Random)
  const initialRandomCfg = useMemo<AdRewardRandomConfig>(
    () =>
      settings.adRewardRandomConfig
        ? sanitizeAdRewardRandomConfig(
            settings.adRewardRandomConfig,
            Number(settings.adRewardCoinsPerClick ?? 2) || 2
          )
        : DEFAULT_AD_REWARD_RANDOM_CONFIG,
    [settings.adRewardRandomConfig, settings.adRewardCoinsPerClick]
  );

  const [adRewardEnabled, setAdRewardEnabled] = useState(settings.adRewardEnabled !== false);
  const [adRewardCoinsPerClick, setAdRewardCoinsPerClick] = useState(
    settings.adRewardCoinsPerClick ?? 2
  );
  const [adRewardDailyLimit, setAdRewardDailyLimit] = useState(settings.adRewardDailyLimit ?? 10);
  const [adRewardMinViewSeconds, setAdRewardMinViewSeconds] = useState(
    settings.adRewardMinViewSeconds ?? 5
  );
  const [adRewardCooldownSeconds, setAdRewardCooldownSeconds] = useState(
    settings.adRewardCooldownSeconds ?? 15
  );
  const [adRandomConfig, setAdRandomConfig] = useState<AdRewardRandomConfig>(initialRandomCfg);
  const [customPoolText, setCustomPoolText] = useState<string>(
    initialRandomCfg.customValues.join(', ')
  );

  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Wallets & Manual Adjustments state
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedWalletCode, setExpandedWalletCode] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<number>(10);
  const [adjustNote, setAdjustNote] = useState<string>('');
  const [adjustBusyCode, setAdjustBusyCode] = useState<string | null>(null);
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Sync local form if Firestore settings update from another tab/admin
  useEffect(() => {
    setReferralEnabled(settings.referralEnabled !== false);
    setRewardCoins(settings.referralRewardCoins ?? 10);
    setWelcomeCoins(settings.referralWelcomeCoins ?? 0);
    setCoinLabel(settings.coinLabel || 'កាក់មាស');

    setCoinTopUpEnabled(settings.coinTopUpEnabled !== false);
    setCoinTopUpCurrency(settings.coinTopUpCurrency || settings.monthlyVipCurrency || 'USD');
    setCustomRatePerUnit(settings.coinTopUpCustomRatePerUnit ?? 50);
    setMinCustomCoins(settings.coinTopUpMinCustomCoins ?? 20);
    if (Array.isArray(settings.coinTopUpPackages) && settings.coinTopUpPackages.length > 0) {
      setTopUpPackages(settings.coinTopUpPackages);
    }

    setAdRewardEnabled(settings.adRewardEnabled !== false);
    setAdRewardCoinsPerClick(settings.adRewardCoinsPerClick ?? 2);
    setAdRewardDailyLimit(settings.adRewardDailyLimit ?? 10);
    setAdRewardMinViewSeconds(settings.adRewardMinViewSeconds ?? 5);
    setAdRewardCooldownSeconds(settings.adRewardCooldownSeconds ?? 15);
    const syncedRandom = settings.adRewardRandomConfig
      ? sanitizeAdRewardRandomConfig(
          settings.adRewardRandomConfig,
          Number(settings.adRewardCoinsPerClick ?? 2) || 2
        )
      : {
          ...DEFAULT_AD_REWARD_RANDOM_CONFIG,
          enabled: false,
          scheduleMode: 'fixed' as const,
          minCoins: roundCoins(Number(settings.adRewardCoinsPerClick ?? 2) || 2),
          maxCoins: roundCoins(Number(settings.adRewardCoinsPerClick ?? 2) || 2),
          customValues: [roundCoins(Number(settings.adRewardCoinsPerClick ?? 2) || 2)],
        };
    setAdRandomConfig(syncedRandom);
    setCustomPoolText(syncedRandom.customValues.join(', '));
  }, [settings]);

  const liveRandomPreview = useMemo(
    () =>
      buildAdminRandomPreview({
        config: adRandomConfig,
        fixedCoins: adRewardCoinsPerClick,
      }),
    [adRandomConfig, adRewardCoinsPerClick]
  );

  const activeCoinLabel = (coinLabel || settings.coinLabel || 'កាក់មាស').trim() || 'កាក់មាស';

  const stats = useMemo(() => {
    let totalBalance = 0;
    let totalEarned = 0;
    let totalSpent = 0;
    let totalUnlocked = 0;
    for (const w of wallets) {
      totalBalance += w.balance || 0;
      totalEarned += w.totalEarned || 0;
      totalSpent += w.totalSpent || 0;
      totalUnlocked += w.unlockedItems?.length || 0;
    }
    const approvedTopUpCount = coinTopUpRequests.filter((r) => r.status === 'approved').length;
    return {
      walletCount: wallets.length,
      referralCount: referrals.length,
      approvedTopUpCount,
      totalBalance,
      totalEarned,
      totalSpent,
      totalUnlocked,
    };
  }, [wallets, referrals, coinTopUpRequests]);

  const filteredTopUpRequests = useMemo(() => {
    if (topUpFilter === 'all') return coinTopUpRequests;
    return coinTopUpRequests.filter((r) => r.status === topUpFilter);
  }, [coinTopUpRequests, topUpFilter]);

  const filteredWallets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return wallets;
    return wallets.filter(
      (w) =>
        w.walletCode.toLowerCase().includes(q) ||
        (w.shortCode || '').toLowerCase().includes(q) ||
        (w.deviceId || '').toLowerCase().includes(q) ||
        (w.referredByCode || '').toLowerCase().includes(q)
    );
  }, [wallets, searchQuery]);

  const matchedRecipientWallet = useMemo(() => {
    const clean = sendShortCode.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) return null;
    const localMatch = wallets.find((w) => w.shortCode === clean);
    if (localMatch) return localMatch;
    if (lookedUpWallet && lookedUpWallet.shortCode === clean) return lookedUpWallet;
    return null;
  }, [sendShortCode, wallets, lookedUpWallet]);

  const handleLookupShortCode = async () => {
    const clean = sendShortCode.replace(/\D/g, '').slice(0, 4);
    if (!/^[0-9]{4}$/.test(clean)) {
      setSendFeedback({ type: 'err', text: 'សូមបញ្ចូលលេខកូដ ៤ ខ្ទង់ (ឧ. 4829)។' });
      return;
    }
    setLookingUpShortCode(true);
    setSendFeedback(null);
    try {
      const found = await lookupWalletByShortCode(clean);
      setLookedUpWallet(found);
      if (!found) {
        setSendFeedback({
          type: 'err',
          text: `រកមិនឃើញកាបូបអ្នកប្រើប្រាស់ដែលមានលេខកូដ #${clean} ទេ។`,
        });
      }
    } catch (err) {
      setSendFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to look up 4-digit code.',
      });
    } finally {
      setLookingUpShortCode(false);
    }
  };

  const handleSendCoinsByShortCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sendShortCode.replace(/\D/g, '').slice(0, 4);
    if (!/^[0-9]{4}$/.test(clean)) {
      setSendFeedback({ type: 'err', text: 'សូមបញ្ចូលលេខកូដ ៤ ខ្ទង់ឱ្យត្រឹមត្រូវ។' });
      return;
    }
    const amt = Math.floor(Number(sendAmount) || 0);
    if (amt < 1) {
      setSendFeedback({ type: 'err', text: 'ចំនួនកាក់មាសត្រូវតែធំជាង ឬស្មើ 1។' });
      return;
    }
    setSendingGift(true);
    setSendFeedback(null);
    try {
      const res = await sendCoinsByShortCodeAdmin({
        shortCode: clean,
        amount: amt,
        title: sendTitle.trim() || 'កាដូកាក់មាសពី Admin Manager',
        message:
          sendMessage.trim() || 'សូមអបអរសាទរ! Admin បានផ្ញើកាក់មាសជូនអ្នក។ ចុចទទួលយកឥឡូវនេះ!',
        source: 'admin_direct',
        knownWallet: matchedRecipientWallet,
      });
      setSendFeedback({
        type: 'ok',
        text: `បានផ្ញើ +${amt.toLocaleString()} ${activeCoinLabel} ទៅលេខកូដ #${clean} (${res.recipientWallet.walletCode}) ជោគជ័យ! Pop-Up ទទួលកាក់នឹងលោតលើអេក្រង់ User ដោយស្វ័យប្រវត្តិ។`,
      });
      setSendShortCode('');
      setLookedUpWallet(null);
    } catch (err) {
      setSendFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចផ្ញើកាក់មាសបានទេ។',
      });
    } finally {
      setSendingGift(false);
    }
  };

  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const cleanedPackages: CoinTopUpPackage[] = topUpPackages
        .filter((p) => p.coins > 0)
        .slice(0, 12)
        .map((p, idx) => ({
          id: (p.id || `pack_${idx + 1}`).trim().slice(0, 48),
          label: (p.label || `Package ${idx + 1}`).trim().slice(0, 80),
          coins: Math.max(1, Math.min(10000000, Math.floor(Number(p.coins) || 1))),
          bonusCoins: Math.max(0, Math.min(10000000, Math.floor(Number(p.bonusCoins) || 0))),
          price: Math.max(0, Math.min(10000000, Number(p.price) || 0)),
          isRecommended: Boolean(p.isRecommended),
        }));

      const parsedPool = parseCustomCoinValuesInput(customPoolText);
      const isRandomActive = adRandomConfig.scheduleMode !== 'fixed';
      const cleanedFixedCoins = roundCoins(
        Math.max(0.001, Math.min(10000, Number(adRewardCoinsPerClick) || 0.001))
      );
      const sanitizedRandom = sanitizeAdRewardRandomConfig(
        {
          ...adRandomConfig,
          enabled: isRandomActive,
          minCoins: isRandomActive ? adRandomConfig.minCoins : cleanedFixedCoins,
          maxCoins: isRandomActive ? adRandomConfig.maxCoins : cleanedFixedCoins,
          customValues: isRandomActive ? parsedPool : [cleanedFixedCoins],
        },
        cleanedFixedCoins
      );

      await saveChannelSettings({
        ...settings,
        referralEnabled,
        referralRewardCoins: Math.max(0, Math.min(100000, Math.floor(Number(rewardCoins) || 0))),
        referralWelcomeCoins: Math.max(0, Math.min(100000, Math.floor(Number(welcomeCoins) || 0))),
        coinLabel: activeCoinLabel,
        coinTopUpEnabled,
        coinTopUpCurrency: (coinTopUpCurrency || 'USD').trim().slice(0, 12),
        coinTopUpCustomRatePerUnit: Math.max(1, Math.min(100000, Number(customRatePerUnit) || 50)),
        coinTopUpMinCustomCoins: Math.max(1, Math.min(1000000, Math.floor(Number(minCustomCoins) || 20))),
        coinTopUpPackages:
          cleanedPackages.length > 0 ? cleanedPackages : RECOMMENDED_COIN_TOPUP_PACKAGES,
        adRewardEnabled,
        adRewardCoinsPerClick: isRandomActive ? sanitizedRandom.maxCoins : cleanedFixedCoins,
        adRewardDailyLimit: Math.max(1, Math.min(500, Math.floor(Number(adRewardDailyLimit) || 1))),
        adRewardMinViewSeconds: Math.max(0, Math.min(120, Math.floor(Number(adRewardMinViewSeconds) || 0))),
        adRewardCooldownSeconds: Math.max(0, Math.min(3600, Math.floor(Number(adRewardCooldownSeconds) || 0))),
        adRewardRandomConfig: sanitizedRandom,
      });
      setConfigMsg({
        type: 'ok',
        text: 'បានរក្សាទុកការកំណត់ Top-Up, រកកាក់ពី Ads (Random ប្រចាំថ្ងៃ/អាទិត្យ) និងរង្វាន់ណែនាំមិត្តភក្តិជោគជ័យ!',
      });
    } catch (err) {
      setConfigMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save Gold Coin settings.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApproveTopUp = async (req: CoinTopUpRequestItem) => {
    setProcessingTopUpId(req.id);
    setQueueFeedback(null);
    try {
      await approveCoinTopUpRequestAdmin({
        request: req,
        adminNote: adminNotes[req.id] || 'Approved & credited',
      });
      const total = (req.coins || 0) + (req.bonusCoins || 0);
      setQueueFeedback(
        `បានអនុម័ត និងបញ្ចូល +${total.toLocaleString()} ${activeCoinLabel} ទៅកាបូប ${req.walletCode} ជោគជ័យ!`
      );
    } catch (err) {
      setQueueFeedback(err instanceof Error ? err.message : 'Failed to approve top-up.');
    } finally {
      setProcessingTopUpId(null);
    }
  };

  const handleRejectTopUp = async (req: CoinTopUpRequestItem) => {
    setProcessingTopUpId(req.id);
    setQueueFeedback(null);
    try {
      await rejectCoinTopUpRequestAdmin(
        req.id,
        adminNotes[req.id] || 'រូបភាពវិក្កយបត្រមិនត្រឹមត្រូវ ឬមិនឃើញទឹកប្រាក់ចូល។'
      );
      setQueueFeedback(`បានបដិសេធសំណើ Top-Up របស់ ${req.walletCode}។`);
    } catch (err) {
      setQueueFeedback(err instanceof Error ? err.message : 'Failed to reject top-up.');
    } finally {
      setProcessingTopUpId(null);
    }
  };

  const handleAddPackage = () => {
    if (topUpPackages.length >= 12) return;
    setTopUpPackages((prev) => [
      ...prev,
      {
        id: `pack_${Date.now().toString(36)}`,
        label: 'Custom Pack',
        coins: 100,
        bonusCoins: 10,
        price: 2,
        isRecommended: false,
      },
    ]);
  };

  const handleUpdatePackage = (idx: number, patch: Partial<CoinTopUpPackage>) => {
    setTopUpPackages((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const handleDeletePackage = (idx: number) => {
    setTopUpPackages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAdjustCoins = async (wallet: UserWallet, direction: 'add' | 'deduct') => {
    const absAmount = Math.max(1, Math.floor(Number(adjustAmount) || 0));
    if (absAmount <= 0) return;
    setAdjustBusyCode(wallet.walletCode);
    setAdjustFeedback(null);
    try {
      const delta = direction === 'add' ? absAmount : -absAmount;
      await adjustUserWalletCoinsAdmin({
        wallet,
        delta,
        note:
          adjustNote.trim() ||
          (direction === 'add' ? 'Admin បន្ថែមកាក់មាស' : 'Admin កាត់កាក់មាស'),
      });
      setAdjustNote('');
      setAdjustFeedback(
        `${direction === 'add' ? '+' : '-'}${absAmount} ${activeCoinLabel} updated for ${wallet.walletCode}`
      );
    } catch (err) {
      setAdjustFeedback(err instanceof Error ? err.message : 'Failed to update wallet.');
    } finally {
      setAdjustBusyCode(null);
    }
  };

  const handleCopyCode = (code: string) => {
    void navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1600);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-500" />
            <span>Gold Coins · Top-Up KHQR &amp; Ad Rewards Manager</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            អនុម័តវិក្កយបត្រ Top-Up កាក់មាស, កំណត់កញ្ចប់លក់កាក់, រង្វាន់មើល Ads, ណែនាំមិត្តភក្តិ និងគ្រប់គ្រងកាបូបអ្នកប្រើប្រាស់។
          </p>
        </div>
        {onJumpToMovies && (
          <button
            type="button"
            onClick={onJumpToMovies}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm transition-colors self-start sm:self-auto"
          >
            <Film className="w-4 h-4" />
            <span>កំណត់តម្លៃកាក់លើវីដេអូ</span>
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pending Top-Ups</span>
            <CreditCard className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
            {pendingTopUpCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            បានអនុម័តសរុប {stats.approvedTopUpCount.toLocaleString()} ដង
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>User Wallets</span>
            <Wallet className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {stats.walletCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            មិត្តភក្តិបានណែនាំ {stats.referralCount.toLocaleString()} នាក់
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Coins Issued</span>
            <Gift className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
            {formatCoinAmount(stats.totalEarned)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            នៅសល់ក្នុងកាបូប {formatCoinAmount(stats.totalBalance)} {activeCoinLabel}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Coins Spent</span>
            <Sparkles className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
            {formatCoinAmount(stats.totalSpent)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            ដោះសោវីដេអូសរុប {stats.totalUnlocked.toLocaleString()} ដង
          </div>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
        {(
          [
            {
              id: 'topups',
              label: 'សំណើ Top-Up កាក់ (KHQR)',
              icon: <CreditCard className="w-3.5 h-3.5" />,
              badge: pendingTopUpCount,
            },
            {
              id: 'send_4digit',
              label: 'ផ្ញើកាក់តាមកូដ ៤ ខ្ទង់ (Admin Only)',
              icon: <Send className="w-3.5 h-3.5" />,
            },
            {
              id: 'settings',
              label: 'កំណត់ Top-Up, រកកាក់ Ads & ណែនាំ',
              icon: <Settings className="w-3.5 h-3.5" />,
            },
            {
              id: 'wallets',
              label: `កាបូបអ្នកប្រើ (${wallets.length})`,
              icon: <Wallet className="w-3.5 h-3.5" />,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subTab === t.id
                ? 'bg-[#0088CC] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {'badge' in t && t.badge > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold flex items-center justify-center ${
                  subTab === t.id ? 'bg-white text-[#0088CC]' : 'bg-rose-500 text-white'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ==================== SUB-TAB: ADMIN-ONLY SEND GOLD COINS BY 4-DIGIT CODE ==================== */}
      {subTab === 'send_4digit' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleSendCoinsByShortCode(e)}
            className="rounded-2xl border border-amber-500/35 bg-white dark:bg-[#17212B] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-amber-500" />
                  <span>ផ្ញើកាក់មាសតាមលេខកូដ ៤ ខ្ទង់ (Admin-Only Pop-Up Gift)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  មានតែ Admin Manager ប៉ុណ្ណោះដែលអាចផ្ញើកាក់មាស — User ទទួលបានប្រអប់សារ Pop-Up លើអេក្រង់ដើម្បីចុចទទួលយកកាក់មាសភ្លាមៗ។
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold self-start sm:self-auto">
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin Only (Protected)
              </span>
            </div>

            {sendFeedback && (
              <div
                className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
                  sendFeedback.type === 'ok'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {sendFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 4-Digit Short Code Input + Lookup */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  លេខកូដ ៤ ខ្ទង់របស់អ្នកប្រើប្រាស់ (User 4-Digit Code)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Hash className="w-4 h-4 text-amber-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={sendShortCode}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setSendShortCode(digits);
                        setLookedUpWallet(null);
                      }}
                      placeholder="ឧ. 4829"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-base font-mono font-bold tracking-widest text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={lookingUpShortCode || sendShortCode.length !== 4}
                    onClick={() => void handleLookupShortCode()}
                    className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-xs font-bold disabled:opacity-50 shrink-0"
                  >
                    {lookingUpShortCode ? 'កំពុងស្វែងរក...' : 'ស្វែងរក'}
                  </button>
                </div>

                {matchedRecipientWallet ? (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>រកឃើញ User #{matchedRecipientWallet.shortCode}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                        Wallet: {matchedRecipientWallet.walletCode}
                        {matchedRecipientWallet.isWalletFrozen ? ' · (FROZEN)' : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {(matchedRecipientWallet.balance || 0).toLocaleString()} {activeCoinLabel}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">សមតុល្យបច្ចុប្បន្ន</div>
                    </div>
                  </div>
                ) : sendShortCode.length === 4 ? (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ចុច &ldquo;ស្វែងរក&rdquo; ឬចុចផ្ញើផ្ទាល់ ដើម្បីផ្ទៀងផ្ទាត់កូដ #{sendShortCode} ក្នុង Firestore។
                  </div>
                ) : null}
              </div>

              {/* Amount + Quick Presets */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  ចំនួន{activeCoinLabel}ដែលត្រូវផ្ញើ (Amount)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000000}
                  value={sendAmount}
                  onChange={(e) => setSendAmount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-base font-mono font-bold text-amber-600 dark:text-amber-400"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[10, 25, 50, 100, 250, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSendAmount(amt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                        sendAmount === amt
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      +{amt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  ចំណងជើង Pop-Up (Title)
                </span>
                <input
                  type="text"
                  maxLength={160}
                  value={sendTitle}
                  onChange={(e) => setSendTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs font-medium"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  សារជូនដំណឹងលើប្រអប់ Pop-Up (Message)
                </span>
                <input
                  type="text"
                  maxLength={500}
                  value={sendMessage}
                  onChange={(e) => setSendMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                User មិនអាចផ្ញើកាក់មាសទៅវិញទៅមកបានទេ — សិទ្ធិផ្ញើកាក់ត្រូវបានការពារដោយ Firestore Rules សម្រាប់តែ Admin ប៉ុណ្ណោះ។
              </span>
              <button
                type="submit"
                disabled={sendingGift || sendShortCode.length !== 4}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-50 shrink-0"
              >
                <Gift className="w-4 h-4" />
                {sendingGift
                  ? 'កំពុងផ្ញើកាក់មាស...'
                  : `ផ្ញើ +${sendAmount.toLocaleString()} ${activeCoinLabel} (Send Gift Pop-Up)`}
              </button>
            </div>
          </form>

          {/* Recent Admin Coin Transfers & Annual Giveaway Gifts Table */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                  <span>ប្រវត្តិផ្ញើកាក់មាសតាមកូដ ៤ ខ្ទង់ ({coinTransfers.length})</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  តាមដានស្ថានភាពកាដូកាក់មាស (រង់ចាំ User ចុចទទួល ឬបានទទួលរួចរាល់)។
                </p>
              </div>
            </div>

            {coinTransfers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                មិនទាន់មានប្រវត្តិផ្ញើកាក់មាសតាមលេខកូដ ៤ ខ្ទង់នៅឡើយទេ។
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">កូដ ៤ ខ្ទង់ / Wallet</th>
                      <th className="py-2 px-3 font-semibold">ប្រភព</th>
                      <th className="py-2 px-3 font-semibold">ចំនួន</th>
                      <th className="py-2 px-3 font-semibold">សារ</th>
                      <th className="py-2 px-3 font-semibold">ស្ថានភាព</th>
                      <th className="py-2 pl-3 font-semibold text-right">ពេលវេលា</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
                    {coinTransfers.map((tr) => (
                      <tr key={tr.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono font-bold mr-1.5">
                            #{tr.recipientShortCode}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {tr.recipientWalletCode}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              tr.source === 'annual_giveaway'
                                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                                : 'bg-[#0088CC]/15 text-[#0088CC] dark:text-[#2AABEE]'
                            }`}
                          >
                            {tr.source === 'annual_giveaway' ? 'Annual Giveaway' : 'Admin Direct'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          +{tr.amount.toLocaleString()} {activeCoinLabel}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs truncate text-slate-600 dark:text-slate-300">
                          {tr.title} — {tr.message}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {tr.status === 'claimed' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              បានទទួលរួចរាល់
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              <Clock className="w-3 h-3" />
                              រង់ចាំ User ចុចទទួល
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatRelativeDate(tr.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== SUB-TAB 1: KHQR TOP-UP APPROVAL QUEUE ==================== */}
      {subTab === 'topups' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setTopUpFilter(status)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                    topUpFilter === status
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              ចុច Approve ដើម្បីបញ្ចូល{activeCoinLabel}ចូលកាបូបអ្នកប្រើដោយស្វ័យប្រវត្តិ (Atomically)
            </div>
          </div>

          {queueFeedback && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {queueFeedback}
            </div>
          )}

          {filteredTopUpRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/10 bg-white dark:bg-[#17212B] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              មិនមានសំណើ Top-Up កាក់មាសក្នុងក្រុម &ldquo;{topUpFilter}&rdquo; នៅឡើយទេ។
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTopUpRequests.map((req) => {
                const safeReceipt = sanitizeImageSrc(req.receiptImage);
                const totalCredit = (req.coins || 0) + (req.bonusCoins || 0);
                const isBusy = processingTopUpId === req.id;

                return (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 flex flex-col md:flex-row gap-4"
                  >
                    {/* Receipt Thumbnail */}
                    <div className="shrink-0">
                      {safeReceipt ? (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptUrl(safeReceipt)}
                          className="relative group w-28 h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0E1621]"
                        >
                          <img
                            src={safeReceipt}
                            alt="KHQR Receipt"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                            <Eye className="w-4 h-4" />
                            មើលពេញ
                          </span>
                        </button>
                      ) : (
                        <div className="w-28 h-36 rounded-xl bg-slate-100 dark:bg-[#0E1621] flex items-center justify-center text-[11px] text-slate-400">
                          No Receipt
                        </div>
                      )}
                    </div>

                    {/* Details & Approve / Reject Actions */}
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                              req.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : req.status === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {req.status === 'pending' && <Clock className="w-3 h-3" />}
                            {req.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                            {req.status === 'rejected' && <XCircle className="w-3 h-3" />}
                            {req.status}
                          </span>
                          <code className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0E1621] text-xs font-mono font-bold text-slate-900 dark:text-white">
                            {req.walletCode}
                          </code>
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {req.packageLabel}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeDate(req.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono font-bold">
                          +{req.coins.toLocaleString()}
                          {req.bonusCoins > 0 ? ` + ${req.bonusCoins.toLocaleString()} Bonus` : ''} ={' '}
                          {totalCredit.toLocaleString()} {activeCoinLabel}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                          ទឹកប្រាក់៖ {req.amount} {req.currency}
                        </span>
                      </div>

                      {req.note && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 rounded-xl">
                          កំណត់ចំណាំអ្នកប្រើ៖ {req.note}
                        </div>
                      )}

                      {req.status === 'pending' ? (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={adminNotes[req.id] || ''}
                            onChange={(e) =>
                              setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            placeholder="កំណត់ចំណាំ Admin (ជម្រើសបន្ថែម / មូលហេតុបដិសេធ)"
                            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApproveTopUp(req)}
                              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {isBusy ? 'កំពុងបញ្ចូល...' : `Approve (+${totalCredit.toLocaleString()})`}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRejectTopUp(req)}
                              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                              Reject
                            </button>
                          </div>
                        </div>
                      ) : (
                        req.adminNote && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Admin Note: {req.adminNote}
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== SUB-TAB 2: UNIFIED TOP-UP, AD REWARDS & REFERRAL SETTINGS ==================== */}
      {subTab === 'settings' && (
        <form onSubmit={(e) => void handleSaveAllSettings(e)} className="space-y-5">
          {/* SECTION A: GOLD COIN TOP-UP PACKAGES & KHQR RATE */}
          <div className="rounded-2xl border border-amber-500/35 bg-white dark:bg-[#17212B] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-amber-500" />
                  <span>១. ការកំណត់ Top-Up កាក់មាស (KHQR Packages &amp; Custom Rate)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ប្រើប្រាស់ KHQR របស់ឆានែលដូច VIP Subscription — អាចកំណត់កញ្ចប់ដោយសេរី ឬចុចប្រើកញ្ចប់តាមការ Recommend។
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTopUpPackages(RECOMMENDED_COIN_TOPUP_PACKAGES)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-bold transition-colors"
                >
                  <Star className="w-3.5 h-3.5 fill-current" />
                  ប្រើកញ្ចប់តាមការ Recommend
                </button>
                <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0E1621] text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={coinTopUpEnabled}
                    onChange={(e) => setCoinTopUpEnabled(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span>{coinTopUpEnabled ? 'បើក Top-Up' : 'បិទ Top-Up'}</span>
                </label>
              </div>
            </div>

            {/* Currency & Custom Free-Amount Rate */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  រូបិយប័ណ្ណ (Currency)
                </span>
                <input
                  type="text"
                  maxLength={12}
                  value={coinTopUpCurrency}
                  onChange={(e) => setCoinTopUpCurrency(e.target.value)}
                  placeholder="USD / KHR"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  អត្រាកំណត់ដោយសេរី ({activeCoinLabel} / 1 {coinTopUpCurrency || 'USD'})
                </span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={customRatePerUnit}
                  onChange={(e) => setCustomRatePerUnit(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  ចំនួន{activeCoinLabel}អប្បបរមា (Min Custom Coins)
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={minCustomCoins}
                  onChange={(e) => setMinCustomCoins(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>
            </div>

            {/* Editable Packages List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  បញ្ជីកញ្ចប់ Top-Up ({topUpPackages.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddPackage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white/10 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  បន្ថែមកញ្ចប់
                </button>
              </div>

              <div className="space-y-2">
                {topUpPackages.map((pack, idx) => (
                  <div
                    key={pack.id || idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10"
                  >
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={pack.label}
                        onChange={(e) => handleUpdatePackage(idx, { label: e.target.value })}
                        placeholder="ឈ្មោះកញ្ចប់"
                        className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={pack.coins}
                        onChange={(e) =>
                          handleUpdatePackage(idx, { coins: Math.max(1, Number(e.target.value) || 1) })
                        }
                        placeholder="កាក់មាស"
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                        title="ចំនួនកាក់មាស"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        value={pack.bonusCoins}
                        onChange={(e) =>
                          handleUpdatePackage(idx, {
                            bonusCoins: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        placeholder="+Bonus"
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                        title="កាក់បន្ថែម (Bonus Coins)"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={pack.price}
                        onChange={(e) =>
                          handleUpdatePackage(idx, { price: Math.max(0, Number(e.target.value) || 0) })
                        }
                        placeholder="តម្លៃ"
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                        title={`តម្លៃ (${coinTopUpCurrency})`}
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(pack.isRecommended)}
                          onChange={(e) =>
                            handleUpdatePackage(idx, { isRecommended: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                        <span>Recommend</span>
                      </label>
                      {topUpPackages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeletePackage(idx)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Delete package"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ជួរឈរ៖ ឈ្មោះកញ្ចប់ · កាក់មាស · កាក់ Bonus · តម្លៃ ({coinTopUpCurrency || 'USD'}) · សម្គាល់ Recommend
              </p>
            </div>
          </div>

          {/* SECTION B: EARN GOLD COINS FROM WATCHING/CLICKING ADS (DAILY & WEEKLY AUTO-RANDOM) */}
          <div className="rounded-2xl border border-emerald-500/35 bg-white dark:bg-[#17212B] p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-500" />
                  <span>២. ការកំណត់រកកាក់មាសតាមរយៈការចុចមើល Ads (Earn from Ads)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  គាំទ្រប្រព័ន្ធ Random ប្រចាំថ្ងៃ និងប្រចាំអាទិត្យដោយស្វ័យប្រវត្តិ (ឧ. 0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05...) ផ្តល់រង្វាន់ម្តងតិចម្តងច្រើនតាមសំណាង Ads និងគណនី User នីមួយៗ។
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0E1621] text-xs font-semibold shrink-0">
                <input
                  type="checkbox"
                  checked={adRewardEnabled}
                  onChange={(e) => setAdRewardEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
                <span>{adRewardEnabled ? 'បើករកកាក់ពី Ads' : 'បានបិទបណ្តោះអាសន្ន'}</span>
              </label>
            </div>

            {/* 4 One-Click Recommended Presets */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-amber-500" />
                <span>ជ្រើសរើសកញ្ចប់ស្តង់ដាររហ័ស (One-Click Presets)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {AD_REWARD_RECOMMENDED_PRESETS.map((preset) => {
                  const isMatched =
                    adRandomConfig.scheduleMode === preset.randomConfig.scheduleMode &&
                    adRandomConfig.minCoins === preset.randomConfig.minCoins &&
                    adRandomConfig.maxCoins === preset.randomConfig.maxCoins &&
                    adRandomConfig.luckCurve === preset.randomConfig.luckCurve &&
                    adRewardDailyLimit === preset.dailyLimit;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setAdRewardCoinsPerClick(preset.coinsPerClick);
                        setAdRewardDailyLimit(preset.dailyLimit);
                        setAdRewardMinViewSeconds(preset.minViewSeconds);
                        setAdRewardCooldownSeconds(preset.cooldownSeconds);
                        setAdRandomConfig({ ...preset.randomConfig });
                        setCustomPoolText(preset.randomConfig.customValues.join(', '));
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        isMatched
                          ? 'border-emerald-500 bg-emerald-500/12'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-emerald-500/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {preset.label}
                        </span>
                        {preset.recommended && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-white text-[10px] font-bold shrink-0">
                            Recommend
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {preset.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Schedule Mode Selector: Daily+Weekly / Daily / Weekly / Fixed */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                <span>របៀបបង្វិលរង្វាន់ស្វ័យប្រវត្តិ (Random Rotation Schedule)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {SCHEDULE_MODE_OPTIONS.map((opt) => {
                  const active = adRandomConfig.scheduleMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAdRandomConfig((prev) => ({
                          ...prev,
                          scheduleMode: opt.id,
                          enabled: opt.id !== 'fixed',
                        }))
                      }
                      className={`text-left p-2.5 rounded-xl border transition-colors ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/15'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-emerald-500/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {opt.label}
                        </span>
                        {opt.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-bold">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {opt.sub}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Random Range, Luck Curve & Custom Pool (when Random is Active) */}
            {adRandomConfig.scheduleMode !== 'fixed' ? (
              <div className="rounded-xl border border-emerald-500/25 bg-slate-50/80 dark:bg-[#0E1621]/90 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Dices className="w-4 h-4" />
                    <span>កំណត់តម្លៃកាក់ Random តាមសំណាង (Micro &amp; Decimal Support)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAdRandomConfig((prev) => ({
                        ...prev,
                        randomSeed: Math.floor(100 + Math.random() * 999800),
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-emerald-500 hover:text-white text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>សាកល្បង Random ថ្មី (Reseed)</span>
                  </button>
                </div>

                {/* Min / Max Decimal Range */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      កាក់អប្បបរមា / Ads (Min Coins · ឧ. 0.001)
                    </span>
                    <input
                      type="number"
                      step="0.001"
                      min={0.001}
                      max={10000}
                      value={adRandomConfig.minCoins}
                      onChange={(e) => {
                        const val = roundCoins(Math.max(0.001, Math.min(10000, Number(e.target.value) || 0.001)));
                        setAdRandomConfig((prev) => ({
                          ...prev,
                          minCoins: val,
                          maxCoins: Math.max(val, prev.maxCoins),
                        }));
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      កាក់អតិបរមា / Ads (Max Coins · ឧ. 0.05)
                    </span>
                    <input
                      type="number"
                      step="0.001"
                      min={0.001}
                      max={10000}
                      value={adRandomConfig.maxCoins}
                      onChange={(e) => {
                        const val = roundCoins(Math.max(0.001, Math.min(10000, Number(e.target.value) || 0.001)));
                        setAdRandomConfig((prev) => ({
                          ...prev,
                          maxCoins: Math.max(prev.minCoins, val),
                        }));
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                    />
                  </label>
                </div>

                {/* Custom Value Pool Input + Chips */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      បញ្ជីកម្រិតកាក់ Random (បំបែកដោយក្បៀស `,` · ទុកទទេដើម្បីឱ្យប្រព័ន្ធបង្កើតស្វ័យប្រវត្តិ)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const standardPool = [0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05];
                        setCustomPoolText(standardPool.join(', '));
                        setAdRandomConfig((prev) => ({
                          ...prev,
                          minCoins: 0.001,
                          maxCoins: 0.05,
                          customValues: standardPool,
                        }));
                      }}
                      className="text-[11px] font-semibold text-[#0088CC] dark:text-[#2AABEE] hover:underline"
                    >
                      ដាក់តម្លៃស្តង់ដារ 0.001..0.05
                    </button>
                  </div>
                  <input
                    type="text"
                    value={customPoolText}
                    onChange={(e) => {
                      const nextText = e.target.value;
                      setCustomPoolText(nextText);
                      const parsed = parseCustomCoinValuesInput(nextText);
                      if (parsed.length > 0) {
                        setAdRandomConfig((prev) => ({
                          ...prev,
                          minCoins: parsed[0],
                          maxCoins: parsed[parsed.length - 1],
                          customValues: parsed,
                        }));
                      } else {
                        setAdRandomConfig((prev) => ({ ...prev, customValues: [] }));
                      }
                    }}
                    placeholder="0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs font-mono font-semibold text-slate-900 dark:text-white"
                  />
                  {liveRandomPreview.pool.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {liveRandomPreview.pool.map((v) => (
                        <span
                          key={v}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          +{formatCoinAmount(v)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Luck Curve Selector */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    កម្រិតសំណាង &amp; ភាពញឹកញាប់ (Luck Curve)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {LUCK_CURVE_OPTIONS.map((curve) => {
                      const active = adRandomConfig.luckCurve === curve.id;
                      return (
                        <button
                          key={curve.id}
                          type="button"
                          onClick={() =>
                            setAdRandomConfig((prev) => ({ ...prev, luckCurve: curve.id }))
                          }
                          className={`text-left p-2.5 rounded-xl border transition-colors ${
                            active
                              ? 'border-amber-500 bg-amber-500/12'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-amber-500/40'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {curve.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {curve.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Daily & Weekly Auto-Variance Checkboxes */}
                <div className="flex flex-wrap gap-4 pt-1">
                  {(adRandomConfig.scheduleMode === 'daily' ||
                    adRandomConfig.scheduleMode === 'daily_weekly') && (
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adRandomConfig.dailyVarianceEnabled}
                        onChange={(e) =>
                          setAdRandomConfig((prev) => ({
                            ...prev,
                            dailyVarianceEnabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span>រលកសំណាងប្រចាំថ្ងៃ (ថ្ងៃខ្លះចេញតិច ថ្ងៃខ្លះចេញច្រើន)</span>
                    </label>
                  )}
                  {(adRandomConfig.scheduleMode === 'weekly' ||
                    adRandomConfig.scheduleMode === 'daily_weekly') && (
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adRandomConfig.weeklyBoostEnabled}
                        onChange={(e) =>
                          setAdRandomConfig((prev) => ({
                            ...prev,
                            weeklyBoostEnabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span>រលកសំណាងប្រចាំអាទិត្យ (ផ្លាស់ប្តូរស្វ័យប្រវត្តិរៀងរាល់សប្តាហ៍)</span>
                    </label>
                  )}
                </div>

                {/* Live Preview: Per-Ad & Per-User Random Output */}
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      ឧទាហរណ៍លទ្ធផល Random ជាក់ស្តែង (ផ្សេងគ្នាតាម Ads និងគណនី User)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                        ថ្ងៃ {liveRandomPreview.waves.dayKey}: {liveRandomPreview.waves.dayWaveLabelKh}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#0088CC]/15 text-[#0088CC] dark:text-[#2AABEE] font-semibold">
                        សប្តាហ៍ {liveRandomPreview.waves.weekKey}: {liveRandomPreview.waves.weekWaveLabelKh}
                      </span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                          <th className="py-1.5 pr-2 font-semibold">ផ្ទាំង Ads</th>
                          <th className="py-1.5 px-2 font-semibold">គណនី User A (សំណាង A)</th>
                          <th className="py-1.5 pl-2 font-semibold">គណនី User B (សំណាង B)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
                        {liveRandomPreview.rows.map((row) => (
                          <tr key={row.adLabel}>
                            <td className="py-1.5 pr-2 font-medium text-slate-700 dark:text-slate-200">
                              {row.adLabel}
                            </td>
                            <td className="py-1.5 px-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              +{formatCoinAmount(row.userA.amount)} {activeCoinLabel}{' '}
                              <span className="font-sans font-normal text-[10px] text-slate-400">
                                ({row.userA.tierLabelKh})
                              </span>
                            </td>
                            <td className="py-1.5 pl-2 font-mono font-bold text-amber-600 dark:text-amber-400">
                              +{formatCoinAmount(row.userB.amount)} {activeCoinLabel}{' '}
                              <span className="font-sans font-normal text-[10px] text-slate-400">
                                ({row.userB.tierLabelKh})
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Core Limits & Fixed Coins Inputs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {adRandomConfig.scheduleMode === 'fixed' && (
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    កាក់មាស / មើល Ads ១ ដង
                  </span>
                  <input
                    type="number"
                    step="0.001"
                    min={0.001}
                    max={10000}
                    value={adRewardCoinsPerClick}
                    onChange={(e) =>
                      setAdRewardCoinsPerClick(
                        roundCoins(Math.max(0.001, Math.min(10000, Number(e.target.value) || 0.001)))
                      )
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                  />
                </label>
              )}

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  ដែនកំណត់អតិបរមា / ថ្ងៃ (ដង)
                </span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={adRewardDailyLimit}
                  onChange={(e) => setAdRewardDailyLimit(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  រយៈពេលមើលអប្បបរមា (វិនាទី)
                </span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={adRewardMinViewSeconds}
                  onChange={(e) =>
                    setAdRewardMinViewSeconds(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  រង់ចាំម្តងទៀត Cooldown (វិនាទី)
                </span>
                <input
                  type="number"
                  min={0}
                  max={3600}
                  value={adRewardCooldownSeconds}
                  onChange={(e) =>
                    setAdRewardCooldownSeconds(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold"
                />
              </label>
            </div>

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              {adRandomConfig.scheduleMode !== 'fixed' ? (
                <>
                  សង្ខេប Random៖ អ្នកប្រើម្នាក់អាចរកបានចន្លោះ{' '}
                  <strong className="font-mono">
                    +{formatCoinAmount(roundCoins(adRandomConfig.minCoins * adRewardDailyLimit))} ~ +
                    {formatCoinAmount(roundCoins(adRandomConfig.maxCoins * adRewardDailyLimit))}{' '}
                    {activeCoinLabel}/ថ្ងៃ
                  </strong>{' '}
                  ({adRewardDailyLimit} Ads × Random {formatCoinAmount(adRandomConfig.minCoins)}~
                  {formatCoinAmount(adRandomConfig.maxCoins)} {activeCoinLabel})។ Firestore Rules
                  ផ្ទៀងផ្ទាត់ដែនកំណត់ Min–Max និងចំនួនដងប្រចាំថ្ងៃដោយស្វ័យប្រវត្តិដើម្បីការពារការបន្លំ។
                </>
              ) : (
                <>
                  សង្ខេប៖ អ្នកប្រើម្នាក់អាចរកបានអតិបរមា{' '}
                  <strong className="font-mono">
                    +{formatCoinAmount(roundCoins(adRewardCoinsPerClick * adRewardDailyLimit))}{' '}
                    {activeCoinLabel}/ថ្ងៃ
                  </strong>{' '}
                  ({adRewardDailyLimit} Ads × {formatCoinAmount(adRewardCoinsPerClick)} {activeCoinLabel})។
                  Firestore Rules ផ្ទៀងផ្ទាត់តម្លៃនេះដោយស្វ័យប្រវត្តិដើម្បីការពារការបន្លំ។
                </>
              )}
            </div>
          </div>

          {/* SECTION C: REFERRAL REWARD & COIN LABEL SETTINGS */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                  <span>៣. ការកំណត់រង្វាន់ណែនាំមិត្តភក្តិ (Referral Reward &amp; Coin Label)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  អ្នកប្រើប្រាស់ម្នាក់ណែនាំមិត្តភក្តិថ្មីបាន ១ នាក់ តាមតំណលីងផ្ទាល់ខ្លួន នឹងទទួលបានកាក់មាសដោយស្វ័យប្រវត្តិ។
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0E1621]">
                <input
                  type="checkbox"
                  checked={referralEnabled}
                  onChange={(e) => setReferralEnabled(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {referralEnabled ? 'ប្រព័ន្ធណែនាំកំពុងបើក' : 'បានបិទបណ្តោះអាសន្ន'}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  រង្វាន់កាក់មាស / មិត្តភក្តិ ១ នាក់
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={rewardCoins}
                  onChange={(e) => setRewardCoins(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold text-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {REWARD_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRewardCoins(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-colors ${
                        rewardCoins === preset
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      +{preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  កាក់ស្វាគមន៍សម្រាប់មិត្តថ្មី (Welcome Bonus)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={welcomeCoins}
                  onChange={(e) => setWelcomeCoins(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  ដាក់ 0 បើផ្តល់កាក់មាសឱ្យតែអ្នកណែនាំ ឬដាក់ចំនួន (ឧ. 5) ដើម្បីលើកទឹកចិត្តមិត្តភក្តិថ្មីផង។
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  ឈ្មោះកាក់បង្ហាញលើវេបសាយ (Coin Label)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={coinLabel}
                  onChange={(e) => setCoinLabel(e.target.value)}
                  placeholder="កាក់មាស"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-medium text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Unified Save Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
            <div className="text-xs">
              {configMsg ? (
                <span
                  className={
                    configMsg.type === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-500 font-semibold'
                  }
                >
                  {configMsg.text}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  រក្សាទុកការកំណត់ Top-Up, រកកាក់ពី Ads និងរង្វាន់ណែនាំមិត្តភក្តិទាំងអស់ក្នុងពេលតែមួយ។
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {savingConfig ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ទាំងអស់'}
            </button>
          </div>
        </form>
      )}

      {/* ==================== SUB-TAB 3: USER WALLETS & REFERRAL LOGS ==================== */}
      {subTab === 'wallets' && (
        <div className="space-y-6">
          {/* User Wallets & Manual Coin Adjustments */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-amber-500" />
                  <span>កាបូបលុយកាក់មាសអ្នកប្រើប្រាស់ ({wallets.length})</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ពិនិត្យសមតុល្យ ប្រវត្តិប្រើប្រាស់ ឬបន្ថែម/កាត់កាក់មាសជូនអ្នកប្រើប្រាស់ដោយផ្ទាល់។
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ស្វែងរកកូដ #4829 ឬ GLD-..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0088CC]"
                />
              </div>
            </div>

            {adjustFeedback && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                {adjustFeedback}
              </div>
            )}

            {filteredWallets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                មិនទាន់មានកាបូបអ្នកប្រើប្រាស់នៅឡើយទេ (Wallets appear automatically when viewers visit the channel)។
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredWallets.map((wallet) => {
                  const isExpanded = expandedWalletCode === wallet.walletCode;
                  const isBusy = adjustBusyCode === wallet.walletCode;
                  return (
                    <div
                      key={wallet.walletCode}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0E1621]/70 overflow-hidden"
                    >
                      <div className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {wallet.shortCode && (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold">
                                #{wallet.shortCode}
                              </span>
                            )}
                            <code className="text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-white">
                              {wallet.walletCode}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(wallet.shortCode || wallet.walletCode)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-white/10 text-[10px] font-medium text-slate-700 dark:text-slate-200"
                            >
                              {copiedCode === (wallet.shortCode || wallet.walletCode) ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {copiedCode === (wallet.shortCode || wallet.walletCode) ? 'Copied' : 'Copy'}
                            </button>
                            {wallet.shortCode && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSendShortCode(wallet.shortCode || '');
                                  setLookedUpWallet(wallet);
                                  setSendFeedback(null);
                                  setSubTab('send_4digit');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-bold transition-colors"
                              >
                                <Send className="w-2.5 h-2.5" />
                                ផ្ញើកាក់
                              </button>
                            )}
                            {wallet.referredByCode && (
                              <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#0088CC]/10 text-[#0088CC] dark:text-[#2AABEE] font-medium">
                                Invited by {wallet.referredByCode}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              ណែនាំបាន: <strong className="text-slate-800 dark:text-slate-200">{wallet.referralCount || 0}</strong> នាក់
                            </span>
                            <span>
                              រកបានសរុប: <strong className="text-emerald-600 dark:text-emerald-400">+{formatCoinAmount(wallet.totalEarned || 0)}</strong>
                            </span>
                            <span>
                              បានចំណាយ: <strong className="text-rose-500">-{formatCoinAmount(wallet.totalSpent || 0)}</strong>
                            </span>
                            <span>
                              វីដេអូដោះសោ: <strong className="text-slate-800 dark:text-slate-200">{wallet.unlockedItems?.length || 0}</strong>
                            </span>
                            <span>{formatRelativeDate(wallet.updatedAt || wallet.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-base font-mono font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <Coins className="w-4 h-4" />
                              <span>{formatCoinAmount(wallet.balance || 0)}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {activeCoinLabel}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedWalletCode(isExpanded ? null : wallet.walletCode)
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/60"
                          >
                            {isExpanded ? 'Close' : 'Manage / Report'}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-200 dark:border-white/10 p-4 bg-white dark:bg-[#17212B] space-y-4">
                          {/* Manual Add / Deduct Coins */}
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              បន្ថែម ឬកាត់កាក់មាសដោយផ្ទាល់ (Manual Adjust — Logged to User&apos;s Report)
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                value={adjustAmount}
                                onChange={(e) =>
                                  setAdjustAmount(Math.max(1, Number(e.target.value) || 1))
                                }
                                className="w-full sm:w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-xs font-mono font-bold"
                                placeholder="Amount"
                              />
                              <input
                                type="text"
                                maxLength={120}
                                value={adjustNote}
                                onChange={(e) => setAdjustNote(e.target.value)}
                                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-xs"
                                placeholder="មូលហេតុ (ឧ. រង្វាន់ពិសេស / Bonus event)..."
                              />
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAdjustCoins(wallet, 'add')}
                                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Add
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAdjustCoins(wallet, 'deduct')}
                                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                  Deduct
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* User Recent Transactions */}
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                              <History className="w-3.5 h-3.5 text-slate-400" />
                              <span>ប្រវត្តិកាក់មាសថ្មីៗ ({wallet.recentTransactions?.length || 0})</span>
                            </div>
                            {!wallet.recentTransactions || wallet.recentTransactions.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                មិនទាន់មានប្រតិបត្តិការនៅឡើយទេ។
                              </p>
                            ) : (
                              <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10">
                                {wallet.recentTransactions.slice(0, 15).map((tx) => {
                                  const isPositive = tx.amount >= 0;
                                  return (
                                    <div
                                      key={tx.id}
                                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        {isPositive ? (
                                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                        ) : (
                                          <ArrowUpRight className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                        )}
                                        <span className="truncate text-slate-800 dark:text-slate-200">
                                          {tx.title}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-3 shrink-0">
                                        <span
                                          className={`font-mono font-bold ${
                                            isPositive
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : 'text-rose-500'
                                          }`}
                                        >
                                          {isPositive ? `+${formatCoinAmount(tx.amount)}` : formatCoinAmount(tx.amount)}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                          {formatRelativeDate(tx.createdAtMs)}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Referral Claims Log */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                <span>របាយការណ៍ការណែនាំមិត្តភក្តិថ្មីៗ ({referrals.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ការណែនាំម្នាក់ៗត្រូវបានការពារមិនឱ្យបន្លំ (1 Device = 1 Claim, ហាមណែនាំខ្លួនឯង)។
              </p>
            </div>

            {referrals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                មិនទាន់មានកំណត់ត្រាណែនាំមិត្តភក្តិនៅឡើយទេ។
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">អ្នកណែនាំ (Inviter)</th>
                      <th className="py-2 px-3 font-semibold">មិត្តភក្តិថ្មី (Invited)</th>
                      <th className="py-2 px-3 font-semibold">រង្វាន់អ្នកណែនាំ</th>
                      <th className="py-2 px-3 font-semibold">កាក់ស្វាគមន៍</th>
                      <th className="py-2 pl-3 font-semibold text-right">ពេលវេលា</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
                    {referrals.map((ref) => (
                      <tr key={ref.id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                          {ref.referrerWalletCode}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                          {ref.referredWalletCode}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          +{ref.rewardCoins} {activeCoinLabel}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                          {ref.welcomeCoins > 0 ? `+${ref.welcomeCoins}` : '—'}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatRelativeDate(ref.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Fullscreen KHQR Receipt Zoom Modal */}
      {previewReceiptUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewReceiptUrl(null)}
        >
          <div
            className="relative max-w-lg w-full bg-white dark:bg-[#17212B] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-white/10">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                KHQR Top-Up Payment Receipt
              </span>
              <button
                type="button"
                onClick={() => setPreviewReceiptUrl(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 dark:bg-[#0E1621] flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewReceiptUrl}
                alt="Full Receipt"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[68vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
