import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Hash,
  Link2,
  Megaphone,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  checkAdult18PlusContent,
  getCommunityPostRemainingMinutes,
  isCommunityPostPendingHold,
  isCommunityPostPubliclyVisible,
} from '../lib/adultContentFilter';
import { formatRelativeDate, submitCommunityPost } from '../lib/firestoreService';
import { getTodayDateKey } from '../lib/quotaGuard';
import { sanitizeImageSrc } from '../lib/imageUtils';
import type { ClientFraudProfile } from '../lib/antiFraudEngine';
import type { ChannelSettings, CommunityPost, UserWallet } from '../types/models';

interface CommunityMoviesSectionProps {
  posts: CommunityPost[];
  wallet: UserWallet | null;
  settings: ChannelSettings;
  fraudProfile?: ClientFraudProfile | null;
  onWatchCommunityPost: (post: CommunityPost) => void;
  onWalletUpdated: (nextWallet: UserWallet) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const COMMUNITY_CATEGORIES = [
  'រឿងទូទៅ',
  'Action',
  'Drama',
  'Romance',
  'Comedy',
  'Horror',
  'Anime',
  'Series',
  'Khmer Movie',
];

export const CommunityMoviesSection: React.FC<CommunityMoviesSectionProps> = ({
  posts,
  wallet,
  settings,
  fraudProfile,
  onWatchCommunityPost,
  onWalletUpdated,
  onNotify,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [composerOpen, setComposerOpen] = useState(false);

  // Composer fields
  const [title, setTitle] = useState('');
  const [khmerTitle, setKhmerTitle] = useState('');
  const [category, setCategory] = useState('រឿងទូទៅ');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnail, setThumbnail] = useState('');
  const [description, setDescription] = useState('');
  const [userAdTitle, setUserAdTitle] = useState('');
  const [userAdUrl, setUserAdUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Refresh timer every 30s so 1-hour pending posts auto-appear smoothly
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = getTodayDateKey();
  const dailyLimit = Math.max(1, Math.min(2, Math.floor(Number(settings.communityDailyLimit ?? 2) || 2)));
  const reviewMinutes = Math.max(60, Math.floor(Number(settings.communityReviewMinutes ?? 60) || 60));
  const usedToday =
    wallet && wallet.communityPostDateKey === todayKey ? wallet.communityPostDailyCount || 0 : 0;
  const remainingToday = Math.max(0, dailyLimit - usedToday);
  const communityEnabled = settings.communityEnabled !== false;

  const liveAdultCheck = useMemo(
    () =>
      checkAdult18PlusContent({
        title,
        khmerTitle,
        description,
        videoUrl,
        thumbnail,
        userAdTitle,
        userAdUrl,
      }),
    [title, khmerTitle, description, videoUrl, thumbnail, userAdTitle, userAdUrl]
  );

  // Publicly visible approved posts (including those whose 1-hour review window has elapsed)
  const publicPosts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return posts.filter((p) => {
      if (!isCommunityPostPubliclyVisible(p, nowMs)) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.khmerTitle || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        p.authorShortCode.includes(q)
      );
    });
  }, [posts, nowMs, searchText, selectedCategory]);

  // Current user's own pending/rejected posts so they can track their 1-hour countdown
  const myPendingPosts = useMemo(() => {
    if (!wallet) return [];
    return posts.filter(
      (p) =>
        p.authorWalletCode === wallet.walletCode &&
        (isCommunityPostPendingHold(p, nowMs) || p.status === 'rejected' || p.status === 'blocked_18plus')
    );
  }, [posts, wallet, nowMs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!wallet) {
      setFormError('កំពុងរៀបចំកាបូប និងលេខកូដ ៤ ខ្ទង់របស់អ្នក... សូមរង់ចាំបន្តិចរួចព្យាយាមម្តងទៀត។');
      return;
    }
    if (remainingToday <= 0) {
      setFormError(`អ្នកបានផុសគ្រប់ដែនកំណត់ (${dailyLimit}/${dailyLimit} រឿងក្នុង១ថ្ងៃ) ហើយ!`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitCommunityPost({
        wallet,
        settings,
        title,
        khmerTitle,
        description,
        thumbnail,
        category,
        videoUrl,
        userAdUrl,
        userAdTitle,
        fraudProfile,
      });
      onWalletUpdated(result.updatedWallet);
      setTitle('');
      setKhmerTitle('');
      setDescription('');
      setVideoUrl('');
      setThumbnail('');
      setUserAdTitle('');
      setUserAdUrl('');
      setComposerOpen(false);
      onNotify(
        `បានផ្ញើរឿង "${title.trim()}" ជូន Admin ត្រួតពិនិត្យ! ប្រព័ន្ធនឹង Approve ដោយស្វ័យប្រវត្តិក្រោយ ${reviewMinutes} នាទី។`,
        'success'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'មិនអាចផុសរឿងបានទេ សូមសាកល្បងម្តងទៀត។';
      setFormError(message);
      onNotify(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header & Posting Quota Card */}
      <div className="rounded-xl border border-[#243244] bg-[#131A24] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#F3F6FA] sm:text-lg">
                រឿងទូទៅ (Community Stories)
              </h2>
              <span className="rounded bg-[#2AABEE]/15 px-2 py-0.5 text-[11px] font-semibold text-[#2AABEE]">
                {publicPosts.length} រឿង
              </span>
              {wallet?.shortCode && (
                <span className="inline-flex items-center gap-1 rounded border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FBBF24]">
                  <Hash className="h-3 w-3" />
                  កូដរបស់អ្នក: {wallet.shortCode}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
              តំបន់សម្រាប់អ្នកប្រើប្រាស់ចែករំលែកតំណ Link រឿងដោយដាច់ដោយឡែកពី Channel ផ្លូវការរបស់ Admin — មានសណ្តាប់ធ្នាប់ និងងាយស្រួលមើល។
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-1.5 text-xs">
              <span className="text-[#94A3B8]">ផុសថ្ងៃនេះ: </span>
              <span className={remainingToday > 0 ? 'font-bold text-emerald-400' : 'font-bold text-amber-400'}>
                {usedToday} / {dailyLimit}
              </span>
            </div>
            <button
              type="button"
              disabled={!communityEnabled || remainingToday <= 0}
              onClick={() => {
                setFormError('');
                setComposerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-3.5 py-2 text-xs font-bold text-[#0D1117] transition hover:bg-[#38BDF8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              ផុសរឿងថ្មី
            </button>
          </div>
        </div>

        {/* Concise Rules Bar */}
        <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-[#1E2836] pt-3 text-[11px] text-[#94A3B8] sm:grid-cols-3">
          <div className="flex items-start gap-2 rounded-lg bg-[#0D1117]/70 px-2.5 py-2">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2AABEE]" />
            <span>
              <strong className="text-[#E2E8F0]">ដែនកំណត់ {dailyLimit} រឿង/ថ្ងៃ</strong> · ត្រួតពិនិត្យ {reviewMinutes} នាទីមុនផ្សព្វផ្សាយ & ជូនដំណឹង Admin។
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-[#0D1117]/70 px-2.5 py-2">
            <Megaphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
            <span>
              <strong className="text-[#E2E8F0]">អាចដាក់ Ads ផ្ទាល់ខ្លួន ១ Link</strong> · លោតបន្ទាប់ពី Ads Admin (Admin 1 → User 1)។
            </span>
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-[#0D1117]/70 px-2.5 py-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>
              <strong className="text-[#E2E8F0]">ហាមរឿង ឬ Ads 18+ ដាច់ខាត</strong> · ប្រព័ន្ធ Block ស្វ័យប្រវត្តិ និងរាយការណ៍ទៅ Admin ភ្លាមៗ។
            </span>
          </div>
        </div>
      </div>

      {/* User's Own Pending / Review Status Tracker */}
      {myPendingPosts.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-300">
            <Clock className="h-4 w-4" />
            រឿងរបស់អ្នកដែលកំពុងរង់ចាំការត្រួតពិនិត្យ ({myPendingPosts.length})
          </div>
          <div className="space-y-2">
            {myPendingPosts.map((post) => {
              const minsLeft = getCommunityPostRemainingMinutes(post, nowMs);
              const isPending = isCommunityPostPendingHold(post, nowMs);
              return (
                <div
                  key={post.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#243244] bg-[#0D1117]/90 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#F3F6FA]">
                      {post.khmerTitle || post.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                      {post.category}
                      {post.userAdUrl ? ' · មានភ្ជាប់ User Ad ១' : ''}
                    </div>
                  </div>
                  {isPending ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300">
                      <Clock className="h-3 w-3" />
                      កំពុងត្រួតពិនិត្យ · នៅសល់ ~{minsLeft} នាទី Auto-Approve
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-300">
                      <AlertTriangle className="h-3 w-3" />
                      {post.status === 'blocked_18plus' ? 'Blocked 18+' : 'មិនត្រូវបានអនុម័ត'}
                      {post.adminNote ? ` — ${post.adminNote}` : ''}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="ស្វែងរករឿងទូទៅ ឬលេខកូដអ្នកផុស (#XXXX)..."
            className="w-full rounded-lg border border-[#243244] bg-[#131A24] py-2 pl-9 pr-3 text-xs text-[#F3F6FA] placeholder-[#64748B] focus:border-[#2AABEE] focus:outline-none"
          />
        </div>
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="rounded-lg border border-[#243244] bg-[#131A24] px-3 py-2 text-xs text-[#E2E8F0] focus:border-[#2AABEE] focus:outline-none"
        >
          <option value="All">ប្រភេទទាំងអស់ (All)</option>
          {COMMUNITY_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Approved Community Stories Grid */}
      {publicPosts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#243244] bg-[#131A24]/60 px-6 py-12 text-center">
          <Film className="mx-auto h-9 w-9 text-[#475569]" />
          <p className="mt-3 text-sm font-semibold text-[#E2E8F0]">
            មិនទាន់មានរឿងទូទៅត្រូវបានផ្សព្វផ្សាយនៅឡើយទេ
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            ចុចប៊ូតុង “ផុសរឿងថ្មី” ខាងលើដើម្បីចែករំលែកតំណរឿងរបស់អ្នក (អាចផុសបាន {dailyLimit} រឿងក្នុង១ថ្ងៃ)។
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {publicPosts.map((post) => {
            const posterSrc = sanitizeImageSrc(post.thumbnail);
            return (
              <article
                key={post.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#243244] bg-[#131A24] transition hover:border-[#2AABEE]/50"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0D1117]">
                  {posterSrc ? (
                    <img
                      src={posterSrc}
                      alt={post.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#162030] to-[#0D1117]">
                      <Film className="h-10 w-10 text-[#334155]" />
                    </div>
                  )}
                  <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#0D1117]/85 px-2 py-0.5 text-[10px] font-bold text-[#2AABEE] backdrop-blur-sm">
                      {post.category}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#0D1117]/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FBBF24] backdrop-blur-sm">
                      <Hash className="h-2.5 w-2.5" />
                      {post.authorShortCode}
                    </span>
                  </div>
                  {post.userAdUrl && (
                    <span className="absolute right-2.5 top-2.5 rounded bg-amber-500/90 px-2 py-0.5 text-[10px] font-bold text-[#0D1117]">
                      Creator Ad
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-3.5">
                  <h3 className="line-clamp-1 text-sm font-bold text-[#F3F6FA]">
                    {post.khmerTitle || post.title}
                  </h3>
                  {post.khmerTitle && post.title !== post.khmerTitle && (
                    <p className="line-clamp-1 text-xs text-[#94A3B8]">{post.title}</p>
                  )}
                  {post.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                      {post.description}
                    </p>
                  )}

                  <div className="mt-auto pt-3">
                    <div className="mb-2.5 flex items-center justify-between text-[11px] text-[#64748B]">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" />
                        {(post.views || 0).toLocaleString()} views
                      </span>
                      <span>{formatRelativeDate(post.createdAt)}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onWatchCommunityPost(post)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2AABEE] px-3 py-2 text-xs font-bold text-[#0D1117] transition hover:bg-[#38BDF8]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      មើលរឿង ({post.provider === 'google_drive' ? 'Google Drive' : post.provider === 'terabox' ? 'TeraBox' : 'Watch Link'})
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Composer Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ផុសរឿងទូទៅថ្មី"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#243244] bg-[#131A24] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#1E2836] pb-3.5">
              <div>
                <h3 className="text-base font-bold text-[#F3F6FA]">ផុសរឿងទូទៅថ្មី (Post Community Story)</h3>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  សល់សិទ្ធិផុសថ្ងៃនេះ: <strong className="text-emerald-400">{remainingToday}/{dailyLimit} រឿង</strong> · ត្រួតពិនិត្យ {reviewMinutes} នាទីមុនបង្ហាញជាសាធារណៈ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#1E2836] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {liveAdultCheck.blocked && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div>
                    <div className="font-bold text-rose-300">ប្រព័ន្ធការពារ 18+ បានរកឃើញពាក្យ/តំណហាមឃាត់!</div>
                    <p className="mt-0.5 text-[11px]">{liveAdultCheck.reason}</p>
                  </div>
                </div>
              )}

              {formError && !liveAdultCheck.blocked && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CBD5E1]">
                    ចំណងជើងរឿង (Title) *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="ឧ. Action Hero 2026"
                    className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CBD5E1]">
                    ចំណងជើងខ្មែរ (Optional)
                  </label>
                  <input
                    type="text"
                    value={khmerTitle}
                    onChange={(e) => setKhmerTitle(e.target.value)}
                    placeholder="ឧ. រឿង វីរបុរសប្រយុទ្ធ"
                    className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CBD5E1]">ប្រភេទរឿង (Category)</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                  >
                    {COMMUNITY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CBD5E1]">
                    Link រូបភាព Poster (Optional)
                  </label>
                  <input
                    type="url"
                    value={thumbnail}
                    onChange={(e) => setThumbnail(e.target.value)}
                    placeholder="https://.../poster.jpg"
                    className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1]">
                  <Link2 className="h-3.5 w-3.5 text-[#2AABEE]" />
                  តំណ Link វីដេអូរឿង (Google Drive / TeraBox / Video URL) *
                </label>
                <input
                  type="url"
                  required
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CBD5E1]">
                  ការពិពណ៌នាខ្លី (Description · Optional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="ព័ត៌មានខ្លីៗអំពីរឿងនេះ..."
                  className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-2 text-xs text-[#F3F6FA] focus:border-[#2AABEE] focus:outline-none"
                />
              </div>

              {/* Strictly 1 User Ad Link Slot */}
              <div className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FBBF24]">
                    <Megaphone className="h-3.5 w-3.5" />
                    Link Ads ផ្ទាល់ខ្លួនរបស់អ្នក (Optional · ដាក់បានតែ ១ Link ប៉ុណ្ណោះ)
                  </span>
                  <span className="rounded bg-[#F59E0B]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FBBF24]">
                    Max 1 Ad
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#CBD5E1]">
                  នៅពេលអ្នកមើលចុចមើលរឿងនេះ៖ ប្រព័ន្ធនឹងបង្ហាញ <strong>Ads របស់ Admin ១ មុន</strong> រួចបន្តលោតទៅ <strong>Ads របស់អ្នក ១</strong> មុនចូលមើលរឿង។
                </p>

                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#CBD5E1]">
                      ចំណងជើង Ads របស់អ្នក
                    </label>
                    <input
                      type="text"
                      value={userAdTitle}
                      onChange={(e) => setUserAdTitle(e.target.value)}
                      placeholder="ឧ. គាំទ្រ Channel របស់ខ្ញុំ"
                      className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-2.5 py-1.5 text-xs text-[#F3F6FA] focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#CBD5E1]">
                      <ExternalLink className="h-3 w-3 text-[#F59E0B]" />
                      តំណ Link Ads (១ Link)
                    </label>
                    <input
                      type="url"
                      value={userAdUrl}
                      onChange={(e) => setUserAdUrl(e.target.value)}
                      placeholder="https://your-ad-link.com/..."
                      className="w-full rounded-lg border border-[#243244] bg-[#0D1117] px-2.5 py-1.5 text-xs text-[#F3F6FA] focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1117] px-3 py-2 text-[11px] text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  ស្កេន 18+ ស្វ័យប្រវត្តិ · ត្រួតពិនិត្យ {reviewMinutes} នាទី
                </span>
                <span className="inline-flex items-center gap-1 text-[#2AABEE]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Auto-Approve
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="rounded-lg border border-[#243244] px-4 py-2 text-xs font-semibold text-[#CBD5E1] hover:bg-[#1E2836]"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={submitting || liveAdultCheck.blocked}
                  className="rounded-lg bg-[#2AABEE] px-4 py-2 text-xs font-bold text-[#0D1117] transition hover:bg-[#38BDF8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'កំពុងផ្ញើត្រួតពិនិត្យ...' : 'ផុសរឿងទូទៅ (Submit)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
