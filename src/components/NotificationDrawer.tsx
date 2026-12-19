import React, { useMemo } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clapperboard,
  Crown,
  Megaphone,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { formatRelativeDate, timestampToMs } from '../lib/firestoreService';
import type { AnnouncementItem, AnnouncementKind, Movie } from '../types/models';

export interface UnifiedChannelUpdate {
  id: string;
  title: string;
  message: string;
  kind: AnnouncementKind;
  movieId?: string;
  timestampMs: number;
  createdAt?: AnnouncementItem['createdAt'];
  source: 'announcement' | 'movie_live';
}

/**
 * Merges Admin announcements AND newly posted / updated movies into a single real-time feed
 * so every user (old invite links, new invite links, and chained share links) never misses
 * a new movie or Admin update even if a movie was edited directly without a manual broadcast.
 */
export function buildUnifiedChannelUpdates(
  announcements: AnnouncementItem[],
  movies: Movie[] = []
): UnifiedChannelUpdate[] {
  const list: UnifiedChannelUpdate[] = [];

  for (const a of announcements) {
    const ts = timestampToMs(a.createdAt);
    list.push({
      id: `ann_${a.id}`,
      title: a.title,
      message: a.message,
      kind: a.kind,
      movieId: a.movieId,
      timestampMs: ts,
      createdAt: a.createdAt,
      source: 'announcement',
    });
  }

  // Synthesize live update entries for recently created/updated movies not already covered
  // by an announcement within 60 minutes for the same movieId
  const recentMovies = [...movies]
    .sort(
      (a, b) =>
        Math.max(timestampToMs(b.updatedAt), timestampToMs(b.createdAt)) -
        Math.max(timestampToMs(a.updatedAt), timestampToMs(a.createdAt))
    )
    .slice(0, 20);

  for (const m of recentMovies) {
    const createdMs = timestampToMs(m.createdAt);
    const updatedMs = timestampToMs(m.updatedAt);
    const latestMs = Math.max(updatedMs, createdMs);
    if (latestMs <= 0) continue;

    const alreadyCovered = list.some(
      (item) =>
        item.movieId === m.id && Math.abs(item.timestampMs - latestMs) <= 60 * 60 * 1000
    );
    if (alreadyCovered) continue;

    const isUpdate = updatedMs > createdMs + 60 * 1000;
    const epCount = Array.isArray(m.episodes) ? m.episodes.length : 0;
    const displayTitle = m.khmerTitle || m.title;

    const kind: AnnouncementKind =
      m.type === 'series'
        ? isUpdate
          ? 'new_episode'
          : 'new_movie'
        : isUpdate
          ? 'movie_update'
          : 'new_movie';

    const title = isUpdate
      ? m.type === 'series'
        ? `Update រឿងភាគ៖ ${displayTitle}${epCount > 0 ? ` (${epCount} ភាគ)` : ''}`
        : `Update រឿង៖ ${displayTitle}`
      : m.type === 'series'
        ? `រឿងភាគថ្មី៖ ${displayTitle}${epCount > 0 ? ` (${epCount} ភាគ)` : ''}`
        : `រឿងថ្មី៖ ${displayTitle}`;

    const message =
      m.description?.trim() ||
      (isUpdate
        ? `Admin បាន Update ទិន្នន័យរឿង "${m.title}" ថ្មីរួចរាល់ — ចុចមើលឥឡូវនេះ!`
        : `មានរឿងថ្មី "${m.title}" (${m.quality || 'Full HD'}) ដាក់បង្ហោះក្នុង Channel ហើយ!`);

    list.push({
      id: `mov_${m.id}_${latestMs}`,
      title,
      message,
      kind,
      movieId: m.id,
      timestampMs: latestMs,
      createdAt: latestMs,
      source: 'movie_live',
    });
  }

  return list.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 40);
}

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  announcements: AnnouncementItem[];
  movies?: Movie[];
  onSelectMovieId?: (movieId: string) => void;
  browserNotifEnabled?: boolean;
  browserNotifPermission?: NotificationPermission | 'unsupported';
  onToggleBrowserNotif?: () => void;
  onRefreshNow?: () => void;
  refreshing?: boolean;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  announcements,
  movies = [],
  onSelectMovieId,
  browserNotifEnabled = false,
  browserNotifPermission = 'unsupported',
  onToggleBrowserNotif,
  onRefreshNow,
  refreshing = false,
}) => {
  const updates = useMemo(
    () => buildUnifiedChannelUpdates(announcements, movies),
    [announcements, movies]
  );

  if (!isOpen) return null;

  const getIcon = (kind: AnnouncementKind) => {
    switch (kind) {
      case 'new_movie':
        return <Clapperboard className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />;
      case 'new_episode':
      case 'movie_update':
        return <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'vip_promo':
        return <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      default:
        return <Megaphone className="w-4 h-4 text-slate-600 dark:text-slate-300" />;
    }
  };

  const getKindLabel = (kind: AnnouncementKind): string => {
    switch (kind) {
      case 'new_movie':
        return 'New Movie · រឿងថ្មី';
      case 'new_episode':
        return 'New Episode · ភាគថ្មី';
      case 'movie_update':
        return 'Admin Update · Update រឿង';
      case 'vip_promo':
        return 'VIP Promo';
      default:
        return 'Announcement';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Channel notifications"
    >
      <div className="w-full max-w-md h-full bg-white dark:bg-[#17212B] border-l border-slate-200 dark:border-white/10 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-5 h-5 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                ការជូនដំណឹង &amp; រឿងថ្មីៗ
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Live Movie Drops &amp; Admin Updates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onRefreshNow && (
              <button
                type="button"
                onClick={onRefreshNow}
                disabled={refreshing}
                title="Refresh latest movies and updates"
                aria-label="Refresh latest updates"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-[#0088CC] dark:text-slate-400 dark:hover:text-[#2AABEE] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Sync Status + 1-Click Device Alert Opt-in */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-[#0E1621] border-b border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="flex items-start gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              ភ្ជាប់ Update ផ្ទាល់ដោយស្វ័យប្រវត្តិសម្រាប់រាល់តំណ Link ទាំងអស់ (Link ចាស់ ថ្មី និង Link Share បន្តបន្ទាប់)។
            </span>
          </div>

          {onToggleBrowserNotif && browserNotifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onToggleBrowserNotif}
              className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                browserNotifEnabled && browserNotifPermission === 'granted'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-[#2AABEE]/40 bg-[#2AABEE]/10 hover:bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {browserNotifEnabled && browserNotifPermission === 'granted' ? (
                  <BellRing className="w-4 h-4 shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {browserNotifEnabled && browserNotifPermission === 'granted'
                    ? 'បានបើកការជូនដំណឹងលើឧបករណ៍ (Live Alerts ON)'
                    : browserNotifPermission === 'denied'
                      ? 'Browser បានបិទសិទ្ធិ Notification (សូមបើកក្នុង Browser Settings)'
                      : 'បើកការជូនដំណឹងពេល Admin ដាក់រឿងថ្មី (Enable Alerts)'}
                </span>
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider shrink-0">
                {browserNotifEnabled && browserNotifPermission === 'granted' ? 'ON' : 'OFF'}
              </span>
            </button>
          )}
        </div>

        {/* Unified Feed List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10">
          {updates.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                មិនទាន់មានការជូនដំណឹងថ្មីទេ
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                រឿងថ្មីៗ ភាគថ្មីៗ និងការ Update ពី Admin នឹងបង្ហាញភ្លាមៗនៅទីនេះ។
              </p>
            </div>
          ) : (
            updates.map((item) => (
              <div
                key={item.id}
                className="p-4 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#0E1621] flex items-center justify-center shrink-0 mt-0.5">
                    {getIcon(item.kind)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#0088CC] dark:text-[#2AABEE]">
                      {getKindLabel(item.kind)}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {item.message}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {formatRelativeDate(item.createdAt)}
                      </span>
                      {item.movieId && onSelectMovieId && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectMovieId(item.movieId!);
                            onClose();
                          }}
                          className="text-xs font-semibold text-[#0088CC] dark:text-[#2AABEE] hover:underline"
                        >
                          មើលរឿងនេះ →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
