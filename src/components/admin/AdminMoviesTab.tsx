import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Coins,
  Crown,
  Edit3,
  FolderSearch,
  Loader2,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { createAnnouncement, deleteMovie, upsertMovie } from '../../lib/firestoreService';
import { generateDocumentId } from '../../lib/deviceVip';
import {
  parseSmartMoviePaste,
  scanCloudFolderForMovie,
  type SmartMovieParseResult,
} from '../../lib/smartMovieParser';
import { ImageSourceInput } from '../ImageSourceInput';
import { SmartImage } from '../SmartImage';
import type { Episode, Movie, VideoProvider } from '../../types/models';

interface AdminMoviesTabProps {
  movies: Movie[];
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
}

interface MovieFormState {
  id: string;
  title: string;
  khmerTitle: string;
  description: string;
  thumbnail: string;
  type: 'movie' | 'series';
  category: string;
  tagsText: string;
  year: number;
  quality: string;
  isVipOnly: boolean;
  coinPrice: number;
  isPinned: boolean;
  primaryUrl: string;
  backupUrl: string;
  provider: VideoProvider;
  episodes: Episode[];
  views: number;
  notifyUsers: boolean;
}

function createEmptyMovieForm(): MovieFormState {
  return {
    id: '',
    title: '',
    khmerTitle: '',
    description: '',
    thumbnail: '',
    type: 'movie',
    category: 'Action',
    tagsText: 'Khmer Dub, Full HD',
    year: new Date().getFullYear(),
    quality: '1080p Full HD',
    isVipOnly: false,
    coinPrice: 0,
    isPinned: false,
    primaryUrl: '',
    backupUrl: '',
    provider: 'google_drive',
    episodes: [],
    views: 0,
    notifyUsers: true,
  };
}

export const AdminMoviesTab: React.FC<AdminMoviesTabProps> = ({
  movies,
  autoOpenNew,
  onAutoOpenHandled,
}) => {
  const [editing, setEditing] = useState<MovieFormState | null>(null);
  const [isNew, setIsNew] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Smart Auto-Fill (Paste Title & Links + Cloud Folder Scanner)
  const [smartMode, setSmartMode] = useState<'paste' | 'folder'>('paste');
  const [smartPasteText, setSmartPasteText] = useState('');
  const [cloudFolderUrl, setCloudFolderUrl] = useState('');
  const [scanningFolder, setScanningFolder] = useState(false);
  const [smartSummary, setSmartSummary] = useState<{
    message: string;
    missingEnglish: boolean;
    tone: 'success' | 'warn' | 'error';
  } | null>(null);

  useEffect(() => {
    if (autoOpenNew) {
      setIsNew(true);
      setEditing(createEmptyMovieForm());
      setError(null);
      setSmartPasteText('');
      setCloudFolderUrl('');
      setSmartSummary(null);
      onAutoOpenHandled?.();
    }
  }, [autoOpenNew, onAutoOpenHandled]);

  const openNew = () => {
    setIsNew(true);
    setEditing(createEmptyMovieForm());
    setError(null);
    setSmartPasteText('');
    setCloudFolderUrl('');
    setSmartSummary(null);
  };

  const applySmartParseResult = (parsed: SmartMovieParseResult) => {
    setEditing((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        title: parsed.englishTitle || prev.title,
        khmerTitle: parsed.khmerTitle || prev.khmerTitle,
        year: parsed.year || prev.year,
        quality: parsed.quality || prev.quality,
        thumbnail: parsed.thumbnail || prev.thumbnail,
        type: parsed.type,
        provider: parsed.provider,
        primaryUrl: parsed.primaryUrl || prev.primaryUrl,
        episodes: parsed.episodes.length > 0 ? parsed.episodes : prev.episodes,
      };
    });

    const parts: string[] = [];
    if (parsed.khmerTitle) parts.push(`ខ្មែរ: "${parsed.khmerTitle}"`);
    if (parsed.englishTitle) parts.push(`EN: "${parsed.englishTitle}"`);
    parts.push(
      parsed.type === 'series'
        ? `Series ${parsed.episodes.length} ភាគ (ស្វ័យប្រវត្តិ)`
        : parsed.stats.videoCount === 1
          ? 'Single Movie (1 Link)'
          : 'មិនទាន់មាន Link វីដេអូ'
    );
    if (parsed.stats.thumbnailFound) parts.push('Thumbnail ✓');

    setSmartSummary({
      message: `${parsed.stats.providerLabel} → ${parts.join(' · ')}`,
      missingEnglish: parsed.missingEnglish,
      tone: parsed.missingEnglish ? 'warn' : 'success',
    });
  };

  const handleSmartPasteParse = async () => {
    if (!smartPasteText.trim()) return;
    const parsed = parseSmartMoviePaste(smartPasteText);

    // If user pasted a Google Drive folder link directly into the paste box, scan it automatically!
    if (parsed.detectedFolderUrl && parsed.stats.videoCount === 0) {
      setCloudFolderUrl(parsed.detectedFolderUrl);
      await handleScanCloudFolder(parsed.detectedFolderUrl, parsed);
      return;
    }

    applySmartParseResult(parsed);
  };

  const handleScanCloudFolder = async (overrideUrl?: string, pasteFallback?: SmartMovieParseResult) => {
    const targetUrl = (overrideUrl ?? cloudFolderUrl).trim();
    if (!targetUrl) return;
    setScanningFolder(true);
    setSmartSummary(null);
    try {
      const scanned = await scanCloudFolderForMovie(targetUrl);
      // Preserve any title/thumbnail pasted alongside the folder link
      if (pasteFallback) {
        if (!scanned.khmerTitle && pasteFallback.khmerTitle) scanned.khmerTitle = pasteFallback.khmerTitle;
        if (!scanned.englishTitle && pasteFallback.englishTitle) {
          scanned.englishTitle = pasteFallback.englishTitle;
          scanned.missingEnglish = false;
        }
        if (!scanned.thumbnail && pasteFallback.thumbnail) {
          scanned.thumbnail = pasteFallback.thumbnail;
          scanned.stats.thumbnailFound = true;
        }
      }
      applySmartParseResult(scanned);
    } catch (err) {
      setSmartSummary({
        message: err instanceof Error ? err.message : 'មិនអាចស្កេន Cloud Folder បានទេ។',
        missingEnglish: false,
        tone: 'error',
      });
    } finally {
      setScanningFolder(false);
    }
  };

  const openEdit = (m: Movie) => {
    setIsNew(false);
    setEditing({
      id: m.id,
      title: m.title,
      khmerTitle: m.khmerTitle || '',
      description: m.description || '',
      thumbnail: m.thumbnail || '',
      type: m.type,
      category: m.category,
      tagsText: (m.tags || []).join(', '),
      year: m.year || new Date().getFullYear(),
      quality: m.quality || '1080p Full HD',
      isVipOnly: m.isVipOnly,
      coinPrice: Math.max(0, Number(m.coinPrice) || 0),
      isPinned: m.isPinned,
      primaryUrl: m.primaryUrl || '',
      backupUrl: m.backupUrl || '',
      provider: m.provider || 'google_drive',
      episodes: (m.episodes || []).map((ep) => ({ ...ep, coinPrice: Math.max(0, Number(ep.coinPrice) || 0) })),
      views: m.views || 0,
      notifyUsers: true,
    });
    setError(null);
  };

  const addEpisodeRow = () => {
    if (!editing) return;
    const nextNum = editing.episodes.length + 1;
    const newEp: Episode = {
      id: generateDocumentId('ep'),
      episodeNumber: nextNum,
      title: `រឿងភាគ ភាគទី ${nextNum}`,
      primaryUrl: '',
      backupUrl: '',
      provider: 'google_drive',
      duration: '45m',
      isVipOnly: false,
      coinPrice: 0,
    };
    setEditing({
      ...editing,
      type: 'series',
      episodes: [...editing.episodes, newEp],
    });
  };

  const updateEpisode = (index: number, patch: Partial<Episode>) => {
    if (!editing) return;
    const next = [...editing.episodes];
    next[index] = { ...next[index], ...patch };
    setEditing({ ...editing, episodes: next });
  };

  const removeEpisode = (index: number) => {
    if (!editing) return;
    setEditing({
      ...editing,
      episodes: editing.episodes.filter((_, i) => i !== index),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.title.trim()) {
      setError('Movie or Series Title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const tags = editing.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const savedId = await upsertMovie(
        {
          id: editing.id,
          title: editing.title,
          khmerTitle: editing.khmerTitle,
          description: editing.description,
          thumbnail: editing.thumbnail,
          type: editing.type,
          category: editing.category || 'General',
          tags,
          year: editing.year,
          quality: editing.quality,
          isVipOnly: editing.isVipOnly,
          coinPrice: Math.max(0, Math.floor(Number(editing.coinPrice) || 0)),
          isPinned: editing.isPinned,
          primaryUrl: editing.primaryUrl,
          backupUrl: editing.backupUrl,
          provider: editing.provider,
          episodes: editing.episodes,
          views: editing.views,
        },
        isNew
      );

      if (editing.notifyUsers) {
        const displayTitle = editing.khmerTitle || editing.title;
        const epCount = editing.episodes.length;
        const annKind = isNew
          ? editing.type === 'series'
            ? 'new_episode'
            : 'new_movie'
          : editing.type === 'series'
            ? 'new_episode'
            : 'movie_update';
        const annTitle = isNew
          ? editing.type === 'series'
            ? `រឿងភាគថ្មី៖ ${displayTitle}${epCount > 0 ? ` (${epCount} ភាគ)` : ''}`
            : `រឿងថ្មី៖ ${displayTitle}`
          : editing.type === 'series'
            ? `Update រឿងភាគ៖ ${displayTitle}${epCount > 0 ? ` (${epCount} ភាគ)` : ''}`
            : `Update រឿង៖ ${displayTitle}`;

        await createAnnouncement({
          title: annTitle,
          message:
            editing.description.slice(0, 180) ||
            (isNew
              ? `មានរឿងថ្មី (${editing.quality}) តាម Google Drive & TeraBox — ចុចមើលឥឡូវនេះ!`
              : `Admin បាន Update ទិន្នន័យរឿង "${displayTitle}" (${editing.quality}) រួចរាល់ — ចុចមើលឥឡូវនេះ!`),
          kind: annKind,
          movieId: savedId,
        });
      }
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save post.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (m: Movie, field: 'isPinned' | 'isVipOnly') => {
    try {
      await upsertMovie(
        {
          id: m.id,
          title: m.title,
          khmerTitle: m.khmerTitle,
          description: m.description,
          thumbnail: m.thumbnail,
          type: m.type,
          category: m.category,
          tags: m.tags,
          year: m.year,
          quality: m.quality,
          isVipOnly: field === 'isVipOnly' ? !m.isVipOnly : m.isVipOnly,
          coinPrice: m.coinPrice || 0,
          isPinned: field === 'isPinned' ? !m.isPinned : m.isPinned,
          primaryUrl: m.primaryUrl,
          backupUrl: m.backupUrl,
          provider: m.provider,
          episodes: m.episodes,
          views: m.views,
        },
        false
      );
    } catch (err) {
      console.error(err);
    }
  };

  const filtered = movies.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${m.title} ${m.khmerTitle || ''} ${m.category}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter movies & series..."
          className="sm:w-72 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          Post Movie / Series
        </button>
      </div>

      {/* Movie / Episode Editor Form */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[#2AABEE]/40 bg-white dark:bg-[#17212B] p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {isNew ? 'Post New Movie / Series' : `Edit: ${editing.title}`}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* ==================== SMART PASTE & CLOUD FOLDER AUTO-SCANNER ==================== */}
          <div className="rounded-2xl border border-[#2AABEE]/35 bg-gradient-to-br from-[#2AABEE]/[0.07] via-slate-50 to-indigo-500/[0.04] dark:from-[#2AABEE]/10 dark:via-[#0E1621] dark:to-indigo-500/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                បំពេញស្វ័យប្រវត្តិ (Smart Auto-Fill: Paste ឬ Scan Folder)
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSmartMode('paste')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                    smartMode === 'paste'
                      ? 'bg-[#0088CC] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste Title &amp; Links
                </button>
                <button
                  type="button"
                  onClick={() => setSmartMode('folder')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                    smartMode === 'folder'
                      ? 'bg-[#0088CC] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  Scan Drive / TeraBox Folder
                </button>
              </div>
            </div>

            {smartMode === 'paste' ? (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Paste ចំណងជើងខ្មែរ/អង់គ្លេស + តំណ Thumbnail + តំណវីដេអូមិនកំណត់ចំនួនក្នុងប្រអប់តែមួយ។ ប្រព័ន្ធនឹងបំបែក Title ខ្មែរ/អង់គ្លេស ចាប់ Thumbnail និងបើមានវីដេអូចាប់ពី ២ ឡើងទៅ នឹង Add Episode &amp; ដាក់លេខភាគឱ្យស្វ័យប្រវត្តិ!
                </p>
                <textarea
                  rows={4}
                  value={smartPasteText}
                  onChange={(e) => setSmartPasteText(e.target.value)}
                  placeholder={`ឧទាហរណ៍:\nផ្កាឈូកមាស - The Golden Lotus (2026) 1080p\nThumbnail: https://drive.google.com/file/d/xxxx/view\nភាគ ១ https://drive.google.com/file/d/ep1/view\nភាគ ២ https://drive.google.com/file/d/ep2/view`}
                  className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-900 dark:text-slate-100"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={scanningFolder || !smartPasteText.trim()}
                    onClick={() => void handleSmartPasteParse()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold disabled:opacity-50 transition-colors"
                  >
                    {scanningFolder ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    ស្កេន &amp; បំពេញស្វ័យប្រវត្តិ (Auto-Fill)
                  </button>
                  {smartPasteText && (
                    <button
                      type="button"
                      onClick={() => {
                        setSmartPasteText('');
                        setSmartSummary(null);
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      សម្អាតប្រអប់
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Paste តំណ <strong>Google Drive Folder</strong> ឬ <strong>TeraBox Folder</strong> (Share ជា Public / Anyone with the link) → ប្រព័ន្ធនឹងស្កេនយកឈ្មោះ Folder (បំបែកខ្មែរ/អង់គ្លេស), រូប Poster, និងវីដេអូទាំងអស់តម្រៀបតាមលេខភាគដោយស្វ័យប្រវត្តិ!
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={cloudFolderUrl}
                    onChange={(e) => setCloudFolderUrl(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/... ឬ https://terabox.com/s/..."
                    className="flex-1 px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                  />
                  <button
                    type="button"
                    disabled={scanningFolder || !cloudFolderUrl.trim()}
                    onClick={() => void handleScanCloudFolder()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                  >
                    {scanningFolder ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderSearch className="w-3.5 h-3.5" />
                    )}
                    {scanningFolder ? 'កំពុងស្កេន Folder...' : 'Scan Folder ស្វ័យប្រវត្តិ'}
                  </button>
                </div>
              </div>
            )}

            {smartSummary && (
              <div
                className={`rounded-xl p-3 text-xs space-y-1.5 border ${
                  smartSummary.tone === 'error'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    : smartSummary.tone === 'warn'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <div className="flex items-start gap-2 font-semibold">
                  {smartSummary.tone === 'error' || smartSummary.tone === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{smartSummary.message}</span>
                </div>
                {smartSummary.missingEnglish && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-6 text-[11px]">
                    <span>
                      រកមិនឃើញចំណងជើងជាភាសាអង់គ្លេសទេ — សូមបញ្ចូល <strong>English Title</strong> ខាងក្រោមដោយខ្លួនឯង!
                    </span>
                    {editing.khmerTitle && !editing.title && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, title: editing.khmerTitle })}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                      >
                        ប្រើចំណងជើងខ្មែរជំនួស
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                English Title *
              </label>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="e.g. The Golden Lotus Dynasty"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-slate-50 dark:bg-[#0E1621] ${
                  smartSummary?.missingEnglish && !editing.title
                    ? 'border-amber-500 ring-2 ring-amber-500/25'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Khmer Title (optional)
              </label>
              <input
                type="text"
                value={editing.khmerTitle}
                onChange={(e) => setEditing({ ...editing, khmerTitle: e.target.value })}
                placeholder="e.g. រឿងភាគ ផ្កាឈូកមាស"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Format
              </label>
              <select
                value={editing.type}
                onChange={(e) => setEditing({ ...editing, type: e.target.value as 'movie' | 'series' })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              >
                <option value="movie">Single Movie</option>
                <option value="series">Multi-Episode Series</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Category
                </label>
                <input
                  type="text"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Year
                </label>
                <input
                  type="number"
                  value={editing.year}
                  onChange={(e) => setEditing({ ...editing, year: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Quality
                </label>
                <input
                  type="text"
                  value={editing.quality}
                  onChange={(e) => setEditing({ ...editing, quality: e.target.value })}
                  placeholder="1080p HD"
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Description
            </label>
            <textarea
              rows={3}
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Synopsis, audio/subtitle language, release notes..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </div>

          <ImageSourceInput
            label="Movie Poster / Thumbnail (Direct URL or Free Compressed Upload)"
            value={editing.thumbnail}
            onChange={(val) => setEditing({ ...editing, thumbnail: val })}
            maxWidth={960}
            maxHeight={540}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Primary Host
              </label>
              <select
                value={editing.provider}
                onChange={(e) => setEditing({ ...editing, provider: e.target.value as VideoProvider })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              >
                <option value="google_drive">Google Drive</option>
                <option value="terabox">TeraBox</option>
                <option value="external">Other External Link</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Primary Video Link (Google Drive / TeraBox)
              </label>
              <input
                type="url"
                value={editing.primaryUrl}
                onChange={(e) => setEditing({ ...editing, primaryUrl: e.target.value })}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Backup Link (TeraBox / Google Drive)
              </label>
              <input
                type="url"
                value={editing.backupUrl}
                onChange={(e) => setEditing({ ...editing, backupUrl: e.target.value })}
                placeholder="https://terabox.com/s/..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={editing.tagsText}
              onChange={(e) => setEditing({ ...editing, tagsText: e.target.value })}
              placeholder="Khmer Dub, Action, 4K HDR"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </div>

          {/* Access Lock Controls: VIP-Only + Gold Coins Price */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <Coins className="w-4 h-4" />
                <span>Gold Coins Lock (កំណត់តម្លៃកាក់មាសលើវីដេអូ)</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                0 = Free · VIP always unlocks free
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={editing.coinPrice}
                  onChange={(e) =>
                    setEditing({ ...editing, coinPrice: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                  }
                  className="w-28 px-3 py-2 text-sm font-mono font-semibold rounded-xl border border-amber-500/40 bg-white dark:bg-[#0E1621]"
                />
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">កាក់មាស</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[0, 5, 10, 20, 50].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEditing({ ...editing, coinPrice: preset })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                      editing.coinPrice === preset
                        ? 'bg-amber-500 border-amber-500 text-slate-950'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300 hover:border-amber-500/50'
                    }`}
                  >
                    {preset === 0 ? 'Free' : `${preset}`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap items-center gap-5 pt-1 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isVipOnly}
                onChange={(e) => setEditing({ ...editing, isVipOnly: e.target.checked })}
                className="rounded"
              />
              <span>VIP-Only Lock</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isPinned}
                onChange={(e) => setEditing({ ...editing, isPinned: e.target.checked })}
                className="rounded"
              />
              <span>Pin to Channel Top</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.notifyUsers}
                onChange={(e) => setEditing({ ...editing, notifyUsers: e.target.checked })}
                className="rounded accent-[#0088CC]"
              />
              <span>
                ជូនដំណឹងរឿងថ្មី / Update ទៅ User ទាំងអស់ (រួមទាំង Link Invite ចាស់-ថ្មី &amp; Share បន្តបន្ទាប់)
              </span>
            </label>
          </div>

          {/* Multi-Episode Builder */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Episodes ({editing.episodes.length})
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Add episodes like រឿងភាគ ក១ with individual Google Drive &amp; TeraBox links.
                </div>
              </div>
              <button
                type="button"
                onClick={addEpisodeRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0E1621] hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Episode
              </button>
            </div>

            {editing.episodes.map((ep, idx) => (
              <div
                key={ep.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-slate-500">
                    Episode #{idx + 1}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <Coins className="w-3.5 h-3.5 text-amber-500" />
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        value={ep.coinPrice || 0}
                        onChange={(e) =>
                          updateEpisode(idx, {
                            coinPrice: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                          })
                        }
                        title="Gold Coins price for this episode (0 = free)"
                        className="w-16 px-2 py-1 text-xs font-mono rounded-lg border border-amber-500/35 bg-white dark:bg-[#17212B]"
                      />
                      <span className="text-[11px] text-slate-500">កាក់</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={ep.isVipOnly}
                        onChange={(e) => updateEpisode(idx, { isVipOnly: e.target.checked })}
                      />
                      <span>VIP Only</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => removeEpisode(idx)}
                      className="text-rose-500 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={ep.title}
                    onChange={(e) => updateEpisode(idx, { title: e.target.value })}
                    placeholder="រឿងភាគ ក១"
                    className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                  />
                  <select
                    value={ep.provider}
                    onChange={(e) => updateEpisode(idx, { provider: e.target.value as VideoProvider })}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                  >
                    <option value="google_drive">Google Drive</option>
                    <option value="terabox">TeraBox</option>
                    <option value="external">External</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="url"
                    value={ep.primaryUrl}
                    onChange={(e) => updateEpisode(idx, { primaryUrl: e.target.value })}
                    placeholder="Primary Link (Google Drive / TeraBox)"
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                  />
                  <input
                    type="url"
                    value={ep.backupUrl || ''}
                    onChange={(e) => updateEpisode(idx, { backupUrl: e.target.value })}
                    placeholder="Backup Link (optional)"
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
                  />
                </div>
              </div>
            ))}
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving to Firestore...' : isNew ? 'Publish to Channel' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Movies Table / List */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden divide-y divide-slate-200 dark:divide-white/10">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No movies or series posted yet. Click "Post Movie / Series" above to publish.
          </div>
        ) : (
          filtered.map((m) => (
            <div
              key={m.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-24 aspect-video rounded-lg overflow-hidden bg-slate-200 dark:bg-[#0E1621] shrink-0">
                  <SmartImage
                    src={m.thumbnail}
                    alt={m.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {m.khmerTitle ? `${m.khmerTitle} — ${m.title}` : m.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                    <span>{m.type === 'series' ? `Series (${m.episodes?.length || 0} eps)` : 'Movie'}</span>
                    <span>·</span>
                    <span>{m.category}</span>
                    <span>·</span>
                    <span>{m.views.toLocaleString()} views</span>
                    {m.isVipOnly && (
                      <>
                        <span>·</span>
                        <span className="text-amber-600 dark:text-amber-400 font-sans font-semibold">VIP</span>
                      </>
                    )}
                    {(m.coinPrice || 0) > 0 && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-sans font-semibold">
                          <Coins className="w-3 h-3" />
                          {m.coinPrice} កាក់មាស
                        </span>
                      </>
                    )}
                    {m.isPinned && (
                      <>
                        <span>·</span>
                        <span className="text-[#0088CC] dark:text-[#2AABEE] font-sans font-semibold">Pinned</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Toggle Pin"
                  onClick={() => void handleQuickToggle(m, 'isPinned')}
                  className={`p-2 rounded-lg border transition-colors ${
                    m.isPinned
                      ? 'border-[#2AABEE] bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
                      : 'border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Toggle VIP-Only"
                  onClick={() => void handleQuickToggle(m, 'isVipOnly')}
                  className={`p-2 rounded-lg border transition-colors ${
                    m.isVipOnly
                      ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <Crown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Edit"
                  onClick={() => openEdit(m)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Delete"
                  onClick={() => void deleteMovie(m.id)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
