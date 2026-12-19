import React from 'react';
import { Disc3, ExternalLink, Headphones, Music2, Play, Sparkles } from 'lucide-react';
import { sanitizeExternalUrl, sanitizeImageSrc } from '../lib/imageUtils';
import type { AdCssAnimation, DistroKidCardAspectRatio, DistroKidPromoCard } from '../types/models';

export const DISTROKID_SIZE_INFO: Record<
  DistroKidCardAspectRatio,
  { label: string; pixels: string; aspectClass: string }
> = {
  '9:16': {
    label: 'Story / Vertical Promo Card (ស្តង់ដារ DistroKid)',
    pixels: '1080 × 1920 px',
    aspectClass: 'aspect-[9/16]',
  },
  '4:5': {
    label: 'Portrait Feed Card',
    pixels: '1080 × 1350 px',
    aspectClass: 'aspect-[4/5]',
  },
  '1:1': {
    label: 'Square Promo Card',
    pixels: '1080 × 1080 px',
    aspectClass: 'aspect-square',
  },
  full_width: {
    label: 'Full-Width Banner Card (16:9 / Wide)',
    pixels: '1920 × 1080 px',
    aspectClass: 'aspect-video',
  },
  custom: {
    label: 'Custom Width × Height (កំណត់ទំហំដោយសេរី)',
    pixels: 'Custom px',
    aspectClass: 'aspect-[9/16]',
  },
};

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

function getArtworkStyle(card: DistroKidPromoCard): React.CSSProperties | undefined {
  if (card.aspectRatio === 'custom' && (card.customWidth || 0) > 0 && (card.customHeight || 0) > 0) {
    return {
      aspectRatio: `${card.customWidth} / ${card.customHeight}`,
      maxWidth: `${Math.min(card.customWidth || 400, 640)}px`,
    };
  }
  return undefined;
}

interface DistroKidCardViewProps {
  card: DistroKidPromoCard;
  onClickCard: (card: DistroKidPromoCard) => void;
  variant?: 'spotlight' | 'carousel' | 'compact' | 'bar';
}

export const DistroKidPromoCardView: React.FC<DistroKidCardViewProps> = ({
  card,
  onClickCard,
  variant = 'carousel',
}) => {
  const safeImg = sanitizeImageSrc(card.imageUrl);
  const safePrimary = sanitizeExternalUrl(card.primaryUrl);
  const safeSpotify = sanitizeExternalUrl(card.spotifyUrl);
  const safeApple = sanitizeExternalUrl(card.appleMusicUrl);
  const safeYoutube = sanitizeExternalUrl(card.youtubeUrl);

  const sizeInfo = DISTROKID_SIZE_INFO[card.aspectRatio] || DISTROKID_SIZE_INFO['9:16'];
  const mainHref = safePrimary || safeSpotify || safeApple || safeYoutube || '#';
  const animClass = getAnimationClass(card.cssAnimation);
  const customStyle = getArtworkStyle(card);
  const isFullWidth = card.aspectRatio === 'full_width';
  const ctaLabel = card.ctaText?.trim() || 'Listen Now / DistroKid Link';
  const sizeLabel =
    card.aspectRatio === 'custom' && (card.customWidth || 0) > 0 && (card.customHeight || 0) > 0
      ? `${card.customWidth} × ${card.customHeight} px`
      : sizeInfo.pixels;

  const handleLinkClick = () => {
    onClickCard(card);
  };

  // Compact horizontal bar (for Sticky Bottom placement)
  if (variant === 'bar') {
    return (
      <a
        href={mainHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleLinkClick}
        className={`flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-gradient-to-r from-[#071B1E] via-[#0E1621] to-[#111C28] text-white ${animClass}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {safeImg ? (
            <img
              src={safeImg}
              alt={card.title}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0 bg-black"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
              <Disc3 className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <span>{card.badgeText || 'DISTROKID'}</span>
              {card.artistName && <span className="text-slate-400 truncate">· {card.artistName}</span>}
            </div>
            <div className="text-xs font-bold text-white truncate">{card.title}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold whitespace-nowrap shrink-0">
          <Headphones className="w-3.5 h-3.5" />
          <span>{card.ctaText?.trim() || 'Listen'}</span>
        </span>
      </a>
    );
  }

  if (variant === 'spotlight') {
    return (
      <div
        className={`rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#071B1E] via-[#0E1621] to-[#111C28] text-white overflow-hidden shadow-lg ${animClass}`}
      >
        <div
          className={`p-4 sm:p-5 flex ${
            isFullWidth ? 'flex-col' : 'flex-col sm:flex-row'
          } items-center sm:items-stretch gap-4 sm:gap-5`}
        >
          {/* Exact Aspect Ratio Uncropped Artwork */}
          <a
            href={mainHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleLinkClick}
            className={`${
              isFullWidth ? 'w-full' : 'w-[190px] sm:w-[200px] shrink-0'
            } group block rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl`}
          >
            <div
              className={`w-full ${customStyle ? '' : sizeInfo.aspectClass} relative overflow-hidden bg-black mx-auto`}
              style={customStyle}
            >
              {safeImg ? (
                <img
                  src={safeImg}
                  alt={card.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400 min-h-[160px]">
                  <Music2 className="w-10 h-10" />
                </div>
              )}
            </div>
          </a>

          {/* Release Details & Streaming Links */}
          <div className="flex-1 min-w-0 w-full flex flex-col justify-between gap-4 text-center sm:text-left">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                  <Disc3 className="w-3.5 h-3.5" />
                  {card.badgeText || 'NEW RELEASE'}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-300 text-[10px] font-mono">
                  DISTROKID · {sizeLabel} ({card.aspectRatio})
                </span>
              </div>

              <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                {card.title}
              </h3>

              {card.artistName && (
                <p className="text-xs sm:text-sm text-emerald-200/85 font-medium">
                  {card.artistName}
                </p>
              )}

              <p className="text-xs text-slate-300/80 leading-relaxed">
                ចុចលើរូបភាព ឬប៊ូតុងខាងក្រោមដើម្បីស្តាប់បទចម្រៀងថ្មីនៅលើ Spotify, Apple Music, YouTube និង DistroKid HyperFollow។
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Primary HyperFollow / Listen Now Link */}
              {safePrimary && (
                <a
                  href={safePrimary}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleLinkClick}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold shadow-lg shadow-emerald-500/20 transition-colors"
                >
                  <Headphones className="w-4 h-4 shrink-0" />
                  <span className="truncate">{ctaLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}

              {/* Streaming Platform Direct Links */}
              {(safeSpotify || safeApple || safeYoutube) && (
                <div className="grid grid-cols-3 gap-2">
                  {safeSpotify && (
                    <a
                      href={safeSpotify}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#1DB954]/20 hover:bg-[#1DB954]/30 border border-[#1DB954]/40 text-[#4ADE80] text-xs font-bold transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span className="truncate">Spotify</span>
                    </a>
                  )}
                  {safeApple && (
                    <a
                      href={safeApple}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#FA243C]/20 hover:bg-[#FA243C]/30 border border-[#FA243C]/40 text-rose-300 text-xs font-bold transition-colors"
                    >
                      <Music2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Apple</span>
                    </a>
                  )}
                  {safeYoutube && (
                    <a
                      href={safeYoutube}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#FF0000]/20 hover:bg-[#FF0000]/30 border border-[#FF0000]/40 text-red-300 text-xs font-bold transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span className="truncate">YouTube</span>
                    </a>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                  DistroKid Promo Card
                </span>
                <span className="font-mono tabular-nums">
                  {(card.clicks || 0).toLocaleString()} clicks
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Carousel / Compact vertical card
  return (
    <div
      className={`${
        variant === 'compact' ? 'w-full max-w-[260px] mx-auto' : 'w-[215px] sm:w-[230px] shrink-0 snap-start'
      } rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E1621] overflow-hidden shadow-md flex flex-col ${animClass}`}
    >
      <a
        href={mainHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleLinkClick}
        className={`block w-full ${customStyle ? '' : sizeInfo.aspectClass} bg-black relative overflow-hidden group`}
        style={customStyle}
      >
        {safeImg ? (
          <img
            src={safeImg}
            alt={card.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-500 min-h-[140px]">
            <Music2 className="w-10 h-10" />
          </div>
        )}
      </a>

      <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <span className="truncate">{card.badgeText || 'DISTROKID'}</span>
            <span className="font-mono text-slate-400 shrink-0">{card.aspectRatio}</span>
          </div>
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            {card.title}
          </h4>
          {card.artistName && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {card.artistName}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          {safePrimary && (
            <a
              href={safePrimary}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleLinkClick}
              className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
            >
              <Headphones className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{card.ctaText?.trim() || 'Listen Now'}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}

          {(safeSpotify || safeApple || safeYoutube) && (
            <div className="flex items-center gap-1.5">
              {safeSpotify && (
                <a
                  href={safeSpotify}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleLinkClick}
                  className="flex-1 py-1.5 px-1.5 rounded-lg bg-[#1DB954]/15 hover:bg-[#1DB954]/25 text-[#15803D] dark:text-[#4ADE80] text-[10px] font-bold text-center truncate transition-colors"
                >
                  Spotify
                </a>
              )}
              {safeApple && (
                <a
                  href={safeApple}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleLinkClick}
                  className="flex-1 py-1.5 px-1.5 rounded-lg bg-[#FA243C]/12 hover:bg-[#FA243C]/22 text-[#BE123C] dark:text-rose-300 text-[10px] font-bold text-center truncate transition-colors"
                >
                  Apple
                </a>
              )}
              {safeYoutube && (
                <a
                  href={safeYoutube}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleLinkClick}
                  className="flex-1 py-1.5 px-1.5 rounded-lg bg-[#FF0000]/12 hover:bg-[#FF0000]/22 text-[#B91C1C] dark:text-red-300 text-[10px] font-bold text-center truncate transition-colors"
                >
                  YouTube
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DistroKidPromoShelfProps {
  cards: DistroKidPromoCard[];
  onClickCard: (card: DistroKidPromoCard) => void;
}

export const DistroKidPromoShelf: React.FC<DistroKidPromoShelfProps> = ({
  cards,
  onClickCard,
}) => {
  if (cards.length === 0) return null;

  if (cards.length === 1) {
    return (
      <section aria-label="DistroKid Promo Card" className="space-y-2">
        <DistroKidPromoCardView card={cards[0]} onClickCard={onClickCard} variant="spotlight" />
      </section>
    );
  }

  return (
    <section
      aria-label="DistroKid Promo Cards"
      className="rounded-2xl border border-emerald-500/25 bg-white dark:bg-[#17212B] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Disc3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              DistroKid Promo Cards · New Releases
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              អូសមើលផ្ទាំងផ្សព្វផ្សាយបទចម្រៀងថ្មី (1080×1920 · 9:16)
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
          {cards.length} releases
        </span>
      </div>

      <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5 snap-x snap-mandatory">
        {cards.map((card) => (
          <DistroKidPromoCardView
            key={card.id}
            card={card}
            onClickCard={onClickCard}
            variant="carousel"
          />
        ))}
      </div>
    </section>
  );
};
