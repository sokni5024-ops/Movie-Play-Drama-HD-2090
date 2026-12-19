import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  CheckCircle2,
  Crown,
  ExternalLink,
  Globe,
  HardDrive,
  MousePointerClick,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import {
  resolveRotatedAd,
  resolveRotatedSponsor,
  rotateCollectionOrder,
} from '../lib/adRotationEngine';
import {
  createTamperSafeClock,
  issueWatchPassToken,
  type ProtectionViolationEvent,
  type WatchPassToken,
} from '../lib/contentProtection';
import { sanitizeExternalUrl } from '../lib/imageUtils';
import { AdBannerCard, isItemScheduledNow, PromoVideoCard, SponsorBannerCard } from './AdCreativeSlot';
import { DistroKidPromoCardView } from './DistroKidPromoCards';
import { HumanVerifyGuideCard } from './HumanVerifyGuideCard';
import type {
  AdItem,
  ChannelSettings,
  DistroKidPromoCard,
  PromoVideoItem,
  SponsorItem,
  WatchTarget,
} from '../types/models';

interface PreLinkAdModalProps {
  target: WatchTarget | null;
  settings: ChannelSettings;
  ads: AdItem[];
  sponsors: SponsorItem[];
  promoVideos: PromoVideoItem[];
  distroKidCards?: DistroKidPromoCard[];
  rotationEpoch?: number;
  onClose: () => void;
  onOpenVip: () => void;
  onClickAd: (ad: AdItem) => void;
  onClickSponsor: (sponsor: SponsorItem) => void;
  onClickPromo: (promo: PromoVideoItem) => void;
  onClickDistroKidCard?: (card: DistroKidPromoCard) => void;
  onClickCommunityUserAd?: (postId: string) => void;
  onAuthorizedWatch?: (target: WatchTarget, token: WatchPassToken, useBackup?: boolean) => void;
  onSecurityViolation?: (ev: ProtectionViolationEvent) => void;
}

const SCROLL_ACTIVE_WINDOW_MS = 3200;
const MIN_SCROLL_DELTA_PX = 6;

export function formatCountdownLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${mins}m 00s`;
}

export function computePreLinkStepDurations(settings: ChannelSettings): {
  step2Enabled: boolean;
  splitMode: 'auto_50_50' | 'custom';
  step1Seconds: number;
  step2Seconds: number;
  totalSeconds: number;
} {
  const step2Enabled = settings.preLinkStep2Enabled !== false;
  const splitMode = settings.preLinkTimerSplitMode === 'custom' ? 'custom' : 'auto_50_50';
  const baseSeconds = Math.max(0, Math.min(600, Math.floor(Number(settings.preLinkCountdownSeconds ?? 10) || 0)));

  if (!step2Enabled) {
    return {
      step2Enabled: false,
      splitMode,
      step1Seconds: baseSeconds,
      step2Seconds: 0,
      totalSeconds: baseSeconds,
    };
  }

  if (splitMode === 'auto_50_50') {
    if (baseSeconds <= 0) {
      return {
        step2Enabled: true,
        splitMode,
        step1Seconds: 0,
        step2Seconds: 0,
        totalSeconds: 0,
      };
    }
    if (baseSeconds === 1) {
      return {
        step2Enabled: true,
        splitMode,
        step1Seconds: 1,
        step2Seconds: 1,
        totalSeconds: 2,
      };
    }
    const step1 = Math.ceil(baseSeconds / 2);
    const step2 = Math.floor(baseSeconds / 2);
    return {
      step2Enabled: true,
      splitMode,
      step1Seconds: step1,
      step2Seconds: step2,
      totalSeconds: step1 + step2,
    };
  }

  const customStep2 = Math.max(0, Math.min(600, Math.floor(Number(settings.preLinkStep2Seconds ?? 10) || 0)));
  return {
    step2Enabled: true,
    splitMode,
    step1Seconds: baseSeconds,
    step2Seconds: customStep2,
    totalSeconds: baseSeconds + customStep2,
  };
}

function openExternalLinkSafely(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const HUMAN_VERIFY_URL_PATTERNS = [
  '__cf_chl',
  'cdn-cgi/challenge',
  'turnstile',
  'cloudflare',
  'verify',
  'captcha',
  'recaptcha',
  'hcaptcha',
  'human',
  'bot-check',
  'challenge',
  'interstitial',
  'ouo.',
  'linkvertise',
  'shrinkme',
  'exe.io',
  'fc.lc',
  'loot-link',
];

function detectHumanVerifyChallengeUrl(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return HUMAN_VERIFY_URL_PATTERNS.some((pattern) => lower.includes(pattern));
}

interface ResolvedStep2Ad {
  title: string;
  subtitle: string;
  ctaText: string;
  url: string;
  imageUrl?: string;
  adItem?: AdItem;
  sponsorItem?: SponsorItem;
}

export const PreLinkAdModal: React.FC<PreLinkAdModalProps> = ({
  target,
  settings,
  ads,
  sponsors,
  promoVideos,
  distroKidCards = [],
  rotationEpoch = 0,
  onClose,
  onOpenVip,
  onClickAd,
  onClickSponsor,
  onClickPromo,
  onClickDistroKidCard,
  onClickCommunityUserAd,
  onAuthorizedWatch,
  onSecurityViolation,
}) => {
  const durations = useMemo(() => computePreLinkStepDurations(settings), [settings]);
  const hasStep2 = durations.step2Enabled && durations.step2Seconds > 0;
  const safeUserAdUrl = sanitizeExternalUrl(target?.userAdUrl);
  const hasUserAd = Boolean(safeUserAdUrl);
  const userAdSeconds = hasUserAd
    ? Math.max(5, Math.min(30, durations.step2Seconds || durations.step1Seconds || 8))
    : 0;
  const requireScroll = settings.preLinkRequireScroll !== false;
  const humanVerifyMode = settings.preLinkHumanVerifyMode || 'always_require';
  const humanVerifyWaitSeconds = Math.max(
    3,
    Math.min(120, Math.floor(Number(settings.preLinkHumanVerifyWaitSeconds ?? 10) || 10))
  );
  const blockAdBypass =
    settings.contentProtection?.enabled !== false &&
    settings.contentProtection?.blockAdBypass !== false;

  const [stage, setStage] = useState<'step1' | 'step2' | 'step3_user_ad'>('step1');
  const [step1Remaining, setStep1Remaining] = useState(durations.step1Seconds);
  const [step2Remaining, setStep2Remaining] = useState(durations.step2Seconds);
  const [userAdRemaining, setUserAdRemaining] = useState(userAdSeconds);

  // Step 2 / Step 3 real human scroll-tracking state
  const [isScrollingActive, setIsScrollingActive] = useState(false);
  const [scrollDirection, setScrollDirection] = useState<'down' | 'up' | 'idle'>('idle');
  const [scrollDepthPct, setScrollDepthPct] = useState(0);
  const [scrollMovesCount, setScrollMovesCount] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [userAdIframeLoaded, setUserAdIframeLoaded] = useState(false);

  // Conditional "Verify you are human" + strict 10-second wait state
  const [manualHumanVerifyTriggered, setManualHumanVerifyTriggered] = useState(false);
  const [humanVerifyStage, setHumanVerifyStage] = useState<'pending' | 'waiting' | 'verified'>('pending');
  const [humanVerifyWaitLeft, setHumanVerifyWaitLeft] = useState(humanVerifyWaitSeconds);

  const autoAdvancedRef = useRef(false);
  const step2ScrollRef = useRef<HTMLDivElement | null>(null);
  const step2AdBoxRef = useRef<HTMLDivElement | null>(null);
  const step2IframeRef = useRef<HTMLIFrameElement | null>(null);
  const step2IframeLoadCountRef = useRef(0);
  const step2EnteredAtRef = useRef(0);
  const pointerInsideAdIframeRef = useRef(false);
  const userAdScrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrollTopRef = useRef(0);
  const lastActivityMsRef = useRef(0);
  const activeAccumulatorMsRef = useRef(0);
  const tamperClockRef = useRef(createTamperSafeClock());

  const preLinkAd = useMemo(() => {
    const eligible = ads.filter(
      (a) => a.isActive && a.placement === 'pre_link' && isItemScheduledNow(a.startDate, a.endDate)
    );
    if (eligible.length === 0) return null;
    const rotated = rotateCollectionOrder(
      eligible,
      settings.adRotationConfig,
      rotationEpoch,
      `prelink:${target?.movieId || 'm'}`,
      'ads'
    );
    return resolveRotatedAd(rotated[0], settings.adRotationConfig, rotationEpoch, 'prelink_ad');
  }, [ads, settings.adRotationConfig, rotationEpoch, target?.movieId, target?.episodeTitle]);

  const preLinkSponsor = useMemo(() => {
    const eligible = sponsors.filter((s) => s.isActive && s.placement === 'pre_link');
    if (eligible.length === 0) return null;
    const rotated = rotateCollectionOrder(
      eligible,
      settings.adRotationConfig,
      rotationEpoch,
      `prelink_sp:${target?.movieId || 'm'}`,
      'sponsors'
    );
    return resolveRotatedSponsor(rotated[0], settings.adRotationConfig, rotationEpoch, 'prelink_sp');
  }, [sponsors, settings.adRotationConfig, rotationEpoch, target?.movieId, target?.episodeTitle]);

  const preLinkPromo = useMemo(() => {
    const eligible = promoVideos.filter(
      (p) => p.isActive && (p.placement === 'pre_link' || p.placement === 'both')
    );
    if (eligible.length === 0) return null;
    return eligible[Math.abs(rotationEpoch) % eligible.length];
  }, [promoVideos, rotationEpoch, target?.movieId, target?.episodeTitle]);

  const preLinkDistroKid = useMemo(() => {
    const eligible = distroKidCards.filter(
      (c) =>
        c.isActive &&
        (c.placement === 'pre_link' || c.placement === 'all') &&
        isItemScheduledNow(c.startDate, c.endDate)
    );
    if (eligible.length === 0) return null;
    const rotated = rotateCollectionOrder(
      eligible,
      settings.adRotationConfig,
      rotationEpoch,
      `prelink_dk:${target?.movieId || 'm'}`,
      'distrokid'
    );
    return rotated[0];
  }, [distroKidCards, settings.adRotationConfig, rotationEpoch, target?.movieId, target?.episodeTitle]);

  // All active showcase ads & sponsors for scrollable Step 2 experience (auto-rotated every N mins)
  const showcaseAds = useMemo(() => {
    const active = ads.filter((a) => a.isActive && isItemScheduledNow(a.startDate, a.endDate));
    return rotateCollectionOrder(active, settings.adRotationConfig, rotationEpoch, 'step2_ads', 'ads')
      .slice(0, 4)
      .map((a, idx) => resolveRotatedAd(a, settings.adRotationConfig, rotationEpoch, `step2_ad_${idx}`));
  }, [ads, settings.adRotationConfig, rotationEpoch]);

  const showcaseSponsors = useMemo(() => {
    const active = sponsors.filter((s) => s.isActive);
    return rotateCollectionOrder(active, settings.adRotationConfig, rotationEpoch, 'step2_sp', 'sponsors')
      .slice(0, 3)
      .map((s, idx) => resolveRotatedSponsor(s, settings.adRotationConfig, rotationEpoch, `step2_sp_${idx}`));
  }, [sponsors, settings.adRotationConfig, rotationEpoch]);

  // Pick the best external Ad Website URL for Step 2 visit
  const step2AdTarget = useMemo<ResolvedStep2Ad | null>(() => {
    const preLinkAdUrl =
      preLinkAd && preLinkAd.targetUrl !== '#vip' ? sanitizeExternalUrl(preLinkAd.targetUrl) : '';
    if (preLinkAd && preLinkAdUrl) {
      return {
        title: preLinkAd.title,
        subtitle: 'គេហទំព័រផ្សព្វផ្សាយផ្លូវការ · Official Sponsored Ad',
        ctaText: preLinkAd.ctaText || 'Visit Ad Website',
        url: preLinkAdUrl,
        imageUrl: preLinkAd.imageUrl,
        adItem: preLinkAd,
      };
    }

    const otherExternalAds = ads.filter(
      (a) =>
        a.isActive &&
        a.targetUrl !== '#vip' &&
        isItemScheduledNow(a.startDate, a.endDate) &&
        Boolean(sanitizeExternalUrl(a.targetUrl))
    );
    if (otherExternalAds.length > 0) {
      const picked = otherExternalAds[0];
      return {
        title: picked.title,
        subtitle: 'គេហទំព័រផ្សព្វផ្សាយផ្លូវការ · Sponsored Partner Ad',
        ctaText: picked.ctaText || 'Visit Ad Website',
        url: sanitizeExternalUrl(picked.targetUrl),
        imageUrl: picked.imageUrl,
        adItem: picked,
      };
    }

    const preLinkSponsorUrl = preLinkSponsor ? sanitizeExternalUrl(preLinkSponsor.targetUrl) : '';
    if (preLinkSponsor && preLinkSponsorUrl) {
      return {
        title: preLinkSponsor.name,
        subtitle: preLinkSponsor.tagline || 'Official Channel Sponsor',
        ctaText: 'Visit Sponsor Website',
        url: preLinkSponsorUrl,
        imageUrl: preLinkSponsor.imageUrl,
        sponsorItem: preLinkSponsor,
      };
    }

    const anySponsor = sponsors.find((s) => s.isActive && Boolean(sanitizeExternalUrl(s.targetUrl)));
    if (anySponsor) {
      return {
        title: anySponsor.name,
        subtitle: anySponsor.tagline || 'Official Channel Sponsor',
        ctaText: 'Visit Sponsor Website',
        url: sanitizeExternalUrl(anySponsor.targetUrl),
        imageUrl: anySponsor.imageUrl,
        sponsorItem: anySponsor,
      };
    }

    const fallbackUrl = sanitizeExternalUrl(settings.preLinkStep2FallbackUrl);
    if (fallbackUrl) {
      return {
        title: `${settings.channelName} · Sponsored Website`,
        subtitle: 'សូមអូសចុះឡើងដើម្បីមើលព័ត៌មានផ្សព្វផ្សាយ',
        ctaText: 'Open Sponsored Page',
        url: fallbackUrl,
      };
    }

    return null;
  }, [ads, preLinkAd, preLinkSponsor, settings.channelName, settings.preLinkStep2FallbackUrl, sponsors]);

  const safePrimary = sanitizeExternalUrl(target?.primaryUrl);
  const safeBackup = sanitizeExternalUrl(target?.backupUrl);

  const humanVerifyRequired = useMemo(() => {
    if (humanVerifyMode === 'off') return false;
    if (humanVerifyMode === 'always_require') return true;
    if (manualHumanVerifyTriggered) return true;
    if (step2AdTarget?.adItem?.requiresHumanVerify) return true;
    if (step2AdTarget?.url && detectHumanVerifyChallengeUrl(step2AdTarget.url)) return true;
    return false;
  }, [humanVerifyMode, manualHumanVerifyTriggered, step2AdTarget]);

  // Reset modal state whenever a new movie/episode target opens
  useEffect(() => {
    if (!target) return;
    setStage('step1');
    setStep1Remaining(durations.step1Seconds);
    setStep2Remaining(durations.step2Seconds);
    setUserAdRemaining(userAdSeconds);
    setIsScrollingActive(false);
    setScrollDirection('idle');
    setScrollDepthPct(0);
    setScrollMovesCount(0);
    setIframeLoaded(false);
    setUserAdIframeLoaded(false);
    setManualHumanVerifyTriggered(false);
    setHumanVerifyStage('pending');
    setHumanVerifyWaitLeft(humanVerifyWaitSeconds);
    autoAdvancedRef.current = false;
    step2IframeLoadCountRef.current = 0;
    step2EnteredAtRef.current = 0;
    pointerInsideAdIframeRef.current = false;
    lastScrollTopRef.current = 0;
    lastActivityMsRef.current = 0;
    activeAccumulatorMsRef.current = 0;
    tamperClockRef.current = createTamperSafeClock();
  }, [target, durations.step1Seconds, durations.step2Seconds, userAdSeconds, humanVerifyWaitSeconds]);

  // Listen for cross-origin postMessage challenge signals from ad frames (e.g. Turnstile/Cloudflare)
  useEffect(() => {
    if (!target || stage !== 'step2' || humanVerifyMode !== 'auto_detect') return;
    const handleFrameMessage = (event: MessageEvent) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : JSON.stringify(event.data || '');
        const lower = raw.toLowerCase();
        if (
          lower.includes('turnstile') ||
          lower.includes('cloudflare') ||
          lower.includes('verify you are human') ||
          lower.includes('cf_chl') ||
          lower.includes('captcha')
        ) {
          setManualHumanVerifyTriggered(true);
        }
      } catch {
        // Ignore unserializable messages
      }
    };
    window.addEventListener('message', handleFrameMessage);
    return () => window.removeEventListener('message', handleFrameMessage);
  }, [target, stage, humanVerifyMode]);

  // Mandatory 10-second countdown AFTER user clicks the real Verify box INSIDE the Ad iframe
  useEffect(() => {
    if (!target || stage !== 'step2' || !humanVerifyRequired || humanVerifyStage !== 'waiting') return;
    const interval = window.setInterval(() => {
      setHumanVerifyWaitLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          setHumanVerifyStage('verified');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [target, stage, humanVerifyRequired, humanVerifyStage]);

  const startRealAdVerifyCountdown = useCallback(() => {
    setHumanVerifyStage((prev) => {
      if (prev !== 'pending') return prev;
      return 'waiting';
    });
    setHumanVerifyWaitLeft(humanVerifyWaitSeconds);
    lastActivityMsRef.current = Date.now();
    setIsScrollingActive(true);
  }, [humanVerifyWaitSeconds]);

  // Detect real tap/click INSIDE the Ad iframe (e.g. ADEX "Verify you are human" checkbox)
  useEffect(() => {
    if (!target || stage !== 'step2' || !humanVerifyRequired || humanVerifyStage !== 'pending') {
      return;
    }

    const triggerIfAdIframeFocused = () => {
      if (Date.now() - step2EnteredAtRef.current < 600) return;
      const iframeEl = step2IframeRef.current;
      if (!iframeEl) return;
      if (document.activeElement === iframeEl || pointerInsideAdIframeRef.current) {
        startRealAdVerifyCountdown();
      }
    };

    const handleWindowBlur = () => {
      triggerIfAdIframeFocused();
      // Mobile browsers sometimes update document.activeElement 30–60ms after window blur
      window.setTimeout(triggerIfAdIframeFocused, 60);
    };

    const handleVisibilityChange = () => {
      if (document.hidden && pointerInsideAdIframeRef.current) {
        if (Date.now() - step2EnteredAtRef.current >= 600) {
          startRealAdVerifyCountdown();
        }
      }
    };

    // Fallback poll for iOS Safari / Android Brave / WebView where window.blur may be suppressed
    const focusPoll = window.setInterval(() => {
      if (!iframeLoaded) return;
      if (Date.now() - step2EnteredAtRef.current < 600) return;
      if (step2IframeRef.current && document.activeElement === step2IframeRef.current) {
        startRealAdVerifyCountdown();
      }
    }, 250);

    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(focusPoll);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [target, stage, humanVerifyRequired, humanVerifyStage, iframeLoaded, startRealAdVerifyCountdown]);

  // Step 1 countdown interval (with tamper-safe anti-bypass clock check)
  useEffect(() => {
    if (!target || stage !== 'step1' || durations.step1Seconds <= 0) return;

    const interval = window.setInterval(() => {
      if (blockAdBypass) {
        const tickCheck = tamperClockRef.current.checkTick();
        if (tickCheck.tampered) {
          setStep1Remaining(durations.step1Seconds);
          onSecurityViolation?.({
            eventType: 'ad_bypass',
            reason: tickCheck.reason,
          });
          return;
        }
      }
      setStep1Remaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [target, stage, durations.step1Seconds, blockAdBypass, onSecurityViolation]);

  const handleAuthorizedProceed = useCallback(
    (useBackup = false) => {
      if (!target) return;
      const token = issueWatchPassToken({
        movieId: target.movieId,
        episodeId: target.episodeId,
        source: 'pre_link',
      });
      if (onAuthorizedWatch) {
        onAuthorizedWatch(target, token, useBackup);
      } else {
        const dest = useBackup ? safeBackup : safePrimary;
        if (dest) openExternalLinkSafely(dest);
      }
      onClose();
    },
    [onAuthorizedWatch, onClose, safeBackup, safePrimary, target]
  );

  const enterStep2AdVisit = useCallback(() => {
    // Record real click visit on the ad/sponsor
    if (step2AdTarget?.adItem) {
      onClickAd(step2AdTarget.adItem);
    } else if (step2AdTarget?.sponsorItem) {
      onClickSponsor(step2AdTarget.sponsorItem);
    } else if (preLinkAd) {
      onClickAd(preLinkAd);
    }

    setStage('step2');
    setStep2Remaining(durations.step2Seconds);
    setIsScrollingActive(!requireScroll);
    setScrollDirection('idle');
    setScrollDepthPct(0);
    setScrollMovesCount(0);
    setIframeLoaded(false);
    setManualHumanVerifyTriggered(false);
    setHumanVerifyStage('pending');
    setHumanVerifyWaitLeft(humanVerifyWaitSeconds);
    step2IframeLoadCountRef.current = 0;
    step2EnteredAtRef.current = Date.now();
    pointerInsideAdIframeRef.current = false;
    lastScrollTopRef.current = 0;
    lastActivityMsRef.current = requireScroll ? 0 : Date.now();
    activeAccumulatorMsRef.current = 0;
    tamperClockRef.current = createTamperSafeClock();

    // Ensure focus starts outside the iframe so only a real user tap inside the Ad triggers Verify
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    window.requestAnimationFrame(() => {
      if (step2ScrollRef.current) {
        step2ScrollRef.current.scrollTop = 0;
      }
    });
  }, [durations.step2Seconds, humanVerifyWaitSeconds, onClickAd, onClickSponsor, preLinkAd, requireScroll, step2AdTarget]);

  const enterStep3UserAd = useCallback(() => {
    if (target?.communityPostId) {
      onClickCommunityUserAd?.(target.communityPostId);
    }
    setStage('step3_user_ad');
    setUserAdRemaining(userAdSeconds);
    setIsScrollingActive(!requireScroll);
    setScrollDirection('idle');
    setScrollDepthPct(0);
    setScrollMovesCount(0);
    setUserAdIframeLoaded(false);
    lastScrollTopRef.current = 0;
    lastActivityMsRef.current = requireScroll ? 0 : Date.now();
    activeAccumulatorMsRef.current = 0;
    tamperClockRef.current = createTamperSafeClock();

    window.requestAnimationFrame(() => {
      if (userAdScrollRef.current) {
        userAdScrollRef.current.scrollTop = 0;
      }
    });
  }, [onClickCommunityUserAd, requireScroll, target?.communityPostId, userAdSeconds]);

  // Optional auto-redirect / auto-advance after Step 1 finishes
  useEffect(() => {
    if (
      !target ||
      stage !== 'step1' ||
      step1Remaining > 0 ||
      !settings.autoRedirectAfterCountdown ||
      autoAdvancedRef.current
    ) {
      return;
    }

    autoAdvancedRef.current = true;
    if (hasStep2) {
      enterStep2AdVisit();
    } else if (hasUserAd) {
      enterStep3UserAd();
    } else if (safePrimary) {
      handleAuthorizedProceed(false);
    }
  }, [
    enterStep2AdVisit,
    enterStep3UserAd,
    handleAuthorizedProceed,
    hasStep2,
    hasUserAd,
    safePrimary,
    settings.autoRedirectAfterCountdown,
    stage,
    step1Remaining,
    target,
  ]);

  // Step 2 countdown interval (ONLY ticks while actively scrolling when requireScroll is enabled + anti-bypass clock!)
  useEffect(() => {
    if (!target || stage !== 'step2') return;
    if (durations.step2Seconds <= 0) {
      setStep2Remaining(0);
      return;
    }

    const TICK_MS = 250;
    const interval = window.setInterval(() => {
      if (blockAdBypass) {
        const tickCheck = tamperClockRef.current.checkTick();
        if (tickCheck.tampered) {
          activeAccumulatorMsRef.current = 0;
          setStep2Remaining(durations.step2Seconds);
          onSecurityViolation?.({
            eventType: 'ad_bypass',
            reason: tickCheck.reason,
          });
          return;
        }
      }

      setStep2Remaining((currentRemaining) => {
        if (currentRemaining <= 0) {
          setIsScrollingActive(false);
          return 0;
        }

        if (!requireScroll) {
          setIsScrollingActive(true);
          activeAccumulatorMsRef.current += TICK_MS;
          if (activeAccumulatorMsRef.current >= 1000) {
            activeAccumulatorMsRef.current -= 1000;
            return Math.max(0, currentRemaining - 1);
          }
          return currentRemaining;
        }

        const elapsedSinceScroll = Date.now() - lastActivityMsRef.current;
        const currentlyActive = lastActivityMsRef.current > 0 && elapsedSinceScroll <= SCROLL_ACTIVE_WINDOW_MS;
        setIsScrollingActive(currentlyActive);

        if (currentlyActive) {
          activeAccumulatorMsRef.current += TICK_MS;
          if (activeAccumulatorMsRef.current >= 1000) {
            activeAccumulatorMsRef.current -= 1000;
            return Math.max(0, currentRemaining - 1);
          }
        } else {
          setScrollDirection('idle');
        }

        return currentRemaining;
      });
    }, TICK_MS);

    return () => window.clearInterval(interval);
  }, [target, stage, durations.step2Seconds, requireScroll, blockAdBypass, onSecurityViolation]);

  // Step 3 (Community User's 1 Ad) countdown interval — plays right after Admin Ad finishes
  useEffect(() => {
    if (!target || stage !== 'step3_user_ad') return;
    if (userAdSeconds <= 0) {
      setUserAdRemaining(0);
      return;
    }

    const TICK_MS = 250;
    const interval = window.setInterval(() => {
      if (blockAdBypass) {
        const tickCheck = tamperClockRef.current.checkTick();
        if (tickCheck.tampered) {
          activeAccumulatorMsRef.current = 0;
          setUserAdRemaining(userAdSeconds);
          onSecurityViolation?.({
            eventType: 'ad_bypass',
            reason: tickCheck.reason,
          });
          return;
        }
      }

      setUserAdRemaining((currentRemaining) => {
        if (currentRemaining <= 0) {
          setIsScrollingActive(false);
          return 0;
        }

        if (!requireScroll) {
          setIsScrollingActive(true);
          activeAccumulatorMsRef.current += TICK_MS;
          if (activeAccumulatorMsRef.current >= 1000) {
            activeAccumulatorMsRef.current -= 1000;
            return Math.max(0, currentRemaining - 1);
          }
          return currentRemaining;
        }

        const elapsedSinceScroll = Date.now() - lastActivityMsRef.current;
        const currentlyActive = lastActivityMsRef.current > 0 && elapsedSinceScroll <= SCROLL_ACTIVE_WINDOW_MS;
        setIsScrollingActive(currentlyActive);

        if (currentlyActive) {
          activeAccumulatorMsRef.current += TICK_MS;
          if (activeAccumulatorMsRef.current >= 1000) {
            activeAccumulatorMsRef.current -= 1000;
            return Math.max(0, currentRemaining - 1);
          }
        } else {
          setScrollDirection('idle');
        }

        return currentRemaining;
      });
    }, TICK_MS);

    return () => window.clearInterval(interval);
  }, [target, stage, userAdSeconds, requireScroll, blockAdBypass, onSecurityViolation]);

  // Real scroll handler for Step 2 & Step 3 container
  const handleStep2Scroll = useCallback(() => {
    const el = stage === 'step3_user_ad' ? userAdScrollRef.current : step2ScrollRef.current;
    const activeRemaining = stage === 'step3_user_ad' ? userAdRemaining : step2Remaining;
    if (!el || activeRemaining <= 0) return;

    const currentTop = el.scrollTop;
    const delta = currentTop - lastScrollTopRef.current;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, Math.round((currentTop / maxScroll) * 100)));
    setScrollDepthPct(pct);

    if (Math.abs(delta) >= MIN_SCROLL_DELTA_PX) {
      lastScrollTopRef.current = currentTop;
      lastActivityMsRef.current = Date.now();
      setIsScrollingActive(true);
      setScrollDirection(delta > 0 ? 'down' : 'up');
      setScrollMovesCount((c) => c + 1);
    }
  }, [stage, step2Remaining, userAdRemaining]);

  // Also capture wheel / touch-drag gestures when user reaches top/bottom edge and tries to keep browsing
  const registerBrowseGesture = useCallback(
    (direction: 'down' | 'up') => {
      const activeRemaining = stage === 'step3_user_ad' ? userAdRemaining : step2Remaining;
      if (activeRemaining <= 0) return;
      lastActivityMsRef.current = Date.now();
      setIsScrollingActive(true);
      setScrollDirection(direction);
    },
    [stage, step2Remaining, userAdRemaining]
  );

  const isHumanVerifyCleared =
    !humanVerifyRequired || (humanVerifyStage === 'verified' && humanVerifyWaitLeft === 0);
  const canContinueToVideo = step2Remaining === 0 && isHumanVerifyCleared;

  const scrollToStep2AdBox = useCallback(() => {
    step2AdBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  // Bottom Back button handler -> if Community Post has a User Ad, show User Ad next; otherwise open video!
  const handleBackAndContinueToVideo = () => {
    if (!canContinueToVideo) return;
    if (hasUserAd) {
      enterStep3UserAd();
      return;
    }
    handleAuthorizedProceed(false);
  };

  if (!target) return null;

  const providerLabel =
    target.provider === 'google_drive'
      ? 'Google Drive'
      : target.provider === 'terabox'
      ? 'TeraBox'
      : 'External Mirror';

  const step1ProgressPct =
    durations.step1Seconds > 0
      ? Math.min(100, ((durations.step1Seconds - step1Remaining) / durations.step1Seconds) * 100)
      : 100;

  const step2ProgressPct =
    durations.step2Seconds > 0
      ? Math.min(100, ((durations.step2Seconds - step2Remaining) / durations.step2Seconds) * 100)
      : 100;

  const step3ProgressPct =
    userAdSeconds > 0
      ? Math.min(100, ((userAdSeconds - userAdRemaining) / userAdSeconds) * 100)
      : 100;

  const totalSteps = 1 + (hasStep2 ? 1 : 0) + (hasUserAd ? 1 : 0);
  const currentStepNumber =
    stage === 'step1' ? 1 : stage === 'step2' ? 2 : hasStep2 ? 3 : 2;

  const overallProgressPct =
    totalSteps === 3
      ? stage === 'step1'
        ? step1ProgressPct / 3
        : stage === 'step2'
        ? 33.33 + step2ProgressPct / 3
        : 66.66 + step3ProgressPct / 3
      : totalSteps === 2
      ? stage === 'step1'
        ? step1ProgressPct * 0.5
        : 50 + (hasStep2 ? step2ProgressPct : step3ProgressPct) * 0.5
      : step1ProgressPct;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pre-link sponsor screen"
    >
      <div className="w-full sm:max-w-xl h-[94vh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl">
        {/* Sticky Modal Top Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-b border-slate-200 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Preparing {providerLabel} Link</span>
              {totalSteps > 1 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] font-semibold text-[11px]">
                  ជំហាន {currentStepNumber}/{totalSteps}
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {target.episodeTitle ? `${target.movieTitle} · ${target.episodeTitle}` : target.movieTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Overall Progress Bar */}
        <div className="shrink-0 h-1.5 w-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ease-out ${
              (stage === 'step2' && step2Remaining === 0 && !hasUserAd) ||
              (stage === 'step3_user_ad' && userAdRemaining === 0)
                ? 'bg-emerald-500'
                : (stage === 'step2' || stage === 'step3_user_ad') && requireScroll && !isScrollingActive
                ? 'bg-amber-500'
                : 'bg-[#2AABEE]'
            }`}
            style={{ width: `${overallProgressPct}%` }}
          />
        </div>

        {/* Multi-Step Visual Stepper */}
        {totalSteps > 1 && (
          <div className="shrink-0 px-4 sm:px-5 py-2.5 bg-slate-100/90 dark:bg-[#0E1621]/90 border-b border-slate-200 dark:border-white/10">
            <div className={`grid gap-2 ${totalSteps === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <div
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                  stage === 'step1'
                    ? 'bg-white dark:bg-[#17212B] border-[#2AABEE]/50 text-slate-900 dark:text-white font-semibold'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-medium'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                    stage === 'step1' ? 'bg-[#0088CC] text-white' : 'bg-emerald-500 text-white'
                  }`}
                >
                  {stage !== 'step1' ? '✓' : '1'}
                </span>
                <span className="truncate">
                  Admin Ad ({formatCountdownLabel(durations.step1Seconds)})
                </span>
              </div>

              {hasStep2 && (
                <div
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                    stage === 'step3_user_ad' || (stage === 'step2' && step2Remaining === 0)
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : stage === 'step2'
                      ? 'bg-white dark:bg-[#17212B] border-[#2AABEE]/50 text-slate-900 dark:text-white font-semibold'
                      : 'bg-transparent border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      stage === 'step3_user_ad' || (stage === 'step2' && step2Remaining === 0)
                        ? 'bg-emerald-500 text-white'
                        : stage === 'step2'
                        ? 'bg-[#0088CC] text-white'
                        : 'bg-slate-300 dark:bg-white/15 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {stage === 'step3_user_ad' || (stage === 'step2' && step2Remaining === 0) ? '✓' : '2'}
                  </span>
                  <span className="truncate">
                    ចូលមើល Ads ({formatCountdownLabel(durations.step2Seconds)})
                  </span>
                </div>
              )}

              {hasUserAd && (
                <div
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                    stage === 'step3_user_ad'
                      ? userAdRemaining === 0
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-amber-200 font-semibold'
                      : 'bg-transparent border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      stage === 'step3_user_ad' && userAdRemaining === 0
                        ? 'bg-emerald-500 text-white'
                        : stage === 'step3_user_ad'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-300 dark:bg-white/15 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {stage === 'step3_user_ad' && userAdRemaining === 0 ? '✓' : hasStep2 ? '3' : '2'}
                  </span>
                  <span className="truncate">
                    User Ad ({formatCountdownLabel(userAdSeconds)})
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== STAGE 1: INITIAL PRE-LINK AD SCREEN ==================== */}
        {stage === 'step1' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Status & VIP Skip Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#0E1621] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
                  {step1Remaining > 0 ? (
                    <Timer className="w-5 h-5" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-emerald-500" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {step1Remaining > 0
                      ? `រង់ចាំ ${formatCountdownLabel(step1Remaining)}`
                      : hasStep2
                      ? 'ជំហានទី ១ រួចរាល់ — ចុចបន្តដើម្បីមើល Ads ទី ២'
                      : 'Your video link is ready'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {step1Remaining > 0
                      ? hasStep2
                        ? `បែងចែកពេលវេលា (${durations.splitMode === 'auto_50_50' ? '50% / 50% Auto' : 'Custom'}) · ជួយគាំទ្រ Channel ឥតគិតថ្លៃ`
                        : 'Sponsored message keeps this channel 100% free.'
                      : hasStep2
                      ? `ចុច "Continue to ${providerLabel}" ដើម្បីចូលមើលផ្ទាំងផ្សព្វផ្សាយ (${formatCountdownLabel(durations.step2Seconds)}) រួចចុច Back ទៅមើលរឿង។`
                      : 'Tap below to watch or download on your preferred mirror.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVip();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] transition-colors"
              >
                <Crown className="w-3.5 h-3.5" />
                Skip Ads with VIP
              </button>
            </div>

            {/* Configured Sponsor / Ad / Promo Video Creatives */}
            {preLinkAd && (
              <AdBannerCard
                ad={preLinkAd}
                onClickAd={onClickAd}
                onOpenVip={() => {
                  onClose();
                  onOpenVip();
                }}
              />
            )}

            {preLinkSponsor && (
              <SponsorBannerCard sponsor={preLinkSponsor} onClickSponsor={onClickSponsor} />
            )}

            {preLinkPromo && (
              <PromoVideoCard promo={preLinkPromo} onClickPromo={onClickPromo} />
            )}

            {preLinkDistroKid && (
              <DistroKidPromoCardView
                card={preLinkDistroKid}
                onClickCard={(card) => onClickDistroKidCard?.(card)}
                variant="spotlight"
              />
            )}

            {!preLinkAd && !preLinkSponsor && !preLinkPromo && !preLinkDistroKid && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-6 text-center space-y-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {settings.channelName}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Support the channel by upgrading to Daily or Monthly VIP for instant direct Google Drive &amp; TeraBox links with zero countdown.
                </p>
              </div>
            )}

            {/* Step 1 Action Buttons */}
            <div className="pt-2 space-y-2.5">
              {step1Remaining > 0 ? (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[48px] rounded-xl bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed font-mono tabular-nums"
                >
                  Please wait {formatCountdownLabel(step1Remaining)} before continuing...
                </button>
              ) : hasStep2 ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={enterStep2AdVisit}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold shadow-lg shadow-[#0088CC]/20 transition-colors"
                  >
                    <HardDrive className="w-4 h-4" />
                    Continue to {providerLabel}
                    <ExternalLink className="w-4 h-4" />
                  </button>
                  <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                    ចុចប៊ូតុងខាងលើដើម្បីចូលមើលគេហទំព័រផ្សព្វផ្សាយ {formatCountdownLabel(durations.step2Seconds)} រួចចុច Back ចូលមើលវីដេអូដោយស្វ័យប្រវត្តិ
                  </p>
                </div>
              ) : hasUserAd ? (
                <button
                  type="button"
                  onClick={enterStep3UserAd}
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-lg shadow-amber-500/20 transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  បន្តទៅ Ads អ្នកផុសរឿង ({formatCountdownLabel(userAdSeconds)})
                  <ExternalLink className="w-4 h-4" />
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  {safePrimary ? (
                    <button
                      type="button"
                      onClick={() => handleAuthorizedProceed(false)}
                      className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold transition-colors"
                    >
                      <HardDrive className="w-4 h-4" />
                      Continue to {providerLabel}
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex-1 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs text-center">
                      Primary video URL is not configured yet.
                    </div>
                  )}

                  {safeBackup && (
                    <button
                      type="button"
                      onClick={() => handleAuthorizedProceed(true)}
                      className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-800 dark:text-slate-100 text-sm font-medium whitespace-nowrap transition-colors"
                    >
                      Backup Mirror
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== STAGE 2: AD WEBSITE VISIT WITH SCROLL-REQUIRED TIMER ==================== */}
        {stage === 'step2' && (
          <>
            {/* Sticky Live Engagement & Countdown Status Bar */}
            <div
              className={`shrink-0 px-4 sm:px-5 py-3 border-b transition-colors ${
                canContinueToVideo
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30'
                  : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending'
                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30'
                  : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'waiting'
                  ? 'bg-sky-50 dark:bg-[#0088CC]/15 border-sky-200 dark:border-[#2AABEE]/30'
                  : !requireScroll || isScrollingActive
                  ? 'bg-sky-50 dark:bg-[#0088CC]/15 border-sky-200 dark:border-[#2AABEE]/30'
                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      canContinueToVideo
                        ? 'bg-emerald-500 text-white'
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending'
                        ? 'bg-amber-500 text-slate-950'
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'waiting'
                        ? 'bg-[#0088CC] text-white'
                        : !requireScroll || isScrollingActive
                        ? 'bg-[#0088CC] text-white'
                        : 'bg-amber-500 text-white'
                    }`}
                  >
                    {canContinueToVideo ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending' ? (
                      <ShieldAlert className="w-5 h-5" />
                    ) : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'waiting' ? (
                      <Timer className="w-5 h-5" />
                    ) : !requireScroll || isScrollingActive ? (
                      <PlayCircle className="w-5 h-5" />
                    ) : (
                      <PauseCircle className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {canContinueToVideo
                        ? 'រួចរាល់! សូមចុចប៊ូតុង Back ខាងក្រោម'
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending'
                        ? 'សូមចុចប្រអប់ Verify ក្នុងផ្ទាំង Ads ខាងក្រោម!'
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'waiting'
                        ? `កំពុងផ្ទៀងផ្ទាត់ Verify... សូមរង់ចាំ ${humanVerifyWaitLeft} វិនាទី`
                        : !requireScroll
                        ? `កំពុងមើលគេហទំព័រផ្សព្វផ្សាយ · នៅសល់ ${formatCountdownLabel(step2Remaining)}`
                        : isScrollingActive
                        ? `នាទីកំពុងដើរ! (${scrollDirection === 'up' ? '↑ កំពុងអូសឡើង' : '↓ កំពុងអូសចុះ'})`
                        : 'នាទីត្រូវបានផ្អាក! សូមអូសចុះឡើង (Scroll Down / Up)'}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {canContinueToVideo
                        ? `ចុច Back ដើម្បីចូលទៅ ${providerLabel} ដោយស្វ័យប្រវត្តិ`
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending'
                        ? `ចុច [ ] Verify ក្នុងប្រអប់ Ads ហើយរង់ចាំ ${humanVerifyWaitSeconds}s ទើបអាចចុច Back បាន`
                        : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'waiting'
                        ? `សូមរង់ចាំឱ្យគ្រប់ ${humanVerifyWaitSeconds} វិនាទី (នៅសល់ ${humanVerifyWaitLeft}s)`
                        : requireScroll
                        ? 'សូមអូសមើលព័ត៌មានផ្សព្វផ្សាយខាងក្រោមចុះឡើងដូចមនុស្សពិត ទើបនាទីបន្តដើរ'
                        : 'សូមរង់ចាំបន្តិចដើម្បីបញ្ចប់ការទស្សនាការផ្សព្វផ្សាយ'}
                    </p>
                  </div>
                </div>

                {/* Live Timer Pill */}
                <div
                  className={`px-3 py-1.5 rounded-xl font-mono tabular-nums text-sm font-bold shrink-0 border ${
                    canContinueToVideo
                      ? 'bg-emerald-500 text-white border-emerald-400'
                      : step2Remaining === 0 && humanVerifyRequired && humanVerifyStage === 'pending'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : !requireScroll || isScrollingActive
                      ? 'bg-white dark:bg-[#0E1621] text-[#0088CC] dark:text-[#2AABEE] border-[#2AABEE]/40'
                      : 'bg-white dark:bg-[#0E1621] text-amber-600 dark:text-amber-300 border-amber-400/50'
                  }`}
                >
                  {canContinueToVideo
                    ? '0s ✓'
                    : step2Remaining === 0 && humanVerifyRequired
                    ? humanVerifyStage === 'pending'
                      ? 'Verify'
                      : `${humanVerifyWaitLeft}s`
                    : formatCountdownLabel(step2Remaining)}
                </div>
              </div>

              {/* Scroll Activity Meter */}
              {requireScroll && step2Remaining > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ArrowDownUp className={`w-3.5 h-3.5 ${isScrollingActive ? 'text-emerald-500 animate-bounce' : 'text-amber-500'}`} />
                    {isScrollingActive
                      ? `សកម្មភាពអូសមើល: សកម្ម (${scrollDepthPct}%)`
                      : 'សូមអូសអេក្រង់ចុះក្រោម និងឡើងលើ ដើម្បីឱ្យនាទីដើរ'}
                  </span>
                  <span className="font-mono text-[10px] opacity-80">
                    Scroll: {scrollMovesCount}x
                  </span>
                </div>
              )}
            </div>

            {/* Scrollable Sponsored Website Visit Area */}
            <div
              ref={step2ScrollRef}
              onScroll={handleStep2Scroll}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) >= 4) {
                  registerBrowseGesture(e.deltaY > 0 ? 'down' : 'up');
                }
              }}
              onTouchMove={() => {
                registerBrowseGesture(scrollDirection === 'up' ? 'up' : 'down');
              }}
              className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 scroll-smooth"
            >
              {/* Pointing Character / Symbol Guide DIRECTLY ABOVE the real Ad box */}
              {humanVerifyRequired && (
                <HumanVerifyGuideCard
                  config={settings.humanVerifyGuide}
                  stage={humanVerifyStage}
                  waitSeconds={humanVerifyWaitSeconds}
                  waitLeft={humanVerifyWaitLeft}
                  providerLabel={providerLabel}
                  targetInAdIframe={true}
                  onFocusAdFrame={scrollToStep2AdBox}
                />
              )}

              {/* Simulated In-App Ad Browser Bar + Real Ad Iframe (where user clicks real Verify box!) */}
              {step2AdTarget && (
                <div
                  ref={step2AdBoxRef}
                  className={`rounded-2xl bg-white dark:bg-[#0E1621] overflow-hidden shadow-sm transition-all ${
                    humanVerifyRequired && humanVerifyStage === 'pending'
                      ? 'border-2 border-amber-500 ring-4 ring-amber-500/20'
                      : 'border border-slate-200 dark:border-white/10'
                  }`}
                >
                  {humanVerifyRequired && humanVerifyStage === 'pending' && (
                    <div className="px-3.5 py-2 bg-amber-500 text-slate-950 flex items-center justify-center gap-2 text-xs font-extrabold text-center">
                      <ArrowDown className="w-4 h-4 animate-bounce shrink-0" />
                      <span>
                        សូមចុចប្រអប់ [ ] Verify ក្នុងផ្ទាំង Ads ខាងក្រោមនេះ (Tap Verify inside this Ad)
                      </span>
                      <ArrowDown className="w-4 h-4 animate-bounce shrink-0" />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-100 dark:bg-[#17212B] border-b border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
                      <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                        {extractHostname(step2AdTarget.url)}
                      </span>
                    </div>
                    <a
                      href={step2AdTarget.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (step2AdTarget.adItem) onClickAd(step2AdTarget.adItem);
                        if (step2AdTarget.sponsorItem) onClickSponsor(step2AdTarget.sponsorItem);
                        registerBrowseGesture('down');
                        if (humanVerifyRequired && humanVerifyStage === 'pending') {
                          startRealAdVerifyCountdown();
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0088CC] hover:bg-[#0077B3] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      បើក Website
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Sponsored Banner Header */}
                  <div className="p-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/5">
                    <div className="min-w-0">
                      <div className="text-[11px] uppercase tracking-wider font-semibold text-[#0088CC] dark:text-[#2AABEE]">
                        Sponsored Website Visit
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {step2AdTarget.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {step2AdTarget.subtitle}
                      </p>
                    </div>
                    <a
                      href={step2AdTarget.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (step2AdTarget.adItem) onClickAd(step2AdTarget.adItem);
                        if (step2AdTarget.sponsorItem) onClickSponsor(step2AdTarget.sponsorItem);
                        registerBrowseGesture('down');
                        if (humanVerifyRequired && humanVerifyStage === 'pending') {
                          startRealAdVerifyCountdown();
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/20 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      {step2AdTarget.ctaText}
                    </a>
                  </div>

                  {/* Live Embedded Website Preview (Real AdEx Verify checkbox lives inside this iframe) */}
                  <div
                    onMouseEnter={() => {
                      pointerInsideAdIframeRef.current = true;
                    }}
                    onMouseLeave={() => {
                      pointerInsideAdIframeRef.current = false;
                    }}
                    onTouchStart={() => {
                      pointerInsideAdIframeRef.current = true;
                    }}
                    className="relative w-full h-[360px] sm:h-[400px] bg-slate-100 dark:bg-[#0B121B]"
                  >
                    {!iframeLoaded && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-2 pointer-events-none">
                        <Globe className="w-7 h-7 text-[#2AABEE] animate-pulse" />
                        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          កំពុងផ្ទុកគេហទំព័រផ្សព្វផ្សាយ...
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                          សូមអូសចុះឡើង និងចុចប្រអប់ Verify ក្នុងផ្ទាំង Ads នេះប្រសិនបើមានបង្ហាញ។
                        </p>
                      </div>
                    )}
                    <iframe
                      ref={step2IframeRef}
                      src={step2AdTarget.url}
                      title={step2AdTarget.title}
                      onLoad={() => {
                        setIframeLoaded(true);
                        step2IframeLoadCountRef.current += 1;
                        // When the user clicks real Verify inside ADEX, ADEX redirects the iframe (2nd+ load)
                        if (
                          step2IframeLoadCountRef.current >= 2 &&
                          humanVerifyRequired &&
                          humanVerifyStage === 'pending' &&
                          Date.now() - step2EnteredAtRef.current >= 1000
                        ) {
                          startRealAdVerifyCountdown();
                        }
                      }}
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                      referrerPolicy="no-referrer"
                      className="w-full h-full border-0 relative z-10 bg-white"
                    />
                  </div>

                  <div className="px-3.5 py-2 bg-slate-50 dark:bg-[#17212B]/60 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>ប្រសិនបើគេហទំព័រមិនបង្ហាញក្នុងប្រអប់នេះ អ្នកអាចចុច "បើក Website" ខាងលើ</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {humanVerifyMode === 'auto_detect' && !humanVerifyRequired && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualHumanVerifyTriggered(true);
                            setHumanVerifyStage('pending');
                            setHumanVerifyWaitLeft(humanVerifyWaitSeconds);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold transition-colors"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          ឃើញផ្ទាំង Verify you are human?
                        </button>
                      )}
                      <span className="font-semibold text-[#0088CC] dark:text-[#2AABEE]">↓ អូសចុះក្រោម</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive Reading Prompt Card */}
              <div className="rounded-2xl border border-dashed border-[#2AABEE]/40 bg-[#2AABEE]/5 p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
                  <MousePointerClick className="w-5 h-5" />
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong className="text-slate-900 dark:text-white">ការណែនាំ៖</strong> សូមបន្តអូសចុះក្រោម និងឡើងលើ (Scroll Down / Up) ដើម្បីទស្សនាផ្ទាំងផ្សព្វផ្សាយខាងក្រោមរហូតដល់នាទីអស់ (<span className="font-mono font-bold">0s</span>) បន្ទាប់មកចុចប៊ូតុង <strong className="text-[#0088CC] dark:text-[#2AABEE]">Back</strong> ខាងក្រោមដើម្បីចូលទៅ <strong className="text-slate-900 dark:text-white">{providerLabel}</strong> ដោយស្វ័យប្រវត្តិ។
                </div>
              </div>

              {/* Additional Scrollable Sponsored Ads & Partners (Ensures rich, genuine scroll travel) */}
              {showcaseAds.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    ផ្ទាំងផ្សព្វផ្សាយពិសេស · Featured Promotions
                  </div>
                  {showcaseAds.map((ad) => (
                    <AdBannerCard
                      key={ad.id}
                      ad={ad}
                      onClickAd={(clicked) => {
                        onClickAd(clicked);
                        registerBrowseGesture('down');
                      }}
                      onOpenVip={() => {
                        onClose();
                        onOpenVip();
                      }}
                    />
                  ))}
                </div>
              )}

              {showcaseSponsors.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    ដៃគូឧបត្ថម្ភផ្លូវការ · Official Sponsors
                  </div>
                  {showcaseSponsors.map((sp) => (
                    <SponsorBannerCard
                      key={sp.id}
                      sponsor={sp}
                      onClickSponsor={(clicked) => {
                        onClickSponsor(clicked);
                        registerBrowseGesture('down');
                      }}
                    />
                  ))}
                </div>
              )}

              {/* VIP Zero-Wait Card inside scrollable view */}
              <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-white to-sky-500/10 dark:from-amber-500/15 dark:via-[#0E1621] dark:to-[#0088CC]/15 p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                      <Crown className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        ចង់មើលរឿងភ្លាមៗ គ្មានផ្ទាំង Ads?
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        VIP Member ចុចភ្លាមចូល Google Drive / TeraBox ភ្លាម មិនបាច់រង់ចាំនាទី!
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVip();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold whitespace-nowrap transition-colors"
                  >
                    Upgrade VIP
                  </button>
                </div>
              </div>

              {/* Bottom-of-Scroll Turnaround Prompt */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 text-center space-y-2">
                {step2Remaining > 0 ? (
                  <>
                    <div className="text-xs font-bold text-amber-600 dark:text-amber-300">
                      ⬆️ ដល់ផ្នែកខាងក្រោមហើយ! សូមអូសឡើងលើវិញ (Scroll Up)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      នៅសល់ {formatCountdownLabel(step2Remaining)} ទៀត — សូមបន្តអូសឡើងលើ និងចុះក្រោមដើម្បីបញ្ចប់ការមើល Ads។
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (step2ScrollRef.current) {
                          step2ScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                          registerBrowseGesture('up');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      ↑ ត្រឡប់ឡើងលើ (Scroll Up)
                    </button>
                  </>
                ) : (
                  <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    ✅ ការមើល Ads បានបញ្ចប់! ចុចប៊ូតុង Back ខាងក្រោមដើម្បីចូលទៅ {providerLabel}។
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Bottom Bar with Back -> Auto-Continue to Google Drive */}
            <div className="shrink-0 p-3.5 sm:p-4 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-t border-slate-200 dark:border-white/10 space-y-2">
              {!canContinueToVideo ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStage('step1')}
                    className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Step 1
                  </button>
                  <button
                    type="button"
                    disabled
                    className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-semibold cursor-not-allowed inline-flex items-center justify-center gap-2 font-mono tabular-nums"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {step2Remaining > 0
                      ? requireScroll && !isScrollingActive
                        ? `Back (ផ្អាក ${formatCountdownLabel(step2Remaining)} · អូសចុះឡើង)`
                        : `Back & Continue (${formatCountdownLabel(step2Remaining)})`
                      : humanVerifyStage === 'pending'
                        ? 'សូមចុចប្រអប់ Verify ក្នុងផ្ទាំង Ads ខាងលើជាមុនសិន'
                        : `Verify រង់ចាំ ${humanVerifyWaitLeft}s ទៀត...`}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  {safePrimary ? (
                    <button
                      type="button"
                      onClick={handleBackAndContinueToVideo}
                      className={`flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl text-sm font-bold shadow-lg transition-colors ${
                        hasUserAd
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/25'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/25'
                      }`}
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {hasUserAd
                        ? `បន្តទៅ Ads អ្នកផុសរឿង (${formatCountdownLabel(userAdSeconds)})`
                        : `Back · Continue to ${providerLabel}`}
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex-1 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs text-center">
                      Primary video URL is not configured yet.
                    </div>
                  )}

                  {!hasUserAd && safeBackup && (
                    <button
                      type="button"
                      onClick={() => handleAuthorizedProceed(true)}
                      className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-800 dark:text-slate-100 text-sm font-medium whitespace-nowrap transition-colors"
                    >
                      Backup Mirror
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* ==================== STAGE 3: COMMUNITY CREATOR'S 1 AD (AFTER ADMIN AD) ==================== */}
        {stage === 'step3_user_ad' && hasUserAd && (
          <>
            <div
              className={`shrink-0 px-4 sm:px-5 py-3 border-b transition-colors ${
                userAdRemaining === 0
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30'
                  : !requireScroll || isScrollingActive
                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30'
                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      userAdRemaining === 0
                        ? 'bg-emerald-500 text-white'
                        : !requireScroll || isScrollingActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-amber-600 text-white'
                    }`}
                  >
                    {userAdRemaining === 0 ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : !requireScroll || isScrollingActive ? (
                      <PlayCircle className="w-5 h-5" />
                    ) : (
                      <PauseCircle className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {userAdRemaining === 0
                        ? 'រួចរាល់ទាំងអស់! ចុច Back ដើម្បីចូលមើលរឿង'
                        : !requireScroll
                        ? `Ads អ្នកផុសរឿង · នៅសល់ ${formatCountdownLabel(userAdRemaining)}`
                        : isScrollingActive
                        ? `Ads អ្នកផុសរឿង · នាទីកំពុងដើរ (${formatCountdownLabel(userAdRemaining)})`
                        : 'Ads អ្នកផុសរឿង · សូមអូសចុះឡើង (Scroll Down / Up)'}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {userAdRemaining === 0
                        ? `ចុច Back · Continue to ${providerLabel} ខាងក្រោម`
                        : 'Ads របស់ Admin រួចរាល់ — នេះជា Ads ១ របស់អ្នកផុសរឿងទូទៅ'}
                    </p>
                  </div>
                </div>

                <div
                  className={`px-3 py-1.5 rounded-xl font-mono tabular-nums text-sm font-bold shrink-0 border ${
                    userAdRemaining === 0
                      ? 'bg-emerald-500 text-white border-emerald-400'
                      : 'bg-white dark:bg-[#0E1621] text-amber-600 dark:text-amber-300 border-amber-400/50'
                  }`}
                >
                  {userAdRemaining === 0 ? '0s ✓' : formatCountdownLabel(userAdRemaining)}
                </div>
              </div>
            </div>

            <div
              ref={userAdScrollRef}
              onScroll={handleStep2Scroll}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) >= 4) {
                  registerBrowseGesture(e.deltaY > 0 ? 'down' : 'up');
                }
              }}
              onTouchMove={() => {
                registerBrowseGesture(scrollDirection === 'up' ? 'up' : 'down');
              }}
              className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 scroll-smooth"
            >
              <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0E1621] overflow-hidden shadow-sm">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-amber-500/10 border-b border-amber-500/20">
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate">
                      {extractHostname(safeUserAdUrl)}
                    </span>
                  </div>
                  <a
                    href={safeUserAdUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (target.communityPostId) onClickCommunityUserAd?.(target.communityPostId);
                      registerBrowseGesture('down');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors"
                  >
                    បើក Link Ads
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="p-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/5">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-amber-600 dark:text-amber-400">
                      Creator Sponsored Ad (1 / 1)
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {target.userAdTitle || 'គាំទ្រអ្នកផុសរឿងទូទៅ (Community Creator Ad)'}
                    </h4>
                  </div>
                </div>

                <div className="relative w-full h-[340px] sm:h-[380px] bg-slate-100 dark:bg-[#0B121B]">
                  {!userAdIframeLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-2 pointer-events-none">
                      <Globe className="w-7 h-7 text-amber-400 animate-pulse" />
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        កំពុងផ្ទុកតំណ Ads របស់អ្នកផុសរឿង...
                      </div>
                    </div>
                  )}
                  <iframe
                    src={safeUserAdUrl}
                    title={target.userAdTitle || 'Community Creator Ad'}
                    onLoad={() => setUserAdIframeLoaded(true)}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                    className="w-full h-full border-0 relative z-10 bg-white"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 text-center space-y-1.5">
                {userAdRemaining > 0 ? (
                  <>
                    <div className="text-xs font-bold text-amber-600 dark:text-amber-300">
                      ⬆️ សូមអូសចុះឡើងដើម្បីបញ្ចប់ Ads របស់អ្នកផុស ({formatCountdownLabel(userAdRemaining)})
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      បន្ទាប់ពីគ្រប់នាទី ប៊ូតុង Back · Continue to {providerLabel} នឹងបើកដោយស្វ័យប្រវត្តិ។
                    </p>
                  </>
                ) : (
                  <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    ✅ រួចរាល់! ចុចប៊ូតុង Back ខាងក្រោមដើម្បីចូលមើលរឿងភ្លាមៗ។
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 p-3.5 sm:p-4 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-t border-slate-200 dark:border-white/10">
              {userAdRemaining > 0 ? (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-semibold cursor-not-allowed inline-flex items-center justify-center gap-2 font-mono tabular-nums"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {requireScroll && !isScrollingActive
                    ? `User Ad (ផ្អាក ${formatCountdownLabel(userAdRemaining)} · អូសចុះឡើង)`
                    : `Back & Continue (${formatCountdownLabel(userAdRemaining)})`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAuthorizedProceed(false)}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-lg shadow-emerald-600/25 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back · Continue to {providerLabel}
                  <ExternalLink className="w-4 h-4" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
