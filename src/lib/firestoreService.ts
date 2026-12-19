import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clearAllCachedCollections,
  computeQuotaSummary,
  estimateJsonByteSize,
  getQuotaUsage,
  getTodayDateKey,
  readCachedCollection,
  trackFirestoreOps,
  writeCachedCollection,
} from './quotaGuard';
import {
  DEFAULT_AD_ROTATION_CONFIG,
  DEFAULT_ANNUAL_COIN_GIVEAWAY,
  DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT,
  DEFAULT_ANTI_FRAUD_CONFIG,
  DEFAULT_CHANNEL_SETTINGS,
  DEFAULT_CONTENT_PROTECTION,
  DEFAULT_HUMAN_VERIFY_GUIDE,
  STARTER_ADS,
  STARTER_ANNOUNCEMENTS,
  STARTER_DISTROKID_CARDS,
  STARTER_MOVIES,
  STARTER_PROMO_VIDEOS,
  STARTER_SPONSORS,
} from './seedData';
import { generateDocumentId, generateVipRecoveryCode } from './deviceVip';
import {
  evaluateReferralFraud,
  sanitizeGuardKey,
  type ClientFraudProfile,
} from './antiFraudEngine';
import { checkAdult18PlusContent, isValidExternalHttpUrl } from './adultContentFilter';
import {
  generateRandomGiveawayDistribution,
  normalizeAnnualGiveaway,
  normalizeAnnualSubDiscount,
} from './annualEventsEngine';
import {
  rollAdRewardForUser,
  roundCoins,
  sanitizeAdRewardRandomConfig,
  type AdRewardRollResult,
} from './adRewardEngine';
import {
  normalizeVideoDownloaderConfig,
  sanitizeDownloaderTargetUrl,
} from './videoDownloaderConfig';
import type {
  AdItem,
  AnnouncementItem,
  AnnualCoinGiveawayConfig,
  AnnualGiveawayRound,
  AnnualGiveawayWinnerEntry,
  BackupSnapshot,
  ChannelSettings,
  CoinTopUpPackage,
  CoinTopUpRequestItem,
  CoinTransaction,
  CoinTransferItem,
  CoinTransferSource,
  CommunityPost,
  CommunityPostStatus,
  DistroKidPromoCard,
  FraudAlertItem,
  FraudAlertStatus,
  FraudGuardRecord,
  Movie,
  PromoVideoItem,
  ReferralRecord,
  SecurityAlertEventType,
  SponsorItem,
  UserWallet,
  VideoDownloaderDailyUsage,
  VideoDownloaderPrivateTarget,
  VideoProvider,
  VipPassItem,
  VipPlanType,
  VipRequestItem,
} from '../types/models';

export function timestampToMs(ts: Timestamp | number | string | undefined | null): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return 0;
}

export function formatRelativeDate(ts: Timestamp | number | string | undefined): string {
  const ms = timestampToMs(ts);
  if (!ms) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ==================== SETTINGS ====================
export async function fetchChannelSettings(cacheTtlMinutes = 20, forceFresh = false): Promise<ChannelSettings> {
  if (!forceFresh) {
    const cached = readCachedCollection<ChannelSettings>('settings_channel', cacheTtlMinutes);
    if (cached) return cached;
  }
  const path = 'settings/channel';
  try {
    const snap = await getDoc(doc(db, 'settings', 'channel'));
    trackFirestoreOps({ reads: 1 });
    if (snap.exists()) {
      const merged = { ...DEFAULT_CHANNEL_SETTINGS, ...(snap.data() as ChannelSettings) };
      writeCachedCollection('settings_channel', merged);
      return merged;
    }
    return DEFAULT_CHANNEL_SETTINGS;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeChannelSettings(
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (settings: ChannelSettings) => void,
  onError?: (err: Error) => void
): () => void {
  if (safeMode) {
    void fetchChannelSettings(cacheTtlMinutes, false)
      .then(onData)
      .catch((err) => onError?.(err instanceof Error ? err : new Error(String(err))));
    return () => {};
  }
  const path = 'settings/channel';
  return onSnapshot(
    doc(db, 'settings', 'channel'),
    (snap) => {
      trackFirestoreOps({ reads: 1 });
      if (snap.exists()) {
        const merged = { ...DEFAULT_CHANNEL_SETTINGS, ...(snap.data() as ChannelSettings) };
        writeCachedCollection('settings_channel', merged);
        onData(merged);
      } else {
        onData(DEFAULT_CHANNEL_SETTINGS);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveChannelSettings(settings: ChannelSettings): Promise<void> {
  const path = 'settings/channel';
  try {
    const payload = {
      channelName: settings.channelName.trim().slice(0, 120),
      channelHandle: settings.channelHandle.trim().slice(0, 80),
      channelDescription: (settings.channelDescription || '').trim().slice(0, 500),
      channelLogo: (settings.channelLogo || '').slice(0, 450000),
      subscriberCountLabel: (settings.subscriberCountLabel || '').trim().slice(0, 40),
      supportLink: (settings.supportLink || '').trim().slice(0, 500),
      supportQrUrl: (settings.supportQrUrl || '').slice(0, 450000),
      preLinkCountdownSeconds: Math.max(0, Math.min(600, Math.floor(Number(settings.preLinkCountdownSeconds) || 0))),
      autoRedirectAfterCountdown: Boolean(settings.autoRedirectAfterCountdown),
      preLinkStep2Enabled: settings.preLinkStep2Enabled !== false,
      preLinkTimerSplitMode: settings.preLinkTimerSplitMode === 'custom' ? 'custom' : 'auto_50_50',
      preLinkStep2Seconds: Math.max(0, Math.min(600, Math.floor(Number(settings.preLinkStep2Seconds ?? 10) || 0))),
      preLinkRequireScroll: settings.preLinkRequireScroll !== false,
      preLinkStep2FallbackUrl: (settings.preLinkStep2FallbackUrl || '').trim().slice(0, 1000),
      preLinkHumanVerifyMode: (['auto_detect', 'always_require', 'off'] as const).includes(
        settings.preLinkHumanVerifyMode || 'auto_detect'
      )
        ? settings.preLinkHumanVerifyMode || 'auto_detect'
        : 'auto_detect',
      preLinkHumanVerifyWaitSeconds: Math.max(
        3,
        Math.min(120, Math.floor(Number(settings.preLinkHumanVerifyWaitSeconds ?? 10) || 10))
      ),
      humanVerifyGuide: {
        enabled: settings.humanVerifyGuide?.enabled !== false,
        preset: (
          [
            'character_guide',
            'character_robot',
            'character_detective',
            'symbol_pointer',
            'symbol_shield',
            'symbol_target',
            'custom_symbol',
            'custom_image',
          ] as const
        ).includes(settings.humanVerifyGuide?.preset || 'character_guide')
          ? settings.humanVerifyGuide?.preset || 'character_guide'
          : 'character_guide',
        customSymbol: (
          settings.humanVerifyGuide?.customSymbol ?? DEFAULT_HUMAN_VERIFY_GUIDE.customSymbol ?? '👉'
        )
          .trim()
          .slice(0, 24),
        customImageUrl: (settings.humanVerifyGuide?.customImageUrl || '').trim().slice(0, 450000),
        khmerHeadline: (
          settings.humanVerifyGuide?.khmerHeadline ?? DEFAULT_HUMAN_VERIFY_GUIDE.khmerHeadline
        )
          .trim()
          .slice(0, 160),
        khmerCondition: (
          settings.humanVerifyGuide?.khmerCondition ?? DEFAULT_HUMAN_VERIFY_GUIDE.khmerCondition
        )
          .trim()
          .slice(0, 300),
        englishHeadline: (
          settings.humanVerifyGuide?.englishHeadline ?? DEFAULT_HUMAN_VERIFY_GUIDE.englishHeadline
        )
          .trim()
          .slice(0, 160),
        englishCondition: (
          settings.humanVerifyGuide?.englishCondition ?? DEFAULT_HUMAN_VERIFY_GUIDE.englishCondition
        )
          .trim()
          .slice(0, 300),
      },
      publicChannelUrl: (settings.publicChannelUrl || '').trim().slice(0, 500),
      showDirectWatchButtons: Boolean(settings.showDirectWatchButtons),
      dailyVipPrice: Math.max(0, Number(settings.dailyVipPrice) || 0),
      dailyVipCurrency: (settings.dailyVipCurrency || 'USD').trim().slice(0, 12),
      dailyVipDurationHours: Math.max(1, Math.min(720, Number(settings.dailyVipDurationHours) || 24)),
      monthlyVipPrice: Math.max(0, Number(settings.monthlyVipPrice) || 0),
      monthlyVipCurrency: (settings.monthlyVipCurrency || 'USD').trim().slice(0, 12),
      monthlyVipDurationDays: Math.max(1, Math.min(3650, Number(settings.monthlyVipDurationDays) || 30)),
      paymentQrUrl: (settings.paymentQrUrl || '').slice(0, 450000),
      paymentAccountName: (settings.paymentAccountName || '').trim().slice(0, 120),
      paymentInstructions: (settings.paymentInstructions || '').trim().slice(0, 600),
      safeModeEnabled: Boolean(settings.safeModeEnabled),
      safeModeAutoThreshold: Math.max(50, Math.min(99, Number(settings.safeModeAutoThreshold) || 85)),
      cacheTtlMinutes: Math.max(1, Math.min(1440, Number(settings.cacheTtlMinutes) || 20)),
      backupFrequency: settings.backupFrequency || 'daily',
      referralEnabled: settings.referralEnabled !== false,
      referralRewardCoins: Math.max(0, Math.min(100000, Math.floor(Number(settings.referralRewardCoins ?? 10) || 0))),
      referralWelcomeCoins: Math.max(0, Math.min(100000, Math.floor(Number(settings.referralWelcomeCoins ?? 0) || 0))),
      coinLabel: (settings.coinLabel || 'កាក់មាស').trim().slice(0, 40) || 'កាក់មាស',
      coinTopUpEnabled: settings.coinTopUpEnabled !== false,
      coinTopUpCurrency: (settings.coinTopUpCurrency || 'USD').trim().slice(0, 12) || 'USD',
      ...(Array.isArray(settings.coinTopUpPackages)
        ? {
            coinTopUpPackages: settings.coinTopUpPackages.slice(0, 12).map((p: CoinTopUpPackage, idx: number) => ({
              id: (p.id || `pack_${idx + 1}`).trim().slice(0, 64),
              label: (p.label || `Pack ${idx + 1}`).trim().slice(0, 80),
              coins: Math.max(1, Math.min(10000000, Math.floor(Number(p.coins) || 1))),
              bonusCoins: Math.max(0, Math.min(10000000, Math.floor(Number(p.bonusCoins) || 0))),
              price: Math.max(0, Math.min(10000000, Number(p.price) || 0)),
              isRecommended: Boolean(p.isRecommended),
            })),
          }
        : {}),
      coinTopUpCustomRatePerUnit: Math.max(
        0,
        Math.min(100000, Math.floor(Number(settings.coinTopUpCustomRatePerUnit ?? 50) || 0))
      ),
      coinTopUpMinCustomCoins: Math.max(
        1,
        Math.min(100000, Math.floor(Number(settings.coinTopUpMinCustomCoins ?? 25) || 1))
      ),
      adRewardEnabled: settings.adRewardEnabled !== false,
      adRewardCoinsPerClick: roundCoins(
        Math.max(0.001, Math.min(10000, Number(settings.adRewardCoinsPerClick ?? 2) || 0.001))
      ),
      adRewardDailyLimit: Math.max(
        1,
        Math.min(500, Math.floor(Number(settings.adRewardDailyLimit ?? 10) || 1))
      ),
      adRewardCooldownSeconds: Math.max(
        0,
        Math.min(3600, Math.floor(Number(settings.adRewardCooldownSeconds ?? 15) || 0))
      ),
      adRewardMinViewSeconds: Math.max(
        0,
        Math.min(120, Math.floor(Number(settings.adRewardMinViewSeconds ?? 5) || 0))
      ),
      ...(settings.adRewardRandomConfig
        ? {
            adRewardRandomConfig: sanitizeAdRewardRandomConfig(
              settings.adRewardRandomConfig,
              Number(settings.adRewardCoinsPerClick ?? 2) || 2
            ),
          }
        : {}),
      ...(settings.coinDiscountEvent
        ? {
            coinDiscountEvent: {
              enabled: Boolean(settings.coinDiscountEvent.enabled),
              title: (settings.coinDiscountEvent.title || 'Event បញ្ចុះតម្លៃកាក់មាស')
                .trim()
                .slice(0, 120),
              startDateIso: (settings.coinDiscountEvent.startDateIso || '').trim().slice(0, 40),
              durationHours: Math.max(
                1,
                Math.min(744, Math.floor(Number(settings.coinDiscountEvent.durationHours) || 72))
              ),
              recurrence: (
                ['monthly_auto', 'weekly_auto', 'interval_auto', 'once'] as const
              ).includes(settings.coinDiscountEvent.recurrence)
                ? settings.coinDiscountEvent.recurrence
                : 'monthly_auto',
              cooldownHours: Math.max(
                0,
                Math.min(8760, Math.floor(Number(settings.coinDiscountEvent.cooldownHours) || 0))
              ),
              targetMode:
                settings.coinDiscountEvent.targetMode === 'selected_movies'
                  ? 'selected_movies'
                  : 'all_coin_movies',
              selectedMovieIds: Array.isArray(settings.coinDiscountEvent.selectedMovieIds)
                ? settings.coinDiscountEvent.selectedMovieIds
                    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                    .slice(0, 100)
                : [],
              autoRandomEnabled: Boolean(settings.coinDiscountEvent.autoRandomEnabled),
              randomPickCount: Math.max(
                1,
                Math.min(50, Math.floor(Number(settings.coinDiscountEvent.randomPickCount) || 3))
              ),
              randomSeed: Math.max(
                1,
                Math.min(999999999, Math.floor(Number(settings.coinDiscountEvent.randomSeed) || 202612))
              ),
              discountMode: (
                ['recommended_auto', 'custom_percent', 'custom_fixed'] as const
              ).includes(settings.coinDiscountEvent.discountMode)
                ? settings.coinDiscountEvent.discountMode
                : 'recommended_auto',
              discountPercent: Math.max(
                1,
                Math.min(90, Math.floor(Number(settings.coinDiscountEvent.discountPercent) || 30))
              ),
              discountFixedCoins: Math.max(
                1,
                Math.min(100000, Math.floor(Number(settings.coinDiscountEvent.discountFixedCoins) || 5))
              ),
              recommendedMinPercent: Math.max(
                5,
                Math.min(80, Math.floor(Number(settings.coinDiscountEvent.recommendedMinPercent) || 20))
              ),
              recommendedMaxPercent: Math.max(
                5,
                Math.min(90, Math.floor(Number(settings.coinDiscountEvent.recommendedMaxPercent) || 50))
              ),
            },
          }
        : {}),
      antiFraudConfig: {
        enabled: settings.antiFraudConfig?.enabled !== false,
        blockSameFingerprint: settings.antiFraudConfig?.blockSameFingerprint !== false,
        blockSameIp: settings.antiFraudConfig?.blockSameIp !== false,
        blockVpnProxy: settings.antiFraudConfig?.blockVpnProxy !== false,
        blockVpsDatacenter: settings.antiFraudConfig?.blockVpsDatacenter !== false,
        blockBotHeadless: settings.antiFraudConfig?.blockBotHeadless !== false,
        autoWarnOnFraud: settings.antiFraudConfig?.autoWarnOnFraud !== false,
        maxWarningsBeforeBlock: Math.max(
          1,
          Math.min(20, Math.floor(Number(settings.antiFraudConfig?.maxWarningsBeforeBlock ?? 2) || 2))
        ),
        defaultWarningMessage: (
          settings.antiFraudConfig?.defaultWarningMessage || DEFAULT_ANTI_FRAUD_CONFIG.defaultWarningMessage
        )
          .trim()
          .slice(0, 500),
      },
      contentProtection: {
        enabled: settings.contentProtection?.enabled !== false,
        blockDownloadTools: settings.contentProtection?.blockDownloadTools !== false,
        blockScreenCapture: settings.contentProtection?.blockScreenCapture !== false,
        blockAdBypass: settings.contentProtection?.blockAdBypass !== false,
        useProtectedPlayer: settings.contentProtection?.useProtectedPlayer !== false,
        dynamicWatermarkEnabled: settings.contentProtection?.dynamicWatermarkEnabled !== false,
        notifyAdminOnViolation: settings.contentProtection?.notifyAdminOnViolation !== false,
        notifyUserWarning: settings.contentProtection?.notifyUserWarning !== false,
        autoLockAfterViolations: Math.max(
          1,
          Math.min(20, Math.floor(Number(settings.contentProtection?.autoLockAfterViolations ?? 3) || 3))
        ),
        warningMessage: (
          settings.contentProtection?.warningMessage || DEFAULT_CONTENT_PROTECTION.warningMessage
        )
          .trim()
          .slice(0, 500),
      },
      adRotationConfig: {
        enabled: settings.adRotationConfig?.enabled !== false,
        intervalMinutes: Math.max(
          1,
          Math.min(1440, Math.floor(Number(settings.adRotationConfig?.intervalMinutes ?? 5) || 5))
        ),
        mode:
          settings.adRotationConfig?.mode === 'sequential'
            ? 'sequential'
            : DEFAULT_AD_ROTATION_CONFIG.mode,
        applyToAds: settings.adRotationConfig?.applyToAds !== false,
        applyToSponsors: settings.adRotationConfig?.applyToSponsors !== false,
        applyToDistroKid: settings.adRotationConfig?.applyToDistroKid !== false,
        rotateImages: settings.adRotationConfig?.rotateImages !== false,
        rotateLinks: settings.adRotationConfig?.rotateLinks !== false,
      },
      communityEnabled: settings.communityEnabled !== false,
      communityDailyLimit: Math.max(1, Math.min(10, Math.floor(Number(settings.communityDailyLimit ?? 2) || 2))),
      communityReviewMinutes: Math.max(
        1,
        Math.min(1440, Math.floor(Number(settings.communityReviewMinutes ?? 60) || 60))
      ),
      annualSubscriptionDiscount: normalizeAnnualSubDiscount(
        settings.annualSubscriptionDiscount || DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT
      ),
      annualCoinGiveaway: normalizeAnnualGiveaway(
        settings.annualCoinGiveaway || DEFAULT_ANNUAL_COIN_GIVEAWAY
      ),
      ...(settings.videoDownloaderConfig
        ? {
            videoDownloaderConfig: normalizeVideoDownloaderConfig(
              settings.videoDownloaderConfig
            ),
          }
        : {}),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'settings', 'channel'), payload);
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchVideoDownloaderTarget(): Promise<VideoDownloaderPrivateTarget | null> {
  const path = 'private_tools/video_downloader';
  try {
    const snap = await getDoc(doc(db, 'private_tools', 'video_downloader'));
    trackFirestoreOps({ reads: 1 });
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<VideoDownloaderPrivateTarget>;
    const targetUrl = sanitizeDownloaderTargetUrl(data.targetUrl || '');
    const backupUrl = sanitizeDownloaderTargetUrl(data.backupUrl || '');
    if (!targetUrl && !backupUrl) return null;
    return {
      targetUrl,
      backupUrl,
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export async function saveVideoDownloaderTargetAdmin(params: {
  targetUrl: string;
  backupUrl?: string;
}): Promise<void> {
  const cleanTarget = sanitizeDownloaderTargetUrl(params.targetUrl);
  const cleanBackup = sanitizeDownloaderTargetUrl(params.backupUrl || '');
  if (!cleanTarget) {
    throw new Error('សូមបញ្ចូលតំណ HTTPS ត្រឹមត្រូវ (ឧ. https://...)។');
  }
  const path = 'private_tools/video_downloader';
  try {
    await setDoc(doc(db, 'private_tools', 'video_downloader'), {
      targetUrl: cleanTarget,
      backupUrl: cleanBackup,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function quickToggleVideoDownloaderLock(
  settings: ChannelSettings,
  unlockForUsers: boolean
): Promise<void> {
  const current = normalizeVideoDownloaderConfig(settings.videoDownloaderConfig);
  const next = normalizeVideoDownloaderConfig({
    ...current,
    enabled: unlockForUsers ? true : current.enabled,
    isHidden: unlockForUsers ? false : true,
    accessMode: unlockForUsers
      ? current.accessMode === 'admin_only'
        ? 'public'
        : current.accessMode
      : 'admin_only',
  });
  await saveChannelSettings({
    ...settings,
    videoDownloaderConfig: next,
  });
}

function getSafeVisitorDeviceId(raw: string): string {
  const cleaned = (raw || 'guest').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || 'guest';
}

export function subscribeDownloaderDailyUsage(
  dateKey: string,
  onData: (usage: VideoDownloaderDailyUsage) => void,
  onError?: (err: Error) => void
): () => void {
  const ref = doc(db, 'downloader_daily_usage', dateKey);
  return onSnapshot(
    ref,
    (snap) => {
      trackFirestoreOps({ reads: 1 });
      if (!snap.exists()) {
        onData({ dateKey, usedCount: 0 });
        return;
      }
      const d = snap.data() as Partial<VideoDownloaderDailyUsage>;
      onData({
        dateKey,
        usedCount: typeof d.usedCount === 'number' && d.usedCount >= 0 ? Math.floor(d.usedCount) : 0,
        updatedAt: d.updatedAt,
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function resetDownloaderDailyUsageAdmin(dateKey: string): Promise<void> {
  const path = `downloader_daily_usage/${dateKey}`;
  try {
    await setDoc(doc(db, 'downloader_daily_usage', dateKey), {
      dateKey,
      usedCount: 0,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface DownloaderAdmissionResult {
  allowed: boolean;
  usedCount: number;
  limit: number;
  alreadyAdmittedToday: boolean;
}

export async function admitDownloaderDailyVisitor(params: {
  deviceId: string;
  dailyMaxUsers: number;
  limitEnabled: boolean;
}): Promise<DownloaderAdmissionResult> {
  const dateKey = getTodayDateKey();
  const safeDeviceId = getSafeVisitorDeviceId(params.deviceId);
  const limit = Math.max(1, Math.min(100000, Math.round(params.dailyMaxUsers || 100)));
  const localSlotKey = `ntb_vd_slot_${dateKey}_${safeDeviceId}`;
  const usageRef = doc(db, 'downloader_daily_usage', dateKey);
  const visitId = `${dateKey}_${safeDeviceId}`;
  const visitRef = doc(db, 'downloader_daily_visitors', visitId);

  // Fast path if already admitted earlier today (zero extra writes!)
  if (typeof window !== 'undefined' && window.localStorage.getItem(localSlotKey) === '1') {
    try {
      const snap = await getDoc(usageRef);
      trackFirestoreOps({ reads: 1 });
      const used = snap.exists() ? Math.floor(Number(snap.data()?.usedCount || 0)) : 1;
      return { allowed: true, usedCount: used, limit, alreadyAdmittedToday: true };
    } catch {
      return { allowed: true, usedCount: 1, limit, alreadyAdmittedToday: true };
    }
  }

  try {
    const result = await runTransaction(db, async (tx) => {
      const [visitSnap, usageSnap] = await Promise.all([tx.get(visitRef), tx.get(usageRef)]);
      const currentUsed = usageSnap.exists()
        ? Math.max(0, Math.floor(Number(usageSnap.data()?.usedCount || 0)))
        : 0;

      if (visitSnap.exists()) {
        return {
          allowed: true,
          usedCount: currentUsed,
          limit,
          alreadyAdmittedToday: true,
        };
      }

      if (params.limitEnabled && currentUsed >= limit) {
        return {
          allowed: false,
          usedCount: currentUsed,
          limit,
          alreadyAdmittedToday: false,
        };
      }

      tx.set(visitRef, {
        dateKey,
        deviceId: safeDeviceId,
        createdAt: serverTimestamp(),
      });
      tx.set(usageRef, {
        dateKey,
        usedCount: currentUsed + 1,
        updatedAt: serverTimestamp(),
      });

      return {
        allowed: true,
        usedCount: currentUsed + 1,
        limit,
        alreadyAdmittedToday: false,
      };
    });

    trackFirestoreOps({ reads: 2, writes: result.alreadyAdmittedToday ? 0 : result.allowed ? 2 : 0 });
    if (result.allowed && typeof window !== 'undefined') {
      window.localStorage.setItem(localSlotKey, '1');
    }
    return result;
  } catch (error) {
    // Do not completely break Downloader for users if transient network error occurs when limit is OFF
    if (!params.limitEnabled) {
      return { allowed: true, usedCount: 0, limit, alreadyAdmittedToday: false };
    }
    handleFirestoreError(error, OperationType.WRITE, `downloader_daily_usage/${dateKey}`);
    return { allowed: false, usedCount: limit, limit, alreadyAdmittedToday: false };
  }
}

// ==================== GENERIC PUBLIC COLLECTION SUBSCRIBER (SAFE-MODE AWARE) ====================
function subscribePublicCollection<T extends { id: string }>(
  collectionName: string,
  cacheKey: string,
  safeMode: boolean,
  cacheTtlMinutes: number,
  maxDocs: number,
  onData: (items: T[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, collectionName), orderBy('createdAt', 'desc'), limit(maxDocs));

  if (safeMode) {
    const cached = readCachedCollection<T[]>(cacheKey, cacheTtlMinutes);
    if (cached) {
      onData(cached);
      return () => {};
    }
    void getDocs(q)
      .then((snap) => {
        trackFirestoreOps({ reads: Math.max(1, snap.size) });
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
        writeCachedCollection(cacheKey, list);
        onData(list);
      })
      .catch((error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, collectionName);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      });
    return () => {};
  }

  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
      writeCachedCollection(cacheKey, list);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionName);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export const subscribeMovies = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: Movie[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<Movie>('movies', 'movies', safeMode, cacheTtlMinutes, 120, onData, onError);

export const subscribeAds = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: AdItem[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<AdItem>('ads', 'ads', safeMode, cacheTtlMinutes, 100, onData, onError);

export const subscribeSponsors = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: SponsorItem[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<SponsorItem>('sponsors', 'sponsors', safeMode, cacheTtlMinutes, 100, onData, onError);

export const subscribePromoVideos = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: PromoVideoItem[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<PromoVideoItem>('promo_videos', 'promo_videos', safeMode, cacheTtlMinutes, 80, onData, onError);

export const subscribeDistroKidCards = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: DistroKidPromoCard[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<DistroKidPromoCard>('distrokid_cards', 'distrokid_cards', safeMode, cacheTtlMinutes, 80, onData, onError);

export const subscribeAnnouncements = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: AnnouncementItem[]) => void,
  onError?: (err: Error) => void
) => subscribePublicCollection<AnnouncementItem>('announcements', 'announcements', safeMode, cacheTtlMinutes, 50, onData, onError);

// Lightweight fresh pull used when returning to tab or arriving via any old/new/chained Invite Link
export async function fetchFreshMoviesAndAnnouncements(): Promise<{
  movies: Movie[];
  announcements: AnnouncementItem[];
}> {
  const [movSnap, annSnap] = await Promise.all([
    getDocs(query(collection(db, 'movies'), orderBy('createdAt', 'desc'), limit(120))),
    getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(50))),
  ]);
  trackFirestoreOps({ reads: Math.max(1, movSnap.size) + Math.max(1, annSnap.size) });
  const movies = movSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Movie);
  const announcements = annSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as AnnouncementItem);
  writeCachedCollection('movies', movies);
  writeCachedCollection('announcements', announcements);
  return { movies, announcements };
}

// ==================== MOVIES CRUD ====================
export async function upsertMovie(movie: Omit<Movie, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<string> {
  const id = movie.id || generateDocumentId('mov');
  const path = `movies/${id}`;
  try {
    const cleanPayload = {
      title: movie.title.trim().slice(0, 200),
      khmerTitle: (movie.khmerTitle || '').trim().slice(0, 200),
      description: (movie.description || '').trim().slice(0, 2000),
      thumbnail: (movie.thumbnail || '').slice(0, 450000),
      type: movie.type,
      category: movie.category.trim().slice(0, 60),
      tags: (movie.tags || []).map((t) => t.trim()).filter(Boolean).slice(0, 15),
      year: Math.max(1900, Math.min(2100, Number(movie.year) || new Date().getFullYear())),
      quality: (movie.quality || '1080p HD').trim().slice(0, 30),
      isVipOnly: Boolean(movie.isVipOnly),
      coinPrice: Math.max(0, Math.min(1000000, Math.floor(Number(movie.coinPrice) || 0))),
      isPinned: Boolean(movie.isPinned),
      primaryUrl: (movie.primaryUrl || '').trim().slice(0, 1000),
      backupUrl: (movie.backupUrl || '').trim().slice(0, 1000),
      provider: movie.provider || 'google_drive',
      episodes: (movie.episodes || []).slice(0, 500).map((ep) => ({
        ...ep,
        coinPrice: Math.max(0, Math.min(1000000, Math.floor(Number(ep.coinPrice) || 0))),
      })),
      views: Math.max(0, Number(movie.views) || 0),
      updatedAt: serverTimestamp(),
    };

    if (isNew) {
      await setDoc(doc(db, 'movies', id), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'movies', id), cleanPayload);
    }
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteMovie(id: string): Promise<void> {
  const path = `movies/${id}`;
  try {
    await deleteDoc(doc(db, 'movies', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementMovieViews(id: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'movies', id), { views: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // Non-blocking counter failure should never interrupt playback
  }
}

// ==================== ADS, SPONSORS & PROMO VIDEOS CRUD ====================
export async function upsertAd(ad: Omit<AdItem, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<string> {
  const id = ad.id || generateDocumentId('ad');
  const path = `ads/${id}`;
  try {
    const cleanImagePool: string[] = [];
    let imagePoolBytes = 0;
    if (Array.isArray(ad.imagePool)) {
      for (const rawImg of ad.imagePool) {
        if (cleanImagePool.length >= 200) break;
        const trimmed = typeof rawImg === 'string' ? rawImg.trim().slice(0, 450000) : '';
        if (!trimmed) continue;
        if (imagePoolBytes + trimmed.length > 520000) break;
        if (!cleanImagePool.includes(trimmed)) {
          cleanImagePool.push(trimmed);
          imagePoolBytes += trimmed.length;
        }
      }
    }
    const cleanLinkPool: string[] = [];
    if (Array.isArray(ad.linkPool)) {
      for (const rawLink of ad.linkPool) {
        if (cleanLinkPool.length >= 500) break;
        const trimmed = typeof rawLink === 'string' ? rawLink.trim().slice(0, 1000) : '';
        if (!trimmed) continue;
        if (!cleanLinkPool.includes(trimmed)) {
          cleanLinkPool.push(trimmed);
        }
      }
    }

    const payload = {
      title: ad.title.trim().slice(0, 160),
      imageUrl: (ad.imageUrl || '').slice(0, 450000),
      imagePool: cleanImagePool,
      targetUrl: ad.targetUrl.trim().slice(0, 1000),
      linkPool: cleanLinkPool,
      ctaText: (ad.ctaText || 'Visit Link').trim().slice(0, 60),
      sizePreset: ad.sizePreset,
      customWidth: Math.max(0, Math.min(3000, Number(ad.customWidth) || 0)),
      customHeight: Math.max(0, Math.min(3000, Number(ad.customHeight) || 0)),
      placement: ad.placement,
      inFeedInterval: Math.max(1, Math.min(50, Number(ad.inFeedInterval) || 3)),
      cssAnimation: ad.cssAnimation || 'none',
      isActive: Boolean(ad.isActive),
      startDate: (ad.startDate || '').slice(0, 40),
      endDate: (ad.endDate || '').slice(0, 40),
      requiresHumanVerify: Boolean(ad.requiresHumanVerify),
      clicks: Math.max(0, Number(ad.clicks) || 0),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'ads', id), { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'ads', id), payload);
    }
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteAd(id: string): Promise<void> {
  const path = `ads/${id}`;
  try {
    await deleteDoc(doc(db, 'ads', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementAdClicks(id: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'ads', id), { clicks: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

export async function upsertSponsor(sponsor: Omit<SponsorItem, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<string> {
  const id = sponsor.id || generateDocumentId('spn');
  const path = `sponsors/${id}`;
  try {
    const cleanImagePool: string[] = [];
    let imagePoolBytes = 0;
    if (Array.isArray(sponsor.imagePool)) {
      for (const rawImg of sponsor.imagePool) {
        if (cleanImagePool.length >= 200) break;
        const trimmed = typeof rawImg === 'string' ? rawImg.trim().slice(0, 450000) : '';
        if (!trimmed) continue;
        if (imagePoolBytes + trimmed.length > 520000) break;
        if (!cleanImagePool.includes(trimmed)) {
          cleanImagePool.push(trimmed);
          imagePoolBytes += trimmed.length;
        }
      }
    }
    const cleanLinkPool: string[] = [];
    if (Array.isArray(sponsor.linkPool)) {
      for (const rawLink of sponsor.linkPool) {
        if (cleanLinkPool.length >= 500) break;
        const trimmed = typeof rawLink === 'string' ? rawLink.trim().slice(0, 1000) : '';
        if (!trimmed) continue;
        if (!cleanLinkPool.includes(trimmed)) {
          cleanLinkPool.push(trimmed);
        }
      }
    }

    const payload = {
      name: sponsor.name.trim().slice(0, 160),
      tagline: (sponsor.tagline || '').trim().slice(0, 240),
      tier: sponsor.tier,
      imageUrl: (sponsor.imageUrl || '').slice(0, 450000),
      imagePool: cleanImagePool,
      targetUrl: sponsor.targetUrl.trim().slice(0, 1000),
      linkPool: cleanLinkPool,
      sizePreset: sponsor.sizePreset,
      customWidth: Math.max(0, Math.min(3000, Number(sponsor.customWidth) || 0)),
      customHeight: Math.max(0, Math.min(3000, Number(sponsor.customHeight) || 0)),
      placement: sponsor.placement,
      inFeedInterval: Math.max(1, Math.min(50, Number(sponsor.inFeedInterval) || 3)),
      isActive: Boolean(sponsor.isActive),
      clicks: Math.max(0, Number(sponsor.clicks) || 0),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'sponsors', id), { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'sponsors', id), payload);
    }
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteSponsor(id: string): Promise<void> {
  const path = `sponsors/${id}`;
  try {
    await deleteDoc(doc(db, 'sponsors', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementSponsorClicks(id: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'sponsors', id), { clicks: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

export async function upsertPromoVideo(
  promo: Omit<PromoVideoItem, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<string> {
  const id = promo.id || generateDocumentId('prm');
  const path = `promo_videos/${id}`;
  try {
    const payload = {
      title: promo.title.trim().slice(0, 160),
      description: (promo.description || '').trim().slice(0, 400),
      videoUrl: promo.videoUrl.trim().slice(0, 1000),
      embedUrl: (promo.embedUrl || '').trim().slice(0, 1000),
      thumbnailUrl: (promo.thumbnailUrl || '').slice(0, 450000),
      placement: promo.placement,
      isActive: Boolean(promo.isActive),
      clicks: Math.max(0, Number(promo.clicks) || 0),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'promo_videos', id), { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'promo_videos', id), payload);
    }
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePromoVideo(id: string): Promise<void> {
  const path = `promo_videos/${id}`;
  try {
    await deleteDoc(doc(db, 'promo_videos', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementPromoClicks(id: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'promo_videos', id), { clicks: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

// ==================== DISTROKID PROMO CARDS ====================
export async function upsertDistroKidCard(
  card: Omit<DistroKidPromoCard, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<string> {
  const id = card.id || generateDocumentId('dk');
  const path = `distrokid_cards/${id}`;
  try {
    const payload = {
      title: card.title.trim().slice(0, 160),
      artistName: (card.artistName || '').trim().slice(0, 120),
      badgeText: (card.badgeText || 'NEW RELEASE').trim().slice(0, 40),
      ctaText: (card.ctaText || 'Listen Now').trim().slice(0, 60),
      imageUrl: (card.imageUrl || '').slice(0, 450000),
      aspectRatio: (['9:16', '1:1', '4:5', 'full_width', 'custom'] as const).includes(card.aspectRatio)
        ? card.aspectRatio
        : '9:16',
      customWidth: Math.max(0, Math.min(3000, Math.floor(Number(card.customWidth) || 0))),
      customHeight: Math.max(0, Math.min(3000, Math.floor(Number(card.customHeight) || 0))),
      primaryUrl: card.primaryUrl.trim().slice(0, 1000),
      spotifyUrl: (card.spotifyUrl || '').trim().slice(0, 1000),
      appleMusicUrl: (card.appleMusicUrl || '').trim().slice(0, 1000),
      youtubeUrl: (card.youtubeUrl || '').trim().slice(0, 1000),
      placement: (
        ['feed_showcase', 'top_banner', 'in_feed', 'sticky_bottom', 'popup', 'pre_link', 'all'] as const
      ).includes(card.placement)
        ? card.placement
        : 'all',
      inFeedInterval: Math.max(1, Math.min(50, Math.floor(Number(card.inFeedInterval) || 3))),
      cssAnimation: (['none', 'subtle_pulse', 'float', 'shimmer'] as const).includes(
        card.cssAnimation || 'none'
      )
        ? card.cssAnimation || 'none'
        : 'none',
      startDate: (card.startDate || '').trim().slice(0, 40),
      endDate: (card.endDate || '').trim().slice(0, 40),
      isActive: Boolean(card.isActive),
      clicks: Math.max(0, Number(card.clicks) || 0),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'distrokid_cards', id), { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(doc(db, 'distrokid_cards', id), payload);
    }
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteDistroKidCard(id: string): Promise<void> {
  const path = `distrokid_cards/${id}`;
  try {
    await deleteDoc(doc(db, 'distrokid_cards', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementDistroKidCardClicks(id: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'distrokid_cards', id), { clicks: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

// ==================== ANNOUNCEMENTS (USER NOTIFICATION BELL) ====================
export async function createAnnouncement(
  item: Omit<AnnouncementItem, 'id' | 'createdAt'>
): Promise<string> {
  const id = generateDocumentId('ann');
  const path = `announcements/${id}`;
  try {
    await setDoc(doc(db, 'announcements', id), {
      title: item.title.trim().slice(0, 160),
      message: item.message.trim().slice(0, 600),
      kind: item.kind,
      movieId: (item.movieId || '').slice(0, 128),
      createdAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await deleteDoc(doc(db, 'announcements', id));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== ZERO-LOGIN VIP QR PAYMENT & RECOVERY ====================
export async function submitVipPaymentRequest(params: {
  deviceId: string;
  planType: VipPlanType;
  amount: number;
  currency: string;
  receiptImage: string;
  note?: string;
}): Promise<string> {
  const requestId = generateDocumentId('vipreq');
  const path = `vip_requests/${requestId}`;
  try {
    await setDoc(doc(db, 'vip_requests', requestId), {
      deviceId: params.deviceId,
      planType: params.planType,
      amount: Math.max(0, Number(params.amount) || 0),
      currency: (params.currency || 'USD').slice(0, 12),
      receiptImage: params.receiptImage.slice(0, 450000),
      note: (params.note || '').trim().slice(0, 300),
      status: 'pending',
      vipCode: '',
      expiresAtMs: 0,
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOwnVipRequest(
  requestId: string,
  onUpdate: (req: VipRequestItem | null) => void
): () => void {
  const path = `vip_requests/${requestId}`;
  return onSnapshot(
    doc(db, 'vip_requests', requestId),
    (snap) => {
      trackFirestoreOps({ reads: 1 });
      if (!snap.exists()) {
        onUpdate(null);
      } else {
        onUpdate({ id: snap.id, ...(snap.data() as Omit<VipRequestItem, 'id'>) });
      }
    },
    (error) => {
      console.error(`Error listening to ${path}:`, error);
    }
  );
}

export async function lookupVipPassByCode(rawCode: string): Promise<VipPassItem | null> {
  const normalized = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,40}$/.test(normalized)) {
    return null;
  }
  const path = `vip_passes/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'vip_passes', normalized));
    trackFirestoreOps({ reads: 1 });
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<VipPassItem, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ==================== ADMIN VIP APPROVAL & PASS MANAGEMENT ====================
export function subscribeAllVipRequestsAdmin(
  onData: (items: VipRequestItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'vip_requests'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VipRequestItem, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'vip_requests');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllVipPassesAdmin(
  onData: (items: VipPassItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'vip_passes'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VipPassItem, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'vip_passes');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function approveVipRequest(
  request: VipRequestItem,
  settings: ChannelSettings,
  adminNote = ''
): Promise<{ vipCode: string; expiresAtMs: number }> {
  const vipCode = generateVipRecoveryCode();
  const durationMs =
    request.planType === 'daily'
      ? (settings.dailyVipDurationHours || 24) * 60 * 60 * 1000
      : (settings.monthlyVipDurationDays || 30) * 24 * 60 * 60 * 1000;
  const expiresAtMs = Date.now() + durationMs;

  const batch = writeBatch(db);
  const reqRef = doc(db, 'vip_requests', request.id);
  const passRef = doc(db, 'vip_passes', vipCode);

  batch.update(reqRef, {
    status: 'approved',
    vipCode,
    expiresAtMs,
    adminNote: adminNote.trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  });

  batch.set(passRef, {
    vipCode,
    deviceId: request.deviceId,
    planType: request.planType,
    status: 'active',
    requestId: request.id,
    expiresAtMs,
    note: adminNote.trim().slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    trackFirestoreOps({ writes: 2 });
    return { vipCode, expiresAtMs };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vip_requests/${request.id}`);
  }
}

export async function rejectVipRequest(requestId: string, adminNote: string): Promise<void> {
  const path = `vip_requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'vip_requests', requestId), {
      status: 'rejected',
      adminNote: adminNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createManualVipPass(params: {
  planType: VipPlanType;
  durationHours: number;
  note?: string;
}): Promise<string> {
  const vipCode = generateVipRecoveryCode();
  const path = `vip_passes/${vipCode}`;
  const expiresAtMs = Date.now() + Math.max(1, params.durationHours) * 60 * 60 * 1000;
  try {
    await setDoc(doc(db, 'vip_passes', vipCode), {
      vipCode,
      deviceId: 'manual_admin_mint',
      planType: params.planType,
      status: 'active',
      requestId: '',
      expiresAtMs,
      note: (params.note || 'Created by Admin').trim().slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    return vipCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setVipPassStatus(vipCode: string, status: 'active' | 'revoked'): Promise<void> {
  const path = `vip_passes/${vipCode}`;
  try {
    await updateDoc(doc(db, 'vip_passes', vipCode), {
      status,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVipPass(vipCode: string): Promise<void> {
  const path = `vip_passes/${vipCode}`;
  try {
    await deleteDoc(doc(db, 'vip_passes', vipCode));
    trackFirestoreOps({ deletes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== GOLD COIN WALLET, REFERRALS & VIDEO UNLOCK ====================
const WALLET_CACHE_PREFIX = 'cinestream_wallet_cache_v1_';

function normalizeWalletCode(raw: string | undefined | null): string {
  const cleaned = (raw || '').trim().toUpperCase();
  return /^[A-Z0-9-]{4,40}$/.test(cleaned) ? cleaned : '';
}

function isOfflineFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('client is offline') ||
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('could not reach cloud firestore')
  );
}

export function readCachedWallet(walletCode: string): UserWallet | null {
  const code = normalizeWalletCode(walletCode);
  if (!code || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${WALLET_CACHE_PREFIX}${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserWallet;
    if (!parsed || parsed.walletCode !== code) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedWallet(wallet: UserWallet | null): void {
  if (!wallet || !wallet.walletCode || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${WALLET_CACHE_PREFIX}${wallet.walletCode}`, JSON.stringify(wallet));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function subscribeUserWallet(
  walletCode: string,
  onData: (wallet: UserWallet | null) => void,
  onError?: (err: Error) => void
): () => void {
  const code = normalizeWalletCode(walletCode);
  if (!code) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'wallets', code),
    (snap) => {
      trackFirestoreOps({ reads: 1 });
      if (!snap.exists()) {
        onData(null);
      } else {
        const nextWallet = { id: snap.id, ...(snap.data() as Omit<UserWallet, 'id'>) };
        writeCachedWallet(nextWallet);
        onData(nextWallet);
      }
    },
    (error) => {
      if (isOfflineFirestoreError(error)) {
        const cached = readCachedWallet(code);
        if (cached) onData(cached);
        return;
      }
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

export async function lookupWalletByCode(rawCode: string): Promise<UserWallet | null> {
  const code = normalizeWalletCode(rawCode);
  if (!code) return null;
  const path = `wallets/${code}`;
  try {
    const snap = await getDoc(doc(db, 'wallets', code));
    trackFirestoreOps({ reads: 1 });
    if (!snap.exists()) return null;
    const found = { id: snap.id, ...(snap.data() as Omit<UserWallet, 'id'>) };
    writeCachedWallet(found);
    return found;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserWalletAndClaimReferral(params: {
  walletCode: string;
  deviceId: string;
  referrerCode?: string | null;
  settings: ChannelSettings;
  fraudProfile?: ClientFraudProfile | null;
}): Promise<{
  wallet: UserWallet | null;
  referralAwarded: boolean;
  welcomeCoins: number;
  offline: boolean;
  fraudBlocked?: boolean;
  fraudReasons?: string[];
  fraudWarning?: string;
}> {
  const code = normalizeWalletCode(params.walletCode);
  if (!code) {
    return { wallet: null, referralAwarded: false, welcomeCoins: 0, offline: false };
  }

  const refCode = normalizeWalletCode(params.referrerCode);
  const referralEnabled = params.settings.referralEnabled !== false;
  const rewardCoins = Math.max(0, Math.floor(Number(params.settings.referralRewardCoins ?? 10) || 0));
  const welcomeCoins = Math.max(0, Math.floor(Number(params.settings.referralWelcomeCoins ?? 0) || 0));
  const profile = params.fraudProfile || null;

  try {
    const walletRef = doc(db, 'wallets', code);
    const existingSnap = await getDoc(walletRef);
    trackFirestoreOps({ reads: 1 });

    let canClaimReferral = false;
    let referrerWallet: UserWallet | null = null;
    let fraudBlocked = false;
    let fraudReasons: string[] = [];
    let fraudWarning = '';
    let fpGuardKey = '';
    let ipGuardKey = '';
    let existingFpGuard: FraudGuardRecord | null = null;
    let existingIpGuard: FraudGuardRecord | null = null;

    const isSelfSameCode = Boolean(refCode && refCode === code);

    if (referralEnabled && refCode) {
      if (isSelfSameCode) {
        // Explicit self-invite using own link: never award coins; log alert if anti-fraud enabled
        if (profile && params.settings.antiFraudConfig?.enabled !== false) {
          fraudBlocked = true;
          fraudReasons = ['ព្យាយាមបើកតំណ Invite របស់ខ្លួនឯង (Self-Invite Same Wallet)'];
          fraudWarning =
            params.settings.antiFraudConfig?.defaultWarningMessage ||
            DEFAULT_ANTI_FRAUD_CONFIG.defaultWarningMessage;
        }
      } else {
        fpGuardKey = profile?.fingerprintHash ? sanitizeGuardKey('fp', profile.fingerprintHash) : '';
        const hasRealIp = Boolean(
          profile?.ipAddress && profile.ipAddress !== 'unknown' && profile.ipAddress !== '127.0.0.1'
        );
        ipGuardKey = hasRealIp && profile ? sanitizeGuardKey('ip', profile.ipAddress) : '';

        const [existingRefClaim, referrerSnap, fpSnap, ipSnap] = await Promise.all([
          getDoc(doc(db, 'referrals', params.deviceId)),
          getDoc(doc(db, 'wallets', refCode)),
          fpGuardKey ? getDoc(doc(db, 'fraud_guards', fpGuardKey)) : Promise.resolve(null),
          ipGuardKey ? getDoc(doc(db, 'fraud_guards', ipGuardKey)) : Promise.resolve(null),
        ]);
        trackFirestoreOps({
          reads: 2 + (fpGuardKey ? 1 : 0) + (ipGuardKey ? 1 : 0),
        });

        if (fpSnap && fpSnap.exists()) {
          existingFpGuard = { id: fpSnap.id, ...(fpSnap.data() as Omit<FraudGuardRecord, 'id'>) };
        }
        if (ipSnap && ipSnap.exists()) {
          existingIpGuard = { id: ipSnap.id, ...(ipSnap.data() as Omit<FraudGuardRecord, 'id'>) };
        }

        if (!existingRefClaim.exists() && referrerSnap.exists()) {
          const refData = referrerSnap.data() as Omit<UserWallet, 'id'>;
          referrerWallet = { id: referrerSnap.id, ...refData };

          if (profile) {
            const evalResult = evaluateReferralFraud({
              config: params.settings.antiFraudConfig,
              profile,
              currentDeviceId: params.deviceId,
              currentWalletCode: code,
              referrerWallet,
              existingFpGuard,
              existingIpGuard,
            });

            if (evalResult.isFraud) {
              fraudBlocked = true;
              fraudReasons = evalResult.reasons;
              fraudWarning = evalResult.warningMessage;
              canClaimReferral = false;
            } else if (refData.deviceId !== params.deviceId) {
              canClaimReferral = true;
            }
          } else if (
            refData.deviceId !== params.deviceId &&
            !refData.isReferralBlocked &&
            !refData.isWalletFrozen
          ) {
            canClaimReferral = true;
          }
        }
      }
    }

    const nowMs = Date.now();
    const batch = writeBatch(db);
    let writeOps = 0;
    let appliedWelcome = 0;

    const telemetryFields = profile
      ? {
          lastDeviceType: profile.deviceType.slice(0, 60),
          lastOs: profile.osName.slice(0, 80),
          lastBrowser: profile.browserName.slice(0, 80),
          lastIpAddress: profile.ipAddress.slice(0, 64),
          lastFingerprintHash: profile.fingerprintHash.slice(0, 128),
        }
      : {};

    if (!existingSnap.exists()) {
      const initialBalance = canClaimReferral ? welcomeCoins : 0;
      appliedWelcome = initialBalance;
      const initialTransactions: CoinTransaction[] =
        initialBalance > 0
          ? [
              {
                id: generateDocumentId('tx'),
                type: 'welcome_bonus',
                amount: initialBalance,
                title: `Welcome Bonus from ${refCode}`,
                createdAtMs: nowMs,
              },
            ]
          : [];

      batch.set(walletRef, {
        walletCode: code,
        deviceId: params.deviceId,
        balance: initialBalance,
        totalEarned: initialBalance,
        totalSpent: 0,
        referralCount: 0,
        referredByCode: canClaimReferral ? refCode : '',
        unlockedItems: [],
        recentTransactions: initialTransactions,
        ...telemetryFields,
        warningCount: 0,
        warningMessage: '',
        isReferralBlocked: false,
        isWalletFrozen: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeOps++;
    } else if (profile) {
      const existingData = existingSnap.data() as Omit<UserWallet, 'id'>;
      const needsTelemetrySync =
        existingData.lastIpAddress !== telemetryFields.lastIpAddress ||
        existingData.lastFingerprintHash !== telemetryFields.lastFingerprintHash ||
        existingData.lastBrowser !== telemetryFields.lastBrowser ||
        existingData.lastDeviceType !== telemetryFields.lastDeviceType;
      if (needsTelemetrySync) {
        batch.update(walletRef, {
          ...telemetryFields,
          updatedAt: serverTimestamp(),
        });
        writeOps++;
      }
    }

    // Fraud Detected: Zero Gold Coins + Real-Time Alert to Admin Manager
    if (fraudBlocked && profile && fraudReasons.length > 0) {
      const alertId = generateDocumentId('frd');
      const riskScore = Math.min(
        100,
        (profile.isVpn ? 45 : 0) +
          (profile.isVps ? 50 : 0) +
          (profile.isHeadless ? 60 : 0) +
          (isSelfSameCode || Boolean(existingFpGuard) || referrerWallet?.deviceId === params.deviceId
            ? 55
            : 0) +
          (Boolean(existingIpGuard) ||
          (referrerWallet?.lastIpAddress && referrerWallet.lastIpAddress === profile.ipAddress)
            ? 45
            : 0)
      );

      batch.set(doc(db, 'fraud_alerts', alertId), {
        eventType: 'referral_fraud',
        suspectWalletCode: code,
        suspectDeviceId: params.deviceId,
        referrerWalletCode: refCode || '',
        deviceType: profile.deviceType.slice(0, 60),
        osName: profile.osName.slice(0, 80),
        browserName: profile.browserName.slice(0, 80),
        userAgent: profile.userAgent.slice(0, 380),
        ipAddress: (profile.ipAddress || 'unknown').slice(0, 64),
        country: (profile.country || 'Unknown').slice(0, 80),
        isp: (profile.isp || 'Unknown').slice(0, 160),
        fingerprintHash: (profile.fingerprintHash || 'unknown').slice(0, 128),
        isVpn: Boolean(profile.isVpn),
        isVps: Boolean(profile.isVps),
        isHeadless: Boolean(profile.isHeadless),
        isSameDeviceOrFp: Boolean(
          isSelfSameCode ||
            existingFpGuard ||
            referrerWallet?.deviceId === params.deviceId ||
            (referrerWallet?.lastFingerprintHash &&
              referrerWallet.lastFingerprintHash === profile.fingerprintHash)
        ),
        isSameIp: Boolean(
          existingIpGuard ||
            (referrerWallet?.lastIpAddress &&
              profile.ipAddress !== 'unknown' &&
              referrerWallet.lastIpAddress === profile.ipAddress)
        ),
        riskScore: Math.max(30, riskScore),
        reasons: fraudReasons.slice(0, 10),
        status: 'open',
        warningMessage: fraudWarning.slice(0, 500),
        adminAction: '',
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeOps++;
    }

    if (canClaimReferral && referrerWallet && !fraudBlocked) {
      const referralDocRef = doc(db, 'referrals', params.deviceId);
      batch.set(referralDocRef, {
        referredDeviceId: params.deviceId,
        referredWalletCode: code,
        referrerWalletCode: refCode,
        rewardCoins,
        welcomeCoins,
        createdAt: serverTimestamp(),
      });
      writeOps++;

      const inviterTx: CoinTransaction = {
        id: generateDocumentId('tx'),
        type: 'referral_reward',
        amount: rewardCoins,
        title: `Invited Friend (${code})`,
        createdAtMs: nowMs,
      };
      const nextInviterTransactions = [inviterTx, ...(referrerWallet.recentTransactions || [])].slice(0, 50);

      batch.update(doc(db, 'wallets', refCode), {
        balance: (referrerWallet.balance || 0) + rewardCoins,
        totalEarned: (referrerWallet.totalEarned || 0) + rewardCoins,
        referralCount: (referrerWallet.referralCount || 0) + 1,
        recentTransactions: nextInviterTransactions,
        updatedAt: serverTimestamp(),
      });
      writeOps++;

      // Record hardware fingerprint & IP guards so this device/IP cannot farm repeat referral coins
      if (profile && fpGuardKey && !existingFpGuard) {
        batch.set(doc(db, 'fraud_guards', fpGuardKey), {
          guardType: 'fingerprint',
          firstWalletCode: code,
          firstDeviceId: params.deviceId,
          deviceType: profile.deviceType.slice(0, 60),
          osName: profile.osName.slice(0, 80),
          browserName: profile.browserName.slice(0, 80),
          ipAddress: (profile.ipAddress || 'unknown').slice(0, 64),
          createdAt: serverTimestamp(),
        });
        writeOps++;
      }
      if (profile && ipGuardKey && !existingIpGuard) {
        batch.set(doc(db, 'fraud_guards', ipGuardKey), {
          guardType: 'ip',
          firstWalletCode: code,
          firstDeviceId: params.deviceId,
          deviceType: profile.deviceType.slice(0, 60),
          osName: profile.osName.slice(0, 80),
          browserName: profile.browserName.slice(0, 80),
          ipAddress: (profile.ipAddress || 'unknown').slice(0, 64),
          createdAt: serverTimestamp(),
        });
        writeOps++;
      }
    }

    if (writeOps > 0) {
      await batch.commit();
      trackFirestoreOps({ writes: writeOps });
    }

    const latestSnap = await getDoc(walletRef);
    trackFirestoreOps({ reads: 1 });
    let resolvedWallet = latestSnap.exists()
      ? ({ id: latestSnap.id, ...(latestSnap.data() as Omit<UserWallet, 'id'>) } as UserWallet)
      : null;

    if (resolvedWallet && (!resolvedWallet.shortCode || !/^[0-9]{4}$/.test(resolvedWallet.shortCode))) {
      try {
        const assignedCode = await assignUniqueShortCodeForWallet(
          resolvedWallet.walletCode,
          resolvedWallet.deviceId
        );
        if (assignedCode) {
          resolvedWallet = { ...resolvedWallet, shortCode: assignedCode };
        }
      } catch {
        // Non-blocking: will retry automatically on next visit or action
      }
    }

    if (resolvedWallet) writeCachedWallet(resolvedWallet);
    return {
      wallet: resolvedWallet,
      referralAwarded: canClaimReferral && !fraudBlocked,
      welcomeCoins: appliedWelcome,
      offline: false,
      fraudBlocked,
      fraudReasons,
      fraudWarning,
    };
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return {
        wallet: readCachedWallet(code),
        referralAwarded: false,
        welcomeCoins: 0,
        offline: true,
      };
    }
    throw error;
  }
}

export async function unlockVideoWithCoins(params: {
  wallet: UserWallet;
  unlockKey: string;
  title: string;
  coinPrice: number;
}): Promise<UserWallet> {
  if (params.wallet.isWalletFrozen) {
    throw new Error(
      params.wallet.warningMessage ||
        'កាបូបកាក់មាសរបស់អ្នកត្រូវបានបង្កកដោយ Admin Manager ដោយសារការល្មើសគោលការណ៍។'
    );
  }
  const cost = Math.max(1, Math.floor(params.coinPrice));
  if (params.wallet.unlockedItems.includes(params.unlockKey)) {
    return params.wallet;
  }
  if (params.wallet.balance < cost) {
    throw new Error('Not enough Gold Coins in your wallet.');
  }

  const nextBalance = roundCoins(params.wallet.balance - cost);
  const nextTotalSpent = roundCoins((params.wallet.totalSpent || 0) + cost);
  const nextUnlocked = [...params.wallet.unlockedItems, params.unlockKey].slice(-500);
  const tx: CoinTransaction = {
    id: generateDocumentId('tx'),
    type: 'video_unlock',
    amount: -cost,
    title: params.title.slice(0, 140),
    targetKey: params.unlockKey,
    createdAtMs: Date.now(),
  };
  const nextTransactions = [tx, ...(params.wallet.recentTransactions || [])].slice(0, 50);

  const path = `wallets/${params.wallet.walletCode}`;
  try {
    await updateDoc(doc(db, 'wallets', params.wallet.walletCode), {
      balance: nextBalance,
      totalSpent: nextTotalSpent,
      unlockedItems: nextUnlocked,
      recentTransactions: nextTransactions,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    const updatedWallet: UserWallet = {
      ...params.wallet,
      balance: nextBalance,
      totalSpent: nextTotalSpent,
      unlockedItems: nextUnlocked,
      recentTransactions: nextTransactions,
    };
    writeCachedWallet(updatedWallet);
    return updatedWallet;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function claimAdRewardCoins(params: {
  wallet: UserWallet;
  settings: ChannelSettings;
  adTitle: string;
  adId?: string;
}): Promise<{ wallet: UserWallet; roll: AdRewardRollResult }> {
  if (params.wallet.isWalletFrozen) {
    throw new Error(
      params.wallet.warningMessage ||
        'កាបូបកាក់មាសរបស់អ្នកត្រូវបានបង្កកដោយ Admin Manager មិនអាចទទួលកាក់មាសបានទេ។'
    );
  }
  if (params.settings.adRewardEnabled === false) {
    throw new Error('កម្មវិធីរកកាក់មាសពីការមើល Ads ត្រូវបានបិទបណ្តោះអាសន្ន។');
  }
  const dailyLimit = Math.max(1, Math.min(500, Math.floor(Number(params.settings.adRewardDailyLimit ?? 10) || 1)));
  const todayKey = getTodayDateKey();

  const currentCount = params.wallet.adRewardDateKey === todayKey ? params.wallet.adRewardDailyCount || 0 : 0;
  if (currentCount >= dailyLimit) {
    throw new Error(`អ្នកបានឈានដល់ដែនកំណត់រកកាក់ពី Ads ប្រចាំថ្ងៃ (${dailyLimit}/${dailyLimit} ដង) ហើយ។ សូមសាកល្បងម្តងទៀតថ្ងៃស្អែក!`);
  }

  const roll = rollAdRewardForUser({
    settings: params.settings,
    walletCode: params.wallet.walletCode,
    adId: params.adId || params.adTitle || 'ad_default',
    clickIndex: currentCount,
  });
  const reward = roundCoins(Math.max(0.001, Math.min(10000, roll.amount)));

  const nextDailyCount = currentCount + 1;
  const nextBalance = roundCoins((params.wallet.balance || 0) + reward);
  const nextTotalEarned = roundCoins((params.wallet.totalEarned || 0) + reward);
  const txTitle = roll.isRandom
    ? `មើល Ads (${roll.tierLabelKh}): ${params.adTitle}`.slice(0, 140)
    : `មើល Ads: ${params.adTitle}`.slice(0, 140);
  const tx: CoinTransaction = {
    id: generateDocumentId('tx'),
    type: 'ad_reward',
    amount: reward,
    title: txTitle,
    createdAtMs: Date.now(),
  };
  const nextTransactions = [tx, ...(params.wallet.recentTransactions || [])].slice(0, 50);

  const path = `wallets/${params.wallet.walletCode}`;
  try {
    await updateDoc(doc(db, 'wallets', params.wallet.walletCode), {
      balance: nextBalance,
      totalEarned: nextTotalEarned,
      adRewardDateKey: todayKey,
      adRewardDailyCount: nextDailyCount,
      recentTransactions: nextTransactions,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    const updatedWallet: UserWallet = {
      ...params.wallet,
      balance: nextBalance,
      totalEarned: nextTotalEarned,
      adRewardDateKey: todayKey,
      adRewardDailyCount: nextDailyCount,
      recentTransactions: nextTransactions,
    };
    writeCachedWallet(updatedWallet);
    return { wallet: updatedWallet, roll: { ...roll, amount: reward } };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==================== GOLD COIN TOP-UP REQUESTS (KHQR PAYMENT FLOW) ====================
export async function submitCoinTopUpRequest(params: {
  walletCode: string;
  deviceId: string;
  packageId?: string;
  packageLabel: string;
  coins: number;
  bonusCoins: number;
  amount: number;
  currency: string;
  receiptImage: string;
  note?: string;
}): Promise<string> {
  const id = generateDocumentId('topup');
  const path = `coin_topup_requests/${id}`;
  try {
    await setDoc(doc(db, 'coin_topup_requests', id), {
      walletCode: normalizeWalletCode(params.walletCode),
      deviceId: params.deviceId,
      packageId: (params.packageId || 'custom').trim().slice(0, 64),
      packageLabel: params.packageLabel.trim().slice(0, 120),
      coins: Math.max(1, Math.min(10000000, Math.floor(Number(params.coins) || 1))),
      bonusCoins: Math.max(0, Math.min(10000000, Math.floor(Number(params.bonusCoins) || 0))),
      amount: Math.max(0, Math.min(10000000, Number(params.amount) || 0)),
      currency: (params.currency || 'USD').trim().slice(0, 12),
      receiptImage: params.receiptImage.slice(0, 450000),
      note: (params.note || '').trim().slice(0, 300),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOwnCoinTopUpRequest(
  requestId: string,
  onData: (item: CoinTopUpRequestItem | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'coin_topup_requests', requestId),
    (snap) => {
      trackFirestoreOps({ reads: 1 });
      if (!snap.exists()) {
        onData(null);
      } else {
        onData({ id: snap.id, ...(snap.data() as Omit<CoinTopUpRequestItem, 'id'>) });
      }
    },
    () => {
      // ignore transient offline/permission listener errors
    }
  );
}

export function subscribeAllCoinTopUpRequestsAdmin(
  onData: (items: CoinTopUpRequestItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'coin_topup_requests'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CoinTopUpRequestItem, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'coin_topup_requests');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function approveCoinTopUpRequestAdmin(params: {
  request: CoinTopUpRequestItem;
  adminNote?: string;
}): Promise<void> {
  const req = params.request;
  if (req.status !== 'pending') return;

  const totalCredit = Math.max(1, Math.floor((req.coins || 0) + (req.bonusCoins || 0)));
  const walletRef = doc(db, 'wallets', req.walletCode);
  const reqRef = doc(db, 'coin_topup_requests', req.id);

  try {
    const walletSnap = await getDoc(walletRef);
    trackFirestoreOps({ reads: 1 });

    const tx: CoinTransaction = {
      id: generateDocumentId('tx'),
      type: 'coin_topup',
      amount: totalCredit,
      title: `Top-Up: ${req.packageLabel}${req.bonusCoins > 0 ? ` (+${req.bonusCoins} Bonus)` : ''}`.slice(0, 140),
      createdAtMs: Date.now(),
    };

    const batch = writeBatch(db);
    if (walletSnap.exists()) {
      const existing = walletSnap.data() as Omit<UserWallet, 'id'>;
      const nextTransactions = [tx, ...(existing.recentTransactions || [])].slice(0, 50);
      batch.update(walletRef, {
        balance: (existing.balance || 0) + totalCredit,
        totalEarned: (existing.totalEarned || 0) + totalCredit,
        recentTransactions: nextTransactions,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(walletRef, {
        walletCode: req.walletCode,
        deviceId: req.deviceId,
        balance: totalCredit,
        totalEarned: totalCredit,
        totalSpent: 0,
        referralCount: 0,
        referredByCode: '',
        unlockedItems: [],
        recentTransactions: [tx],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(reqRef, {
      status: 'approved',
      adminNote: (params.adminNote || 'Approved & credited').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    trackFirestoreOps({ writes: 2 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coin_topup_requests/${req.id}`);
  }
}

export async function rejectCoinTopUpRequestAdmin(requestId: string, adminNote: string): Promise<void> {
  const path = `coin_topup_requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'coin_topup_requests', requestId), {
      status: 'rejected',
      adminNote: (adminNote || 'Payment receipt could not be verified.').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAllWalletsAdmin(
  onData: (items: UserWallet[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'wallets'), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserWallet, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'wallets');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllReferralsAdmin(
  onData: (items: ReferralRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'referrals'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReferralRecord, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'referrals');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function adjustUserWalletCoinsAdmin(params: {
  wallet: UserWallet;
  delta: number;
  note: string;
}): Promise<void> {
  const amount = Math.trunc(params.delta);
  if (amount === 0) return;

  const nextBalance = Math.max(0, (params.wallet.balance || 0) + amount);
  const actualDelta = nextBalance - (params.wallet.balance || 0);
  if (actualDelta === 0) return;

  const nextTotalEarned =
    actualDelta > 0 ? (params.wallet.totalEarned || 0) + actualDelta : params.wallet.totalEarned || 0;
  const nextTotalSpent =
    actualDelta < 0 ? (params.wallet.totalSpent || 0) + Math.abs(actualDelta) : params.wallet.totalSpent || 0;

  const tx: CoinTransaction = {
    id: generateDocumentId('tx'),
    type: actualDelta > 0 ? 'admin_grant' : 'admin_deduct',
    amount: actualDelta,
    title: params.note.trim().slice(0, 120) || (actualDelta > 0 ? 'Admin Bonus Coins' : 'Admin Adjustment'),
    createdAtMs: Date.now(),
  };
  const nextTransactions = [tx, ...(params.wallet.recentTransactions || [])].slice(0, 50);

  const path = `wallets/${params.wallet.walletCode}`;
  try {
    await updateDoc(doc(db, 'wallets', params.wallet.walletCode), {
      balance: nextBalance,
      totalEarned: nextTotalEarned,
      totalSpent: nextTotalSpent,
      recentTransactions: nextTransactions,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==================== ADMIN ANTI-FRAUD ALERTS & USER MODERATION ====================
export function subscribeAllFraudAlertsAdmin(
  onData: (items: FraudAlertItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'fraud_alerts'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FraudAlertItem, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'fraud_alerts');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function applyFraudActionAdmin(params: {
  alert: FraudAlertItem;
  targetWalletCode?: string;
  action: 'warn' | 'block_referral' | 'freeze_wallet' | 'unblock_all' | 'dismiss';
  warningMessage?: string;
  deductCoins?: number;
  adminNote?: string;
}): Promise<void> {
  const targetCode = normalizeWalletCode(
    params.targetWalletCode || params.alert.referrerWalletCode || params.alert.suspectWalletCode
  );
  const nextStatus: FraudAlertStatus =
    params.action === 'warn'
      ? 'warned'
      : params.action === 'block_referral' || params.action === 'freeze_wallet'
        ? 'restricted'
        : 'dismissed';

  const cleanWarning = (params.warningMessage || params.alert.warningMessage || '').trim().slice(0, 500);
  const cleanNote = (params.adminNote || '').trim().slice(0, 400);

  try {
    const batch = writeBatch(db);
    let writeOps = 0;

    batch.update(doc(db, 'fraud_alerts', params.alert.id), {
      status: nextStatus,
      warningMessage: cleanWarning,
      adminAction: params.action,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    });
    writeOps++;

    if (targetCode && params.action !== 'dismiss') {
      const walletRef = doc(db, 'wallets', targetCode);
      const walletSnap = await getDoc(walletRef);
      trackFirestoreOps({ reads: 1 });

      if (walletSnap.exists()) {
        const w = walletSnap.data() as Omit<UserWallet, 'id'>;
        const deduct = Math.max(0, Math.floor(Number(params.deductCoins || 0)));
        const currentBalance = w.balance || 0;
        const nextBalance = deduct > 0 ? Math.max(0, currentBalance - deduct) : currentBalance;
        const actualDeducted = currentBalance - nextBalance;

        let nextTransactions = w.recentTransactions || [];
        if (actualDeducted > 0) {
          const tx: CoinTransaction = {
            id: generateDocumentId('tx'),
            type: 'admin_deduct',
            amount: -actualDeducted,
            title: `Anti-Fraud Deduction (${params.action})`,
            createdAtMs: Date.now(),
          };
          nextTransactions = [tx, ...nextTransactions].slice(0, 50);
        }

        if (params.action === 'unblock_all') {
          batch.update(walletRef, {
            warningMessage: '',
            isReferralBlocked: false,
            isWalletFrozen: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(walletRef, {
            balance: nextBalance,
            totalSpent: (w.totalSpent || 0) + actualDeducted,
            recentTransactions: nextTransactions,
            warningCount: (w.warningCount || 0) + 1,
            warningMessage: cleanWarning,
            isReferralBlocked:
              params.action === 'block_referral' || params.action === 'freeze_wallet'
                ? true
                : Boolean(w.isReferralBlocked),
            isWalletFrozen:
              params.action === 'freeze_wallet' ? true : Boolean(w.isWalletFrozen),
            updatedAt: serverTimestamp(),
          });
        }
        writeOps++;
      }
    }

    await batch.commit();
    trackFirestoreOps({ writes: writeOps });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fraud_alerts/${params.alert.id}`);
  }
}

export async function updateWalletFraudRestrictionAdmin(params: {
  walletCode: string;
  warningMessage: string;
  isReferralBlocked: boolean;
  isWalletFrozen: boolean;
  resetWarnings?: boolean;
}): Promise<void> {
  const code = normalizeWalletCode(params.walletCode);
  if (!code) return;
  const path = `wallets/${code}`;
  try {
    const updatePayload: Record<string, unknown> = {
      warningMessage: params.warningMessage.trim().slice(0, 500),
      isReferralBlocked: Boolean(params.isReferralBlocked),
      isWalletFrozen: Boolean(params.isWalletFrozen),
      updatedAt: serverTimestamp(),
    };
    if (params.resetWarnings) {
      updatePayload.warningCount = 0;
    }
    await updateDoc(doc(db, 'wallets', code), updatePayload);
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFraudAlertAdmin(alertId: string): Promise<void> {
  const path = `fraud_alerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'fraud_alerts', alertId));
    trackFirestoreOps({ deletes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function reportSecurityViolation(params: {
  eventType: Extract<
    SecurityAlertEventType,
    'piracy_download_tool' | 'screen_capture' | 'ad_bypass' | 'community_18plus_blocked'
  >;
  walletCode?: string;
  deviceId: string;
  reason: string;
  contextTitle?: string;
  warningMessage?: string;
  fraudProfile?: ClientFraudProfile | null;
}): Promise<boolean> {
  const safeDeviceId = (params.deviceId || 'unknown_dev').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || 'unknown_dev';
  const alertId = generateDocumentId('sec');
  const profile = params.fraudProfile || null;
  const riskScore =
    params.eventType === 'piracy_download_tool'
      ? 92
      : params.eventType === 'community_18plus_blocked'
        ? 95
        : params.eventType === 'ad_bypass'
          ? 88
          : 80;
  const reasons = [
    params.reason.trim().slice(0, 220),
    ...(params.contextTitle ? [`មាតិកា / Content: ${params.contextTitle.trim().slice(0, 120)}`] : []),
  ].filter(Boolean);

  try {
    await setDoc(doc(db, 'fraud_alerts', alertId), {
      eventType: params.eventType,
      suspectWalletCode: normalizeWalletCode(params.walletCode || ''),
      suspectDeviceId: safeDeviceId,
      referrerWalletCode: '',
      deviceType: (profile?.deviceType || 'Unknown Device').slice(0, 60),
      osName: (profile?.osName || 'Unknown OS').slice(0, 80),
      browserName: (profile?.browserName || 'Unknown Browser').slice(0, 80),
      userAgent: (profile?.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : '')).slice(0, 400),
      ipAddress: (profile?.ipAddress || 'unknown').slice(0, 64),
      country: (profile?.country || '').slice(0, 80),
      isp: (profile?.isp || '').slice(0, 160),
      fingerprintHash: (profile?.fingerprintHash || `fp_${safeDeviceId}`).slice(0, 128),
      isVpn: Boolean(profile?.isVpn),
      isVps: Boolean(profile?.isVps),
      isHeadless: Boolean(profile?.isHeadless),
      isSameDeviceOrFp: false,
      isSameIp: false,
      riskScore,
      reasons: reasons.length > 0 ? reasons : ['Security violation detected'],
      status: 'open',
      warningMessage: (params.warningMessage || DEFAULT_CONTENT_PROTECTION.warningMessage).slice(0, 500),
      adminAction: '',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    return true;
  } catch {
    return false;
  }
}

// ==================== UNIQUE 4-DIGIT USER SHORT CODE REGISTRY ====================
function generateRandom4DigitString(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(1000 + (buf[0] % 9000));
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

export async function assignUniqueShortCodeForWallet(
  walletCode: string,
  deviceId: string
): Promise<string> {
  const code = normalizeWalletCode(walletCode);
  if (!code) return '';

  const walletRef = doc(db, 'wallets', code);
  const existingSnap = await getDoc(walletRef);
  trackFirestoreOps({ reads: 1 });
  if (!existingSnap.exists()) return '';
  const existingData = existingSnap.data() as Omit<UserWallet, 'id'>;
  if (existingData.shortCode && /^[0-9]{4}$/.test(existingData.shortCode)) {
    return existingData.shortCode;
  }

  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = generateRandom4DigitString();
    const regRef = doc(db, 'wallet_short_codes', candidate);
    const regSnap = await getDoc(regRef);
    trackFirestoreOps({ reads: 1 });
    if (regSnap.exists()) continue;

    try {
      const batch = writeBatch(db);
      batch.set(regRef, {
        shortCode: candidate,
        walletCode: code,
        deviceId: (deviceId || existingData.deviceId || 'dev_unknown').slice(0, 128),
        createdAt: serverTimestamp(),
      });
      batch.update(walletRef, {
        shortCode: candidate,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      trackFirestoreOps({ writes: 2 });
      const cached = readCachedWallet(code);
      if (cached) writeCachedWallet({ ...cached, shortCode: candidate });
      return candidate;
    } catch {
      // Collision or race — try another 4-digit code
    }
  }
  return '';
}

export async function lookupWalletByShortCode(rawShortCode: string): Promise<UserWallet | null> {
  const cleaned = (rawShortCode || '').replace(/\D/g, '').slice(0, 4);
  if (!/^[0-9]{4}$/.test(cleaned)) return null;
  try {
    const regSnap = await getDoc(doc(db, 'wallet_short_codes', cleaned));
    trackFirestoreOps({ reads: 1 });
    if (!regSnap.exists()) return null;
    const regData = regSnap.data() as { walletCode?: string };
    if (!regData.walletCode) return null;
    return await lookupWalletByCode(regData.walletCode);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `wallet_short_codes/${cleaned}`);
  }
}

// ==================== COMMUNITY STORIES ("រឿងទូទៅ") ====================
export const subscribeCommunityPosts = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: CommunityPost[]) => void,
  onError?: (err: Error) => void
) =>
  subscribePublicCollection<CommunityPost>(
    'community_posts',
    'community_posts',
    safeMode,
    cacheTtlMinutes,
    120,
    onData,
    onError
  );

function detectVideoProviderFromUrl(url: string): VideoProvider {
  const lower = url.toLowerCase();
  if (lower.includes('drive.google.com') || lower.includes('docs.google.com')) return 'google_drive';
  if (lower.includes('terabox') || lower.includes('1024tera') || lower.includes('4funbox')) return 'terabox';
  return 'external';
}

export async function submitCommunityPost(params: {
  wallet: UserWallet;
  settings: ChannelSettings;
  title: string;
  khmerTitle?: string;
  description?: string;
  thumbnail?: string;
  category: string;
  videoUrl: string;
  userAdUrl?: string;
  userAdTitle?: string;
  fraudProfile?: ClientFraudProfile | null;
}): Promise<{ postId: string; reviewEligibleAtMs: number; updatedWallet: UserWallet }> {
  if (params.settings.communityEnabled === false) {
    throw new Error('មុខងារ រឿងទូទៅ ត្រូវបានបិទបណ្តោះអាសន្នដោយ Admin Manager។');
  }
  if (params.wallet.isWalletFrozen) {
    throw new Error('កាបូបរបស់អ្នកត្រូវបានដាក់កម្រិត មិនអាចផុសរឿងបានទេ។');
  }

  const cleanTitle = params.title.trim().slice(0, 200);
  const cleanKhmerTitle = (params.khmerTitle || '').trim().slice(0, 200);
  const cleanDescription = (params.description || '').trim().slice(0, 1200);
  const cleanThumbnail = (params.thumbnail || '').trim().slice(0, 450000);
  const cleanCategory = (params.category || 'រឿងទូទៅ').trim().slice(0, 60) || 'រឿងទូទៅ';
  const cleanVideoUrl = params.videoUrl.trim().slice(0, 1000);
  const cleanUserAdUrl = (params.userAdUrl || '').trim().slice(0, 1000);
  const cleanUserAdTitle = (params.userAdTitle || '').trim().slice(0, 140);

  if (!cleanTitle) {
    throw new Error('សូមបញ្ចូលចំណងជើងរឿងជាមុនសិន។');
  }
  if (!isValidExternalHttpUrl(cleanVideoUrl)) {
    throw new Error('សូមបញ្ចូលតំណ Link វីដេអូត្រឹមត្រូវ (ចាប់ផ្តើមដោយ https:// ឬ http://)។');
  }
  if (cleanUserAdUrl && !isValidExternalHttpUrl(cleanUserAdUrl)) {
    throw new Error('តំណ Link Ads របស់អ្នកមិនត្រឹមត្រូវទេ (ត្រូវចាប់ផ្តើមដោយ https:// ឬ http://)។');
  }

  // Automatic 18+ content & adult ad blocker — blocks BEFORE publishing & alerts Admin
  const adultCheck = checkAdult18PlusContent({
    title: cleanTitle,
    khmerTitle: cleanKhmerTitle,
    description: cleanDescription,
    thumbnail: cleanThumbnail,
    videoUrl: cleanVideoUrl,
    userAdTitle: cleanUserAdTitle,
    userAdUrl: cleanUserAdUrl,
  });

  if (adultCheck.blocked) {
    void reportSecurityViolation({
      eventType: 'community_18plus_blocked',
      walletCode: params.wallet.walletCode,
      deviceId: params.wallet.deviceId,
      reason: `Auto-Blocked 18+ Community Submission: ${adultCheck.matchedTerms.join(', ')}`,
      contextTitle: `${cleanTitle}${cleanUserAdUrl ? ` | Ad: ${cleanUserAdUrl.slice(0, 60)}` : ''}`,
      warningMessage: adultCheck.reason,
      fraudProfile: params.fraudProfile || null,
    });
    throw new Error(adultCheck.reason);
  }

  // Enforce daily posting limit (max 2 posts/day)
  const dailyLimit = Math.max(1, Math.min(2, Math.floor(Number(params.settings.communityDailyLimit ?? 2) || 2)));
  const todayKey = getTodayDateKey();
  const currentDailyCount =
    params.wallet.communityPostDateKey === todayKey ? params.wallet.communityPostDailyCount || 0 : 0;

  if (currentDailyCount >= dailyLimit) {
    throw new Error(
      `អ្នកបានផុសគ្រប់ដែនកំណត់ប្រចាំថ្ងៃ (${dailyLimit}/${dailyLimit} រឿងក្នុង១ថ្ងៃ) ហើយ! សូមផុសម្តងទៀតថ្ងៃស្អែក។`
    );
  }

  // Ensure user has a unique 4-digit shortCode before posting
  let authorShortCode =
    params.wallet.shortCode && /^[0-9]{4}$/.test(params.wallet.shortCode) ? params.wallet.shortCode : '';
  if (!authorShortCode) {
    authorShortCode = await assignUniqueShortCodeForWallet(params.wallet.walletCode, params.wallet.deviceId);
  }
  if (!authorShortCode || !/^[0-9]{4}$/.test(authorShortCode)) {
    throw new Error('មិនទាន់អាចបង្កើតលេខកូដ ៤ ខ្ទង់បានទេ សូមសាកល្បងម្តងទៀត។');
  }

  const reviewMinutes = Math.max(60, Math.floor(Number(params.settings.communityReviewMinutes ?? 60) || 60));
  // Add 30s safety buffer above 60m so server rule (>= request.time + 55m) always passes cleanly
  const reviewEligibleAtMs = Date.now() + reviewMinutes * 60 * 1000 + 30000;
  const nextDailyCount = currentDailyCount + 1;
  const postId = generateDocumentId('cpost');

  const batch = writeBatch(db);
  batch.set(doc(db, 'community_posts', postId), {
    title: cleanTitle,
    khmerTitle: cleanKhmerTitle,
    description: cleanDescription,
    thumbnail: cleanThumbnail,
    category: cleanCategory,
    videoUrl: cleanVideoUrl,
    provider: detectVideoProviderFromUrl(cleanVideoUrl),
    userAdUrl: cleanUserAdUrl,
    userAdTitle: cleanUserAdTitle,
    userAdClicks: 0,
    authorWalletCode: params.wallet.walletCode,
    authorShortCode,
    authorDeviceId: params.wallet.deviceId,
    postDateKey: todayKey,
    status: 'pending_review',
    reviewEligibleAtMs,
    isAdultBlocked: false,
    adultBlockReason: '',
    adminNote: '',
    views: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'wallets', params.wallet.walletCode), {
    communityPostDateKey: todayKey,
    communityPostDailyCount: nextDailyCount,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    trackFirestoreOps({ writes: 2 });
    clearAllCachedCollections();
    const updatedWallet: UserWallet = {
      ...params.wallet,
      shortCode: authorShortCode,
      communityPostDateKey: todayKey,
      communityPostDailyCount: nextDailyCount,
    };
    writeCachedWallet(updatedWallet);
    return { postId, reviewEligibleAtMs, updatedWallet };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_posts/${postId}`);
  }
}

export async function moderateCommunityPostAdmin(params: {
  postId: string;
  status: CommunityPostStatus;
  adminNote?: string;
}): Promise<void> {
  const path = `community_posts/${params.postId}`;
  try {
    const isBlocked = params.status === 'blocked_18plus';
    await updateDoc(doc(db, 'community_posts', params.postId), {
      status: params.status,
      isAdultBlocked: isBlocked,
      ...(isBlocked
        ? { adultBlockReason: (params.adminNote || 'Blocked 18+ by Admin Manager').trim().slice(0, 300) }
        : {}),
      adminNote: (params.adminNote || '').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPostAdmin(postId: string): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'community_posts', postId));
    trackFirestoreOps({ deletes: 1 });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementCommunityPostViews(postId: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'community_posts', postId), { views: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

export async function incrementCommunityPostUserAdClicks(postId: string, safeMode: boolean): Promise<void> {
  if (safeMode) return;
  try {
    await updateDoc(doc(db, 'community_posts', postId), { userAdClicks: increment(1) });
    trackFirestoreOps({ writes: 1 });
  } catch {
    // non-blocking
  }
}

// ==================== ADMIN-ONLY 4-DIGIT COIN TRANSFERS & POP-UP CLAIM ====================
export async function sendCoinsByShortCodeAdmin(params: {
  shortCode: string;
  amount: number;
  title: string;
  message: string;
  source?: CoinTransferSource;
  roundYear?: number;
  knownWallet?: UserWallet | null;
}): Promise<{ transferId: string; recipientWallet: UserWallet }> {
  const cleanShortCode = params.shortCode.replace(/\D/g, '').slice(0, 4);
  if (!/^[0-9]{4}$/.test(cleanShortCode)) {
    throw new Error('សូមបញ្ចូលលេខកូដ ៤ ខ្ទង់របស់អ្នកប្រើប្រាស់ឱ្យបានត្រឹមត្រូវ (ឧ. 4829)។');
  }
  const amount = Math.floor(Number(params.amount));
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000000) {
    throw new Error('ចំនួនកាក់មាសត្រូវតែធំជាង ឬស្មើ 1។');
  }

  const recipientWallet = params.knownWallet || (await lookupWalletByShortCode(cleanShortCode));
  if (!recipientWallet) {
    throw new Error(`រកមិនឃើញគណនីអ្នកប្រើប្រាស់ដែលមានលេខកូដ #${cleanShortCode} ទេ។`);
  }

  const transferId = generateDocumentId('gift');
  const nextPendingIds = Array.from(
    new Set([...(recipientWallet.pendingGiftIds || []), transferId])
  ).slice(-50);

  const batch = writeBatch(db);
  batch.set(doc(db, 'coin_transfers', transferId), {
    recipientShortCode: cleanShortCode,
    recipientWalletCode: recipientWallet.walletCode,
    amount,
    source: params.source || 'admin_direct',
    title: (params.title || 'កាដូកាក់មាសពី Admin Manager').trim().slice(0, 160),
    message: (params.message || 'Admin បានផ្ញើកាក់មាសជូនអ្នក! ចុចទទួលយកឥឡូវនេះ។').trim().slice(0, 500),
    ...(params.roundYear ? { roundYear: params.roundYear } : {}),
    status: 'pending_claim',
    claimedAtMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'wallets', recipientWallet.walletCode), {
    pendingGiftIds: nextPendingIds,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    trackFirestoreOps({ writes: 2 });
    return { transferId, recipientWallet };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `coin_transfers/${transferId}`);
  }
}

export async function fetchPendingCoinTransfers(transferIds: string[]): Promise<CoinTransferItem[]> {
  const uniqueIds = Array.from(new Set(transferIds.filter((id) => typeof id === 'string' && id.trim().length > 0))).slice(0, 20);
  if (uniqueIds.length === 0) return [];
  const results = await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, 'coin_transfers', id));
        trackFirestoreOps({ reads: 1 });
        if (!snap.exists()) return null;
        return { id: snap.id, ...(snap.data() as Omit<CoinTransferItem, 'id'>) } as CoinTransferItem;
      } catch {
        return null;
      }
    })
  );
  return results
    .filter((item): item is CoinTransferItem => Boolean(item && item.status === 'pending_claim'))
    .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
}

export async function claimCoinTransfer(params: {
  wallet: UserWallet;
  transfer: CoinTransferItem;
}): Promise<UserWallet> {
  if (params.wallet.isWalletFrozen) {
    throw new Error('កាបូបរបស់អ្នកត្រូវបានបង្កកដោយ Admin មិនអាចទទួលកាក់មាសបានទេ។');
  }
  if (params.transfer.status !== 'pending_claim') {
    throw new Error('កាដូកាក់មាសនេះត្រូវបានទទួលយករួចហើយ។');
  }
  if (params.transfer.recipientWalletCode !== params.wallet.walletCode) {
    throw new Error('កាដូកាក់មាសនេះមិនមែនសម្រាប់កាបូបនេះទេ។');
  }

  const nowMs = Date.now();
  const amount = Math.max(1, Math.floor(params.transfer.amount));
  const nextBalance = (params.wallet.balance || 0) + amount;
  const nextTotalEarned = (params.wallet.totalEarned || 0) + amount;
  const nextPendingIds = (params.wallet.pendingGiftIds || []).filter((id) => id !== params.transfer.id);
  const tx: CoinTransaction = {
    id: generateDocumentId('tx'),
    type: params.transfer.source === 'annual_giveaway' ? 'annual_giveaway_claim' : 'admin_gift_claim',
    amount,
    title:
      params.transfer.source === 'annual_giveaway'
        ? `រង្វាន់ចែកកាក់ប្រចាំឆ្នាំ: ${params.transfer.title}`.slice(0, 140)
        : `កាដូពី Admin: ${params.transfer.title}`.slice(0, 140),
    targetKey: params.transfer.id,
    createdAtMs: nowMs,
  };
  const nextTransactions = [tx, ...(params.wallet.recentTransactions || [])].slice(0, 50);

  const batch = writeBatch(db);
  batch.update(doc(db, 'coin_transfers', params.transfer.id), {
    status: 'claimed',
    claimedAtMs: nowMs,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'wallets', params.wallet.walletCode), {
    balance: nextBalance,
    totalEarned: nextTotalEarned,
    pendingGiftIds: nextPendingIds,
    lastClaimedTransferId: params.transfer.id,
    recentTransactions: nextTransactions,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    trackFirestoreOps({ writes: 2 });
    const updatedWallet: UserWallet = {
      ...params.wallet,
      balance: nextBalance,
      totalEarned: nextTotalEarned,
      pendingGiftIds: nextPendingIds,
      lastClaimedTransferId: params.transfer.id,
      recentTransactions: nextTransactions,
    };
    writeCachedWallet(updatedWallet);
    return updatedWallet;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coin_transfers/${params.transfer.id}`);
  }
}

export function subscribeAllCoinTransfersAdmin(
  onData: (items: CoinTransferItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'coin_transfers'), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      trackFirestoreOps({ reads: Math.max(1, snap.size) });
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CoinTransferItem, 'id'>) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'coin_transfers');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ==================== ANNUAL YEAR-END GOLD COIN GIVEAWAY ====================
export const subscribeAnnualGiveawayRounds = (
  safeMode: boolean,
  cacheTtlMinutes: number,
  onData: (items: AnnualGiveawayRound[]) => void,
  onError?: (err: Error) => void
) =>
  subscribePublicCollection<AnnualGiveawayRound>(
    'annual_giveaway_rounds',
    'annual_giveaway_rounds',
    safeMode,
    cacheTtlMinutes,
    25,
    onData,
    onError
  );

export async function executeAnnualGiveawayAdmin(params: {
  config: AnnualCoinGiveawayConfig;
  wallets: UserWallet[];
  year: number;
}): Promise<AnnualGiveawayRound> {
  const normalized = normalizeAnnualGiveaway(params.config);

  // Ensure wallets missing shortCode get one assigned before draw if needed
  const preparedWallets: UserWallet[] = [];
  for (const w of params.wallets) {
    if (w.isWalletFrozen) continue;
    if (w.shortCode && /^[0-9]{4}$/.test(w.shortCode)) {
      preparedWallets.push(w);
    } else {
      try {
        const assigned = await assignUniqueShortCodeForWallet(w.walletCode, w.deviceId);
        if (assigned) preparedWallets.push({ ...w, shortCode: assigned });
      } catch {
        // skip if cannot assign
      }
    }
  }

  const distribution = generateRandomGiveawayDistribution(preparedWallets, normalized);
  if (distribution.allocations.length === 0) {
    throw new Error('មិនទាន់មានអ្នកប្រើប្រាស់ដែលមានលេខកូដ ៤ ខ្ទង់គ្រប់គ្រាន់សម្រាប់ចាប់រង្វាន់ទេ។');
  }

  const walletByCode = new Map(preparedWallets.map((w) => [w.walletCode, w]));
  const roundId = generateDocumentId(`giveaway_${params.year}`);
  const executedAtMs = Date.now();
  const winnerEntries: AnnualGiveawayWinnerEntry[] = [];

  // Process transfers + wallet pendingGiftIds in safe Firestore batch chunks (max 150 winners = 300 ops per batch)
  const chunkSize = 150;
  for (let i = 0; i < distribution.allocations.length; i += chunkSize) {
    const chunk = distribution.allocations.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    let ops = 0;

    for (const alloc of chunk) {
      const targetWallet = walletByCode.get(alloc.walletCode);
      if (!targetWallet) continue;
      const transferId = generateDocumentId('gygift');
      const nextPendingIds = Array.from(
        new Set([...(targetWallet.pendingGiftIds || []), transferId])
      ).slice(-50);

      batch.set(doc(db, 'coin_transfers', transferId), {
        recipientShortCode: alloc.shortCode,
        recipientWalletCode: alloc.walletCode,
        amount: alloc.amount,
        source: 'annual_giveaway',
        title: `${normalized.title} (${params.year})`.slice(0, 160),
        message: normalized.messageTemplate.slice(0, 500),
        roundYear: params.year,
        status: 'pending_claim',
        claimedAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'wallets', alloc.walletCode), {
        pendingGiftIds: nextPendingIds,
        updatedAt: serverTimestamp(),
      });
      ops += 2;

      winnerEntries.push({
        shortCode: alloc.shortCode,
        walletCode: alloc.walletCode,
        amount: alloc.amount,
        transferId,
      });
    }

    if (ops > 0) {
      await batch.commit();
      trackFirestoreOps({ writes: ops });
    }
  }

  const roundDoc: Omit<AnnualGiveawayRound, 'id'> = {
    year: params.year,
    title: normalized.title.slice(0, 160),
    totalPoolCoins: distribution.totalPoolCoins,
    totalDistributedCoins: distribution.totalDistributedCoins,
    requestedWinnerCount: Math.min(500, normalized.winnerCount),
    actualWinnerCount: winnerEntries.length,
    winners: winnerEntries.slice(0, 500),
    executedAtMs,
    createdAt: serverTimestamp() as unknown as number,
  };

  try {
    await setDoc(doc(db, 'annual_giveaway_rounds', roundId), {
      ...roundDoc,
      createdAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
    clearAllCachedCollections();
    return { id: roundId, ...roundDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `annual_giveaway_rounds/${roundId}`);
  }
}

// ==================== QUOTA TELEMETRY SYNC (ADMIN) ====================
export async function syncQuotaMetricToFirestore(estimatedStorageBytes: number, autoThreshold: number): Promise<void> {
  const usage = trackFirestoreOps({ estimatedStorageBytes });
  const summary = computeQuotaSummary(usage, autoThreshold);
  const dateKey = getTodayDateKey();
  const path = `quota_metrics/${dateKey}`;
  try {
    await setDoc(doc(db, 'quota_metrics', dateKey), {
      dateKey,
      reads: usage.reads,
      writes: usage.writes,
      deletes: usage.deletes,
      estimatedStorageBytes: usage.estimatedStorageBytes,
      alertLevel: summary.alertLevel,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps({ writes: 1 });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==================== 1-CLICK STARTER CATALOG SEED (ADMIN ACTION ONLY) ====================
export async function seedStarterChannelData(): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'settings', 'channel'), {
    ...DEFAULT_CHANNEL_SETTINGS,
    updatedAt: serverTimestamp(),
  });

  STARTER_MOVIES.forEach((m) => {
    const { id, ...rest } = m;
    batch.set(doc(db, 'movies', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  STARTER_ADS.forEach((a) => {
    const { id, ...rest } = a;
    batch.set(doc(db, 'ads', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  STARTER_SPONSORS.forEach((s) => {
    const { id, ...rest } = s;
    batch.set(doc(db, 'sponsors', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  STARTER_PROMO_VIDEOS.forEach((p) => {
    const { id, ...rest } = p;
    batch.set(doc(db, 'promo_videos', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  STARTER_DISTROKID_CARDS.forEach((dk) => {
    const { id, ...rest } = dk;
    batch.set(doc(db, 'distrokid_cards', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  STARTER_ANNOUNCEMENTS.forEach((ann) => {
    const { id, ...rest } = ann;
    batch.set(doc(db, 'announcements', id), {
      ...rest,
      createdAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    trackFirestoreOps({
      writes:
        1 +
        STARTER_MOVIES.length +
        STARTER_ADS.length +
        STARTER_SPONSORS.length +
        STARTER_PROMO_VIDEOS.length +
        STARTER_DISTROKID_CARDS.length +
        STARTER_ANNOUNCEMENTS.length,
    });
    clearAllCachedCollections();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedStarterChannelData');
  }
}

// ==================== FULL JSON EXPORT & IMPORT (100% FREE BACKUP) ====================
function serializeDocData(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
      out[key] = (val as Timestamp).toDate().toISOString();
    } else {
      out[key] = val;
    }
  }
  return out;
}

export async function exportFullFirestoreBackup(
  source: BackupSnapshot['source'] = 'manual'
): Promise<BackupSnapshot> {
  const collectionNames = [
    'settings',
    'movies',
    'ads',
    'sponsors',
    'promo_videos',
    'distrokid_cards',
    'announcements',
    'vip_requests',
    'vip_passes',
    'wallets',
    'referrals',
    'coin_topup_requests',
    'fraud_alerts',
    'community_posts',
    'coin_transfers',
    'annual_giveaway_rounds',
  ] as const;

  const collectionsData: BackupSnapshot['collections'] = {
    settings: [],
    movies: [],
    ads: [],
    sponsors: [],
    promo_videos: [],
    distrokid_cards: [],
    announcements: [],
    vip_requests: [],
    vip_passes: [],
    wallets: [],
    referrals: [],
    coin_topup_requests: [],
    fraud_alerts: [],
    community_posts: [],
    coin_transfers: [],
    annual_giveaway_rounds: [],
  };
  const counts: Record<string, number> = {};
  let totalReads = 0;

  for (const colName of collectionNames) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      totalReads += Math.max(1, snap.size);
      const rows = snap.docs.map((d) => ({
        id: d.id,
        ...serializeDocData(d.data() as Record<string, unknown>),
      }));
      collectionsData[colName] = rows;
      counts[colName] = rows.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  }

  const byteSize = estimateJsonByteSize(collectionsData);
  trackFirestoreOps({ reads: totalReads, estimatedStorageBytes: byteSize });

  return {
    id: generateDocumentId('bkp'),
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    source,
    counts,
    collections: collectionsData,
  };
}

export async function importFullFirestoreBackup(snapshot: BackupSnapshot): Promise<number> {
  if (!snapshot || !snapshot.collections || typeof snapshot.collections !== 'object') {
    throw new Error('Invalid backup JSON format: missing collections object.');
  }

  const allowedCollections = [
    'settings',
    'movies',
    'ads',
    'sponsors',
    'promo_videos',
    'distrokid_cards',
    'announcements',
    'vip_requests',
    'vip_passes',
    'wallets',
    'referrals',
    'coin_topup_requests',
    'fraud_alerts',
    'community_posts',
    'coin_transfers',
    'annual_giveaway_rounds',
  ] as const;

  let restoredCount = 0;
  let batch = writeBatch(db);
  let opsInBatch = 0;

  const flushBatch = async () => {
    if (opsInBatch === 0) return;
    await batch.commit();
    trackFirestoreOps({ writes: opsInBatch });
    batch = writeBatch(db);
    opsInBatch = 0;
  };

  for (const colName of allowedCollections) {
    const items = snapshot.collections[colName];
    if (!Array.isArray(items)) continue;
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object' || typeof rawItem.id !== 'string') continue;
      const docId = rawItem.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (!docId) continue;

      const { id: _ignoreId, ...fields } = rawItem as Record<string, unknown>;
      const sanitized: Record<string, unknown> = { ...fields };

      if (colName === 'settings') {
        sanitized.updatedAt = serverTimestamp();
      } else if (
        colName === 'announcements' ||
        colName === 'referrals' ||
        colName === 'annual_giveaway_rounds'
      ) {
        sanitized.createdAt = serverTimestamp();
      } else {
        sanitized.createdAt = serverTimestamp();
        sanitized.updatedAt = serverTimestamp();
      }

      batch.set(doc(db, colName, docId), sanitized);
      opsInBatch++;
      restoredCount++;

      if (opsInBatch >= 350) {
        await flushBatch();
      }
    }
  }

  await flushBatch();
  clearAllCachedCollections();
  return restoredCount;
}

export function getEstimatedStorageFromData(data: {
  movies: Movie[];
  ads: AdItem[];
  sponsors: SponsorItem[];
  promoVideos: PromoVideoItem[];
  distroKidCards?: DistroKidPromoCard[];
  announcements: AnnouncementItem[];
  vipRequests?: VipRequestItem[];
  vipPasses?: VipPassItem[];
  wallets?: UserWallet[];
  referrals?: ReferralRecord[];
  coinTopUpRequests?: CoinTopUpRequestItem[];
  fraudAlerts?: FraudAlertItem[];
  communityPosts?: CommunityPost[];
  coinTransfers?: CoinTransferItem[];
  annualGiveawayRounds?: AnnualGiveawayRound[];
  settings?: ChannelSettings;
}): number {
  const bytes = estimateJsonByteSize(data);
  const current = getQuotaUsage();
  if (Math.abs(bytes - current.estimatedStorageBytes) > 4096) {
    trackFirestoreOps({ estimatedStorageBytes: bytes });
  }
  return bytes;
}
