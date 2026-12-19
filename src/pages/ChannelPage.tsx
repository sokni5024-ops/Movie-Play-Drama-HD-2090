import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Crown,
  Download,
  Film,
  Flame,
  Gift,
  Hash,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  Moon,
  PartyPopper,
  Pin,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getRotationEpoch,
  resolveRotatedAd,
  resolveRotatedSponsor,
  rotateCollectionOrder,
} from '../lib/adRotationEngine';
import { formatCoinAmount, getAdRewardDisplayMeta } from '../lib/adRewardEngine';
import { isCommunityPostPubliclyVisible } from '../lib/adultContentFilter';
import {
  evaluateAnnualGiveawaySchedule,
  evaluateAnnualSubscriptionDiscount,
  formatAnnualCountdownKhmer,
  formatAnnualScheduleDate,
} from '../lib/annualEventsEngine';
import { collectClientFraudProfile } from '../lib/antiFraudEngine';
import {
  computeDiscountedCoinPrice,
  evaluateCoinDiscountEvent,
  formatEventCountdown,
  formatEventDateTime,
} from '../lib/coinDiscountEngine';
import {
  installGlobalProtectionGuards,
  issueWatchPassToken,
  type ProtectionViolationEvent,
  type WatchPassToken,
} from '../lib/contentProtection';
import { auth } from '../lib/firebase';
import {
  buildChannelInviteLink,
  extractReferralCodeFromLocation,
  formatRemainingCountdown,
  getBrowserNotifEnabled,
  getLastAdRewardMs,
  getLastSeenAnnouncementMs,
  getOrCreateDeviceId,
  getOrCreateWalletCode,
  getPendingTopUpRequestId,
  getPendingVipRequestId,
  getStoredVipSession,
  hasLocalReferralBeenProcessed,
  markLocalReferralProcessed,
  recordInviteOriginRef,
  savePendingTopUpRequestId,
  savePendingVipRequestId,
  saveStoredVipSession,
  setBrowserNotifEnabled,
  setLastAdRewardMs,
  setLastSeenAnnouncementMs,
} from '../lib/deviceVip';
import {
  claimAdRewardCoins,
  ensureUserWalletAndClaimReferral,
  fetchFreshMoviesAndAnnouncements,
  fetchPendingCoinTransfers,
  incrementAdClicks,
  incrementCommunityPostUserAdClicks,
  incrementCommunityPostViews,
  incrementDistroKidCardClicks,
  incrementMovieViews,
  incrementPromoClicks,
  incrementSponsorClicks,
  lookupVipPassByCode,
  quickToggleVideoDownloaderLock,
  readCachedWallet,
  reportSecurityViolation,
  subscribeAds,
  subscribeAnnouncements,
  subscribeAnnualGiveawayRounds,
  subscribeChannelSettings,
  subscribeCommunityPosts,
  subscribeDistroKidCards,
  subscribeMovies,
  subscribeOwnCoinTopUpRequest,
  subscribeOwnVipRequest,
  subscribePromoVideos,
  subscribeSponsors,
  subscribeUserWallet,
  timestampToMs,
  unlockVideoWithCoins,
} from '../lib/firestoreService';
import { sanitizeExternalUrl, sanitizeImageSrc } from '../lib/imageUtils';
import { getTodayDateKey, isEffectiveSafeMode } from '../lib/quotaGuard';
import { normalizeVideoDownloaderConfig } from '../lib/videoDownloaderConfig';
import {
  DEFAULT_CHANNEL_SETTINGS,
  DEFAULT_CONTENT_PROTECTION,
  STARTER_DISTROKID_CARDS,
} from '../lib/seedData';
import {
  AdBannerCard,
  isItemScheduledNow,
  PromoVideoCard,
  SponsorBannerCard,
} from '../components/AdCreativeSlot';
import { CoinGiftClaimModal } from '../components/CoinGiftClaimModal';
import { CoinUnlockModal } from '../components/CoinUnlockModal';
import { CoinWalletModal, type WalletModalTab } from '../components/CoinWalletModal';
import { CommunityMoviesSection } from '../components/CommunityMoviesSection';
import { DistroKidPromoCardView, DistroKidPromoShelf } from '../components/DistroKidPromoCards';
import { MoviePostCard } from '../components/MoviePostCard';
import {
  buildUnifiedChannelUpdates,
  NotificationDrawer,
} from '../components/NotificationDrawer';
import { PreLinkAdModal } from '../components/PreLinkAdModal';
import { ProtectedVideoPlayerModal } from '../components/ProtectedVideoPlayerModal';
import { SmartImage } from '../components/SmartImage';
import { SocialInviteShareBar } from '../components/SocialInviteShareBar';
import { UsageNotesModal } from '../components/UsageNotesModal';
import { VideoDownloaderModal } from '../components/VideoDownloaderModal';
import { VipModal } from '../components/VipModal';
import type {
  AdItem,
  AnnouncementItem,
  AnnualGiveawayRound,
  ChannelSettings,
  CoinTopUpRequestItem,
  CoinTransferItem,
  CommunityPost,
  DistroKidPromoCard,
  LocalVipSession,
  Movie,
  PromoVideoItem,
  SponsorItem,
  UserWallet,
  VipRequestItem,
  WatchTarget,
} from '../types/models';

interface ChannelPageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenAdmin: () => void;
}

export const ChannelPage: React.FC<ChannelPageProps> = ({ theme, onToggleTheme, onOpenAdmin }) => {
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [walletCode, setWalletCode] = useState(() => getOrCreateWalletCode());
  const [wallet, setWallet] = useState<UserWallet | null>(() => readCachedWallet(getOrCreateWalletCode()));
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<WalletModalTab>('invite');
  const [coinUnlockTarget, setCoinUnlockTarget] = useState<WatchTarget | null>(null);
  const [referralToast, setReferralToast] = useState<string | null>(null);
  const [fraudAlertBanner, setFraudAlertBanner] = useState<{
    warning: string;
    reasons: string[];
  } | null>(null);
  const [quickShareOpen, setQuickShareOpen] = useState(false);
  const [copiedQuickLink, setCopiedQuickLink] = useState(false);
  const walletInitDoneRef = useRef(false);

  // Track if current browser is already signed in as Admin (regular viewers never see Admin UI)
  const [adminUser, setAdminUser] = useState<User | null>(null);

  const [settings, setSettings] = useState<ChannelSettings>(DEFAULT_CHANNEL_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [promoVideos, setPromoVideos] = useState<PromoVideoItem[]>([]);
  const [distroKidCards, setDistroKidCards] = useState<DistroKidPromoCard[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [giveawayRounds, setGiveawayRounds] = useState<AnnualGiveawayRound[]>([]);
  const [pendingGifts, setPendingGifts] = useState<CoinTransferItem[]>([]);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const dismissedGiftBatchKeyRef = useRef<string | null>(null);
  const [copiedShortCode, setCopiedShortCode] = useState(false);
  const [communityToast, setCommunityToast] = useState<{
    msg: string;
    tone: 'success' | 'info' | 'error';
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'movie' | 'series' | 'community' | 'vip' | 'coins' | 'event_sale'
  >('all');

  const [vipSession, setVipSession] = useState<LocalVipSession | null>(() => getStoredVipSession());
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(() => getPendingVipRequestId());
  const [pendingRequest, setPendingRequest] = useState<VipRequestItem | null>(null);
  const [justUnlockedVipCode, setJustUnlockedVipCode] = useState<string | null>(null);
  const [pendingTopUpRequestId, setPendingTopUpRequestId] = useState<string | null>(() =>
    getPendingTopUpRequestId()
  );
  const [pendingTopUpRequest, setPendingTopUpRequest] = useState<CoinTopUpRequestItem | null>(null);
  const [topUpApprovedToast, setTopUpApprovedToast] = useState<string | null>(null);

  // Direct Website Ad Click -> Claimable Gold Coin Reward Prompt
  const [pendingFeedAdReward, setPendingFeedAdReward] = useState<{
    adId: string;
    adTitle: string;
    waitLeftSec: number;
  } | null>(null);
  const [claimingFeedAdReward, setClaimingFeedAdReward] = useState(false);
  const [feedAdRewardNotice, setFeedAdRewardNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesQuickOpen, setNotesQuickOpen] = useState(false);
  const [downloaderModalOpen, setDownloaderModalOpen] = useState(false);
  const [togglingDownloaderLock, setTogglingDownloaderLock] = useState(false);
  const [preLinkTarget, setPreLinkTarget] = useState<WatchTarget | null>(null);
  const [protectedPlayerState, setProtectedPlayerState] = useState<{
    target: WatchTarget;
    token: WatchPassToken;
  } | null>(null);
  const [violationCount, setViolationCount] = useState(0);
  const [securityNotice, setSecurityNotice] = useState<{
    eventType: ProtectionViolationEvent['eventType'];
    reason: string;
    warning: string;
  } | null>(null);
  const [rotationEpoch, setRotationEpoch] = useState(
    () => getRotationEpoch(DEFAULT_CHANNEL_SETTINGS.adRotationConfig).epoch
  );
  const fraudProfileRef = useRef<Awaited<ReturnType<typeof collectClientFraudProfile>> | null>(null);
  const lastSecurityReportRef = useRef<Record<string, number>>({});
  const [lastSeenAnnMs, setLastSeenAnnMs] = useState(() => getLastSeenAnnouncementMs());
  const [dismissedUpdateBannerId, setDismissedUpdateBannerId] = useState<string | null>(null);
  const [refreshingUpdates, setRefreshingUpdates] = useState(false);
  const [browserNotifEnabled, setBrowserNotifEnabledState] = useState(() => getBrowserNotifEnabled());
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );
  const lastRefreshSyncMsRef = useRef(0);
  const lastPushedBrowserNotifIdRef = useRef<string | null>(null);
  const [dismissedStickyAd, setDismissedStickyAd] = useState(false);
  const [popupAdOpen, setPopupAdOpen] = useState(false);
  const [popupAdDismissed, setPopupAdDismissed] = useState(false);

  const [quickRestoreCode, setQuickRestoreCode] = useState('');
  const [quickRestoreMsg, setQuickRestoreMsg] = useState<string | null>(null);

  const effectiveProtection = useMemo(
    () => ({
      ...DEFAULT_CONTENT_PROTECTION,
      ...(settings.contentProtection || {}),
    }),
    [settings.contentProtection]
  );
  const isProtectionLocked =
    effectiveProtection.enabled &&
    violationCount >= Math.max(1, Number(effectiveProtection.autoLockAfterViolations) || 3);

  const effectiveSafeMode = isEffectiveSafeMode(settings);
  const cacheTtl = settings.cacheTtlMinutes || 20;
  const isVip = Boolean(vipSession && vipSession.expiresAtMs > nowMs);
  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const downloaderCfg = useMemo(
    () => normalizeVideoDownloaderConfig(settings.videoDownloaderConfig),
    [settings.videoDownloaderConfig]
  );
  const rewardCoins = Math.max(0, Number(settings.referralRewardCoins ?? 10) || 0);
  const referralEnabled = settings.referralEnabled !== false;
  const adRewardEnabled = settings.adRewardEnabled !== false;
  const adRewardMeta = useMemo(() => getAdRewardDisplayMeta(settings), [settings]);
  const adRewardPerClick = adRewardMeta.fixedCoins;
  const adRewardDailyLimit = Math.max(1, Math.floor(Number(settings.adRewardDailyLimit ?? 10) || 10));
  const adRewardMinViewSec = Math.max(0, Math.floor(Number(settings.adRewardMinViewSeconds ?? 5) || 0));
  const adRewardCooldownSec = Math.max(0, Math.floor(Number(settings.adRewardCooldownSeconds ?? 15) || 0));
  const personalInviteLink = buildChannelInviteLink(walletCode, settings.publicChannelUrl);

  const unlockedKeys = useMemo(
    () => new Set<string>(wallet?.unlockedItems || []),
    [wallet?.unlockedItems]
  );

  // Detect already-authenticated Admin session so ONLY verified admin sees quick console button
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setAdminUser(u);
    });
  }, []);

  // Global 5-minute (or custom Admin interval) Ad & Sponsor Auto-Rotation epoch ticker (zero Firestore reads)
  useEffect(() => {
    const updateEpoch = () => {
      const nextEpoch = getRotationEpoch(settings.adRotationConfig).epoch;
      setRotationEpoch((prev) => (prev === nextEpoch ? prev : nextEpoch));
    };
    updateEpoch();
    const timer = window.setInterval(updateEpoch, 15_000);
    return () => window.clearInterval(timer);
  }, [settings.adRotationConfig]);

  // Real-time Anti-Piracy, Anti-Download Tools, Anti-Screen Capture & Anti-Bypass handler
  const handleProtectionViolation = useCallback(
    (ev: ProtectionViolationEvent) => {
      if (!effectiveProtection.enabled) return;
      setViolationCount((prev) => prev + 1);
      if (effectiveProtection.notifyUserWarning) {
        setSecurityNotice({
          eventType: ev.eventType,
          reason: ev.reason,
          warning: effectiveProtection.warningMessage,
        });
      }
      if (effectiveProtection.notifyAdminOnViolation) {
        const now = Date.now();
        const lastSent = lastSecurityReportRef.current[ev.eventType] || 0;
        // Rate-limit Firestore security logs per event type (15s) to stay safely inside Spark Free Plan
        if (now - lastSent >= 15_000) {
          lastSecurityReportRef.current[ev.eventType] = now;
          const activeTarget = protectedPlayerState?.target || preLinkTarget;
          const contextTitle = activeTarget
            ? activeTarget.episodeTitle
              ? `${activeTarget.movieTitle} · ${activeTarget.episodeTitle}`
              : activeTarget.movieTitle
            : settings.channelName;
          void reportSecurityViolation({
            eventType: ev.eventType,
            walletCode,
            deviceId,
            reason: ev.reason,
            contextTitle,
            warningMessage: effectiveProtection.warningMessage,
            fraudProfile: fraudProfileRef.current,
          });
        }
      }
    },
    [
      deviceId,
      effectiveProtection.enabled,
      effectiveProtection.notifyAdminOnViolation,
      effectiveProtection.notifyUserWarning,
      effectiveProtection.warningMessage,
      preLinkTarget,
      protectedPlayerState?.target,
      settings.channelName,
      walletCode,
    ]
  );

  // Install global browser protection guards (automatically bypassed when signed in as Admin)
  useEffect(() => {
    return installGlobalProtectionGuards(effectiveProtection, {
      skipForAdmin: Boolean(adminUser),
      onViolation: handleProtectionViolation,
    });
  }, [effectiveProtection, adminUser, handleProtectionViolation]);

  const resolvedCoinEvent = useMemo(
    () => evaluateCoinDiscountEvent(settings.coinDiscountEvent, movies, nowMs, coinLabel),
    [settings.coinDiscountEvent, movies, nowMs, coinLabel]
  );

  const resolvedAnnualVipSale = useMemo(
    () =>
      evaluateAnnualSubscriptionDiscount(
        settings.annualSubscriptionDiscount,
        settings.monthlyVipPrice,
        nowMs
      ),
    [settings.annualSubscriptionDiscount, settings.monthlyVipPrice, nowMs]
  );

  const resolvedAnnualGiveaway = useMemo(
    () => evaluateAnnualGiveawaySchedule(settings.annualCoinGiveaway, giveawayRounds, nowMs),
    [settings.annualCoinGiveaway, giveawayRounds, nowMs]
  );

  const visibleCommunityCount = useMemo(
    () => communityPosts.filter((p) => isCommunityPostPubliclyVisible(p, nowMs)).length,
    [communityPosts, nowMs]
  );

  // Live 1s clock for VIP countdown OR active/upcoming Gold Coin / Annual Events
  useEffect(() => {
    const needClock = Boolean(
      vipSession ||
        settings.coinDiscountEvent?.enabled ||
        settings.annualSubscriptionDiscount?.enabled ||
        settings.annualCoinGiveaway?.enabled
    );
    if (!needClock) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (vipSession && vipSession.expiresAtMs <= t) {
        saveStoredVipSession(null);
        setVipSession(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    vipSession,
    settings.coinDiscountEvent?.enabled,
    settings.annualSubscriptionDiscount?.enabled,
    settings.annualCoinGiveaway?.enabled,
  ]);

  // Verify stored VIP session once on load against Firestore
  useEffect(() => {
    const stored = getStoredVipSession();
    if (!stored) return;
    if (stored.expiresAtMs <= Date.now()) {
      saveStoredVipSession(null);
      setVipSession(null);
      return;
    }
    void lookupVipPassByCode(stored.vipCode)
      .then((pass) => {
        if (!pass || pass.status !== 'active' || pass.expiresAtMs <= Date.now()) {
          saveStoredVipSession(null);
          setVipSession(null);
        } else if (pass.expiresAtMs !== stored.expiresAtMs) {
          const synced: LocalVipSession = {
            vipCode: pass.vipCode,
            planType: pass.planType,
            expiresAtMs: pass.expiresAtMs,
            restoredAtMs: Date.now(),
          };
          saveStoredVipSession(synced);
          setVipSession(synced);
        }
      })
      .catch(() => {
        // Keep local VIP session on transient offline state
      });
  }, []);

  // Subscribe to channel settings
  useEffect(() => {
    const unsub = subscribeChannelSettings(
      false,
      cacheTtl,
      (next) => {
        setSettings(next);
        setSettingsLoaded(true);
      },
      (err) => {
        console.error('Settings sync error:', err);
        setSettingsLoaded(true);
      }
    );
    return unsub;
  }, [cacheTtl]);

  // Initialize Viewer Gold Coin Wallet & process one-time ?ref=CODE friend invite link (offline-safe with auto-retry)
  useEffect(() => {
    if (!settingsLoaded || walletInitDoneRef.current) return;
    let cancelled = false;
    let retryTimer: number | null = null;
    let retryCount = 0;

    const runWalletInit = async () => {
      if (cancelled || walletInitDoneRef.current) return;
      walletInitDoneRef.current = true;

      const refParam = extractReferralCodeFromLocation();
      if (refParam) {
        recordInviteOriginRef(refParam);
        // Immediately pull fresh movies & announcements so friends arriving via ANY old/new/chained link
        // never see stale Safe Mode cache
        void fetchFreshMoviesAndAnnouncements()
          .then(({ movies: freshMovies, announcements: freshAnn }) => {
            if (cancelled) return;
            if (freshMovies.length > 0) setMovies(freshMovies);
            if (freshAnn.length > 0) setAnnouncements(freshAnn);
            lastRefreshSyncMsRef.current = Date.now();
          })
          .catch(() => {});
      }
      const shouldTryRef = Boolean(refParam && !hasLocalReferralBeenProcessed());

      try {
        const fraudProfile = await collectClientFraudProfile().catch(() => null);
        fraudProfileRef.current = fraudProfile;
        const res = await ensureUserWalletAndClaimReferral({
          walletCode,
          deviceId,
          referrerCode: shouldTryRef ? refParam : null,
          settings,
          fraudProfile,
        });

        if (cancelled) return;
        if (res.wallet) setWallet(res.wallet);

        if (res.offline) {
          // Network or Firestore temporarily offline: retry silently when back online
          walletInitDoneRef.current = false;
          if (retryCount < 3) {
            retryCount++;
            retryTimer = window.setTimeout(() => {
              void runWalletInit();
            }, 6000);
          }
          return;
        }

        if (shouldTryRef) {
          markLocalReferralProcessed();
          // Strip ?ref= / ?invite= / ?r= from URL cleanly without reload
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('ref');
          cleanUrl.searchParams.delete('invite');
          cleanUrl.searchParams.delete('r');
          window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
          if (res.fraudBlocked) {
            setFraudAlertBanner({
              warning:
                res.fraudWarning ||
                'ប្រព័ន្ធការពារសុវត្ថិភាពបានរកឃើញការក្លែងបន្លំ Invite Friends — ប្រព័ន្ធមិនផ្តល់កាក់មាសទេ ហើយបានរាយការណ៍ទៅ Admin Manager។',
              reasons: res.fraudReasons || [],
            });
          } else if (res.referralAwarded) {
            setReferralToast(
              res.welcomeCoins > 0
                ? `ស្វាគមន៍! អ្នកទទួលបាន +${res.welcomeCoins} ${settings.coinLabel || 'កាក់មាស'} និងភ្ជាប់ទទួលរឿងថ្មីៗ Update ផ្ទាល់ពី Admin!`
                : 'ស្វាគមន៍មកកាន់ឆានែល! អ្នកបានភ្ជាប់ទទួលរឿងថ្មីៗ និងការ Update ផ្ទាល់ពី Admin រួចរាល់។'
            );
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('Wallet sync deferred:', err instanceof Error ? err.message : String(err));
        }
      }
    };

    const handleOnline = () => {
      if (!walletInitDoneRef.current) {
        void runWalletInit();
      }
    };

    void runWalletInit();
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [settingsLoaded, walletCode, deviceId, settings]);

  // Real-time listener on user's own Gold Coin wallet (1 single doc read)
  useEffect(() => {
    const unsub = subscribeUserWallet(walletCode, (nextWallet) => {
      if (nextWallet) setWallet(nextWallet);
    });
    return unsub;
  }, [walletCode]);

  // Automatically fetch & pop up pending Admin-sent / Annual Giveaway Gold Coin Gifts
  const pendingGiftIdsKey = (wallet?.pendingGiftIds || []).join(',');
  useEffect(() => {
    const ids = wallet?.pendingGiftIds || [];
    if (ids.length === 0) {
      setPendingGifts([]);
      setGiftModalOpen(false);
      return;
    }
    let cancelled = false;
    void fetchPendingCoinTransfers(ids).then((items) => {
      if (cancelled) return;
      setPendingGifts(items);
      if (items.length > 0) {
        const batchKey = items.map((g) => g.id).sort().join(',');
        if (dismissedGiftBatchKeyRef.current !== batchKey) {
          setGiftModalOpen(true);
        }
      } else {
        setGiftModalOpen(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pendingGiftIdsKey, wallet?.pendingGiftIds]);

  // Subscribe to public catalog collections
  useEffect(() => {
    let mounted = true;
    const unsubMovies = subscribeMovies(
      effectiveSafeMode,
      cacheTtl,
      (items) => {
        if (!mounted) return;
        setMovies(items);
        setLoading(false);
      },
      () => {
        if (mounted) setLoading(false);
      }
    );
    const unsubAds = subscribeAds(effectiveSafeMode, cacheTtl, (items) => {
      if (mounted) setAds(items);
    });
    const unsubSponsors = subscribeSponsors(effectiveSafeMode, cacheTtl, (items) => {
      if (mounted) setSponsors(items);
    });
    const unsubPromos = subscribePromoVideos(effectiveSafeMode, cacheTtl, (items) => {
      if (mounted) setPromoVideos(items);
    });
    const unsubDistroKid = subscribeDistroKidCards(effectiveSafeMode, cacheTtl, (items) => {
      if (mounted) setDistroKidCards(items);
    });
    const unsubCommunity = subscribeCommunityPosts(effectiveSafeMode, cacheTtl, (items) => {
      if (mounted) setCommunityPosts(items);
    });
    const unsubGiveawayRounds = subscribeAnnualGiveawayRounds(
      effectiveSafeMode,
      cacheTtl,
      (items) => {
        if (mounted) setGiveawayRounds(items);
      }
    );
    // Keep announcements ALWAYS live (tiny collection) so old/new/chained link users never miss Admin updates
    const unsubAnn = subscribeAnnouncements(false, cacheTtl, (items) => {
      if (mounted) setAnnouncements(items);
    });

    // When a user returns to the tab (e.g. from an old invite bookmark or Telegram chat), refresh fresh movies & updates
    const handleVisibilitySync = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshSyncMsRef.current < 30_000) return;
      lastRefreshSyncMsRef.current = now;
      void fetchFreshMoviesAndAnnouncements()
        .then(({ movies: freshMovies, announcements: freshAnn }) => {
          if (!mounted) return;
          if (freshMovies.length > 0) setMovies(freshMovies);
          if (freshAnn.length > 0) setAnnouncements(freshAnn);
        })
        .catch(() => {});
    };

    document.addEventListener('visibilitychange', handleVisibilitySync);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibilitySync);
      unsubMovies();
      unsubAds();
      unsubSponsors();
      unsubPromos();
      unsubDistroKid();
      unsubCommunity();
      unsubGiveawayRounds();
      unsubAnn();
    };
  }, [effectiveSafeMode, cacheTtl]);

  // Real-time automatic VIP unlock listener when user has a pending QR payment
  useEffect(() => {
    if (!pendingRequestId) {
      setPendingRequest(null);
      return;
    }
    const unsub = subscribeOwnVipRequest(pendingRequestId, (req) => {
      setPendingRequest(req);
      if (req && req.status === 'approved' && req.vipCode && req.expiresAtMs && req.expiresAtMs > Date.now()) {
        const unlocked: LocalVipSession = {
          vipCode: req.vipCode,
          planType: req.planType,
          expiresAtMs: req.expiresAtMs,
          restoredAtMs: Date.now(),
        };
        saveStoredVipSession(unlocked);
        setVipSession(unlocked);
        savePendingVipRequestId(null);
        setPendingRequestId(null);
        setJustUnlockedVipCode(req.vipCode);
      }
    });
    return unsub;
  }, [pendingRequestId]);

  // Real-time automatic Gold Coin Top-Up approval listener
  useEffect(() => {
    if (!pendingTopUpRequestId) {
      setPendingTopUpRequest(null);
      return;
    }
    const unsub = subscribeOwnCoinTopUpRequest(pendingTopUpRequestId, (req) => {
      setPendingTopUpRequest(req);
      if (req && req.status === 'approved') {
        const totalAdded = (req.coins || 0) + (req.bonusCoins || 0);
        setTopUpApprovedToast(
          `បញ្ចូលកាក់មាសជោគជ័យ! +${totalAdded.toLocaleString()} ${coinLabel} ត្រូវបានបញ្ចូលក្នុងកាបូប ${walletCode} របស់អ្នករួចរាល់!`
        );
        savePendingTopUpRequestId(null);
        setPendingTopUpRequestId(null);
      }
    });
    return unsub;
  }, [pendingTopUpRequestId, coinLabel, walletCode]);

  // Countdown for feed ad click reward verification
  useEffect(() => {
    if (!pendingFeedAdReward || pendingFeedAdReward.waitLeftSec <= 0) return;
    const timer = window.setInterval(() => {
      setPendingFeedAdReward((prev) =>
        prev ? { ...prev, waitLeftSec: Math.max(0, prev.waitLeftSec - 1) } : null
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pendingFeedAdReward]);

  const rotatedAds = useMemo<AdItem[]>(() => {
    const ordered = rotateCollectionOrder(
      ads,
      settings.adRotationConfig,
      rotationEpoch,
      'channel_ads',
      'ads'
    );
    return ordered.map((a, idx) =>
      resolveRotatedAd(a, settings.adRotationConfig, rotationEpoch, `ch_ad_${idx}`)
    );
  }, [ads, settings.adRotationConfig, rotationEpoch]);

  const rotatedSponsors = useMemo<SponsorItem[]>(() => {
    const ordered = rotateCollectionOrder(
      sponsors,
      settings.adRotationConfig,
      rotationEpoch,
      'channel_sponsors',
      'sponsors'
    );
    return ordered.map((s, idx) =>
      resolveRotatedSponsor(s, settings.adRotationConfig, rotationEpoch, `ch_sp_${idx}`)
    );
  }, [sponsors, settings.adRotationConfig, rotationEpoch]);

  const effectiveDistroKidCards = useMemo<DistroKidPromoCard[]>(() => {
    const raw =
      distroKidCards.length > 0
        ? distroKidCards
        : (STARTER_DISTROKID_CARDS as DistroKidPromoCard[]);
    const active = raw.filter((c) => c.isActive && isItemScheduledNow(c.startDate, c.endDate));
    return rotateCollectionOrder(
      active,
      settings.adRotationConfig,
      rotationEpoch,
      'channel_dk',
      'distrokid'
    );
  }, [distroKidCards, settings.adRotationConfig, rotationEpoch]);

  // Dwell-gated Popup Ad OR Popup DistroKid Promo Card (Free users only)
  const popupAd = useMemo(
    () =>
      rotatedAds.find(
        (a) => a.isActive && a.placement === 'popup' && isItemScheduledNow(a.startDate, a.endDate)
      ) || null,
    [rotatedAds]
  );

  const popupDistroKidCard = useMemo(
    () => effectiveDistroKidCards.find((c) => c.placement === 'popup') || null,
    [effectiveDistroKidCards]
  );

  useEffect(() => {
    if (isVip || (!popupAd && !popupDistroKidCard) || popupAdDismissed) return;
    const timer = window.setTimeout(() => {
      setPopupAdOpen(true);
    }, 14_000);
    return () => window.clearTimeout(timer);
  }, [isVip, popupAd, popupDistroKidCard, popupAdDismissed]);

  // Computed lists & filters
  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    movies.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set);
  }, [movies]);

  const pinnedMovies = useMemo(() => movies.filter((m) => m.isPinned), [movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...movies].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return timestampToMs(b.createdAt) - timestampToMs(a.createdAt);
    });
    return sorted.filter((m) => {
      if (selectedCategory !== 'All' && m.category !== selectedCategory) return false;
      if (typeFilter === 'movie' && m.type !== 'movie') return false;
      if (typeFilter === 'series' && m.type !== 'series') return false;
      if (typeFilter === 'vip' && !m.isVipOnly) return false;
      if (
        typeFilter === 'coins' &&
        (m.coinPrice || 0) <= 0 &&
        !(m.episodes || []).some((ep) => (ep.coinPrice || 0) > 0)
      ) {
        return false;
      }
      if (
        typeFilter === 'event_sale' &&
        !(resolvedCoinEvent.status === 'active' && resolvedCoinEvent.discountedMovieIds.has(m.id))
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        m.title,
        m.khmerTitle || '',
        m.description || '',
        m.category,
        ...(m.tags || []),
        ...(m.episodes || []).map((ep) => ep.title),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [movies, searchQuery, selectedCategory, typeFilter, resolvedCoinEvent]);

  const activeTopBanners = useMemo(
    () =>
      rotatedAds.filter(
        (a) => a.isActive && a.placement === 'top_banner' && isItemScheduledNow(a.startDate, a.endDate)
      ),
    [rotatedAds]
  );

  const activeInFeedAds = useMemo(
    () =>
      rotatedAds.filter(
        (a) => a.isActive && a.placement === 'in_feed' && isItemScheduledNow(a.startDate, a.endDate)
      ),
    [rotatedAds]
  );

  const activeInFeedSponsors = useMemo(
    () => rotatedSponsors.filter((s) => s.isActive && s.placement === 'in_feed'),
    [rotatedSponsors]
  );

  const activeInFeedPromos = useMemo(
    () => promoVideos.filter((p) => p.isActive && (p.placement === 'in_feed' || p.placement === 'both')),
    [promoVideos]
  );

  const stickyBottomAd = useMemo(
    () =>
      rotatedAds.find(
        (a) => a.isActive && a.placement === 'sticky_bottom' && isItemScheduledNow(a.startDate, a.endDate)
      ) || null,
    [rotatedAds]
  );

  const topBannerDistroKidCards = useMemo(
    () => effectiveDistroKidCards.filter((c) => c.placement === 'top_banner'),
    [effectiveDistroKidCards]
  );

  const shelfDistroKidCards = useMemo(
    () =>
      effectiveDistroKidCards.filter(
        (c) => c.placement === 'feed_showcase' || c.placement === 'all'
      ),
    [effectiveDistroKidCards]
  );

  const inFeedDistroKidCards = useMemo(
    () => effectiveDistroKidCards.filter((c) => c.placement === 'in_feed'),
    [effectiveDistroKidCards]
  );

  const stickyBottomDistroKidCard = useMemo(
    () => effectiveDistroKidCards.find((c) => c.placement === 'sticky_bottom') || null,
    [effectiveDistroKidCards]
  );

  const unifiedUpdates = useMemo(
    () => buildUnifiedChannelUpdates(announcements, movies),
    [announcements, movies]
  );

  const unreadUpdates = useMemo(
    () => unifiedUpdates.filter((u) => u.timestampMs > lastSeenAnnMs),
    [unifiedUpdates, lastSeenAnnMs]
  );

  const unreadAnnouncementCount = unreadUpdates.length;
  const latestUnreadUpdate = unreadUpdates[0] || null;

  // Fire native browser alert when a brand-new movie or Admin update arrives and user enabled Alerts
  useEffect(() => {
    if (
      !latestUnreadUpdate ||
      !browserNotifEnabled ||
      browserNotifPermission !== 'granted' ||
      typeof window === 'undefined' ||
      !('Notification' in window)
    ) {
      return;
    }
    if (lastPushedBrowserNotifIdRef.current === latestUnreadUpdate.id) return;
    // Only push live notifications for updates newer than the last 24 hours
    if (Date.now() - latestUnreadUpdate.timestampMs > 24 * 60 * 60 * 1000) return;
    lastPushedBrowserNotifIdRef.current = latestUnreadUpdate.id;
    try {
      new window.Notification(latestUnreadUpdate.title, {
        body: latestUnreadUpdate.message,
      });
    } catch {
      // Ignore browser notification restrictions inside iframes
    }
  }, [latestUnreadUpdate, browserNotifEnabled, browserNotifPermission]);

  const handleToggleBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifPermission('unsupported');
      return;
    }
    if (browserNotifEnabled && window.Notification.permission === 'granted') {
      setBrowserNotifEnabled(false);
      setBrowserNotifEnabledState(false);
      return;
    }
    try {
      const perm =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission();
      setBrowserNotifPermission(perm);
      const active = perm === 'granted';
      setBrowserNotifEnabled(active);
      setBrowserNotifEnabledState(active);
    } catch {
      setBrowserNotifEnabled(false);
      setBrowserNotifEnabledState(false);
    }
  };

  const handleManualRefreshUpdates = async () => {
    setRefreshingUpdates(true);
    try {
      const { movies: freshMovies, announcements: freshAnn } =
        await fetchFreshMoviesAndAnnouncements();
      if (freshMovies.length > 0) setMovies(freshMovies);
      if (freshAnn.length > 0) setAnnouncements(freshAnn);
      lastRefreshSyncMsRef.current = Date.now();
    } finally {
      setRefreshingUpdates(false);
    }
  };

  // Trigger a claimable Gold Coin reward toast when viewer clicks an ad on the site
  const triggerFeedAdEngagementReward = (adTitle: string, adId: string) => {
    if (!adRewardEnabled) return;
    const todayKey = getTodayDateKey();
    const todayCount = wallet?.adRewardDateKey === todayKey ? wallet.adRewardDailyCount || 0 : 0;
    if (todayCount >= adRewardDailyLimit) return;
    const lastMs = getLastAdRewardMs();
    if (adRewardCooldownSec > 0 && lastMs > 0 && Date.now() - lastMs < adRewardCooldownSec * 1000) {
      return;
    }
    setFeedAdRewardNotice(null);
    setPendingFeedAdReward({
      adId,
      adTitle,
      waitLeftSec: adRewardMinViewSec,
    });
  };

  const handleClaimFeedAdReward = async () => {
    if (!pendingFeedAdReward || pendingFeedAdReward.waitLeftSec > 0) return;
    setClaimingFeedAdReward(true);
    try {
      let activeWallet = wallet;
      if (!activeWallet) {
        const initRes = await ensureUserWalletAndClaimReferral({
          walletCode,
          deviceId,
          referrerCode: null,
          settings,
        });
        activeWallet = initRes.wallet;
      }
      if (!activeWallet) return;
      const { wallet: updated, roll } = await claimAdRewardCoins({
        wallet: activeWallet,
        settings,
        adTitle: pendingFeedAdReward.adTitle,
        adId: pendingFeedAdReward.adId,
      });
      setLastAdRewardMs(Date.now());
      setWallet(updated);
      setPendingFeedAdReward(null);
      setFeedAdRewardNotice(
        roll.isRandom
          ? `🎉 ${roll.tierLabelKh}! ទទួលបាន +${formatCoinAmount(roll.amount)} ${coinLabel} ពីការមើល Ads!`
          : `ទទួលបាន +${formatCoinAmount(roll.amount)} ${coinLabel} ពីការមើល Ads ជោគជ័យ!`
      );
      window.setTimeout(() => setFeedAdRewardNotice(null), 5000);
    } catch (err) {
      setFeedAdRewardNotice(err instanceof Error ? err.message : 'Unable to claim ad reward.');
      setPendingFeedAdReward(null);
    } finally {
      setClaimingFeedAdReward(false);
    }
  };

  const handleTrackAdClick = (ad: AdItem, offerReward = true) => {
    void incrementAdClicks(ad.id, effectiveSafeMode);
    if (offerReward && ad.targetUrl !== '#vip') {
      triggerFeedAdEngagementReward(ad.title, `ad_${ad.id}`);
    }
  };

  const handleTrackSponsorClick = (sp: SponsorItem, offerReward = true) => {
    void incrementSponsorClicks(sp.id, effectiveSafeMode);
    if (offerReward) triggerFeedAdEngagementReward(sp.name, `sp_${sp.id}`);
  };

  const handleTrackPromoClick = (pr: PromoVideoItem, offerReward = true) => {
    void incrementPromoClicks(pr.id, effectiveSafeMode);
    if (offerReward) triggerFeedAdEngagementReward(pr.title, `pr_${pr.id}`);
  };

  const handleTrackDistroKidClick = (card: DistroKidPromoCard, offerReward = true) => {
    if (distroKidCards.some((d) => d.id === card.id)) {
      void incrementDistroKidCardClicks(card.id, effectiveSafeMode);
    }
    if (offerReward) triggerFeedAdEngagementReward(card.title, `dk_${card.id}`);
  };

  const openWalletModal = (nextTab: WalletModalTab) => {
    setWalletModalTab(nextTab);
    setWalletModalOpen(true);
  };

  const handleOpenNotifications = () => {
    setNotifOpen(true);
    const newestMs = unifiedUpdates.reduce((max, u) => Math.max(max, u.timestampMs), Date.now());
    setLastSeenAnnouncementMs(newestMs);
    setLastSeenAnnMs(newestMs);
    if (latestUnreadUpdate) {
      setDismissedUpdateBannerId(latestUnreadUpdate.id);
    }
  };

  const openGuardedVideo = useCallback(
    (target: WatchTarget, token: WatchPassToken, useBackup = false) => {
      if (isProtectionLocked) {
        setSecurityNotice({
          eventType: 'ad_bypass',
          reason: 'ប្រព័ន្ធបានចាក់សោការមើលវីដេអូបណ្តោះអាសន្នដោយសារការរំលោភគោលការណ៍សុវត្ថិភាពច្រើនដង',
          warning: effectiveProtection.warningMessage,
        });
        return;
      }

      const effectiveTarget: WatchTarget =
        useBackup && target.backupUrl
          ? { ...target, primaryUrl: target.backupUrl, backupUrl: target.primaryUrl }
          : target;

      if (effectiveProtection.enabled && effectiveProtection.useProtectedPlayer) {
        setProtectedPlayerState({ target: effectiveTarget, token });
        return;
      }

      const safeDest = sanitizeExternalUrl(effectiveTarget.primaryUrl);
      if (safeDest) {
        const link = document.createElement('a');
        link.href = safeDest;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    },
    [effectiveProtection.enabled, effectiveProtection.useProtectedPlayer, effectiveProtection.warningMessage, isProtectionLocked]
  );

  const handleTriggerWatch = (target: WatchTarget) => {
    if (isProtectionLocked) {
      setSecurityNotice({
        eventType: 'piracy_download_tool',
        reason: 'ប្រព័ន្ធបានចាក់សោការមើលវីដេអូបណ្តោះអាសន្នដោយសារការរំលោភគោលការណ៍ការពារវីដេអូ',
        warning: effectiveProtection.warningMessage,
      });
      return;
    }

    void incrementMovieViews(target.movieId, effectiveSafeMode);

    if (isVip) {
      const token = issueWatchPassToken({
        movieId: target.movieId,
        episodeId: target.episodeId,
        source: 'vip',
      });
      openGuardedVideo(target, token, false);
      return;
    }

    // Free User -> Open Pre-Link Ad / Sponsor / Promotion Screen first
    setPreLinkTarget(target);
  };

  // Community Story playback: strictly runs Admin's 1 randomly selected Ad first, then User's 1 Ad second
  const handleWatchCommunityPost = (post: CommunityPost) => {
    if (isProtectionLocked) {
      setSecurityNotice({
        eventType: 'piracy_download_tool',
        reason: 'ប្រព័ន្ធបានចាក់សោការមើលវីដេអូបណ្តោះអាសន្នដោយសារការរំលោភគោលការណ៍ការពារវីដេអូ',
        warning: effectiveProtection.warningMessage,
      });
      return;
    }

    void incrementCommunityPostViews(post.id, effectiveSafeMode);

    const communityTarget: WatchTarget = {
      movieId: post.id,
      movieTitle: post.khmerTitle ? `${post.khmerTitle} — ${post.title}` : post.title,
      primaryUrl: post.videoUrl,
      provider: post.provider,
      isVipOnly: false,
      communityPostId: post.id,
      userAdUrl: post.userAdUrl,
      userAdTitle: post.userAdTitle,
    };

    setPreLinkTarget(communityTarget);
  };

  const handleConfirmCoinUnlock = async (target: WatchTarget) => {
    if (!wallet) {
      throw new Error('Wallet is still loading. Please try again in a moment.');
    }
    const unlockKey = target.unlockKey || `movie:${target.movieId}`;
    const baseLabel = target.episodeTitle
      ? `${target.movieTitle} · ${target.episodeTitle}`
      : target.movieTitle;
    const label = target.discountLabel ? `${baseLabel} (Event ${target.discountLabel})` : baseLabel;
    const updated = await unlockVideoWithCoins({
      wallet,
      unlockKey,
      title: label,
      coinPrice: Math.max(1, Number(target.coinPrice) || 1),
    });
    setWallet(updated);
    setCoinUnlockTarget(null);
    handleTriggerWatch(target);
  };

  const handleQuickRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickRestoreCode.trim().toUpperCase();
    if (!cleaned) return;
    setQuickRestoreMsg(null);
    try {
      const pass = await lookupVipPassByCode(cleaned);
      if (!pass || pass.status !== 'active' || pass.expiresAtMs <= Date.now()) {
        setQuickRestoreMsg('Invalid, expired, or revoked VIP code.');
        return;
      }
      const next: LocalVipSession = {
        vipCode: pass.vipCode,
        planType: pass.planType,
        expiresAtMs: pass.expiresAtMs,
        restoredAtMs: Date.now(),
      };
      saveStoredVipSession(next);
      setVipSession(next);
      setQuickRestoreCode('');
      setQuickRestoreMsg(`Restored ${pass.vipCode}`);
    } catch {
      setQuickRestoreMsg('Unable to check code right now.');
    }
  };

  const scrollToMovie = (movieId: string) => {
    const el = document.getElementById(`post-${movieId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const supportUrl = sanitizeExternalUrl(settings.supportLink);
  const supportQrSrc = sanitizeImageSrc(settings.supportQrUrl);

  useEffect(() => {
    const resolvedLogo = sanitizeImageSrc(settings.channelLogo);
    if (!resolvedLogo || typeof document === 'undefined') return;
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.href = resolvedLogo;
  }, [settings.channelLogo]);

  return (
    <div className="min-h-screen bg-[#EEF2F6] dark:bg-[#0E1621] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Compact Sticky Telegram Channel Header (Viewer-Only Controls; Admin button only if already signed in as Admin) */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2.5 sm:gap-5">
          {/* Zone 1: Channel Identity */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden border border-slate-200 dark:border-white/15 shrink-0 bg-slate-900">
              <SmartImage
                src={settings.channelLogo}
                alt={settings.channelName}
                aspectClass="aspect-square"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate leading-tight">
                {settings.channelName}
              </h1>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                {settings.subscriberCountLabel?.trim()
                  ? settings.subscriberCountLabel
                  : `${movies.length} ${movies.length === 1 ? 'post' : 'posts'} · ${settings.channelHandle}`}
              </div>
            </div>
          </div>

          {/* Zone 2: Channel Search Bar (Desktop) */}
          <div className="hidden md:flex flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search movies, series, episodes (រឿងភាគ)..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0E1621] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
            />
          </div>

          {/* Zone 3: Viewer Actions (Gold Coin Wallet, Notification Bell, Theme Toggle, VIP Pass) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (pendingGifts.length > 0 ? setGiftModalOpen(true) : openWalletModal('topup'))}
              title={`Gold Coin Wallet, 4-Digit Code & Top-Up (${coinLabel})`}
              className="relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-mono font-bold whitespace-nowrap shrink-0 transition-colors"
            >
              <Coins className="w-4 h-4 shrink-0 text-amber-500" />
              <span>{formatCoinAmount(wallet?.balance || 0)}</span>
              {pendingGifts.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                  {pendingGifts.length}
                </span>
              )}
            </button>

            {downloaderCfg.enabled &&
              downloaderCfg.showInHeader &&
              ((!downloaderCfg.isHidden && downloaderCfg.accessMode !== 'admin_only') ||
                Boolean(adminUser)) && (
                <button
                  type="button"
                  onClick={() => setDownloaderModalOpen(true)}
                  aria-label={downloaderCfg.title}
                  title={downloaderCfg.title}
                  className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{downloaderCfg.buttonLabel}</span>
                  {(downloaderCfg.accessMode !== 'public' || downloaderCfg.isHidden) && (
                    <Lock className="w-3 h-3 shrink-0 opacity-80" />
                  )}
                </button>
              )}

            <button
              type="button"
              onClick={() => setNotesModalOpen(true)}
              aria-label="របៀបប្រើប្រាស់ និងមើលរឿង (Notes)"
              title="របៀបប្រើប្រាស់ និងមើលរឿង (Notes)"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
              <span className="hidden sm:inline">របៀបមើល</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-label="Channel notifications"
              className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadAnnouncementCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                  {unreadAnnouncementCount > 9 ? '9+' : unreadAnnouncementCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle dark or light mode"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => setVipModalOpen(true)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isVip
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35'
                  : 'bg-[#0088CC] hover:bg-[#0077B3] text-white'
              }`}
            >
              <Crown className="w-4 h-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">{isVip ? 'VIP Active' : 'Get VIP'}</span>
            </button>

            {/* Only displayed when the current browser is already authenticated as Admin */}
            {adminUser && (
              <button
                type="button"
                onClick={onOpenAdmin}
                title="Open Admin Manager"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Desktop 2-Column / Mobile 1-Column Telegram Channel Workspace */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col lg:flex-row items-start gap-6 pb-28">
        {/* Left Telegram Channel Info & Filters Sidebar (Desktop) */}
        <aside className="hidden lg:block w-80 shrink-0 sticky top-22 space-y-4">
          {/* Channel Info Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 bg-slate-900">
                <SmartImage
                  src={settings.channelLogo}
                  alt={settings.channelName}
                  aspectClass="aspect-square"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {settings.channelName}
                </h2>
                <div className="text-xs text-[#0088CC] dark:text-[#2AABEE] font-mono truncate">
                  {settings.channelHandle}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {settings.subscriberCountLabel?.trim()
                    ? settings.subscriberCountLabel
                    : `${movies.length} ${movies.length === 1 ? 'post' : 'posts'}`}
                </div>
              </div>
            </div>

            {settings.channelDescription && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {settings.channelDescription}
              </p>
            )}

            {/* Active VIP Status OR Upgrade Prompt */}
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
              {isVip && vipSession ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <span className="inline-flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5" />
                      {vipSession.planType === 'daily' ? 'Daily VIP' : 'Monthly VIP'}
                    </span>
                    <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatRemainingCountdown(vipSession.expiresAtMs, nowMs)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Code: {vipSession.vipCode}
                  </div>
                  <button
                    type="button"
                    onClick={() => setVipModalOpen(true)}
                    className="w-full py-2 text-xs font-medium rounded-xl bg-slate-100 dark:bg-[#0E1621] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    View VIP Code &amp; Details
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setVipModalOpen(true)}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Crown className="w-4 h-4" />
                    Upgrade VIP · Skip All Ads
                  </button>
                  <form onSubmit={handleQuickRestore} className="flex gap-1.5">
                    <input
                      type="text"
                      value={quickRestoreCode}
                      onChange={(e) => setQuickRestoreCode(e.target.value.toUpperCase())}
                      placeholder="Restore VIP code..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-xs font-medium text-slate-800 dark:text-slate-200 shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                  </form>
                  {quickRestoreMsg && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{quickRestoreMsg}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Gold Coin Wallet, Top-Up & Earn from Ads Sidebar Card */}
          <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#17212B] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Coins className="w-4 h-4 text-amber-500" />
                <span>កាបូប{coinLabel} (Gold Wallet)</span>
              </div>
              <span className="font-mono font-bold text-sm text-amber-600 dark:text-amber-400">
                {formatCoinAmount(wallet?.balance || 0)} {coinLabel}
              </span>
            </div>

            {/* Unique Random 4-Digit User ID Code Badge */}
            {wallet?.shortCode && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    លេខកូដ ៤ ខ្ទង់ផ្ទាល់ខ្លួន (ទទួលកាក់ពី Admin)
                  </div>
                  <div className="font-mono font-bold text-sm tracking-widest text-amber-700 dark:text-amber-300 flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5" />
                    {wallet.shortCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(wallet.shortCode || '');
                    setCopiedShortCode(true);
                    window.setTimeout(() => setCopiedShortCode(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px] font-bold shrink-0"
                >
                  {copiedShortCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedShortCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            {pendingGifts.length > 0 && (
              <button
                type="button"
                onClick={() => setGiftModalOpen(true)}
                className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <Gift className="w-4 h-4" />
                <span>បើកទទួលកាដូកាក់មាស ({pendingGifts.length})</span>
              </button>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {adRewardEnabled
                ? `មើល Ads (${adRewardMeta.shortBadge} ${coinLabel}/ដង), ណែនាំមិត្ត (+${rewardCoins}) ឬ Top-Up តាម KHQR ដើម្បីដោះសោរឿងពិសេស!`
                : referralEnabled
                ? `ណែនាំមិត្តភក្តិ ១ នាក់ ទទួលបាន +${rewardCoins} ${coinLabel} ឬ Top-Up តាម KHQR!`
                : 'ប្រើកាក់មាសដើម្បីដោះសោរឿងជាប់កាក់មាស និងពិនិត្យរបាយការណ៍ប្រើប្រាស់។'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openWalletModal('topup')}
                className="py-2 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Top-Up កាក់
              </button>
              <button
                type="button"
                onClick={() => openWalletModal('earn_ads')}
                className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                រកកាក់ពី Ads
              </button>
              <button
                type="button"
                onClick={() => openWalletModal('invite')}
                className="py-2 px-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Invite Friends
              </button>
              <button
                type="button"
                onClick={() => openWalletModal('report')}
                className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <History className="w-3.5 h-3.5" />
                របាយការណ៍
              </button>
            </div>
          </div>

          {/* Categories Sidebar List */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
              Browse Categories
            </div>
            <div className="flex flex-col gap-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Protected Video Downloader Quick Card */}
          {downloaderCfg.enabled &&
            downloaderCfg.showInSidebar &&
            ((!downloaderCfg.isHidden && downloaderCfg.accessMode !== 'admin_only') ||
              Boolean(adminUser)) && (
              <div className="rounded-2xl border border-emerald-500/35 bg-white dark:bg-[#17212B] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Download className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {downloaderCfg.title}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span>Privacy Shield</span>
                      </div>
                    </div>
                  </div>
                  {(downloaderCfg.accessMode !== 'public' || downloaderCfg.isHidden) && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      {downloaderCfg.isHidden
                        ? 'Hidden'
                        : downloaderCfg.accessMode === 'vip_only'
                        ? 'VIP'
                        : downloaderCfg.accessMode === 'pin_lock'
                        ? 'PIN'
                        : 'Admin'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDownloaderModalOpen(true)}
                  className="w-full min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>បើកប្រើលើវេបសាយ</span>
                </button>
              </div>
            )}

          {/* Channel Support Contact */}
          {(supportUrl || supportQrSrc) && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <HelpCircle className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                <span>Channel Support</span>
              </div>
              {supportQrSrc && (
                <img
                  src={supportQrSrc}
                  alt="Support QR"
                  referrerPolicy="no-referrer"
                  className="w-32 h-32 object-contain rounded-lg bg-white p-1.5 border border-slate-200 dark:border-white/10"
                />
              )}
              {supportUrl && (
                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-xs font-medium text-[#0088CC] dark:text-[#2AABEE] hover:underline truncate"
                >
                  Contact Support →
                </a>
              )}
            </div>
          )}
        </aside>

        {/* Main Vertical Telegram Channel Feed */}
        <main className="flex-1 min-w-0 w-full max-w-3xl mx-auto lg:mx-0 space-y-4">
          {/* Real-Time Content Protection Warning Notification (Anti-Piracy / Anti-Screen Capture / Anti-Bypass) */}
          {securityNotice && (
            <div className="rounded-2xl border border-rose-500/50 bg-rose-500/12 p-4 space-y-1.5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-200 flex flex-wrap items-center gap-2">
                      <span>
                        {securityNotice.eventType === 'piracy_download_tool'
                          ? 'ប្រព័ន្ធការពារការទាញយកវីដេអូ (Anti-Download Shield)'
                          : securityNotice.eventType === 'screen_capture'
                            ? 'ប្រព័ន្ធការពារការថតអេក្រង់ (Anti-Screen Capture)'
                            : 'ប្រព័ន្ធការពារការ Bypass (Anti-Bypass Shield)'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-[10px] font-mono">
                        {violationCount}/{Math.max(1, Number(effectiveProtection.autoLockAfterViolations) || 3)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-rose-900 dark:text-rose-100">
                      {securityNotice.reason}
                    </p>
                    <p className="text-[11px] text-rose-800/85 dark:text-rose-200/85 leading-relaxed">
                      {securityNotice.warning}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSecurityNotice(null)}
                  aria-label="Dismiss security alert"
                  className="text-rose-600 dark:text-rose-300 p-1 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Anti-Fraud Policy Warning Banner (Triggered live OR sent by Admin Manager) */}
          {(fraudAlertBanner || wallet?.warningMessage || wallet?.isWalletFrozen || wallet?.isReferralBlocked) && (
            <div className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-200">
                      {wallet?.isWalletFrozen
                        ? 'កាបូបកាក់មាសត្រូវបានបង្កកដោយ Admin Manager (Wallet Frozen)'
                        : wallet?.isReferralBlocked
                          ? 'សិទ្ធិទទួលកាក់ពី Invite Friends ត្រូវបានដាក់កម្រិត'
                          : 'ការព្រមានពីប្រព័ន្ធការពារសុវត្ថិភាព (Anti-Fraud Policy Warning)'}
                    </div>
                    <p className="text-xs text-rose-900/90 dark:text-rose-100/90 leading-relaxed">
                      {wallet?.warningMessage || fraudAlertBanner?.warning}
                    </p>
                    {fraudAlertBanner?.reasons && fraudAlertBanner.reasons.length > 0 && (
                      <ul className="list-disc pl-4 text-[11px] text-rose-800/80 dark:text-rose-200/80 space-y-0.5">
                        {fraudAlertBanner.reasons.map((r, idx) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                {fraudAlertBanner && !wallet?.warningMessage && !wallet?.isWalletFrozen && !wallet?.isReferralBlocked && (
                  <button
                    type="button"
                    onClick={() => setFraudAlertBanner(null)}
                    className="text-rose-600 dark:text-rose-300 p-1 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Referral Reward Toast */}
          {referralToast && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Coins className="w-5 h-5 text-amber-500 shrink-0" />
                <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                  {referralToast}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReferralToast(null)}
                className="text-amber-700 dark:text-amber-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Auto-Unlocked VIP Toast Banner */}
          {justUnlockedVipCode && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
                  <strong>VIP Unlocked Automatically!</strong> Save your recovery code:{' '}
                  <span className="font-mono font-bold">{justUnlockedVipCode}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setJustUnlockedVipCode(null)}
                className="text-emerald-700 dark:text-emerald-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Approved Gold Coin Top-Up Celebration Toast */}
          {topUpApprovedToast && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  {topUpApprovedToast}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTopUpApprovedToast(null)}
                className="text-emerald-700 dark:text-emerald-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Community Story Action Toast */}
          {communityToast && (
            <div
              className={`rounded-2xl border p-4 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold ${
                communityToast.tone === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                  : communityToast.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-900 dark:text-rose-200'
                  : 'border-[#2AABEE]/40 bg-[#2AABEE]/15 text-slate-900 dark:text-slate-100'
              }`}
            >
              <span>{communityToast.msg}</span>
              <button
                type="button"
                onClick={() => setCommunityToast(null)}
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Direct Feed Ad-Click Reward Banner */}
          {pendingFeedAdReward && (
            <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white truncate">
                    រង្វាន់មើល Ads: {pendingFeedAdReward.adTitle}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    {pendingFeedAdReward.waitLeftSec > 0
                      ? `កំពុងផ្ទៀងផ្ទាត់ការចូលមើល Ads (${pendingFeedAdReward.waitLeftSec}s)...`
                      : adRewardMeta.isRandom
                      ? `រួចរាល់! ចុចប៊ូតុងខាងស្តាំដើម្បីបើកសំណាង Random (${adRewardMeta.rangeLabel} ${coinLabel})`
                      : `រួចរាល់! ចុចប៊ូតុងខាងស្តាំដើម្បីទទួល +${formatCoinAmount(adRewardPerClick)} ${coinLabel}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pendingFeedAdReward.waitLeftSec > 0 ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#0E1621] text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    <Timer className="w-3.5 h-3.5 animate-spin" />
                    {pendingFeedAdReward.waitLeftSec}s
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={claimingFeedAdReward}
                    onClick={() => void handleClaimFeedAdReward()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    {claimingFeedAdReward
                      ? 'កំពុងបញ្ចូល...'
                      : adRewardMeta.isRandom
                      ? `បើកសំណាង ${coinLabel}`
                      : `ទទួល +${formatCoinAmount(adRewardPerClick)} ${coinLabel}`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingFeedAdReward(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  aria-label="Dismiss reward"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {feedAdRewardNotice && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              <span>{feedAdRewardNotice}</span>
              <button type="button" onClick={() => setFeedAdRewardNotice(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Pending VIP Payment Indicator */}
          {!isVip && pendingRequest && pendingRequest.status === 'pending' && (
            <button
              type="button"
              onClick={() => setVipModalOpen(true)}
              className="w-full text-left rounded-2xl border border-[#2AABEE]/40 bg-[#2AABEE]/10 px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                <strong className="text-[#0088CC] dark:text-[#2AABEE]">VIP Payment Pending Approval</strong>{' '}
                · Your browser will unlock automatically once Admin confirms.
              </div>
              <span className="text-xs font-semibold text-[#0088CC] dark:text-[#2AABEE] whitespace-nowrap">
                View Status
              </span>
            </button>
          )}

          {/* Pending Gold Coin Top-Up Indicator */}
          {pendingTopUpRequest && pendingTopUpRequest.status === 'pending' && (
            <button
              type="button"
              onClick={() => openWalletModal('topup')}
              className="w-full text-left rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                <strong className="text-amber-700 dark:text-amber-300">
                  សំណើ Top-Up +{(pendingTopUpRequest.coins + (pendingTopUpRequest.bonusCoins || 0)).toLocaleString()} {coinLabel} កំពុងរង់ចាំអនុម័ត
                </strong>{' '}
                · កាក់មាសនឹងចូលកាបូបដោយស្វ័យប្រវត្តិពេល Admin បញ្ជាក់។
              </div>
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                មើលស្ថានភាព
              </span>
            </button>
          )}

          {/* Live New Movie / Admin Update Banner (Synced for Old, New & Chained Invite Links) */}
          {latestUnreadUpdate && dismissedUpdateBannerId !== latestUnreadUpdate.id && (
            <div className="rounded-2xl border border-[#2AABEE]/45 bg-gradient-to-r from-[#0088CC]/12 via-[#2AABEE]/8 to-emerald-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#0088CC] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0088CC] dark:text-[#2AABEE]">
                    Update ថ្មីពី Admin ({unreadAnnouncementCount} ថ្មី)
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {latestUnreadUpdate.title}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1">
                    {latestUnreadUpdate.message}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {latestUnreadUpdate.movieId && (
                  <button
                    type="button"
                    onClick={() => {
                      scrollToMovie(latestUnreadUpdate.movieId!);
                      const newestMs = unifiedUpdates.reduce(
                        (max, u) => Math.max(max, u.timestampMs),
                        Date.now()
                      );
                      setLastSeenAnnouncementMs(newestMs);
                      setLastSeenAnnMs(newestMs);
                      setDismissedUpdateBannerId(latestUnreadUpdate.id);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold whitespace-nowrap transition-colors"
                  >
                    មើលរឿងថ្មី
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenNotifications}
                  className="px-2.5 py-1.5 rounded-xl border border-[#2AABEE]/40 bg-white/80 dark:bg-[#0E1621] text-xs font-semibold text-[#0088CC] dark:text-[#2AABEE] whitespace-nowrap"
                >
                  ទាំងអស់
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const newestMs = unifiedUpdates.reduce(
                      (max, u) => Math.max(max, u.timestampMs),
                      Date.now()
                    );
                    setLastSeenAnnouncementMs(newestMs);
                    setLastSeenAnnMs(newestMs);
                    setDismissedUpdateBannerId(latestUnreadUpdate.id);
                  }}
                  aria-label="Dismiss update alert"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Mobile Search Input */}
          <div className="md:hidden relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search movies, series, episodes (រឿងភាគ)..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
            />
          </div>

          {/* Compact Standard Usage Notes & How-to-Watch Bar */}
          <section className="rounded-2xl border border-[#2AABEE]/25 bg-white dark:bg-[#17212B] overflow-hidden">
            <div className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setNotesQuickOpen((v) => !v)}
                aria-expanded={notesQuickOpen}
                className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
              >
                <div className="w-7 h-7 rounded-lg bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    កំណត់ចំណាំ៖ របៀបមើលរឿង &amp; ប្រើប្រាស់ Website
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    ចុចមើលការណែនាំខ្លីៗ (Free Ads · {coinLabel} · VIP)
                  </div>
                </div>
                <span className="text-slate-400 shrink-0 ml-1">
                  {notesQuickOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setNotesModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#2AABEE]/12 hover:bg-[#2AABEE]/20 text-[#0088CC] dark:text-[#2AABEE] text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                អានលម្អិត
              </button>
            </div>

            {notesQuickOpen && (
              <div className="px-4 pb-3.5 pt-2 border-t border-slate-100 dark:border-white/5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] space-y-1">
                  <div className="font-bold text-slate-900 dark:text-white">១. មើលរឿងឥតគិតថ្លៃ</div>
                  <p className="leading-relaxed">
                    ចុចរឿង → រង់ចាំ Ads → អូសចុះឡើង (Scroll) ឱ្យអស់នាទី រួចចុច <strong>Back</strong> ដើម្បីចូល Google Drive។
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] space-y-1">
                  <div className="font-bold text-amber-600 dark:text-amber-300">២. រក {coinLabel} ឥតគិតថ្លៃ</div>
                  <p className="leading-relaxed">
                    ចុច <strong>Invite Friends / Share</strong> ផ្ញើ Link ឱ្យមិត្តភក្តិ ដើម្បីទទួល {coinLabel} បើករឿងពិសេស។
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] space-y-1">
                  <div className="font-bold text-[#0088CC] dark:text-[#2AABEE]">៣. VIP មើលភ្លាមៗ</div>
                  <p className="leading-relaxed">
                    ចុច <strong>Get VIP</strong> ស្កេន KHQR រួចផ្ញើវិក្កយបត្រ ដើម្បីមើលរឿងភ្លាមៗគ្មាន Ads។
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Pinned Post Bar */}
          {pinnedMovies.length > 0 && (
            <button
              type="button"
              onClick={() => scrollToMovie(pinnedMovies[0].id)}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#2AABEE]/50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
                  <Pin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#0088CC] dark:text-[#2AABEE]">
                    Pinned Message
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {pinnedMovies[0].khmerTitle
                      ? `${pinnedMovies[0].khmerTitle} — ${pinnedMovies[0].title}`
                      : pinnedMovies[0].title}
                  </div>
                </div>
              </div>
              <span className="text-xs text-slate-400 shrink-0">Jump</span>
            </button>
          )}

          {/* Live OR Upcoming Gold Coin Discount Event Banner */}
          {resolvedCoinEvent.status === 'active' && (
            <section className="rounded-2xl border border-rose-500/40 bg-gradient-to-br from-rose-500/12 via-amber-500/10 to-white dark:to-[#17212B] p-4 sm:p-5 space-y-3.5 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500 text-white text-[11px] font-bold uppercase tracking-wide">
                      <Flame className="w-3 h-3" />
                      EVENT SALE {resolvedCoinEvent.discountBadgeText}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      វដ្ត #{resolvedCoinEvent.roundNumber} · {resolvedCoinEvent.monthYearLabel}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {resolvedCoinEvent.config.title || 'Event បញ្ចុះតម្លៃកាក់មាសពិសេស'}
                  </h2>
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0E1621]/90 border border-rose-500/30 self-start sm:self-auto shrink-0">
                  <Clock className="w-4 h-4 text-rose-500 shrink-0" />
                  <div className="leading-tight">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      ផុតកំណត់ក្នុង (Ends in)
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatEventCountdown(resolvedCoinEvent.cycleEndMs, nowMs)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Featured Discounted Movies Quick Strip */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {resolvedCoinEvent.discountedMovies.map((m) => {
                  const baseC = Number(m.coinPrice) || 0;
                  const epMin = (m.episodes || [])
                    .map((e) => Number(e.coinPrice) || 0)
                    .filter((v) => v > 0)
                    .sort((a, b) => a - b)[0];
                  const refPrice = baseC > 0 ? baseC : epMin || 0;
                  const pr = computeDiscountedCoinPrice(refPrice, resolvedCoinEvent, m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => scrollToMovie(m.id)}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/95 dark:bg-[#0E1621]/90 border border-slate-200 dark:border-white/10 hover:border-rose-500/60 transition-colors shrink-0 text-left max-w-[230px]"
                    >
                      <div className="w-11 h-8 rounded-lg overflow-hidden bg-slate-200 dark:bg-white/5 shrink-0">
                        <SmartImage
                          src={m.thumbnail}
                          alt={m.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {m.khmerTitle || m.title}
                        </div>
                        {pr.hasDiscount && (
                          <div className="text-[11px] font-mono flex items-center gap-1">
                            <span className="line-through text-slate-400">{pr.originalPrice}</span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {pr.finalPrice} {coinLabel}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {resolvedCoinEvent.status === 'upcoming' && (
            <div className="rounded-2xl border border-[#2AABEE]/35 bg-[#2AABEE]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                <Flame className="w-4 h-4 text-rose-500 shrink-0" />
                <span>
                  <strong>{resolvedCoinEvent.config.title || 'Event បញ្ចុះតម្លៃកាក់មាស'}</strong>{' '}
                  (វដ្ត #{resolvedCoinEvent.roundNumber} · {resolvedCoinEvent.monthYearLabel} ·{' '}
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    {resolvedCoinEvent.discountBadgeText}
                  </span>
                  ) នឹងចាប់ផ្តើមនៅ{' '}
                  <strong className="font-mono">{formatEventDateTime(resolvedCoinEvent.cycleStartMs)}</strong>
                </span>
              </div>
              <span className="font-mono font-bold text-[#0088CC] dark:text-[#2AABEE]">
                {formatEventCountdown(resolvedCoinEvent.cycleStartMs, nowMs)}
              </span>
            </div>
          )}

          {/* Annual Year-End Spotlight Banner (Dec 31 12:00 PM Monthly VIP Sale & Gold Coin Giveaway) */}
          {(resolvedAnnualVipSale.status !== 'disabled' ||
            resolvedAnnualGiveaway.status !== 'disabled') && (
            <section className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/12 via-[#2AABEE]/8 to-white dark:to-[#17212B] p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                    <PartyPopper className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      កម្មវិធីពិសេសដាច់ឆ្នាំប្រចាំឆ្នាំ (Dec 31 · 12:00 PM)
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {resolvedAnnualVipSale.status === 'active'
                        ? `${resolvedAnnualVipSale.config.title} (-${resolvedAnnualVipSale.discountPercent}% OFF)`
                        : resolvedAnnualGiveaway.config.title}
                    </div>
                  </div>
                </div>
                {wallet?.shortCode && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/85 dark:bg-[#0E1621]/90 border border-amber-500/35 text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
                    កូដផ្សងសំណាងអ្នក៖ #{wallet.shortCode}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {resolvedAnnualVipSale.status !== 'disabled' && (
                  <div className="rounded-xl border border-amber-500/25 bg-white/80 dark:bg-[#0E1621]/80 p-3 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                          <Crown className="w-3.5 h-3.5 text-amber-500" />
                          Monthly VIP -{resolvedAnnualVipSale.discountPercent}%
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            resolvedAnnualVipSale.status === 'active'
                              ? 'bg-emerald-500 text-white'
                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {resolvedAnnualVipSale.status === 'active' ? 'LIVE NOW' : 'UPCOMING'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="line-through text-slate-400 mr-1.5 font-mono">
                          {resolvedAnnualVipSale.originalPrice} {settings.monthlyVipCurrency}
                        </span>
                        <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                          {resolvedAnnualVipSale.finalPrice} {settings.monthlyVipCurrency}
                        </strong>{' '}
                        ·{' '}
                        {resolvedAnnualVipSale.status === 'active'
                          ? `នៅសល់ ${formatAnnualCountdownKhmer(resolvedAnnualVipSale.endMs, nowMs)}`
                          : `ចាប់ផ្តើម ${formatAnnualScheduleDate(
                              resolvedAnnualVipSale.config.eventMonth,
                              resolvedAnnualVipSale.config.eventDay,
                              resolvedAnnualVipSale.config.eventHour,
                              resolvedAnnualVipSale.config.eventMinute
                            )}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVipModalOpen(true)}
                      className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-bold transition-colors"
                    >
                      {resolvedAnnualVipSale.status === 'active'
                        ? 'ទិញ Monthly VIP បញ្ចុះតម្លៃឥឡូវ'
                        : 'មើលព័ត៌មាន Monthly VIP'}
                    </button>
                  </div>
                )}

                {resolvedAnnualGiveaway.status !== 'disabled' && (
                  <div className="rounded-xl border border-[#2AABEE]/25 bg-white/80 dark:bg-[#0E1621]/80 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                        <Gift className="w-3.5 h-3.5 text-[#0088CC] dark:text-[#2AABEE]" />
                        ចែកកាក់ប្រចាំឆ្នាំ ({resolvedAnnualGiveaway.config.totalPoolCoins.toLocaleString()}{' '}
                        {coinLabel})
                      </span>
                      <span className="text-[10px] font-mono font-bold text-[#0088CC] dark:text-[#2AABEE]">
                        {resolvedAnnualGiveaway.config.winnerCount} នាក់
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {resolvedAnnualGiveaway.status === 'completed_this_year' &&
                      resolvedAnnualGiveaway.latestRound ? (
                        <span>
                          បានចែកជូនអ្នកឈ្នះ {resolvedAnnualGiveaway.latestRound.actualWinnerCount} នាក់រួចរាល់! ឆ្នាំក្រោយ៖{' '}
                          <strong className="font-mono">
                            {formatAnnualScheduleDate(
                              resolvedAnnualGiveaway.config.eventMonth,
                              resolvedAnnualGiveaway.config.eventDay,
                              resolvedAnnualGiveaway.config.eventHour,
                              resolvedAnnualGiveaway.config.eventMinute
                            )}
                          </strong>
                        </span>
                      ) : resolvedAnnualGiveaway.status === 'due_now' ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          ដល់ម៉ោងចាប់ឆ្នោតចែករង្វាន់ហើយ! សូមរង់ចាំប្រអប់ Pop-Up កាដូកាក់មាស។
                        </span>
                      ) : (
                        <span>
                          ចាប់ផ្តើម{' '}
                          <strong className="font-mono">
                            {formatAnnualScheduleDate(
                              resolvedAnnualGiveaway.config.eventMonth,
                              resolvedAnnualGiveaway.config.eventDay,
                              resolvedAnnualGiveaway.config.eventHour,
                              resolvedAnnualGiveaway.config.eventMinute
                            )}
                          </strong>{' '}
                          ({formatAnnualCountdownKhmer(resolvedAnnualGiveaway.scheduledAtMs, nowMs)})
                        </span>
                      )}
                    </div>
                    {resolvedAnnualGiveaway.latestRound &&
                      resolvedAnnualGiveaway.latestRound.winners.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {resolvedAnnualGiveaway.latestRound.winners.slice(0, 6).map((w) => (
                            <span
                              key={`${w.shortCode}-${w.transferId}`}
                              className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-bold"
                            >
                              #{w.shortCode} (+{w.amount.toLocaleString()})
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Interactive Filter Controls */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'all', label: 'All Feed' },
                    { id: 'movie', label: 'Movies' },
                    { id: 'series', label: 'Series' },
                    ...(settings.communityEnabled !== false
                      ? [
                          {
                            id: 'community' as const,
                            label: `រឿងទូទៅ (${visibleCommunityCount})`,
                          },
                        ]
                      : []),
                    ...(resolvedCoinEvent.status === 'active'
                      ? [{ id: 'event_sale' as const, label: `Event ${resolvedCoinEvent.discountBadgeText}` }]
                      : []),
                    { id: 'coins', label: coinLabel },
                    { id: 'vip', label: 'VIP Only' },
                  ] as Array<{
                    id: 'all' | 'movie' | 'series' | 'community' | 'vip' | 'coins' | 'event_sale';
                    label: string;
                  }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTypeFilter(tab.id)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      typeFilter === tab.id
                        ? tab.id === 'event_sale'
                          ? 'bg-rose-500 text-white'
                          : tab.id === 'community'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0088CC] text-white'
                        : tab.id === 'event_sale'
                        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                        : tab.id === 'community'
                        ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.id === 'community' && <Users className="w-3.5 h-3.5" />}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {downloaderCfg.enabled &&
                  ((!downloaderCfg.isHidden && downloaderCfg.accessMode !== 'admin_only') ||
                    Boolean(adminUser)) && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDownloaderModalOpen(true)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold whitespace-nowrap transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{downloaderCfg.buttonLabel}</span>
                        {downloaderCfg.isHidden || downloaderCfg.accessMode === 'admin_only' ? (
                          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                        ) : null}
                      </button>

                      {Boolean(adminUser) && (
                        <button
                          type="button"
                          disabled={togglingDownloaderLock}
                          onClick={() => {
                            const unlocked =
                              downloaderCfg.enabled &&
                              !downloaderCfg.isHidden &&
                              downloaderCfg.accessMode !== 'admin_only';
                            setTogglingDownloaderLock(true);
                            void quickToggleVideoDownloaderLock(settings, !unlocked).finally(() =>
                              setTogglingDownloaderLock(false)
                            );
                          }}
                          title="ចុចបិទ/បើកសោរ Downloader ឱ្យ User ប្រើ"
                          className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border whitespace-nowrap transition-colors disabled:opacity-50 ${
                            downloaderCfg.enabled &&
                            !downloaderCfg.isHidden &&
                            downloaderCfg.accessMode !== 'admin_only'
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {downloaderCfg.enabled &&
                          !downloaderCfg.isHidden &&
                          downloaderCfg.accessMode !== 'admin_only' ? (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>បើកឱ្យ User</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>ដោះសោរ</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                {effectiveSafeMode && (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Fast Cached Mode</span>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile Horizontal Category Bar (Official Feed only) */}
            {typeFilter !== 'community' && (
              <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                      selectedCategory === cat
                        ? 'border-[#2AABEE] bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Top Banner Ad Slot (Free Users Only) */}
          {!isVip && activeTopBanners.length > 0 && (
            <AdBannerCard
              ad={activeTopBanners[0]}
              onClickAd={(ad) => handleTrackAdClick(ad)}
              onOpenVip={() => setVipModalOpen(true)}
            />
          )}

          {/* Top Banner DistroKid Promo Cards (when configured with placement === 'top_banner') */}
          {topBannerDistroKidCards.length > 0 && (
            <DistroKidPromoCardView
              card={topBannerDistroKidCards[0]}
              variant="spotlight"
              onClickCard={(card) => handleTrackDistroKidClick(card)}
            />
          )}

          {/* DistroKid Promo Cards Showcase (1080×1920 / 9:16 Vertical Releases) */}
          {shelfDistroKidCards.length > 0 && (
            <DistroKidPromoShelf
              cards={shelfDistroKidCards}
              onClickCard={(card) => handleTrackDistroKidClick(card)}
            />
          )}

          {/* Separated Community Stories Feed ("រឿងទូទៅ") OR Official Admin Vertical Channel Feed */}
          {typeFilter === 'community' ? (
            <CommunityMoviesSection
              posts={communityPosts}
              wallet={wallet}
              settings={settings}
              fraudProfile={fraudProfileRef.current}
              onWatchCommunityPost={handleWatchCommunityPost}
              onWalletUpdated={setWallet}
              onNotify={(msg, tone = 'info') => {
                setCommunityToast({ msg, tone });
                window.setTimeout(() => setCommunityToast(null), 6000);
              }}
            />
          ) : loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-slate-200 dark:bg-white/5" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-48 rounded bg-slate-200 dark:bg-white/10" />
                    <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-white/10" />
                    <div className="h-3 w-full rounded bg-slate-200 dark:bg-white/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredMovies.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-10 text-center space-y-3">
              <Film className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {movies.length === 0 ? 'Channel catalog is being prepared' : 'No matching titles found'}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {movies.length === 0
                  ? 'New movies and series posted by the channel admin will appear here immediately in real time.'
                  : 'Try clearing your search filter or switching back to All Categories.'}
              </p>
              {movies.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                    setTypeFilter('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0088CC] text-white text-xs font-semibold"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredMovies.map((movie, idx) => {
                const postNum = idx + 1;
                const matchingInFeedAd = !isVip
                  ? activeInFeedAds.find(
                      (a) => postNum % Math.max(1, a.inFeedInterval || 3) === 0
                    )
                  : null;
                const matchingSponsor = !isVip
                  ? activeInFeedSponsors.find(
                      (s) => postNum % Math.max(1, s.inFeedInterval || 4) === 0
                    )
                  : null;
                const matchingPromo =
                  !isVip && activeInFeedPromos.length > 0 && postNum % 3 === 0
                    ? activeInFeedPromos[Math.floor(idx / 3) % activeInFeedPromos.length]
                    : null;

                return (
                  <React.Fragment key={movie.id}>
                    <MoviePostCard
                      movie={movie}
                      isVip={isVip}
                      unlockedKeys={unlockedKeys}
                      coinLabel={coinLabel}
                      coinDiscountEvent={resolvedCoinEvent}
                      onTriggerWatch={handleTriggerWatch}
                      onRequestVip={() => setVipModalOpen(true)}
                      onRequestCoinUnlock={(t) => setCoinUnlockTarget(t)}
                    />
                    {matchingInFeedAd && (
                      <AdBannerCard
                        ad={matchingInFeedAd}
                        onClickAd={(ad) => handleTrackAdClick(ad)}
                        onOpenVip={() => setVipModalOpen(true)}
                      />
                    )}
                    {matchingSponsor && (
                      <SponsorBannerCard
                        sponsor={matchingSponsor}
                        onClickSponsor={(sp) => handleTrackSponsorClick(sp)}
                      />
                    )}
                    {matchingPromo && (
                      <PromoVideoCard
                        promo={matchingPromo}
                        onClickPromo={(pr) => handleTrackPromoClick(pr)}
                      />
                    )}
                    {(() => {
                      const matchingDk = inFeedDistroKidCards.find(
                        (c) => postNum % Math.max(1, c.inFeedInterval || 4) === 0
                      );
                      if (!matchingDk) return null;
                      return (
                        <DistroKidPromoCardView
                          card={matchingDk}
                          variant="spotlight"
                          onClickCard={(card) => handleTrackDistroKidClick(card)}
                        />
                      );
                    })()}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Quiet Footer (Discreet Admin route entry only; regular viewers cannot access without Admin Google Auth) */}
          <footer className="pt-6 pb-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
            <div>
              {settings.channelName} · {settings.channelHandle}
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span>Direct Google Drive &amp; TeraBox Index</span>
              <span aria-hidden="true">·</span>
              <span>Zero Login Required</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1 text-slate-400/80 dark:text-slate-500 hover:text-[#0088CC] dark:hover:text-[#2AABEE] transition-colors"
              >
                <Lock className="w-3 h-3" />
                Admin
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Compact Sticky Bottom Ad OR Sticky DistroKid Promo Card (Free Users Only, Dismissible) */}
      {!isVip && (stickyBottomAd || stickyBottomDistroKidCard) && !dismissedStickyAd && (
        <div className="fixed bottom-16 left-0 right-0 z-20 px-2 py-1.5 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-t border-slate-200 dark:border-white/10">
          <div className="max-w-3xl mx-auto flex items-center gap-2">
            <div className="flex-1 min-w-0">
              {stickyBottomAd ? (
                <AdBannerCard
                  ad={stickyBottomAd}
                  compact
                  onClickAd={(ad) => handleTrackAdClick(ad)}
                  onOpenVip={() => setVipModalOpen(true)}
                />
              ) : stickyBottomDistroKidCard ? (
                <DistroKidPromoCardView
                  card={stickyBottomDistroKidCard}
                  variant="bar"
                  onClickCard={(card) => handleTrackDistroKidClick(card)}
                />
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setDismissedStickyAd(true)}
              aria-label="Dismiss banner"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Bottom Share Sheet (Facebook / Telegram / WhatsApp / X / Copy Link) */}
      {quickShareOpen && (
        <div
          className="fixed inset-x-0 bottom-16 z-30 px-3 pb-2"
          role="dialog"
          aria-label="Share Invite Friends link"
        >
          <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#17212B] shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Share2 className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
                  <span className="truncate">
                    ចែករំលែកតំណ Invite Friends
                    {referralEnabled && rewardCoins > 0 ? ` (+${rewardCoins} ${coinLabel}/ម្នាក់)` : ''}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono mt-0.5">
                  {personalInviteLink}
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                  ✓ តំណ Link ចាស់-ថ្មី &amp; Share បន្តបន្ទាប់ សុទ្ធតែទទួលបានរឿងថ្មីៗ និងការ Update ពី Admin ផ្ទាល់
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(personalInviteLink);
                    setCopiedQuickLink(true);
                    setTimeout(() => setCopiedQuickLink(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0E1621] hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {copiedQuickLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedQuickLink ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickShareOpen(false)}
                  aria-label="Close share bar"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <SocialInviteShareBar
              inviteLink={personalInviteLink}
              channelName={settings.channelName}
              rewardCoins={rewardCoins}
              coinLabel={coinLabel}
              welcomeCoins={Math.max(0, Number(settings.referralWelcomeCoins ?? 0) || 0)}
              compact
              onAfterClick={() => setQuickShareOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Telegram-Style Bottom Action Bar: Invite Friends (+Gold Coins), Quick Share (FB/TG/WA/X), Gold Wallet & VIP */}
      <nav
        aria-label="Viewer bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10"
      >
        <div className="max-w-3xl mx-auto h-full px-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setQuickShareOpen(false);
              openWalletModal('invite');
            }}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Invite Friends
              {referralEnabled && rewardCoins > 0 ? ` (+${rewardCoins})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setQuickShareOpen((v) => !v)}
            aria-expanded={quickShareOpen}
            title="Share to Facebook, Telegram, WhatsApp, X"
            className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors ${
              quickShareOpen
                ? 'border-[#0088CC] bg-[#0088CC]/15 text-[#0088CC] dark:text-[#2AABEE]'
                : 'border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#0E1621] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100'
            }`}
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickShareOpen(false);
              openWalletModal('report');
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold whitespace-nowrap transition-colors"
          >
            <Coins className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="font-mono">{formatCoinAmount(wallet?.balance || 0)}</span>
            <span className="hidden sm:inline">· របាយការណ៍</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickShareOpen(false);
              setVipModalOpen(true);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0E1621] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <Crown className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="hidden sm:inline">{isVip ? 'VIP Active' : 'VIP'}</span>
          </button>
        </div>
      </nav>

      {/* Dwell-Gated Popup Ad OR Popup DistroKid Card (Free Users Only) */}
      {!isVip && (popupAd || popupDistroKidCard) && popupAdOpen && !popupAdDismissed && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-md space-y-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPopupAdOpen(false);
                  setPopupAdDismissed(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/90 text-slate-900 text-xs font-semibold"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
            {popupAd ? (
              <AdBannerCard
                ad={popupAd}
                onClickAd={(ad) => {
                  handleTrackAdClick(ad);
                  setPopupAdOpen(false);
                  setPopupAdDismissed(true);
                }}
                onOpenVip={() => {
                  setPopupAdOpen(false);
                  setPopupAdDismissed(true);
                  setVipModalOpen(true);
                }}
              />
            ) : popupDistroKidCard ? (
              <DistroKidPromoCardView
                card={popupDistroKidCard}
                variant="spotlight"
                onClickCard={(card) => {
                  handleTrackDistroKidClick(card);
                  setPopupAdOpen(false);
                  setPopupAdDismissed(true);
                }}
              />
            ) : null}
          </div>
        </div>
      )}

      {/* Pre-Link Ad Interstitial Modal */}
      <PreLinkAdModal
        target={preLinkTarget}
        settings={settings}
        ads={rotatedAds}
        sponsors={rotatedSponsors}
        promoVideos={promoVideos}
        distroKidCards={effectiveDistroKidCards}
        rotationEpoch={rotationEpoch}
        onClose={() => setPreLinkTarget(null)}
        onOpenVip={() => setVipModalOpen(true)}
        onClickAd={(ad) => handleTrackAdClick(ad, false)}
        onClickSponsor={(sp) => handleTrackSponsorClick(sp, false)}
        onClickPromo={(pr) => handleTrackPromoClick(pr, false)}
        onClickDistroKidCard={(card) => handleTrackDistroKidClick(card, false)}
        onClickCommunityUserAd={(postId) => void incrementCommunityPostUserAdClicks(postId, effectiveSafeMode)}
        onAuthorizedWatch={openGuardedVideo}
        onSecurityViolation={handleProtectionViolation}
      />

      {/* Automatic Pop-Up Message Box to Claim Admin-Sent or Annual Giveaway Gold Coins */}
      {giftModalOpen && pendingGifts.length > 0 && (
        <CoinGiftClaimModal
          gifts={pendingGifts}
          wallet={wallet}
          coinLabel={coinLabel}
          onClaimed={(updatedWallet, claimedTransfer) => {
            setWallet(updatedWallet);
            setPendingGifts((prev) => {
              const remaining = prev.filter((g) => g.id !== claimedTransfer.id);
              if (remaining.length === 0) {
                setGiftModalOpen(false);
              }
              return remaining;
            });
            setTopUpApprovedToast(
              `អបអរសាទរ! អ្នកបានទទួល +${claimedTransfer.amount.toLocaleString()} ${coinLabel} ចូលកាបូប #${updatedWallet.shortCode || walletCode} រួចរាល់!`
            );
          }}
          onClose={() => {
            dismissedGiftBatchKeyRef.current = pendingGifts
              .map((g) => g.id)
              .sort()
              .join(',');
            setGiftModalOpen(false);
          }}
        />
      )}

      {/* Protected Video Player Modal (Anti-Download, Anti-Screen Capture, Dynamic Watermark, Watch-Pass Verification) */}
      <ProtectedVideoPlayerModal
        open={Boolean(protectedPlayerState)}
        target={protectedPlayerState?.target || null}
        watchToken={protectedPlayerState?.token || null}
        protectionConfig={effectiveProtection}
        walletCode={walletCode}
        deviceId={deviceId}
        violationCount={violationCount}
        isLocked={isProtectionLocked}
        showDirectWatchButtons={Boolean(settings.showDirectWatchButtons)}
        onViolation={handleProtectionViolation}
        onClose={() => setProtectedPlayerState(null)}
      />

      {/* Gold Coin Video Unlock Confirmation Modal */}
      <CoinUnlockModal
        target={coinUnlockTarget}
        wallet={wallet}
        settings={settings}
        onClose={() => setCoinUnlockTarget(null)}
        onConfirmUnlock={handleConfirmCoinUnlock}
        onOpenTopUp={() => openWalletModal('topup')}
        onOpenEarnAds={() => openWalletModal('earn_ads')}
        onOpenInvite={() => openWalletModal('invite')}
        onOpenVip={() => setVipModalOpen(true)}
      />

      {/* Gold Coin Wallet, Top-Up KHQR, Earn from Ads, Invite Friends & Usage Report Modal */}
      <CoinWalletModal
        isOpen={walletModalOpen}
        initialTab={walletModalTab}
        onClose={() => setWalletModalOpen(false)}
        settings={settings}
        deviceId={deviceId}
        walletCode={walletCode}
        wallet={wallet}
        movies={movies}
        ads={rotatedAds}
        sponsors={rotatedSponsors}
        promoVideos={promoVideos}
        distroKidCards={effectiveDistroKidCards}
        pendingTopUpRequest={pendingTopUpRequest}
        pendingGiftsCount={pendingGifts.length}
        onOpenGiftClaimModal={() => {
          setWalletModalOpen(false);
          setGiftModalOpen(true);
        }}
        onPendingTopUpRequestIdChange={setPendingTopUpRequestId}
        onWalletUpdated={setWallet}
        onWalletCodeChange={(nextCode, restored) => {
          setWalletCode(nextCode);
          setWallet(restored);
        }}
        onSelectMovieId={scrollToMovie}
        onClickAd={(ad) => handleTrackAdClick(ad, false)}
        onClickSponsor={(sp) => handleTrackSponsorClick(sp, false)}
        onClickPromo={(pr) => handleTrackPromoClick(pr, false)}
        onClickDistroKidCard={(card) => handleTrackDistroKidClick(card, false)}
      />

      {/* Zero-Login VIP & QR Payment Modal */}
      <VipModal
        isOpen={vipModalOpen}
        onClose={() => setVipModalOpen(false)}
        settings={settings}
        deviceId={deviceId}
        vipSession={vipSession}
        pendingRequest={pendingRequest}
        safeMode={effectiveSafeMode}
        onVipSessionChange={setVipSession}
        onPendingRequestIdChange={setPendingRequestId}
      />

      {/* Real-Time User Notification Bell Drawer */}
      <NotificationDrawer
        isOpen={notifOpen}
        onClose={() => setNotifOpen(false)}
        announcements={announcements}
        movies={movies}
        onSelectMovieId={scrollToMovie}
        browserNotifEnabled={browserNotifEnabled}
        browserNotifPermission={browserNotifPermission}
        onToggleBrowserNotif={() => void handleToggleBrowserNotif()}
        onRefreshNow={() => void handleManualRefreshUpdates()}
        refreshing={refreshingUpdates}
      />

      {/* Standard Usage Notes & How-to-Watch Guide Modal */}
      <UsageNotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        settings={settings}
        onOpenVip={() => setVipModalOpen(true)}
        onOpenInvite={() => openWalletModal('invite')}
      />

      {/* Protected Video Downloader Modal */}
      <VideoDownloaderModal
        isOpen={downloaderModalOpen}
        onClose={() => setDownloaderModalOpen(false)}
        settings={settings}
        isVip={isVip}
        isAdmin={Boolean(adminUser)}
        deviceId={deviceId}
        onOpenVip={() => setVipModalOpen(true)}
      />
    </div>
  );
};
