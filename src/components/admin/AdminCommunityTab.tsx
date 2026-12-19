import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Hash,
  Megaphone,
  Save,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  getCommunityPostRemainingMinutes,
  isCommunityPostPendingHold,
  isCommunityPostPubliclyVisible,
} from '../../lib/adultContentFilter';
import {
  deleteCommunityPostAdmin,
  formatRelativeDate,
  moderateCommunityPostAdmin,
  saveChannelSettings,
} from '../../lib/firestoreService';
import type { ChannelSettings, CommunityPost } from '../../types/models';

interface AdminCommunityTabProps {
  posts: CommunityPost[];
  settings: ChannelSettings;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

type FilterMode = 'pending' | 'approved' | 'blocked' | 'all';

export const AdminCommunityTab: React.FC<AdminCommunityTabProps> = ({
  posts,
  settings,
  onNotify,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<FilterMode>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [communityEnabled, setCommunityEnabled] = useState(settings.communityEnabled !== false);
  const [dailyLimit, setDailyLimit] = useState(settings.communityDailyLimit ?? 2);
  const [reviewMinutes, setReviewMinutes] = useState(settings.communityReviewMinutes ?? 60);

  useEffect(() => {
    setCommunityEnabled(settings.communityEnabled !== false);
    setDailyLimit(settings.communityDailyLimit ?? 2);
    setReviewMinutes(settings.communityReviewMinutes ?? 60);
  }, [settings.communityEnabled, settings.communityDailyLimit, settings.communityReviewMinutes]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let blocked = 0;
    for (const p of posts) {
      if (isCommunityPostPendingHold(p, nowMs)) pending++;
      else if (isCommunityPostPubliclyVisible(p, nowMs)) approved++;
      else blocked++;
    }
    return { pending, approved, blocked, all: posts.length };
  }, [posts, nowMs]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (filter === 'pending') return isCommunityPostPendingHold(p, nowMs);
      if (filter === 'approved') return isCommunityPostPubliclyVisible(p, nowMs);
      if (filter === 'blocked') {
        return p.isAdultBlocked || p.status === 'blocked_18plus' || p.status === 'rejected';
      }
      return true;
    });
  }, [posts, filter, nowMs]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveChannelSettings({
        ...settings,
        communityEnabled,
        communityDailyLimit: Math.max(1, Math.min(2, Math.floor(Number(dailyLimit) || 2))),
        communityReviewMinutes: Math.max(60, Math.min(1440, Math.floor(Number(reviewMinutes) || 60))),
      });
      onNotify('បានរក្សាទុកការកំណត់ រឿងទូទៅ (Community Stories) ជោគជ័យ!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save community settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModerate = async (
    post: CommunityPost,
    status: 'approved' | 'rejected' | 'blocked_18plus',
    note?: string
  ) => {
    setBusyId(post.id);
    try {
      await moderateCommunityPostAdmin({
        postId: post.id,
        status,
        adminNote: note,
      });
      const label =
        status === 'approved'
          ? 'Approved'
          : status === 'blocked_18plus'
            ? 'Blocked 18+'
            : 'Rejected';
      onNotify(`បានប្តូរស្ថានភាព "${post.title}" ទៅ ${label} ជោគជ័យ!`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Moderation failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (post: CommunityPost) => {
    setBusyId(post.id);
    try {
      await deleteCommunityPostAdmin(post.id);
      onNotify(`បានលុបរឿង "${post.title}" ចេញពីប្រព័ន្ធហើយ។`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Settings Control Card */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Film className="w-5 h-5 text-[#2AABEE]" />
              គ្រប់គ្រងមុខងារ “រឿងទូទៅ” (Community Stories Moderation)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              អ្នកប្រើប្រាស់ផុសបានតែក្នុងផ្នែក រឿងទូទៅ (ដាច់ដោយឡែកពី Channel ផ្លូវការ) · ស្វ័យប្រវត្តិ Block 18+ · ត្រួតពិនិត្យ ១ ម៉ោងមុន Auto-Approve។
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={communityEnabled}
              onChange={(e) => setCommunityEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#2AABEE]"
            />
            បើកដំណើរការ រឿងទូទៅ
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              ដែនកំណត់ផុសក្នុង ១ ថ្ងៃ (Max 2/day)
            </span>
            <input
              type="number"
              min={1}
              max={2}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(Math.max(1, Math.min(2, Number(e.target.value) || 2)))}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              រយៈពេលត្រួតពិនិត្យមុន Auto-Approve (នាទី)
            </span>
            <input
              type="number"
              min={60}
              max={1440}
              value={reviewMinutes}
              onChange={(e) => setReviewMinutes(Math.max(60, Number(e.target.value) || 60))}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] px-3 py-2 font-mono text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] px-4 py-2.5 text-xs font-bold text-white transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingSettings ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់'}
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'pending', label: `កំពុងត្រួតពិនិត្យ ១ ម៉ោង (${counts.pending})` },
            { id: 'approved', label: `បានផ្សព្វផ្សាយ (${counts.approved})` },
            { id: 'blocked', label: `Rejected / Blocked 18+ (${counts.blocked})` },
            { id: 'all', label: `ទាំងអស់ (${counts.all})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              filter === tab.id
                ? 'bg-[#2AABEE] text-slate-950'
                : 'bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Posts List */}
      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          មិនមានរឿងទូទៅក្នុងប្រភេទនេះទេ។
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.map((post) => {
            const isPending = isCommunityPostPendingHold(post, nowMs);
            const isPublic = isCommunityPostPubliclyVisible(post, nowMs);
            const minsLeft = getCommunityPostRemainingMinutes(post, nowMs);
            return (
              <div
                key={post.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {post.khmerTitle || post.title}
                      </span>
                      {post.khmerTitle && post.title !== post.khmerTitle && (
                        <span className="text-xs text-slate-500">({post.title})</span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {post.category}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-300">
                        <Hash className="w-3 h-3" />
                        {post.authorShortCode}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Wallet: {post.authorWalletCode}</span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" /> {post.views || 0} views
                      </span>
                      <span>User Ad Clicks: {post.userAdClicks || 0}</span>
                      <span>{formatRelativeDate(post.createdAt)}</span>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {isPending ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-300">
                        <Clock className="w-3.5 h-3.5" />
                        នៅសល់ ~{minsLeft} នាទី Auto-Approve
                      </span>
                    ) : isPublic ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approved / Live
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-600 dark:text-rose-300">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {post.status === 'blocked_18plus' ? 'Blocked 18+' : 'Rejected'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Links Preview */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] p-2.5 border border-slate-200 dark:border-white/10">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Video Link ({post.provider})</div>
                    <a
                      href={post.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 flex items-center gap-1 text-[#0088CC] dark:text-[#2AABEE] hover:underline break-all"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{post.videoUrl}</span>
                    </a>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] p-2.5 border border-slate-200 dark:border-white/10">
                    <div className="text-[10px] font-bold uppercase text-amber-500 flex items-center gap-1">
                      <Megaphone className="w-3 h-3" /> User&apos;s 1 Ad Link
                    </div>
                    {post.userAdUrl ? (
                      <a
                        href={post.userAdUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 flex items-center gap-1 text-amber-600 dark:text-amber-300 hover:underline break-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {post.userAdTitle ? `${post.userAdTitle} — ` : ''}
                          {post.userAdUrl}
                        </span>
                      </a>
                    ) : (
                      <span className="text-slate-400">គ្មាន Link Ads ភ្ជាប់មកជាមួយទេ</span>
                    )}
                  </div>
                </div>

                {/* Moderation Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {post.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => void handleModerate(post, 'approved', 'Approved by Admin')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve ឥឡូវនេះ
                    </button>
                  )}
                  {post.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => void handleModerate(post, 'rejected', 'Rejected by Admin Manager')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  )}
                  {post.status !== 'blocked_18plus' && (
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => void handleModerate(post, 'blocked_18plus', 'Blocked 18+ content by Admin')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Block 18+
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => void handleDelete(post)}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 px-3 py-1.5 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    លុប
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
