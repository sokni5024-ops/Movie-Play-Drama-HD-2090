import React, { useState } from 'react';
import { Bell, CreditCard, Send, Trash2 } from 'lucide-react';
import {
  createAnnouncement,
  deleteAnnouncement,
  formatRelativeDate,
} from '../../lib/firestoreService';
import type {
  AnnouncementItem,
  AnnouncementKind,
  Movie,
  VipRequestItem,
} from '../../types/models';

interface AdminNotificationsTabProps {
  announcements: AnnouncementItem[];
  movies: Movie[];
  vipRequests: VipRequestItem[];
  onJumpToVip: () => void;
}

export const AdminNotificationsTab: React.FC<AdminNotificationsTabProps> = ({
  announcements,
  movies,
  vipRequests,
  onJumpToVip,
}) => {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [kind, setKind] = useState<AnnouncementKind>('announcement');
  const [movieId, setMovieId] = useState('');
  const [sending, setSending] = useState(false);

  const pendingPayments = vipRequests.filter((r) => r.status === 'pending');

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSending(true);
    try {
      await createAnnouncement({ title, message, kind, movieId });
      setTitle('');
      setMessage('');
      setMovieId('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* System 1: User Notification Bell Broadcaster */}
      <div className="space-y-4">
        <form
          onSubmit={handleBroadcast}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#0088CC] dark:text-[#2AABEE]" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                User Notification Bell
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pushes instant live alerts to every visitor (old, new, and chained Invite/Share links).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as AnnouncementKind)}
              className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            >
              <option value="announcement">Channel Announcement</option>
              <option value="new_movie">New Movie Alert (រឿងថ្មី)</option>
              <option value="new_episode">New Episode Alert (ភាគថ្មី)</option>
              <option value="movie_update">Movie Update Alert (Update រឿង)</option>
              <option value="vip_promo">VIP Promotion</option>
            </select>
            <select
              value={movieId}
              onChange={(e) => setMovieId(e.target.value)}
              className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            >
              <option value="">Link to Movie (optional)</option>
              {movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.khmerTitle ? `${m.khmerTitle} — ${m.title}` : m.title}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notification Title (e.g. រឿងភាគ ក៥ Now Live!)"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />

          <textarea
            rows={3}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your announcement or new episode details..."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />

          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Sending...' : 'Send to User Bell'}
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] divide-y divide-slate-200 dark:divide-white/10">
          {announcements.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No announcements sent yet.</div>
          ) : (
            announcements.map((a) => (
              <div key={a.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{a.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{a.message}</p>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {a.kind} · {formatRelativeDate(a.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteAnnouncement(a.id)}
                  className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* System 2: Real-Time Admin Payment Notification Alerts */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4 h-fit">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-amber-500" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Admin Payment Alerts ({pendingPayments.length} Unread)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time notifications triggered whenever a visitor uploads a QR payment receipt.
              </p>
            </div>
          </div>
          {pendingPayments.length > 0 && (
            <button
              type="button"
              onClick={onJumpToVip}
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold whitespace-nowrap"
            >
              Review Queue
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
          {pendingPayments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No unread payment notifications.
            </div>
          ) : (
            pendingPayments.map((req) => (
              <div key={req.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    New {req.planType === 'daily' ? 'Daily' : 'Monthly'} VIP Receipt ({req.amount}{' '}
                    {req.currency})
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    {req.deviceId} · {formatRelativeDate(req.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onJumpToVip}
                  className="text-[#0088CC] dark:text-[#2AABEE] font-semibold hover:underline shrink-0"
                >
                  Open →
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
