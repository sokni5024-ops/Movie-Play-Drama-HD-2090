import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownUp,
  Check,
  CheckCircle2,
  Disc3,
  Edit3,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Split,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteAd,
  deleteDistroKidCard,
  deletePromoVideo,
  deleteSponsor,
  saveChannelSettings,
  upsertAd,
  upsertDistroKidCard,
  upsertPromoVideo,
  upsertSponsor,
} from '../../lib/firestoreService';
import { normalizeEmbedUrl } from '../../lib/imageUtils';
import { generateUniqueCampaignName } from '../../lib/campaignNameGenerator';
import {
  ASSET_IMAGES,
  DEFAULT_AD_ROTATION_CONFIG,
  DEFAULT_HUMAN_VERIFY_GUIDE,
  HUMAN_VERIFY_GUIDE_PRESETS,
  RECOMMENDED_AD_ROTATION_PRESETS,
  STARTER_DISTROKID_CARDS,
} from '../../lib/seedData';
import { BulkMediaImporter } from './BulkMediaImporter';
import { DISTROKID_SIZE_INFO, DistroKidPromoCardView } from '../DistroKidPromoCards';
import { HumanVerifyGuideCard } from '../HumanVerifyGuideCard';
import { computePreLinkStepDurations, formatCountdownLabel } from '../PreLinkAdModal';
import { ImageSourceInput } from '../ImageSourceInput';
import type {
  AdCssAnimation,
  AdItem,
  AdPlacement,
  AdRotationConfig,
  AdSizePreset,
  ChannelSettings,
  DistroKidCardAspectRatio,
  DistroKidCardPlacement,
  DistroKidPromoCard,
  HumanVerifyGuideConfig,
  HumanVerifyGuidePreset,
  PreLinkHumanVerifyMode,
  PreLinkTimerSplitMode,
  PromoPlacement,
  PromoVideoItem,
  SponsorItem,
  SponsorTier,
} from '../../types/models';

interface AdminMonetizationTabProps {
  settings: ChannelSettings;
  ads: AdItem[];
  sponsors: SponsorItem[];
  promoVideos: PromoVideoItem[];
  distroKidCards: DistroKidPromoCard[];
}

const TIMER_QUICK_PRESETS = [
  { label: '10s', seconds: 10 },
  { label: '20s', seconds: 20 },
  { label: '30s', seconds: 30 },
  { label: '1 នាទី (60s)', seconds: 60 },
  { label: '2 នាទី (120s)', seconds: 120 },
  { label: '3 នាទី (180s)', seconds: 180 },
];

export const AdminMonetizationTab: React.FC<AdminMonetizationTabProps> = ({
  settings,
  ads,
  sponsors,
  promoVideos,
  distroKidCards,
}) => {
  const [subTab, setSubTab] = useState<'ads' | 'sponsors' | 'promos' | 'distrokid'>('ads');
  const [countdown, setCountdown] = useState(settings.preLinkCountdownSeconds ?? 10);
  const [autoRedirect, setAutoRedirect] = useState(Boolean(settings.autoRedirectAfterCountdown));
  const [step2Enabled, setStep2Enabled] = useState(settings.preLinkStep2Enabled !== false);
  const [timerSplitMode, setTimerSplitMode] = useState<PreLinkTimerSplitMode>(
    settings.preLinkTimerSplitMode === 'custom' ? 'custom' : 'auto_50_50'
  );
  const [step2Seconds, setStep2Seconds] = useState(settings.preLinkStep2Seconds ?? 10);
  const [requireScroll, setRequireScroll] = useState(settings.preLinkRequireScroll !== false);
  const [step2FallbackUrl, setStep2FallbackUrl] = useState(settings.preLinkStep2FallbackUrl || '');
  const [humanVerifyMode, setHumanVerifyMode] = useState<PreLinkHumanVerifyMode>(
    settings.preLinkHumanVerifyMode || 'always_require'
  );
  const [humanVerifyWaitSeconds, setHumanVerifyWaitSeconds] = useState(
    settings.preLinkHumanVerifyWaitSeconds ?? 10
  );
  const [humanVerifyGuide, setHumanVerifyGuide] = useState<HumanVerifyGuideConfig>({
    ...DEFAULT_HUMAN_VERIFY_GUIDE,
    ...(settings.humanVerifyGuide || {}),
  });
  const [previewVerifyStage, setPreviewVerifyStage] = useState<'pending' | 'waiting' | 'verified'>(
    'pending'
  );
  const [savingTimer, setSavingTimer] = useState(false);
  const [timerSavedNotice, setTimerSavedNotice] = useState(false);

  // Global 5-Minute Auto-Rotation Configuration (shared across all Ads, Sponsors & DistroKid)
  const [rotationConfig, setRotationConfig] = useState<AdRotationConfig>({
    ...DEFAULT_AD_ROTATION_CONFIG,
    ...(settings.adRotationConfig || {}),
  });
  const [savingRotation, setSavingRotation] = useState(false);
  const [rotationSavedNotice, setRotationSavedNotice] = useState(false);
  const [bulkImporterKind, setBulkImporterKind] = useState<'ads' | 'sponsors' | null>(null);

  useEffect(() => {
    setCountdown(settings.preLinkCountdownSeconds ?? 10);
    setAutoRedirect(Boolean(settings.autoRedirectAfterCountdown));
    setStep2Enabled(settings.preLinkStep2Enabled !== false);
    setTimerSplitMode(settings.preLinkTimerSplitMode === 'custom' ? 'custom' : 'auto_50_50');
    setStep2Seconds(settings.preLinkStep2Seconds ?? 10);
    setRequireScroll(settings.preLinkRequireScroll !== false);
    setStep2FallbackUrl(settings.preLinkStep2FallbackUrl || '');
    setHumanVerifyMode(settings.preLinkHumanVerifyMode || 'always_require');
    setHumanVerifyWaitSeconds(settings.preLinkHumanVerifyWaitSeconds ?? 10);
    setHumanVerifyGuide({
      ...DEFAULT_HUMAN_VERIFY_GUIDE,
      ...(settings.humanVerifyGuide || {}),
    });
    setRotationConfig({
      ...DEFAULT_AD_ROTATION_CONFIG,
      ...(settings.adRotationConfig || {}),
    });
  }, [settings]);

  const previewDurations = useMemo(
    () =>
      computePreLinkStepDurations({
        ...settings,
        preLinkCountdownSeconds: countdown,
        preLinkStep2Enabled: step2Enabled,
        preLinkTimerSplitMode: timerSplitMode,
        preLinkStep2Seconds: step2Seconds,
      }),
    [settings, countdown, step2Enabled, timerSplitMode, step2Seconds]
  );

  const allExistingCampaignNames = useMemo(
    () => [...ads.map((a) => a.title), ...sponsors.map((s) => s.name)].filter(Boolean),
    [ads, sponsors]
  );

  // Ad Form
  const [adForm, setAdForm] = useState<Omit<AdItem, 'createdAt' | 'updatedAt'> | null>(null);
  const [adIsNew, setAdIsNew] = useState(true);

  // Sponsor Form
  const [sponsorForm, setSponsorForm] = useState<Omit<SponsorItem, 'createdAt' | 'updatedAt'> | null>(null);
  const [sponsorIsNew, setSponsorIsNew] = useState(true);

  // Promo Video Form
  const [promoForm, setPromoForm] = useState<Omit<PromoVideoItem, 'createdAt' | 'updatedAt'> | null>(null);
  const [promoIsNew, setPromoIsNew] = useState(true);

  // DistroKid Promo Card Form
  const [dkForm, setDkForm] = useState<Omit<DistroKidPromoCard, 'createdAt' | 'updatedAt'> | null>(null);
  const [dkIsNew, setDkIsNew] = useState(true);

  const [savingItem, setSavingItem] = useState(false);

  const handleSavePreLinkTimer = async () => {
    setSavingTimer(true);
    setTimerSavedNotice(false);
    try {
      await saveChannelSettings({
        ...settings,
        preLinkCountdownSeconds: Math.max(0, Math.min(600, Math.floor(Number(countdown) || 0))),
        autoRedirectAfterCountdown: autoRedirect,
        preLinkStep2Enabled: step2Enabled,
        preLinkTimerSplitMode: timerSplitMode,
        preLinkStep2Seconds: Math.max(0, Math.min(600, Math.floor(Number(step2Seconds) || 0))),
        preLinkRequireScroll: requireScroll,
        preLinkStep2FallbackUrl: step2FallbackUrl.trim(),
        preLinkHumanVerifyMode: humanVerifyMode,
        preLinkHumanVerifyWaitSeconds: Math.max(
          3,
          Math.min(120, Math.floor(Number(humanVerifyWaitSeconds) || 10))
        ),
        humanVerifyGuide: {
          enabled: humanVerifyGuide.enabled !== false,
          preset: humanVerifyGuide.preset || 'character_guide',
          customSymbol: (humanVerifyGuide.customSymbol || '👉').trim().slice(0, 16) || '👉',
          customImageUrl: (humanVerifyGuide.customImageUrl || '').trim(),
          khmerHeadline:
            humanVerifyGuide.khmerHeadline.trim() || DEFAULT_HUMAN_VERIFY_GUIDE.khmerHeadline,
          khmerCondition:
            humanVerifyGuide.khmerCondition.trim() || DEFAULT_HUMAN_VERIFY_GUIDE.khmerCondition,
          englishHeadline:
            humanVerifyGuide.englishHeadline.trim() || DEFAULT_HUMAN_VERIFY_GUIDE.englishHeadline,
          englishCondition:
            humanVerifyGuide.englishCondition.trim() || DEFAULT_HUMAN_VERIFY_GUIDE.englishCondition,
        },
      });
      setTimerSavedNotice(true);
      window.setTimeout(() => setTimerSavedNotice(false), 3000);
    } finally {
      setSavingTimer(false);
    }
  };

  const handleSaveRotationConfig = async () => {
    setSavingRotation(true);
    setRotationSavedNotice(false);
    try {
      await saveChannelSettings({
        ...settings,
        adRotationConfig: {
          ...rotationConfig,
          intervalMinutes: Math.max(1, Math.min(1440, Math.floor(Number(rotationConfig.intervalMinutes) || 5))),
        },
      });
      setRotationSavedNotice(true);
      window.setTimeout(() => setRotationSavedNotice(false), 3000);
    } finally {
      setSavingRotation(false);
    }
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adForm || !adForm.title.trim() || !adForm.targetUrl.trim()) return;
    setSavingItem(true);
    try {
      await upsertAd({ ...adForm, requiresHumanVerify: true }, adIsNew);
      setAdForm(null);
    } finally {
      setSavingItem(false);
    }
  };

  const handleSaveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorForm || !sponsorForm.name.trim() || !sponsorForm.targetUrl.trim()) return;
    setSavingItem(true);
    try {
      await upsertSponsor(sponsorForm, sponsorIsNew);
      setSponsorForm(null);
    } finally {
      setSavingItem(false);
    }
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm || !promoForm.title.trim() || !promoForm.videoUrl.trim()) return;
    setSavingItem(true);
    try {
      const autoEmbed =
        normalizeEmbedUrl(promoForm.embedUrl) || normalizeEmbedUrl(promoForm.videoUrl);
      await upsertPromoVideo(
        {
          ...promoForm,
          embedUrl: autoEmbed || promoForm.embedUrl?.trim() || '',
        },
        promoIsNew
      );
      setPromoForm(null);
    } finally {
      setSavingItem(false);
    }
  };

  const handleSaveDistroKid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dkForm || !dkForm.title.trim() || !dkForm.imageUrl.trim() || !dkForm.primaryUrl.trim()) {
      return;
    }
    setSavingItem(true);
    try {
      await upsertDistroKidCard(dkForm, dkIsNew);
      setDkForm(null);
    } finally {
      setSavingItem(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* ==================== GLOBAL 5-MIN AUTO-ROTATION CARD (ALL ADS & SPONSORS) ==================== */}
      <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/[0.06] via-white to-[#2AABEE]/[0.05] dark:from-emerald-500/10 dark:via-[#17212B] dark:to-[#2AABEE]/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                ប្តូររូបភាព Banner &amp; Random Ads / Sponsor ស្វ័យប្រវត្តិ (កំណត់តែម្តង · ប្រើរួមទាំងអស់)
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                ប្តូររូបភាព Banner និង Random តំណ Ads / Sponsor ស្វ័យប្រវត្តិរៀងរាល់ <strong>{rotationConfig.intervalMinutes} នាទីម្តង</strong> ដើម្បីកុំឱ្យ User ធុញទ្រាន់នឹងរូបភាពដដែលៗ!
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-emerald-500/35 bg-white dark:bg-[#0E1621] text-xs font-bold cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={rotationConfig.enabled}
              onChange={(e) => setRotationConfig({ ...rotationConfig, enabled: e.target.checked })}
              className="accent-emerald-600"
            />
            <span>បើក Auto-Rotate</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-white/80 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800 dark:text-white">
                រយៈពេលប្តូរស្វ័យប្រវត្តិ (សេរី ឬ តាមការ Recommend)
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={rotationConfig.intervalMinutes}
                  onChange={(e) =>
                    setRotationConfig({
                      ...rotationConfig,
                      intervalMinutes: Math.max(1, Math.min(1440, Number(e.target.value) || 5)),
                    })
                  }
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B] font-mono text-xs font-bold"
                />
                <span className="text-slate-500 font-semibold">នាទី</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RECOMMENDED_AD_ROTATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => setRotationConfig({ ...rotationConfig, intervalMinutes: preset.minutes })}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                    rotationConfig.intervalMinutes === preset.minutes
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B] text-slate-600 dark:text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/80 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800 dark:text-white">របៀបប្តូរ (Rotation Mode)</span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setRotationConfig({ ...rotationConfig, mode: 'random' })}
                  className={`px-3 py-1 font-semibold ${
                    rotationConfig.mode === 'random'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-50 dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Random (ណែនាំ)
                </button>
                <button
                  type="button"
                  onClick={() => setRotationConfig({ ...rotationConfig, mode: 'sequential' })}
                  className={`px-3 py-1 font-semibold ${
                    rotationConfig.mode === 'sequential'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-50 dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  តាមលំដាប់ (Sequential)
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotationConfig.applyToAds}
                  onChange={(e) => setRotationConfig({ ...rotationConfig, applyToAds: e.target.checked })}
                  className="accent-emerald-600"
                />
                <span>Ads ទាំងអស់</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotationConfig.applyToSponsors}
                  onChange={(e) =>
                    setRotationConfig({ ...rotationConfig, applyToSponsors: e.target.checked })
                  }
                  className="accent-emerald-600"
                />
                <span>Sponsors ទាំងអស់</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotationConfig.applyToDistroKid}
                  onChange={(e) =>
                    setRotationConfig({ ...rotationConfig, applyToDistroKid: e.target.checked })
                  }
                  className="accent-emerald-600"
                />
                <span>DistroKid Cards</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotationConfig.rotateImages}
                  onChange={(e) =>
                    setRotationConfig({ ...rotationConfig, rotateImages: e.target.checked })
                  }
                  className="accent-emerald-600"
                />
                <span>ប្តូររូបភាព</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotationConfig.rotateLinks}
                  onChange={(e) =>
                    setRotationConfig({ ...rotationConfig, rotateLinks: e.target.checked })
                  }
                  className="accent-emerald-600"
                />
                <span>ប្តូរតំណ Link</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {rotationSavedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              បានរក្សាទុកការកំណត់ Auto-Rotate!
            </span>
          )}
          <button
            type="button"
            disabled={savingRotation}
            onClick={() => void handleSaveRotationConfig()}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors"
          >
            {savingRotation ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក Auto-Rotate ទាំងអស់'}
          </button>
        </div>
      </div>

      {/* 2-Step Pre-Link & Ad Website Visit Timer Configuration */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Pre-Link Ads &amp; Step 2 Website Visit Timer
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                កំណត់ពេលវេលា Ads ដំបូង + ជំហានទី ២ ចូលមើល Website Ads ពេល User ចុច Continue to Google Drive (VIP រំលងភ្លាមៗ)។
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs font-semibold cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={step2Enabled}
              onChange={(e) => setStep2Enabled(e.target.checked)}
              className="accent-[#0088CC]"
            />
            <span>បើកជំហានទី ២ (ចូលមើល Website Ads)</span>
          </label>
        </div>

        {/* Split Mode Selector */}
        {step2Enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setTimerSplitMode('auto_50_50')}
              className={`text-left p-3 rounded-xl border transition-colors ${
                timerSplitMode === 'auto_50_50'
                  ? 'border-[#0088CC] bg-[#2AABEE]/10'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Split className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                បែងចែក 50% ម្នាក់ដោយស្វ័យប្រវត្តិ (Recommended)
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                បញ្ចូលពេលវេលាសរុបតែម្តង ប្រព័ន្ធនឹងបែងចែក 50% សម្រាប់ Ads ដំបូង និង 50% សម្រាប់ Website Ads ទី ២ ដោយស្វ័យប្រវត្តិ។
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTimerSplitMode('custom')}
              className={`text-left p-3 rounded-xl border transition-colors ${
                timerSplitMode === 'custom'
                  ? 'border-[#0088CC] bg-[#2AABEE]/10'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Timer className="w-4 h-4 text-amber-500" />
                កំណត់វិនាទី / នាទីដោយសេរី (Custom)
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                កំណត់រយៈពេល Ads ដំបូង និងរយៈពេល Website Ads ទី ២ ដាច់ដោយឡែកពីគ្នាតាមចិត្ត (រហូតដល់ 10 នាទី)។
              </p>
            </button>
          </div>
        )}

        {/* Duration Inputs & Presets */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span className="block text-slate-600 dark:text-slate-300">
                {step2Enabled && timerSplitMode === 'auto_50_50'
                  ? 'ពេលវេលាសរុប (វិនាទី · 0-600s)'
                  : 'ជំហានទី ១ · Ads ដំបូង (វិនាទី · 0-600s)'}
              </span>
              <input
                type="number"
                min={0}
                max={600}
                value={countdown}
                onChange={(e) => setCountdown(Math.max(0, Math.min(600, Number(e.target.value) || 0)))}
                className="w-28 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-sm font-semibold"
              />
            </label>

            {step2Enabled && timerSplitMode === 'custom' && (
              <label className="space-y-1 text-xs font-medium">
                <span className="block text-slate-600 dark:text-slate-300">
                  ជំហានទី ២ · ចូលមើល Website Ads (វិនាទី · 0-600s)
                </span>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={step2Seconds}
                  onChange={(e) => setStep2Seconds(Math.max(0, Math.min(600, Number(e.target.value) || 0)))}
                  className="w-28 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-sm font-semibold"
                />
              </label>
            )}

            {/* Live Split Breakdown Preview */}
            <div className="flex-1 min-w-[220px] flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 text-xs">
              <span className="font-semibold text-slate-500 dark:text-slate-400">សង្ខេប:</span>
              <span className="px-2 py-0.5 rounded-md bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] font-mono font-bold">
                ជំហាន 1: {formatCountdownLabel(previewDurations.step1Seconds)}
              </span>
              {previewDurations.step2Enabled && (
                <>
                  <span className="text-slate-400">+</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                    ជំហាន 2 (Ads Visit): {formatCountdownLabel(previewDurations.step2Seconds)}
                  </span>
                </>
              )}
              <span className="text-slate-400">=</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                សរុប {formatCountdownLabel(previewDurations.totalSeconds)}
              </span>
            </div>
          </div>

          {/* Quick Duration Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">កំណត់រហ័ស:</span>
            {TIMER_QUICK_PRESETS.map((preset) => (
              <button
                key={preset.seconds}
                type="button"
                onClick={() => {
                  setCountdown(preset.seconds);
                  if (timerSplitMode === 'custom') {
                    setStep2Seconds(preset.seconds);
                  }
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-[#0088CC] text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scroll Condition + Fallback URL + Save */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          <div className="space-y-2">
            {step2Enabled && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireScroll}
                  onChange={(e) => setRequireScroll(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                    <ArrowDownUp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                    តម្រូវឱ្យ User អូសចុះឡើង (Scroll Down / Up) ទើបនាទីដើរ
                  </span>
                  <span className="block text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    ប្រសិនបើ User មិនអូសមើលការផ្សព្វផ្សាយចុះឡើងដូចមនុស្សពិតទេ នាទីនឹងផ្អាកដោយស្វ័យប្រវត្តិ។
                  </span>
                </span>
              </label>
            )}

            {step2Enabled && (
              <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-50/70 dark:bg-[#0088CC]/10 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                  លក្ខខណ្ឌ "Verify you are human" (រង់ចាំ {humanVerifyWaitSeconds}s ក្រោយចុច Verify)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="text-[11px] space-y-1">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">របៀបដំណើរការ</span>
                    <select
                      value={humanVerifyMode}
                      onChange={(e) => setHumanVerifyMode(e.target.value as PreLinkHumanVerifyMode)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs font-medium"
                    >
                      <option value="auto_detect">Auto-Detect (ណែនាំ · ទាល់តែមាន Verify ទើបជាប់ 10s)</option>
                      <option value="always_require">Always Require (តម្រូវ Verify គ្រប់ Ads)</option>
                      <option value="off">Off (បិទ)</option>
                    </select>
                  </label>
                  <label className="text-[11px] space-y-1">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">រយៈពេលរង់ចាំក្រោយចុច Verify (វិនាទី)</span>
                    <input
                      type="number"
                      min={3}
                      max={120}
                      value={humanVerifyWaitSeconds}
                      onChange={(e) =>
                        setHumanVerifyWaitSeconds(Math.max(3, Math.min(120, Number(e.target.value) || 10)))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-xs font-bold"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  បើ Ads មានផ្ទាំង Verify you are human User ដាច់ខាតត្រូវចុច Verify ហើយរង់ចាំ {humanVerifyWaitSeconds}s ទើបចុច Back · Continue បាន។ បើគ្មានទេ ចុច Back បានធម្មតា។
                </p>
              </div>
            )}

            <label className="inline-flex items-center gap-2 px-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRedirect}
                onChange={(e) => setAutoRedirect(e.target.checked)}
                className="accent-[#0088CC]"
              />
              <span>Auto-advance / Auto-open link after Step 1 countdown finishes</span>
            </label>
          </div>

          <div className="space-y-2.5">
            {step2Enabled && (
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#0088CC] dark:text-[#2AABEE]" />
                  Fallback Step 2 Ad Website URL (ជម្រើសបន្ថែម)
                </span>
                <input
                  type="url"
                  value={step2FallbackUrl}
                  onChange={(e) => setStep2FallbackUrl(e.target.value)}
                  placeholder="https://your-ad-landing-page.com (ប្រើពេលគ្មាន Ad URL)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
                />
              </label>
            )}

            <div className="flex items-center justify-end gap-3">
              {timerSavedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  បានរក្សាទុក!
                </span>
              )}
              <button
                type="button"
                disabled={savingTimer}
                onClick={() => void handleSavePreLinkTimer()}
                className="px-5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold whitespace-nowrap shadow-sm transition-colors"
              >
                {savingTimer ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ Timer & Verify Guide'}
              </button>
            </div>
          </div>
        </div>

        {/* Pointing Character / Symbol & Bilingual Speech Bubble Customizer */}
        {step2Enabled && humanVerifyMode !== 'off' && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-50/40 dark:bg-[#0E1621] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    តួអង្គចង្អុលប្រអប់ Verify &amp; អក្សរណែនាំលើក្បាល (Khmer + English)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    កំណត់ដោយសេរី៖ ជ្រើសតួអង្គ និមិត្តសញ្ញា Emoji ឬ Upload រូបតួអង្គផ្ទាល់ខ្លួន ព្រមទាំងកែអក្សរណែនាំលើក្បាលទាំងខ្មែរ និង English។
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={humanVerifyGuide.enabled}
                    onChange={(e) =>
                      setHumanVerifyGuide((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="accent-amber-500"
                  />
                  <span>បង្ហាញតួអង្គណែនាំ</span>
                </label>

                <button
                  type="button"
                  onClick={() => setHumanVerifyGuide({ ...DEFAULT_HUMAN_VERIFY_GUIDE })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-amber-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  លំនាំដើម (ណែនាំ)
                </button>
              </div>
            </div>

            {humanVerifyGuide.enabled && (
              <div className="space-y-4">
                {/* 8-option Character / Symbol / Custom selector */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    ជ្រើសរើសតួអង្គ ឬ និមិត្តសញ្ញាចង្អុល (Character / Symbol Preset)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {HUMAN_VERIFY_GUIDE_PRESETS.map((opt) => {
                      const active = humanVerifyGuide.preset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setHumanVerifyGuide((prev) => ({
                              ...prev,
                              preset: opt.id as HumanVerifyGuidePreset,
                            }))
                          }
                          className={`text-left p-2.5 rounded-xl border transition-all ${
                            active
                              ? 'border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/50'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-amber-400/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#0088CC] dark:text-[#2AABEE]">
                              {opt.previewBadge}
                            </span>
                            {active && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white mt-1 leading-tight">
                            {opt.labelKh}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {opt.labelEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Symbol Input */}
                {humanVerifyGuide.preset === 'custom_symbol' && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="text-xs space-y-1">
                        <span className="block font-semibold text-slate-700 dark:text-slate-200">
                          បញ្ចូល Emoji ឬ និមិត្តសញ្ញាសេរី
                        </span>
                        <input
                          type="text"
                          maxLength={16}
                          value={humanVerifyGuide.customSymbol || ''}
                          onChange={(e) =>
                            setHumanVerifyGuide((prev) => ({
                              ...prev,
                              customSymbol: e.target.value,
                            }))
                          }
                          placeholder="👉"
                          className="w-36 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-base font-bold text-center"
                        />
                      </label>
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          ជ្រើសរហ័ស:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {['👉', '👇', '🛡️', '🎬', '🤖', '⭐', '✅', '🔔'].map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              onClick={() =>
                                setHumanVerifyGuide((prev) => ({ ...prev, customSymbol: sym }))
                              }
                              className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition-colors ${
                                humanVerifyGuide.customSymbol === sym
                                  ? 'border-amber-500 bg-amber-500/15'
                                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-amber-400'
                              }`}
                            >
                              {sym}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Custom Character Image URL / Upload */}
                {humanVerifyGuide.preset === 'custom_image' && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]">
                    <ImageSourceInput
                      label="រូបភាពតួអង្គផ្ទាល់ខ្លួន (Character Image URL ឬ Upload ហ្វ្រី)"
                      value={humanVerifyGuide.customImageUrl || ''}
                      onChange={(val) =>
                        setHumanVerifyGuide((prev) => ({ ...prev, customImageUrl: val }))
                      }
                      maxWidth={400}
                      maxHeight={400}
                    />
                  </div>
                )}

                {/* Bilingual Speech Bubble Text Fields */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] space-y-2">
                    <div className="text-[11px] font-bold text-slate-800 dark:text-white">
                      អក្សរភាសាខ្មែរ (លើក្បាលតួអង្គ)
                    </div>
                    <label className="block space-y-1 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">ចំណងជើងខ្លី (Khmer Headline)</span>
                      <input
                        type="text"
                        maxLength={220}
                        value={humanVerifyGuide.khmerHeadline}
                        onChange={(e) =>
                          setHumanVerifyGuide((prev) => ({ ...prev, khmerHeadline: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs font-semibold"
                      />
                    </label>
                    <label className="block space-y-1 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        លក្ខខណ្ឌច្បាស់លាស់ (ប្រើ {'{seconds}'} សម្រាប់វិនាទីរង់ចាំ)
                      </span>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={humanVerifyGuide.khmerCondition}
                        onChange={(e) =>
                          setHumanVerifyGuide((prev) => ({ ...prev, khmerCondition: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
                      />
                    </label>
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] space-y-2">
                    <div className="text-[11px] font-bold text-[#0088CC] dark:text-[#2AABEE]">
                      English Instructions (Above Character Head)
                    </div>
                    <label className="block space-y-1 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">English Headline</span>
                      <input
                        type="text"
                        maxLength={220}
                        value={humanVerifyGuide.englishHeadline}
                        onChange={(e) =>
                          setHumanVerifyGuide((prev) => ({
                            ...prev,
                            englishHeadline: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs font-semibold"
                      />
                    </label>
                    <label className="block space-y-1 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        English Conditions (use {'{seconds}'} for wait seconds)
                      </span>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={humanVerifyGuide.englishCondition}
                        onChange={(e) =>
                          setHumanVerifyGuide((prev) => ({
                            ...prev,
                            englishCondition: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
                      />
                    </label>
                  </div>
                </div>

                {/* Live Interactive Preview */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      មើលទម្រង់ជាក់ស្តែង (Live Interactive Preview)
                    </span>
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
                      {(
                        [
                          { id: 'pending', label: '1. Pending' },
                          { id: 'waiting', label: '2. Waiting' },
                          { id: 'verified', label: '3. Verified' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setPreviewVerifyStage(st.id)}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                            previewVerifyStage === st.id
                              ? 'bg-[#0088CC] text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <HumanVerifyGuideCard
                    config={humanVerifyGuide}
                    stage={previewVerifyStage}
                    waitSeconds={humanVerifyWaitSeconds}
                    waitLeft={Math.max(1, Math.ceil(humanVerifyWaitSeconds / 2))}
                    providerLabel="Google Drive"
                    previewMode
                    onClickVerify={() =>
                      setPreviewVerifyStage((prev) =>
                        prev === 'pending' ? 'waiting' : prev === 'waiting' ? 'verified' : 'pending'
                      )
                    }
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
          {(
            [
              { id: 'ads', label: `Unlimited Ads (${ads.length})` },
              { id: 'sponsors', label: `Sponsors (${sponsors.length})` },
              { id: 'promos', label: `Promo Videos (${promoVideos.length})` },
              { id: 'distrokid', label: `DistroKid Cards (${distroKidCards.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                subTab === tab.id
                  ? tab.id === 'distrokid'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0088CC] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(subTab === 'ads' || subTab === 'sponsors') && (
            <button
              type="button"
              onClick={() =>
                setBulkImporterKind((prev) => (prev === subTab ? null : subTab))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap min-h-[42px]"
            >
              <Archive className="w-4 h-4" />
              Bulk Import (Links · .txt · Folder · ZIP/RAR)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBulkImporterKind(null);
              if (subTab === 'ads') {
                setAdIsNew(true);
                setAdForm({
                  id: '',
                  title: generateUniqueCampaignName({
                    kind: 'ads',
                    placement: 'pre_link',
                    existingNames: allExistingCampaignNames,
                  }),
                  imageUrl: '',
                  imagePool: [],
                  targetUrl: 'https://',
                  linkPool: [],
                  ctaText: 'Visit Now',
                  sizePreset: '728x90',
                  customWidth: 0,
                  customHeight: 0,
                  placement: 'pre_link',
                  inFeedInterval: 3,
                  cssAnimation: 'none',
                  isActive: true,
                  startDate: '',
                  endDate: '',
                  requiresHumanVerify: true,
                  clicks: 0,
                });
              } else if (subTab === 'sponsors') {
                setSponsorIsNew(true);
                setSponsorForm({
                  id: '',
                  name: generateUniqueCampaignName({
                    kind: 'sponsors',
                    placement: 'pre_link',
                    sponsorTier: 'gold',
                    existingNames: allExistingCampaignNames,
                  }),
                  tagline: '',
                  tier: 'gold',
                  imageUrl: '',
                  imagePool: [],
                  targetUrl: 'https://',
                  linkPool: [],
                  sizePreset: 'full_width',
                  customWidth: 0,
                  customHeight: 0,
                  placement: 'pre_link',
                  inFeedInterval: 3,
                  isActive: true,
                  clicks: 0,
                });
              } else if (subTab === 'promos') {
                setPromoIsNew(true);
                setPromoForm({
                  id: '',
                  title: '',
                  description: '',
                  videoUrl: 'https://',
                  embedUrl: '',
                  thumbnailUrl: '',
                  placement: 'both',
                  isActive: true,
                  clicks: 0,
                });
              } else {
                setDkIsNew(true);
                setDkForm({
                  id: '',
                  title: '',
                  artistName: '',
                  badgeText: 'NEW RELEASE',
                  ctaText: 'Listen Now / DistroKid Link',
                  imageUrl: ASSET_IMAGES.distroKidPromoSample,
                  aspectRatio: '9:16',
                  customWidth: 0,
                  customHeight: 0,
                  primaryUrl: 'https://distrokid.com/hyperfollow/',
                  spotifyUrl: '',
                  appleMusicUrl: '',
                  youtubeUrl: '',
                  placement: 'all',
                  inFeedInterval: 4,
                  cssAnimation: 'none',
                  startDate: '',
                  endDate: '',
                  isActive: true,
                  clicks: 0,
                });
              }
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-semibold whitespace-nowrap min-h-[42px] ${
              subTab === 'distrokid'
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-[#0088CC] hover:bg-[#0077B3]'
            }`}
          >
            <Plus className="w-4 h-4" />
            Add{' '}
            {subTab === 'ads'
              ? 'Ad'
              : subTab === 'sponsors'
              ? 'Sponsor'
              : subTab === 'promos'
              ? 'Promo Video'
              : 'DistroKid Card'}
          </button>
        </div>
      </div>

      {/* Bulk Importer Panel (Ads or Sponsors) */}
      {bulkImporterKind && (subTab === 'ads' || subTab === 'sponsors') && (
        <BulkMediaImporter
          kind={subTab}
          existingNames={allExistingCampaignNames}
          onDone={() => setBulkImporterKind(null)}
          onCancel={() => setBulkImporterKind(null)}
        />
      )}

      {/* ==================== ADS TAB ==================== */}
      {subTab === 'ads' && (
        <div className="space-y-4">
          {adForm && (
            <form
              onSubmit={handleSaveAd}
              className="rounded-2xl border border-[#2AABEE]/40 bg-white dark:bg-[#17212B] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                <h4 className="text-sm font-semibold">{adIsNew ? 'Create Ad Creative' : 'Edit Ad'}</h4>
                <button type="button" onClick={() => setAdForm(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    required
                    value={adForm.title}
                    onChange={(e) => setAdForm({ ...adForm, title: e.target.value })}
                    placeholder="Ad Title *"
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAdForm({
                        ...adForm,
                        title: generateUniqueCampaignName({
                          kind: 'ads',
                          urls: adForm.targetUrl ? [adForm.targetUrl] : [],
                          imageHints:
                            adForm.imageUrl && !adForm.imageUrl.startsWith('data:')
                              ? [adForm.imageUrl]
                              : [],
                          placement: adForm.placement,
                          existingNames: allExistingCampaignNames,
                        }),
                      })
                    }
                    title="បង្កើតឈ្មោះ Campaign ថ្មីមិនជាន់គ្នា"
                    className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    បង្កើតថ្មី
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={adForm.targetUrl}
                  onChange={(e) => setAdForm({ ...adForm, targetUrl: e.target.value })}
                  placeholder="Target URL (https://... or #vip) *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="text"
                  value={adForm.ctaText || ''}
                  onChange={(e) => setAdForm({ ...adForm, ctaText: e.target.value })}
                  placeholder="CTA Button Label (e.g. Visit Now)"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <select
                  value={adForm.placement}
                  onChange={(e) => setAdForm({ ...adForm, placement: e.target.value as AdPlacement })}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="pre_link">Placement: Pre-Link Ad Screen</option>
                  <option value="top_banner">Placement: Top Banner</option>
                  <option value="in_feed">Placement: In-Feed (every N posts)</option>
                  <option value="sticky_bottom">Placement: Sticky Bottom</option>
                  <option value="popup">Placement: Popup Modal</option>
                </select>
                <select
                  value={adForm.sizePreset}
                  onChange={(e) => setAdForm({ ...adForm, sizePreset: e.target.value as AdSizePreset })}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="full_width">Size: Full-Width</option>
                  <option value="728x90">Size: 728 × 90 Leaderboard</option>
                  <option value="300x250">Size: 300 × 250 Medium Rectangle</option>
                  <option value="320x50">Size: 320 × 50 Mobile Banner</option>
                  <option value="square">Size: Square</option>
                  <option value="popup">Size: Popup</option>
                  <option value="custom">Size: Custom Width × Height</option>
                </select>
                <select
                  value={adForm.cssAnimation || 'none'}
                  onChange={(e) => setAdForm({ ...adForm, cssAnimation: e.target.value as AdCssAnimation })}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="none">Animation: None</option>
                  <option value="subtle_pulse">Animation: Subtle Pulse</option>
                  <option value="float">Animation: Gentle Float</option>
                  <option value="shimmer">Animation: Shimmer Sweep</option>
                </select>
              </div>

              {adForm.sizePreset === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    value={adForm.customWidth || 0}
                    onChange={(e) => setAdForm({ ...adForm, customWidth: Number(e.target.value) })}
                    placeholder="Custom Width (px)"
                    className="px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                  <input
                    type="number"
                    value={adForm.customHeight || 0}
                    onChange={(e) => setAdForm({ ...adForm, customHeight: Number(e.target.value) })}
                    placeholder="Custom Height (px)"
                    className="px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {adForm.placement === 'in_feed' && (
                  <label className="text-xs space-y-1">
                    <span className="text-slate-500">Show every N posts</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={adForm.inFeedInterval || 3}
                      onChange={(e) => setAdForm({ ...adForm, inFeedInterval: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                    />
                  </label>
                )}
                <label className="text-xs space-y-1">
                  <span className="text-slate-500">Schedule Start (optional)</span>
                  <input
                    type="date"
                    value={adForm.startDate || ''}
                    onChange={(e) => setAdForm({ ...adForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500">Schedule End (optional)</span>
                  <input
                    type="date"
                    value={adForm.endDate || ''}
                    onChange={(e) => setAdForm({ ...adForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                </label>
              </div>

              <ImageSourceInput
                label="Banner Image or Animated .gif (URL or Free Upload)"
                value={adForm.imageUrl || ''}
                onChange={(val) => setAdForm({ ...adForm, imageUrl: val })}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={adForm.isActive}
                      onChange={(e) => setAdForm({ ...adForm, isActive: e.target.checked })}
                    />
                    <span>Active</span>
                  </label>
                  <div className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 border border-emerald-500/35 px-2.5 py-1.5 rounded-lg select-none">
                    <span className="w-4 h-4 rounded bg-emerald-500 text-white inline-flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span>Ads នេះមានផ្ទាំង Verify you are human (តម្រូវចុច Verify + រង់ចាំ {humanVerifyWaitSeconds}s)</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-[10px] font-bold">
                      <Lock className="w-2.5 h-2.5" />
                      Lock ✓ ដំណើរការស្រាប់
                    </span>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 rounded-xl bg-[#0088CC] text-white text-sm font-semibold"
                >
                  {savingItem ? 'Saving...' : 'Save Ad'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] divide-y divide-slate-200 dark:divide-white/10">
            {ads.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No ads created yet.</div>
            ) : (
              ads.map((ad) => (
                <div key={ad.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {ad.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                      <span>
                        {ad.placement} · {ad.sizePreset} · {ad.clicks.toLocaleString()} clicks ·{' '}
                      </span>
                      <span className={ad.isActive ? 'text-emerald-500' : 'text-slate-400'}>
                        {ad.isActive ? 'Active' : 'Paused'}
                      </span>
                      {((ad.imagePool?.length || 0) > 0 || (ad.linkPool?.length || 0) > 0) && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-sans text-[10px] font-semibold">
                          Auto-Rotate: {(ad.imagePool?.length || 0) + (ad.imageUrl ? 1 : 0)} រូប · {(ad.linkPool?.length || 0) + 1} Links
                        </span>
                      )}
                      {ad.requiresHumanVerify && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-sans text-[10px] font-semibold">
                          Human Verify +{humanVerifyWaitSeconds}s
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void upsertAd({ ...ad, isActive: !ad.isActive }, false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      {ad.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdIsNew(false);
                        setAdForm({ ...ad });
                      }}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteAd(ad.id)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== SPONSORS TAB ==================== */}
      {subTab === 'sponsors' && (
        <div className="space-y-4">
          {sponsorForm && (
            <form
              onSubmit={handleSaveSponsor}
              className="rounded-2xl border border-[#2AABEE]/40 bg-white dark:bg-[#17212B] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                <h4 className="text-sm font-semibold">
                  {sponsorIsNew ? 'Add Channel Sponsor' : 'Edit Sponsor'}
                </h4>
                <button type="button" onClick={() => setSponsorForm(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    required
                    value={sponsorForm.name}
                    onChange={(e) => setSponsorForm({ ...sponsorForm, name: e.target.value })}
                    placeholder="Sponsor Brand Name *"
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSponsorForm({
                        ...sponsorForm,
                        name: generateUniqueCampaignName({
                          kind: 'sponsors',
                          urls: sponsorForm.targetUrl ? [sponsorForm.targetUrl] : [],
                          imageHints:
                            sponsorForm.imageUrl && !sponsorForm.imageUrl.startsWith('data:')
                              ? [sponsorForm.imageUrl]
                              : [],
                          placement: sponsorForm.placement,
                          sponsorTier: sponsorForm.tier,
                          existingNames: allExistingCampaignNames,
                        }),
                      })
                    }
                    title="បង្កើតឈ្មោះ Sponsor Campaign ថ្មីមិនជាន់គ្នា"
                    className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    បង្កើតថ្មី
                  </button>
                </div>
                <input
                  type="url"
                  required
                  value={sponsorForm.targetUrl}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, targetUrl: e.target.value })}
                  placeholder="Sponsor Website URL *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="text"
                  value={sponsorForm.tagline || ''}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, tagline: e.target.value })}
                  placeholder="Short sponsor description"
                  className="sm:col-span-2 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <select
                  value={sponsorForm.tier}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, tier: e.target.value as SponsorTier })}
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="platinum">Tier: Platinum</option>
                  <option value="gold">Tier: Gold</option>
                  <option value="silver">Tier: Silver</option>
                  <option value="partner">Tier: Channel Partner</option>
                </select>
                <select
                  value={sponsorForm.placement}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, placement: e.target.value as AdPlacement })
                  }
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="pre_link">Placement: Pre-Link Screen</option>
                  <option value="in_feed">Placement: In-Feed</option>
                  <option value="top_banner">Placement: Top Banner</option>
                  <option value="sticky_bottom">Placement: Sticky Bottom</option>
                </select>
              </div>
              <ImageSourceInput
                label="Sponsor Logo / Banner / Animated GIF"
                value={sponsorForm.imageUrl || ''}
                onChange={(val) => setSponsorForm({ ...sponsorForm, imageUrl: val })}
              />
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={sponsorForm.isActive}
                    onChange={(e) => setSponsorForm({ ...sponsorForm, isActive: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 rounded-xl bg-[#0088CC] text-white text-sm font-semibold"
                >
                  {savingItem ? 'Saving...' : 'Save Sponsor'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] divide-y divide-slate-200 dark:divide-white/10">
            {sponsors.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No sponsors added yet.</div>
            ) : (
              sponsors.map((sp) => (
                <div key={sp.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {sp.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                      <span>
                        {sp.tier} · {sp.placement} · {sp.clicks.toLocaleString()} clicks ·{' '}
                      </span>
                      <span className={sp.isActive ? 'text-emerald-500' : 'text-slate-400'}>
                        {sp.isActive ? 'Active' : 'Paused'}
                      </span>
                      {((sp.imagePool?.length || 0) > 0 || (sp.linkPool?.length || 0) > 0) && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-sans text-[10px] font-semibold">
                          Auto-Rotate: {(sp.imagePool?.length || 0) + (sp.imageUrl ? 1 : 0)} រូប · {(sp.linkPool?.length || 0) + 1} Links
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void upsertSponsor({ ...sp, isActive: !sp.isActive }, false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      {sp.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSponsorIsNew(false);
                        setSponsorForm({ ...sp });
                      }}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteSponsor(sp.id)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== PROMO VIDEOS TAB ==================== */}
      {subTab === 'promos' && (
        <div className="space-y-4">
          {promoForm && (
            <form
              onSubmit={handleSavePromo}
              className="rounded-2xl border border-[#2AABEE]/40 bg-white dark:bg-[#17212B] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
                <h4 className="text-sm font-semibold">
                  {promoIsNew ? 'Add Promotion Video Link' : 'Edit Promotion Video'}
                </h4>
                <button type="button" onClick={() => setPromoForm(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={promoForm.title}
                  onChange={(e) => setPromoForm({ ...promoForm, title: e.target.value })}
                  placeholder="Promo Video Title *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <select
                  value={promoForm.placement}
                  onChange={(e) =>
                    setPromoForm({ ...promoForm, placement: e.target.value as PromoPlacement })
                  }
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="both">Show In-Feed &amp; Pre-Link Screen</option>
                  <option value="pre_link">Pre-Link Ad Screen Only</option>
                  <option value="in_feed">Channel In-Feed Only</option>
                </select>
                <input
                  type="url"
                  required
                  value={promoForm.videoUrl}
                  onChange={(e) => setPromoForm({ ...promoForm, videoUrl: e.target.value })}
                  placeholder="YouTube / Shorts / TikTok / Promo URL (auto-embeds!) *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="url"
                  value={promoForm.embedUrl || ''}
                  onChange={(e) => setPromoForm({ ...promoForm, embedUrl: e.target.value })}
                  placeholder="Optional Custom Embed URL (auto-converted for YouTube)"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>
              <input
                type="text"
                value={promoForm.description || ''}
                onChange={(e) => setPromoForm({ ...promoForm, description: e.target.value })}
                placeholder="Short description"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              />
              <ImageSourceInput
                label="Fallback Thumbnail (used if no embed iframe URL)"
                value={promoForm.thumbnailUrl || ''}
                onChange={(val) => setPromoForm({ ...promoForm, thumbnailUrl: val })}
              />
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={promoForm.isActive}
                    onChange={(e) => setPromoForm({ ...promoForm, isActive: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 rounded-xl bg-[#0088CC] text-white text-sm font-semibold"
                >
                  {savingItem ? 'Saving...' : 'Save Promo Video'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] divide-y divide-slate-200 dark:divide-white/10">
            {promoVideos.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No promotion video links configured yet.
              </div>
            ) : (
              promoVideos.map((pr) => (
                <div key={pr.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {pr.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {pr.placement} · {pr.clicks.toLocaleString()} clicks ·{' '}
                      <span className={pr.isActive ? 'text-emerald-500' : 'text-slate-400'}>
                        {pr.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void upsertPromoVideo({ ...pr, isActive: !pr.isActive }, false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      {pr.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPromoIsNew(false);
                        setPromoForm({ ...pr });
                      }}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePromoVideo(pr.id)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== DISTROKID PROMO CARDS TAB ==================== */}
      {subTab === 'distrokid' && (
        <div className="space-y-4">
          {/* Standard Size Info Callout */}
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Disc3 className="w-5 h-5" />
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
                <div className="font-bold text-slate-900 dark:text-white">
                  Promo Cards for DistroKid · ទំហំរូបភាពស្តង់ដារ: 1080 × 1920 px (9:16 បញ្ឈរ)
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  រូបភាព DistroKid Promo Card របស់អ្នកមានទំហំ <strong>1080 × 1920 px (9:16)</strong> — ប្រព័ន្ធបង្ហាញពេញទំហំដើមដោយមិនកាត់អក្សរ NEW RELEASE / Spotify / Apple Music / YouTube ឡើយ!
                </p>
              </div>
            </div>
            {distroKidCards.length === 0 && !dkForm && (
              <button
                type="button"
                onClick={() => {
                  setDkIsNew(true);
                  setDkForm({ ...STARTER_DISTROKID_CARDS[0], id: '' });
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap shrink-0"
              >
                កែសម្រួល Link កាតដំបូង
              </button>
            )}
          </div>

          {dkForm && (
            <form
              onSubmit={handleSaveDistroKid}
              className="rounded-2xl border border-emerald-500/40 bg-white dark:bg-[#17212B] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {dkIsNew ? 'បន្ថែម DistroKid Promo Card ថ្មី' : 'កែសម្រួល DistroKid Promo Card'}
                </h3>
                <button type="button" onClick={() => setDkForm(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={dkForm.title}
                  onChange={(e) => setDkForm({ ...dkForm, title: e.target.value })}
                  placeholder="ចំណងជើងបទចម្រៀង / Release Title *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="text"
                  value={dkForm.artistName || ''}
                  onChange={(e) => setDkForm({ ...dkForm, artistName: e.target.value })}
                  placeholder="ឈ្មោះសិល្បករ / Artist Name"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="text"
                  value={dkForm.badgeText || ''}
                  onChange={(e) => setDkForm({ ...dkForm, badgeText: e.target.value })}
                  placeholder="ស្លាកខាងលើ (ឧ. NEW RELEASE / OUT NOW)"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="text"
                  value={dkForm.ctaText || ''}
                  onChange={(e) => setDkForm({ ...dkForm, ctaText: e.target.value })}
                  placeholder="អក្សរប៊ូតុង CTA (ឧ. Listen Now / ស្តាប់ឥឡូវ)"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <select
                  value={dkForm.aspectRatio}
                  onChange={(e) =>
                    setDkForm({ ...dkForm, aspectRatio: e.target.value as DistroKidCardAspectRatio })
                  }
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  {(Object.keys(DISTROKID_SIZE_INFO) as DistroKidCardAspectRatio[]).map((ratio) => (
                    <option key={ratio} value={ratio}>
                      {ratio} — {DISTROKID_SIZE_INFO[ratio].pixels} ({DISTROKID_SIZE_INFO[ratio].label})
                    </option>
                  ))}
                </select>
                <select
                  value={dkForm.placement}
                  onChange={(e) =>
                    setDkForm({ ...dkForm, placement: e.target.value as DistroKidCardPlacement })
                  }
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="all">Placement: ទំព័រដើម Showcase &amp; Pre-Link (All)</option>
                  <option value="feed_showcase">Placement: ទំព័រដើម Showcase</option>
                  <option value="top_banner">Placement: ផ្នែកខាងលើ Top Banner</option>
                  <option value="in_feed">Placement: ចន្លោះរឿង (In-Feed every N posts)</option>
                  <option value="sticky_bottom">Placement: ជាប់បាតអេក្រង់ (Sticky Bottom)</option>
                  <option value="popup">Placement: លោតលើអេក្រង់ (Popup Modal)</option>
                  <option value="pre_link">Placement: ក្នុងផ្ទាំង Pre-Link Ads តែប៉ុណ្ណោះ</option>
                </select>
                <select
                  value={dkForm.cssAnimation || 'none'}
                  onChange={(e) =>
                    setDkForm({ ...dkForm, cssAnimation: e.target.value as AdCssAnimation })
                  }
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                >
                  <option value="none">Animation: គ្មាន (None)</option>
                  <option value="subtle_pulse">Animation: លោតតិចៗ (Subtle Pulse)</option>
                  <option value="float">Animation: អណ្តែតទន់ភ្លន់ (Gentle Float)</option>
                  <option value="shimmer">Animation: ពន្លឺរត់កាត់ (Shimmer Sweep)</option>
                </select>
                <input
                  type="url"
                  required
                  value={dkForm.primaryUrl}
                  onChange={(e) => setDkForm({ ...dkForm, primaryUrl: e.target.value })}
                  placeholder="Link ចម្បង (DistroKid HyperFollow / Smart Link) *"
                  className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>

              {/* Custom Dimensions (when aspectRatio === 'custom') */}
              {dkForm.aspectRatio === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs space-y-1">
                    <span className="text-slate-500">ទទឹង Custom Width (px)</span>
                    <input
                      type="number"
                      min={120}
                      max={2400}
                      value={dkForm.customWidth || 1080}
                      onChange={(e) => setDkForm({ ...dkForm, customWidth: Number(e.target.value) })}
                      placeholder="1080"
                      className="w-full px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                    />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-slate-500">កម្ពស់ Custom Height (px)</span>
                    <input
                      type="number"
                      min={120}
                      max={2400}
                      value={dkForm.customHeight || 1920}
                      onChange={(e) => setDkForm({ ...dkForm, customHeight: Number(e.target.value) })}
                      placeholder="1920"
                      className="w-full px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                    />
                  </label>
                </div>
              )}

              {/* Interval + Schedule Start / End Dates (same as Ads) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {dkForm.placement === 'in_feed' && (
                  <label className="text-xs space-y-1">
                    <span className="text-slate-500">បង្ហាញរៀងរាល់ N រឿង (Show every N posts)</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={dkForm.inFeedInterval || 4}
                      onChange={(e) =>
                        setDkForm({
                          ...dkForm,
                          inFeedInterval: Math.max(1, Math.min(30, Number(e.target.value) || 4)),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                    />
                  </label>
                )}
                <label className="text-xs space-y-1">
                  <span className="text-slate-500">ថ្ងៃចាប់ផ្តើមបង្ហាញ (Schedule Start)</span>
                  <input
                    type="date"
                    value={dkForm.startDate || ''}
                    onChange={(e) => setDkForm({ ...dkForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500">ថ្ងៃបញ្ចប់ការបង្ហាញ (Schedule End)</span>
                  <input
                    type="date"
                    value={dkForm.endDate || ''}
                    onChange={(e) => setDkForm({ ...dkForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                  />
                </label>
              </div>

              {/* Optional Direct Streaming Links */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="url"
                  value={dkForm.spotifyUrl || ''}
                  onChange={(e) => setDkForm({ ...dkForm, spotifyUrl: e.target.value })}
                  placeholder="Spotify Link (ជម្រើសបន្ថែម)"
                  className="px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="url"
                  value={dkForm.appleMusicUrl || ''}
                  onChange={(e) => setDkForm({ ...dkForm, appleMusicUrl: e.target.value })}
                  placeholder="Apple Music Link (ជម្រើសបន្ថែម)"
                  className="px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
                <input
                  type="url"
                  value={dkForm.youtubeUrl || ''}
                  onChange={(e) => setDkForm({ ...dkForm, youtubeUrl: e.target.value })}
                  placeholder="YouTube Link (ជម្រើសបន្ថែម)"
                  className="px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>

              <ImageSourceInput
                label="រូបភាព DistroKid Promo Card (ណែនាំ 1080 × 1920 px · 9:16)"
                value={dkForm.imageUrl}
                onChange={(val) => setDkForm({ ...dkForm, imageUrl: val })}
                maxWidth={720}
                maxHeight={1280}
                helperText="អាច Upload រូបពី DistroKid Promo Cards ផ្ទាល់ ឬដាក់ Direct Image URL (រក្សាខ្នាត 9:16 ស្វ័យប្រវត្តិ)។"
              />

              {/* Live Preview */}
              {dkForm.imageUrl && (
                <div className="pt-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    មើលគំរូជាក់ស្តែង (Live Preview):
                  </div>
                  <DistroKidPromoCardView
                    card={{ ...dkForm, id: dkForm.id || 'preview', clicks: dkForm.clicks || 0 }}
                    onClickCard={() => {}}
                    variant="spotlight"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={dkForm.isActive}
                    onChange={(e) => setDkForm({ ...dkForm, isActive: e.target.checked })}
                  />
                  <span>Active (បង្ហាញលើ Website)</span>
                </label>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
                >
                  {savingItem ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក DistroKid Card'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] divide-y divide-slate-200 dark:divide-white/10">
            {distroKidCards.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 space-y-2">
                <p>មិនទាន់មាន DistroKid Promo Card ផ្ទាល់ខ្លួនក្នុង Database នៅឡើយទេ (កំពុងបង្ហាញកាតគំរូ 1080×1920)។</p>
                <p className="text-xs">ចុច «Add DistroKid Card» ឬ «កែសម្រួល Link កាតដំបូង» ដើម្បីដាក់ Link HyperFollow / Spotify / Apple Music / YouTube របស់អ្នក។</p>
              </div>
            ) : (
              distroKidCards.map((dk) => (
                <div key={dk.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {dk.imageUrl && (
                      <img
                        src={dk.imageUrl}
                        alt={dk.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-16 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0 bg-black"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {dk.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {dk.aspectRatio === 'custom' && dk.customWidth && dk.customHeight
                          ? `${dk.customWidth}×${dk.customHeight}`
                          : `${dk.aspectRatio} (${DISTROKID_SIZE_INFO[dk.aspectRatio]?.pixels || '1080×1920'})`}{' '}
                        · {dk.placement}
                        {dk.cssAnimation && dk.cssAnimation !== 'none' ? ` · ${dk.cssAnimation}` : ''} ·{' '}
                        {dk.clicks.toLocaleString()} clicks ·{' '}
                        <span className={dk.isActive ? 'text-emerald-500' : 'text-slate-400'}>
                          {dk.isActive ? 'Active' : 'Paused'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void upsertDistroKidCard({ ...dk, isActive: !dk.isActive }, false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      {dk.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDkIsNew(false);
                        setDkForm({ ...dk });
                      }}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDistroKidCard(dk.id)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
