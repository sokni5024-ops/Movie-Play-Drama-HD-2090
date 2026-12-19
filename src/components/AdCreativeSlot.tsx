import React from 'react';
import { ExternalLink, PlayCircle, Sparkles } from 'lucide-react';
import { resolvePromoVideoMedia, sanitizeExternalUrl, sanitizeImageSrc } from '../lib/imageUtils';
import { SmartImage } from './SmartImage';
import type { AdCssAnimation, AdItem, AdSizePreset, PromoVideoItem, SponsorItem } from '../types/models';

export function isItemScheduledNow(startDate?: string, endDate?: string): boolean {
  const now = Date.now();
  if (startDate) {
    const startMs = Date.parse(startDate);
    if (!Number.isNaN(startMs) && now < startMs) return false;
  }
  if (endDate) {
    const endMs = Date.parse(endDate);
    if (!Number.isNaN(endMs) && now > endMs + 86_400_000) return false;
  }
  return true;
}

function getSizeStyles(
  preset: AdSizePreset,
  customWidth?: number,
  customHeight?: number
): React.CSSProperties {
  switch (preset) {
    case '728x90':
      return { maxWidth: 728, minHeight: 90 };
    case '300x250':
      return { maxWidth: 300, minHeight: 250 };
    case '320x50':
      return { maxWidth: 320, minHeight: 50 };
    case 'square':
      return { maxWidth: 320, aspectRatio: '1 / 1' };
    case 'popup':
      return { maxWidth: 480 };
    case 'custom': {
      const style: React.CSSProperties = {};
      if (customWidth && customWidth > 0) style.maxWidth = customWidth;
      if (customHeight && customHeight > 0) style.minHeight = customHeight;
      return style;
    }
    case 'full_width':
    default:
      return { width: '100%' };
  }
}

function getAnimationClass(anim?: AdCssAnimation): string {
  switch (anim) {
    case 'subtle_pulse':
      return 'animate-ad-pulse';
    case 'float':
      return 'animate-ad-float';
    case 'shimmer':
      return 'relative overflow-hidden ad-shimmer-overlay';
    default:
      return '';
  }
}

interface AdBannerCardProps {
  ad: AdItem;
  onClickAd: (ad: AdItem) => void;
  onOpenVip?: () => void;
  compact?: boolean;
}

export const AdBannerCard: React.FC<AdBannerCardProps> = ({
  ad,
  onClickAd,
  onOpenVip,
  compact = false,
}) => {
  const safeImg = sanitizeImageSrc(ad.imageUrl);
  const isVipAction = ad.targetUrl.trim() === '#vip';
  const safeUrl = isVipAction ? '#vip' : sanitizeExternalUrl(ad.targetUrl);
  const sizeStyle = getSizeStyles(ad.sizePreset, ad.customWidth, ad.customHeight);
  const animClass = getAnimationClass(ad.cssAnimation);

  const handleTrigger = () => {
    onClickAd(ad);
    if (isVipAction && onOpenVip) {
      onOpenVip();
    }
  };

  const innerContent = (
    <div
      style={compact ? undefined : sizeStyle}
      className={`mx-auto w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden transition-transform duration-200 hover:border-[#2AABEE]/50 ${animClass}`}
    >
      {compact ? (
        <div className="flex items-center gap-3 px-3.5 py-2">
          {safeImg && (
            <SmartImage
              src={safeImg}
              alt={ad.title}
              className="w-10 h-10 rounded-lg object-cover shrink-0"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Sponsored</div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {ad.title}
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0088CC] text-white text-xs font-medium whitespace-nowrap shrink-0">
            {ad.ctaText || 'Open'}
            <ExternalLink className="w-3 h-3" />
          </span>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch">
          {safeImg && (
            <div className="sm:w-52 shrink-0 bg-slate-100 dark:bg-[#0E1621] overflow-hidden">
              <SmartImage
                src={safeImg}
                alt={ad.title}
                className="w-full h-36 sm:h-full object-cover"
              />
            </div>
          )}
          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Sponsored Advertisement · {ad.sizePreset === 'custom' ? `${ad.customWidth || 'auto'}×${ad.customHeight || 'auto'}` : ad.sizePreset.replace('_', ' ')}
              </div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {ad.title}
              </h4>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {ad.clicks.toLocaleString()} clicks
              </span>
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-medium whitespace-nowrap shrink-0">
                {ad.ctaText || 'Visit Link'}
                <ExternalLink className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (isVipAction) {
    return (
      <button type="button" onClick={handleTrigger} className="block w-full text-left cursor-pointer">
        {innerContent}
      </button>
    );
  }

  return (
    <a
      href={safeUrl || '#'}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleTrigger}
      className="block w-full text-left"
    >
      {innerContent}
    </a>
  );
};

interface SponsorCardProps {
  sponsor: SponsorItem;
  onClickSponsor: (sponsor: SponsorItem) => void;
}

export const SponsorBannerCard: React.FC<SponsorCardProps> = ({ sponsor, onClickSponsor }) => {
  const safeImg = sanitizeImageSrc(sponsor.imageUrl);
  const safeUrl = sanitizeExternalUrl(sponsor.targetUrl);
  const sizeStyle = getSizeStyles(sponsor.sizePreset, sponsor.customWidth, sponsor.customHeight);

  const tierLabel =
    sponsor.tier === 'platinum'
      ? 'Platinum Sponsor'
      : sponsor.tier === 'gold'
      ? 'Gold Sponsor'
      : sponsor.tier === 'silver'
      ? 'Silver Sponsor'
      : 'Channel Partner';

  return (
    <a
      href={safeUrl || '#'}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => onClickSponsor(sponsor)}
      style={sizeStyle}
      className="block mx-auto w-full rounded-2xl border border-amber-500/30 dark:border-amber-400/25 bg-white dark:bg-[#17212B] overflow-hidden hover:border-amber-500/60 transition-colors"
    >
      <div className="flex flex-col sm:flex-row items-stretch">
        {safeImg && (
          <div className="sm:w-48 shrink-0 bg-slate-100 dark:bg-[#0E1621]">
            <SmartImage
              src={safeImg}
              alt={sponsor.name}
              className="w-full h-36 sm:h-full object-cover"
            />
          </div>
        )}
        <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tierLabel}</span>
            </div>
            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {sponsor.name}
            </h4>
            {sponsor.tagline && (
              <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                {sponsor.tagline}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">{sponsor.clicks.toLocaleString()} visits</span>
            <span className="inline-flex items-center gap-1 font-medium text-[#0088CC] dark:text-[#2AABEE]">
              Visit Sponsor
              <ExternalLink className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </div>
    </a>
  );
};

interface PromoVideoCardProps {
  promo: PromoVideoItem;
  onClickPromo: (promo: PromoVideoItem) => void;
}

export const PromoVideoCard: React.FC<PromoVideoCardProps> = ({ promo, onClickPromo }) => {
  const { embedUrl: safeEmbed, videoUrl: safeVideo, thumbnailUrl: safeThumb } =
    resolvePromoVideoMedia(promo);

  return (
    <div className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden">
      {safeEmbed ? (
        <div className="aspect-video w-full bg-black">
          <iframe
            src={safeEmbed}
            title={promo.title}
            className="w-full h-full border-0"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      ) : safeThumb ? (
        <a
          href={safeVideo || '#'}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onClickPromo(promo)}
          className="relative block aspect-video w-full overflow-hidden group"
        >
          <SmartImage
            src={safeThumb}
            alt={promo.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-center">
            <div className="w-14 h-14 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-lg">
              <PlayCircle className="w-8 h-8" />
            </div>
          </div>
        </a>
      ) : null}

      <div className="p-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">Featured Promotion Video</div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {promo.title}
          </h4>
          {promo.description && (
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
              {promo.description}
            </p>
          )}
        </div>
        {safeVideo && (
          <a
            href={safeVideo}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onClickPromo(promo)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-[#2AABEE] text-white dark:text-[#0E1621] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Watch Promo
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </div>
  );
};
