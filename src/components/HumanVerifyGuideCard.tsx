import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { HumanVerifyGuideConfig, HumanVerifyGuidePreset } from '../types/models';
import { DEFAULT_HUMAN_VERIFY_GUIDE } from '../lib/seedData';
import { sanitizeImageSrc } from '../lib/imageUtils';

export interface HumanVerifyGuideCardProps {
  config?: HumanVerifyGuideConfig;
  stage: 'pending' | 'waiting' | 'verified';
  waitSeconds: number;
  waitLeft: number;
  providerLabel: string;
  onClickVerify?: () => void;
  onFocusAdFrame?: () => void;
  targetInAdIframe?: boolean;
  previewMode?: boolean;
}

function interpolateTokens(template: string, waitSeconds: number, waitLeft: number): string {
  return template
    .replace(/\{seconds\}/gi, String(waitSeconds))
    .replace(/\{left\}/gi, String(waitLeft));
}

function PointingCharacterVisual({
  preset,
  customSymbol,
  customImageUrl,
  stage,
}: {
  preset: HumanVerifyGuidePreset;
  customSymbol?: string;
  customImageUrl?: string;
  stage: 'pending' | 'waiting' | 'verified';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const sanitizedUrl = preset === 'custom_image' ? sanitizeImageSrc(customImageUrl) : '';
  const safeCustomImage = sanitizedUrl && !imgFailed ? sanitizedUrl : '';

  const effectivePreset: HumanVerifyGuidePreset =
    preset === 'custom_image' && !safeCustomImage ? 'character_guide' : preset;

  const accentStroke =
    stage === 'verified' ? '#10B981' : stage === 'waiting' ? '#0088CC' : '#F59E0B';

  if (effectivePreset === 'custom_image' && safeCustomImage) {
    return (
      <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
        <img
          src={safeCustomImage}
          alt="Verify guide character"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-2xl object-cover border-2 border-amber-400/70 dark:border-amber-400/50 shadow-sm bg-white dark:bg-[#0E1621]"
        />
        {stage === 'pending' && (
          <span
            aria-hidden="true"
            className="absolute -right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-md motion-reduce:animate-none animate-bounce"
          >
            <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        )}
      </div>
    );
  }

  if (effectivePreset === 'custom_symbol') {
    const symbolText = (customSymbol || '👉').trim() || '👉';
    return (
      <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-white dark:bg-[#0E1621] border-2 border-amber-400/60 dark:border-amber-400/40 flex items-center justify-center shadow-sm">
        <span
          className="text-3xl sm:text-4xl leading-none select-none"
          role="img"
          aria-label="Verify guide symbol"
        >
          {symbolText}
        </span>
        {stage === 'pending' && (
          <span
            aria-hidden="true"
            className="absolute -right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow"
          >
            <ArrowRight className="w-3 h-3 stroke-[2.5]" />
          </span>
        )}
      </div>
    );
  }

  if (effectivePreset === 'symbol_pointer') {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-white dark:bg-[#0E1621] border-2 border-amber-400/60 dark:border-amber-400/40 flex items-center justify-center shadow-sm">
        <svg viewBox="0 0 80 80" className="w-14 h-14 sm:w-16 sm:h-16" aria-hidden="true">
          <circle cx="36" cy="40" r="28" fill={accentStroke} fillOpacity="0.14" />
          {/* Stylized pointing hand pointing right */}
          <path
            d="M16 36 C16 31 20 28 26 28 L42 28 L42 23 C42 20 45 18 48 20 L52 24 C54 26 54 28 52 30 L64 30 C68 30 70 33 70 36 C70 39 68 42 64 42 L50 42 L50 47 C50 51 47 54 43 54 L26 54 C20 54 16 50 16 44 Z"
            fill="#FBBF24"
            stroke="#92400E"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <line x1="42" y1="36" x2="62" y2="36" stroke="#92400E" strokeWidth="2" strokeLinecap="round" />
          <path d="M58 20 L68 25 L58 30" fill="none" stroke={accentStroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  if (effectivePreset === 'symbol_shield') {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-white dark:bg-[#0E1621] border-2 border-[#2AABEE]/50 flex items-center justify-center shadow-sm">
        <svg viewBox="0 0 80 80" className="w-14 h-14 sm:w-16 sm:h-16" aria-hidden="true">
          <path
            d="M36 10 L58 19 V38 C58 53 48 64 36 69 C24 64 14 53 14 38 V19 Z"
            fill="#0088CC"
            fillOpacity="0.16"
            stroke="#0088CC"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M27 40 L34 47 L47 32"
            fill="none"
            stroke={stage === 'verified' ? '#10B981' : '#0088CC'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Right pointer arrow */}
          <path
            d="M55 40 H72 M65 33 L72 40 L65 47"
            fill="none"
            stroke={accentStroke}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (effectivePreset === 'symbol_target') {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-white dark:bg-[#0E1621] border-2 border-amber-400/60 flex items-center justify-center shadow-sm">
        <svg viewBox="0 0 80 80" className="w-14 h-14 sm:w-16 sm:h-16" aria-hidden="true">
          <circle cx="34" cy="40" r="22" fill="none" stroke={accentStroke} strokeWidth="3" strokeOpacity="0.35" />
          <circle cx="34" cy="40" r="14" fill="none" stroke={accentStroke} strokeWidth="3" strokeOpacity="0.7" />
          <circle cx="34" cy="40" r="6" fill={accentStroke} />
          <path
            d="M44 40 H72 M64 32 L72 40 L64 48"
            fill="none"
            stroke={accentStroke}
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (effectivePreset === 'character_robot') {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-gradient-to-br from-sky-100 to-blue-50 dark:from-[#12263A] dark:to-[#0E1621] border-2 border-[#2AABEE]/50 flex items-center justify-center shadow-sm overflow-visible">
        <svg viewBox="0 0 88 88" className="w-full h-full" aria-hidden="true">
          {/* Antenna */}
          <line x1="36" y1="8" x2="36" y2="17" stroke="#0088CC" strokeWidth="3" strokeLinecap="round" />
          <circle cx="36" cy="8" r="4" fill={accentStroke} />
          {/* Robot Head */}
          <rect x="17" y="17" width="38" height="28" rx="9" fill="#0088CC" />
          <rect x="22" y="23" width="28" height="14" rx="5" fill="#0E1621" />
          {/* Glowing Eyes */}
          <circle cx="30" cy="30" r="3" fill={stage === 'verified' ? '#34D399' : '#38BDF8'} />
          <circle cx="42" cy="30" r="3" fill={stage === 'verified' ? '#34D399' : '#38BDF8'} />
          {/* Smile */}
          <path d="M31 40 Q36 43 41 40" fill="none" stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" />
          {/* Body */}
          <rect x="20" y="48" width="32" height="28" rx="8" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="36" cy="61" r="5" fill={accentStroke} />
          {/* Left arm */}
          <path d="M20 55 L11 63" stroke="#0088CC" strokeWidth="5" strokeLinecap="round" />
          {/* Right arm actively pointing right toward Verify box */}
          <path d="M52 55 L74 52" stroke="#0088CC" strokeWidth="6" strokeLinecap="round" />
          <circle cx="75" cy="52" r="5" fill={accentStroke} />
          {/* Pointer chevrons */}
          <path d="M77 45 L83 52 L77 59" fill="none" stroke={accentStroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  if (effectivePreset === 'character_detective') {
    return (
      <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-gradient-to-br from-amber-100 to-orange-50 dark:from-[#261E14] dark:to-[#0E1621] border-2 border-amber-400/50 flex items-center justify-center shadow-sm overflow-visible">
        <svg viewBox="0 0 88 88" className="w-full h-full" aria-hidden="true">
          {/* Inspector Hat */}
          <path d="M16 24 Q36 10 56 24 Z" fill="#334155" />
          <rect x="13" y="23" width="46" height="5" rx="2.5" fill="#1E293B" />
          <rect x="22" y="20" width="28" height="3.5" rx="1.5" fill="#F59E0B" />
          {/* Head */}
          <circle cx="36" cy="39" r="14" fill="#FDE68A" stroke="#92400E" strokeWidth="1.5" />
          {/* Glasses */}
          <circle cx="31" cy="38" r="4" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.8" />
          <circle cx="42" cy="38" r="4" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.8" />
          <line x1="35" y1="38" x2="38" y2="38" stroke="#1E293B" strokeWidth="1.8" />
          <circle cx="32" cy="38" r="1.5" fill="#0F172A" />
          <circle cx="43" cy="38" r="1.5" fill="#0F172A" />
          {/* Smile */}
          <path d="M32 45 Q36 48 41 45" fill="none" stroke="#92400E" strokeWidth="2" strokeLinecap="round" />
          {/* Coat Body */}
          <path d="M19 56 Q36 50 53 56 L56 78 H16 Z" fill="#475569" />
          <path d="M36 54 L31 66 L36 74 L41 66 Z" fill="#F59E0B" />
          {/* Extended Pointing Arm pointing right */}
          <path d="M51 60 L73 56" stroke="#475569" strokeWidth="7" strokeLinecap="round" />
          <circle cx="74" cy="56" r="4.5" fill="#FDE68A" stroke="#92400E" strokeWidth="1.5" />
          <path d="M77 49 L83 56 L77 63" fill="none" stroke={accentStroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }

  // Default: character_guide (Friendly Cinema Guide pointing straight at the Verify box)
  return (
    <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-gradient-to-br from-sky-100 via-white to-amber-50 dark:from-[#12263A] dark:via-[#17212B] dark:to-[#1F2937] border-2 border-amber-400/60 dark:border-amber-400/50 flex items-center justify-center shadow-sm overflow-visible">
      <svg viewBox="0 0 88 88" className="w-full h-full" aria-hidden="true">
        {/* Cap */}
        <path d="M20 25 C20 14 52 14 52 25 Z" fill="#0088CC" />
        <path d="M18 24 H58 C60 24 60 28 56 28 H18 Z" fill="#0369A1" />
        <circle cx="36" cy="18" r="3" fill="#FBBF24" />
        {/* Head */}
        <circle cx="36" cy="39" r="14" fill="#FED7AA" stroke="#9A3412" strokeWidth="1.4" />
        {/* Eyes looking right toward the Verify box */}
        <circle cx="33" cy="37" r="2.2" fill="#0F172A" />
        <circle cx="43" cy="37" r="2.2" fill="#0F172A" />
        {/* Friendly smile */}
        <path d="M32 44 Q37 49 43 44" fill="none" stroke="#9A3412" strokeWidth="2.1" strokeLinecap="round" />
        {/* Shirt / Torso */}
        <path d="M19 56 Q36 51 53 56 L55 79 H17 Z" fill="#0088CC" />
        <path d="M31 54 L36 62 L41 54" fill="#FFFFFF" />
        {/* Pointing arm extended right straight at Verify box */}
        <path d="M50 61 L71 57" stroke="#0088CC" strokeWidth="7" strokeLinecap="round" />
        {/* Hand & pointing finger */}
        <path
          d="M68 53 L78 53 C80 53 81 55 81 57 C81 59 79 60 77 60 L68 61 Z"
          fill="#FED7AA"
          stroke="#9A3412"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Crisp arrow highlight */}
        <path
          d="M78 46 L84 56 L78 66"
          fill="none"
          stroke={accentStroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export const HumanVerifyGuideCard: React.FC<HumanVerifyGuideCardProps> = ({
  config,
  stage,
  waitSeconds,
  waitLeft,
  providerLabel,
  onClickVerify,
  onFocusAdFrame,
  targetInAdIframe = false,
  previewMode = false,
}) => {
  const guide: HumanVerifyGuideConfig = {
    ...DEFAULT_HUMAN_VERIFY_GUIDE,
    ...(config || {}),
  };

  const progressPct = Math.min(
    100,
    Math.round(((waitSeconds - waitLeft) / Math.max(1, waitSeconds)) * 100)
  );

  // Dynamic bilingual speech bubble copy based on stage
  const khHeadline =
    stage === 'verified'
      ? 'ផ្ទៀងផ្ទាត់ជោគជ័យហើយ!'
      : stage === 'waiting'
        ? `កំពុងផ្ទៀងផ្ទាត់... សូមរង់ចាំ ${waitLeft} វិនាទី`
        : interpolateTokens(
            guide.khmerHeadline || DEFAULT_HUMAN_VERIFY_GUIDE.khmerHeadline,
            waitSeconds,
            waitLeft
          );

  const khCondition =
    stage === 'verified'
      ? `រួចរាល់ (${waitSeconds}s) — ឥឡូវអ្នកអាចចុចប៊ូតុង Back ដើម្បីចូលទៅ ${providerLabel} បាន!`
      : stage === 'waiting'
        ? `ដាច់ខាតត្រូវរង់ចាំឱ្យគ្រប់ ${waitSeconds} វិនាទី (នៅសល់ ${waitLeft}s) ទើបអាចចុច Back បន្តបាន។`
        : interpolateTokens(
            guide.khmerCondition || DEFAULT_HUMAN_VERIFY_GUIDE.khmerCondition,
            waitSeconds,
            waitLeft
          );

  const enHeadline =
    stage === 'verified'
      ? 'Human Verification Passed!'
      : stage === 'waiting'
        ? `Verifying... Please wait ${waitLeft}s`
        : interpolateTokens(
            guide.englishHeadline || DEFAULT_HUMAN_VERIFY_GUIDE.englishHeadline,
            waitSeconds,
            waitLeft
          );

  const enCondition =
    stage === 'verified'
      ? `Completed (${waitSeconds}s) — Tap Back below to continue to ${providerLabel}.`
      : stage === 'waiting'
        ? `Mandatory ${waitSeconds}s security wait (${waitLeft}s remaining) before Back unlocks.`
        : interpolateTokens(
            guide.englishCondition || DEFAULT_HUMAN_VERIFY_GUIDE.englishCondition,
            waitSeconds,
            waitLeft
          );

  const containerTone =
    stage === 'verified'
      ? 'border-emerald-500/45 bg-emerald-50/85 dark:bg-emerald-500/10'
      : stage === 'waiting'
        ? 'border-[#2AABEE]/50 bg-sky-50/85 dark:bg-[#0088CC]/12'
        : 'border-amber-500/55 bg-amber-50/90 dark:bg-amber-500/10';

  const bubbleBorderTone =
    stage === 'verified'
      ? 'border-emerald-400/70 dark:border-emerald-400/40'
      : stage === 'waiting'
        ? 'border-[#2AABEE]/70 dark:border-[#2AABEE]/45'
        : 'border-amber-400/80 dark:border-amber-400/50';

  return (
    <div className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${containerTone}`}>
      {/* Header strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {stage === 'verified' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : stage === 'waiting' ? (
            <Loader2 className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] animate-spin shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            Verify you are human · ការផ្ទៀងផ្ទាត់សុវត្ថិភាព
          </span>
        </div>

        {stage === 'waiting' && (
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1621] border border-[#2AABEE]/40 font-mono text-xs font-bold text-[#0088CC] dark:text-[#2AABEE] tabular-nums shrink-0">
            <Clock className="w-3.5 h-3.5" />
            {waitLeft}s
          </div>
        )}
      </div>

      {/* Speech Bubble DIRECTLY ABOVE the character's head (when guide is enabled) */}
      {guide.enabled && (
        <div className="relative">
          <div
            className={`rounded-2xl border-2 bg-white dark:bg-[#0E1621] p-3 sm:p-3.5 shadow-sm space-y-2 ${bubbleBorderTone}`}
          >
            {/* Khmer Instructions */}
            <div className="space-y-0.5">
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                {khHeadline}
              </div>
              <p className="text-[11px] sm:text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                {khCondition}
              </p>
            </div>

            {/* Subtle Divider + English Instructions */}
            <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-0.5">
              <div className="text-[11px] sm:text-xs font-bold text-[#0088CC] dark:text-[#2AABEE] leading-snug">
                {enHeadline}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {enCondition}
              </p>
            </div>
          </div>

          {/* Speech bubble downward pointer tail aligned directly above the character's head */}
          <div
            aria-hidden="true"
            className={`ml-7 sm:ml-9 -mt-[7px] w-3.5 h-3.5 rotate-45 bg-white dark:bg-[#0E1621] border-r-2 border-b-2 ${bubbleBorderTone}`}
          />
        </div>
      )}

      {/* Character / Symbol actively pointing straight at the Verify Box */}
      <div className="flex items-start sm:items-center gap-2.5 sm:gap-3.5">
        {guide.enabled && (
          <PointingCharacterVisual
            preset={guide.preset}
            customSymbol={guide.customSymbol}
            customImageUrl={guide.customImageUrl}
            stage={stage}
          />
        )}

        <div className="flex-1 min-w-0 space-y-2">
          {stage === 'pending' && (
            <div className="w-full px-3 sm:px-4 py-3 rounded-xl bg-white dark:bg-[#0E1621] border-2 border-amber-500/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shadow-sm text-left">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 mt-0.5 sm:mt-0 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-xs animate-bounce motion-reduce:animate-none"
                >
                  <ArrowDown className="w-4 h-4 stroke-[2.8]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                      ចុចប្រអប់ [ ] Verify ក្នុងផ្ទាំង Ads ខាងក្រោម
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold whitespace-nowrap">
                      <Lock className="w-2.5 h-2.5" />
                      {waitSeconds}s
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                    Tap Verify inside the Ad box below · ប្រព័ន្ធនឹងរាប់ {waitSeconds} វិនាទីដោយស្វ័យប្រវត្តិ
                  </p>
                </div>
              </div>
              {targetInAdIframe ? (
                <button
                  type="button"
                  onClick={() => onFocusAdFrame?.()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  ចុចក្នុង Ads ខាងក្រោម
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onClickVerify?.()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap shrink-0"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  Preview Next
                </button>
              )}
            </div>
          )}

          {stage === 'waiting' && (
            <div className="rounded-xl bg-white dark:bg-[#0E1621] border border-[#2AABEE]/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 text-[#0088CC] animate-spin shrink-0" />
                  Verifying human... / កំពុងផ្ទៀងផ្ទាត់
                </span>
                <span className="font-mono text-[#0088CC] dark:text-[#2AABEE] tabular-nums">
                  {waitSeconds - waitLeft}s / {waitSeconds}s
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#0088CC] transition-all duration-700 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                សូមរង់ចាំឱ្យគ្រប់ {waitSeconds} វិនាទី · Mandatory {waitSeconds}s wait before Back unlocks
              </p>
            </div>
          )}

          {stage === 'verified' && (
            <div className="rounded-xl bg-white dark:bg-[#0E1621] border border-emerald-500/45 p-3 flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  Human Verification Passed ({waitSeconds}s ✓)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  ផ្ទៀងផ្ទាត់ជោគជ័យ! អាចចុច Back · Continue to {providerLabel} បាន។
                </div>
              </div>
            </div>
          )}

          {!guide.enabled && stage === 'pending' && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {khCondition} · {enCondition}
            </p>
          )}
        </div>
      </div>

      {previewMode && (
        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between pt-1 border-t border-black/5 dark:border-white/5">
          <span>Live Preview · ទម្រង់ដែលអ្នកប្រើប្រាស់នឹងឃើញពេល Ads ចេញ Verify</span>
          <span className="font-mono uppercase">{guide.preset}</span>
        </div>
      )}
    </div>
  );
};
