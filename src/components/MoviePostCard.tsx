import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  Eye,
  Flame,
  HardDrive,
  Lock,
  Pin,
  Play,
} from 'lucide-react';
import {
  computeDiscountedCoinPrice,
  type ResolvedCoinDiscountEvent,
} from '../lib/coinDiscountEngine';
import { buildVideoUnlockKey } from '../lib/deviceVip';
import { formatRelativeDate } from '../lib/firestoreService';
import { SmartImage } from './SmartImage';
import type { Episode, Movie, WatchTarget } from '../types/models';

interface MoviePostCardProps {
  movie: Movie;
  isVip: boolean;
  unlockedKeys: Set<string>;
  coinLabel: string;
  coinDiscountEvent?: ResolvedCoinDiscountEvent | null;
  onTriggerWatch: (target: WatchTarget) => void;
  onRequestVip: () => void;
  onRequestCoinUnlock: (target: WatchTarget) => void;
}

export const MoviePostCard: React.FC<MoviePostCardProps> = ({
  movie,
  isVip,
  unlockedKeys,
  coinLabel,
  coinDiscountEvent,
  onTriggerWatch,
  onRequestVip,
  onRequestCoinUnlock,
}) => {
  const episodes = movie.episodes || [];
  const [showAllEpisodes, setShowAllEpisodes] = useState(episodes.length <= 6);

  const visibleEpisodes = showAllEpisodes ? episodes : episodes.slice(0, 4);

  const movieUnlockKey = buildVideoUnlockKey(movie.id);
  const rawMovieCoinPrice = Math.max(0, Number(movie.coinPrice) || 0);
  const moviePricing = computeDiscountedCoinPrice(rawMovieCoinPrice, coinDiscountEvent, movie.id);
  const movieCoinPrice = moviePricing.finalPrice;
  const movieUnlockedByCoins = unlockedKeys.has(movieUnlockKey);
  const movieVipLocked = movie.isVipOnly && !isVip;
  const movieCoinLocked = !movieVipLocked && movieCoinPrice > 0 && !isVip && !movieUnlockedByCoins;
  const isMovieInActiveEvent = Boolean(
    coinDiscountEvent &&
      coinDiscountEvent.status === 'active' &&
      coinDiscountEvent.discountedMovieIds.has(movie.id)
  );

  const buildMovieWatchTarget = (useBackup = false): WatchTarget => {
    const fallbackPrimary = movie.primaryUrl || episodes[0]?.primaryUrl || '';
    const fallbackBackup = movie.backupUrl || episodes[0]?.backupUrl || '';
    return {
      movieId: movie.id,
      movieTitle: movie.khmerTitle ? `${movie.khmerTitle} — ${movie.title}` : movie.title,
      primaryUrl: useBackup && fallbackBackup ? fallbackBackup : fallbackPrimary,
      backupUrl: useBackup ? fallbackPrimary : fallbackBackup,
      provider: useBackup
        ? movie.provider === 'google_drive'
          ? 'terabox'
          : 'google_drive'
        : movie.provider || episodes[0]?.provider || 'google_drive',
      isVipOnly: movie.isVipOnly,
      coinPrice: movieCoinPrice,
      originalCoinPrice: moviePricing.hasDiscount ? moviePricing.originalPrice : undefined,
      discountLabel: moviePricing.hasDiscount ? moviePricing.discountBadge : undefined,
      unlockKey: movieUnlockKey,
    };
  };

  const handleMovieClick = (useBackup = false) => {
    if (movieVipLocked) {
      onRequestVip();
      return;
    }
    const target = buildMovieWatchTarget(useBackup);
    if (movieCoinLocked) {
      onRequestCoinUnlock(target);
      return;
    }
    onTriggerWatch(target);
  };

  const handleEpisodeClick = (ep: Episode) => {
    const vipLocked = (movie.isVipOnly || ep.isVipOnly) && !isVip;
    if (vipLocked) {
      onRequestVip();
      return;
    }
    const epRawCoinPrice = Math.max(0, Number(ep.coinPrice) || 0);
    const baseEffectivePrice = epRawCoinPrice > 0 ? epRawCoinPrice : rawMovieCoinPrice;
    const epPricing = computeDiscountedCoinPrice(baseEffectivePrice, coinDiscountEvent, movie.id);
    const effectivePrice = epPricing.finalPrice;
    const epUnlockKey = buildVideoUnlockKey(movie.id, ep.id);
    const alreadyUnlocked =
      isVip || unlockedKeys.has(epUnlockKey) || (epRawCoinPrice === 0 && movieUnlockedByCoins);

    const target: WatchTarget = {
      movieId: movie.id,
      episodeId: ep.id,
      movieTitle: movie.khmerTitle || movie.title,
      episodeTitle: ep.title,
      primaryUrl: ep.primaryUrl,
      backupUrl: ep.backupUrl,
      provider: ep.provider,
      isVipOnly: movie.isVipOnly || ep.isVipOnly,
      coinPrice: effectivePrice,
      originalCoinPrice: epPricing.hasDiscount ? epPricing.originalPrice : undefined,
      discountLabel: epPricing.hasDiscount ? epPricing.discountBadge : undefined,
      unlockKey: epRawCoinPrice > 0 ? epUnlockKey : movieUnlockKey,
    };

    if (effectivePrice > 0 && !alreadyUnlocked) {
      onRequestCoinUnlock(target);
      return;
    }
    onTriggerWatch(target);
  };

  const providerLabel =
    movie.provider === 'terabox'
      ? 'TeraBox'
      : movie.provider === 'google_drive'
      ? 'Google Drive'
      : 'Direct Mirror';

  return (
    <article
      id={`post-${movie.id}`}
      className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden transition-colors"
    >
      {/* Thumbnail Banner (Clickable) */}
      <button
        type="button"
        onClick={() => handleMovieClick(false)}
        className="relative block w-full text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2AABEE]"
      >
        <div className="aspect-video w-full overflow-hidden bg-slate-200 dark:bg-[#0E1621]">
          <SmartImage
            src={movie.thumbnail}
            alt={movie.title}
            fallbackLabel={movie.khmerTitle || movie.title}
            className="w-full h-full object-cover group-hover:scale-[1.015] transition-transform duration-300"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end justify-between p-4 gap-2">
          <div className="flex items-center gap-2 text-white text-xs font-medium">
            <span
              className={`inline-flex items-center justify-center w-9 h-9 rounded-full shadow-md group-hover:scale-105 transition-transform ${
                movieVipLocked || movieCoinLocked
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#2AABEE] text-[#0E1621]'
              }`}
            >
              {movieVipLocked ? (
                <Lock className="w-4 h-4" />
              ) : movieCoinLocked ? (
                <Coins className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </span>
            <span className="drop-shadow-sm">
              {movieVipLocked
                ? 'VIP Only · Tap to Unlock'
                : movieCoinLocked
                ? `${movieCoinPrice} ${coinLabel} · Tap to Unlock`
                : movieUnlockedByCoins && movieCoinPrice > 0
                ? 'Unlocked · Tap to Watch'
                : isVip
                ? `Instant ${providerLabel} Access`
                : `Watch via ${providerLabel}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
            {isMovieInActiveEvent && !isVip && !movieUnlockedByCoins && (
              <span className="inline-flex items-center gap-1 text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-rose-500 text-white shadow-sm">
                <Flame className="w-3.5 h-3.5" />
                {coinDiscountEvent?.discountBadgeText} SALE
              </span>
            )}
            {movieCoinPrice > 0 && !isVip && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-mono font-bold px-2.5 py-1 rounded-md backdrop-blur-sm ${
                  movieUnlockedByCoins
                    ? 'bg-emerald-500/90 text-white'
                    : 'bg-amber-400/95 text-slate-950'
                }`}
              >
                {movieUnlockedByCoins ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Unlocked
                  </>
                ) : (
                  <>
                    <Coins className="w-3.5 h-3.5" />
                    {moviePricing.hasDiscount && (
                      <span className="line-through opacity-60 text-[11px]">
                        {moviePricing.originalPrice}
                      </span>
                    )}
                    <span>
                      {movieCoinPrice} {coinLabel}
                    </span>
                  </>
                )}
              </span>
            )}
            {movie.quality && (
              <span className="text-xs font-mono font-semibold text-white/95 bg-black/55 backdrop-blur-sm px-2.5 py-1 rounded-md">
                {movie.quality}
              </span>
            )}
          </div>
        </div>
      </button>

      {/* Channel Message Content */}
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* Quiet Metadata Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5">
            {movie.isPinned && (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-[#0088CC] dark:text-[#2AABEE]">
                  <Pin className="w-3.5 h-3.5" />
                  Pinned
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{movie.type === 'series' ? 'Series' : 'Movie'}</span>
            <span aria-hidden="true">·</span>
            <span>{movie.category}</span>
            {movie.year && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{movie.year}</span>
              </>
            )}
            {movie.isVipOnly && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                  <Crown className="w-3.5 h-3.5" />
                  VIP
                </span>
              </>
            )}
            {movieCoinPrice > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    movieUnlockedByCoins || isVip
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : moviePricing.hasDiscount
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  {movieUnlockedByCoins || isVip ? (
                    'Unlocked'
                  ) : moviePricing.hasDiscount ? (
                    <>
                      <span className="line-through opacity-60 font-mono">
                        {moviePricing.originalPrice}
                      </span>
                      <span className="font-mono">
                        {movieCoinPrice} {coinLabel} ({moviePricing.discountBadge})
                      </span>
                    </>
                  ) : (
                    `${movieCoinPrice} ${coinLabel}`
                  )}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3.5 h-3.5" />
              {movie.views.toLocaleString()}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeDate(movie.createdAt)}</span>
          </div>
        </div>

        {/* Clickable Movie Title */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handleMovieClick(false)}
            className="text-left group focus:outline-none"
          >
            {movie.khmerTitle && (
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 group-hover:text-[#0088CC] dark:group-hover:text-[#2AABEE] transition-colors leading-snug">
                {movie.khmerTitle}
              </h2>
            )}
            <h3
              className={`${
                movie.khmerTitle
                  ? 'text-sm font-medium text-slate-600 dark:text-slate-300'
                  : 'text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50'
              } group-hover:text-[#0088CC] dark:group-hover:text-[#2AABEE] transition-colors`}
            >
              {movie.title}
            </h3>
          </button>

          {movie.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
              {movie.description}
            </p>
          )}
        </div>

        {/* Unboxed Tags */}
        {movie.tags && movie.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#0088CC] dark:text-[#2AABEE]/90">
            {movie.tags.map((tag) => (
              <span key={tag}>#{tag.replace(/\s+/g, '')}</span>
            ))}
          </div>
        )}

        {/* Episode List (For Series) OR Primary Watch CTA (For Single Movie) */}
        {episodes.length > 0 ? (
          <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Episodes ({episodes.length})</span>
              <span className="font-normal text-slate-500 dark:text-slate-400">
                {isVip ? 'VIP Direct Open' : 'Tap episode to watch'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visibleEpisodes.map((ep) => {
                const epVipLocked = (movie.isVipOnly || ep.isVipOnly) && !isVip;
                const epRawCoinPrice = Math.max(0, Number(ep.coinPrice) || 0);
                const epBasePrice = epRawCoinPrice > 0 ? epRawCoinPrice : rawMovieCoinPrice;
                const epPricing = computeDiscountedCoinPrice(epBasePrice, coinDiscountEvent, movie.id);
                const effectivePrice = epPricing.finalPrice;
                const epUnlockKey = buildVideoUnlockKey(movie.id, ep.id);
                const epUnlockedByCoins =
                  unlockedKeys.has(epUnlockKey) || (epRawCoinPrice === 0 && movieUnlockedByCoins);
                const epCoinLocked = !epVipLocked && effectivePrice > 0 && !isVip && !epUnlockedByCoins;
                const isLocked = epVipLocked || epCoinLocked;

                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => handleEpisodeClick(ep)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[46px] rounded-xl border text-left transition-colors ${
                      epCoinLocked && epPricing.hasDiscount
                        ? 'border-rose-500/45 bg-rose-500/[0.06] hover:bg-rose-500/12 text-slate-800 dark:text-slate-100'
                        : isLocked
                        ? 'border-amber-500/35 bg-amber-500/[0.06] hover:bg-amber-500/12 text-slate-800 dark:text-slate-100'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-[#2AABEE]/50 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          epCoinLocked && epPricing.hasDiscount
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : isLocked
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : epUnlockedByCoins && effectivePrice > 0
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
                        }`}
                      >
                        {epVipLocked ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : epCoinLocked ? (
                          <Coins className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-medium truncate">{ep.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                          <span>{ep.provider === 'terabox' ? 'TeraBox' : 'Google Drive'}</span>
                          {ep.duration && <span>· {ep.duration}</span>}
                          {ep.isVipOnly && <span>· VIP</span>}
                          {!epVipLocked && effectivePrice > 0 && !isVip && (
                            epUnlockedByCoins ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                · Unlocked
                              </span>
                            ) : epPricing.hasDiscount ? (
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-rose-600 dark:text-rose-400">
                                · <span className="line-through opacity-60">{epPricing.originalPrice}</span>
                                <span>{effectivePrice} {coinLabel}</span>
                                <span className="text-[10px]">({epPricing.discountBadge})</span>
                              </span>
                            ) : (
                              <span>· {effectivePrice} {coinLabel}</span>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {episodes.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAllEpisodes((v) => !v)}
                className="w-full py-2 text-xs font-medium text-[#0088CC] dark:text-[#2AABEE] hover:underline inline-flex items-center justify-center gap-1"
              >
                {showAllEpisodes ? (
                  <>
                    Show fewer episodes <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    Show all {episodes.length} episodes <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>
        ) : (
          <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleMovieClick(false)}
              className={`flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                movieCoinLocked && moviePricing.hasDiscount
                  ? 'bg-rose-500 hover:bg-rose-600 text-white'
                  : movieVipLocked || movieCoinLocked
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  : 'bg-[#0088CC] hover:bg-[#0077B3] text-white'
              }`}
            >
              {movieVipLocked ? (
                <>
                  <Crown className="w-4 h-4" />
                  Unlock with VIP Pass
                </>
              ) : movieCoinLocked ? (
                <>
                  {moviePricing.hasDiscount ? <Flame className="w-4 h-4" /> : <Coins className="w-4 h-4" />}
                  {moviePricing.hasDiscount ? (
                    <>
                      <span>Unlock ({movieCoinPrice} {coinLabel})</span>
                      <span className="line-through opacity-75 text-xs font-mono">
                        {moviePricing.originalPrice}
                      </span>
                      <span className="text-xs font-mono font-bold bg-black/20 px-1.5 py-0.5 rounded">
                        {moviePricing.discountBadge}
                      </span>
                    </>
                  ) : (
                    <>Unlock ({movieCoinPrice} {coinLabel})</>
                  )}
                </>
              ) : (
                <>
                  <HardDrive className="w-4 h-4" />
                  Watch on {providerLabel}
                </>
              )}
            </button>

            {movie.backupUrl && !movieVipLocked && !movieCoinLocked && (
              <button
                type="button"
                onClick={() => handleMovieClick(true)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap transition-colors"
              >
                Backup Link ({movie.provider === 'google_drive' ? 'TeraBox' : 'Google Drive'})
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
