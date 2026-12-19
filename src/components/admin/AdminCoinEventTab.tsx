import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Coins,
  Film,
  Flame,
  Percent,
  RefreshCw,
  Repeat,
  Save,
  Shuffle,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  computeDiscountedCoinPrice,
  evaluateCoinDiscountEvent,
  formatEventCountdown,
  formatEventDateTime,
  hasMovieCoinPrice,
  normalizeEventConfig,
  RECOMMENDED_EVENT_PRESETS,
  toDateTimeLocalValue,
} from '../../lib/coinDiscountEngine';
import { saveChannelSettings } from '../../lib/firestoreService';
import { SmartImage } from '../SmartImage';
import type {
  ChannelSettings,
  CoinDiscountEventConfig,
  CoinEventDiscountMode,
  CoinEventRecurrence,
  Movie,
} from '../../types/models';

interface AdminCoinEventTabProps {
  settings: ChannelSettings;
  movies: Movie[];
  onJumpToMovies: () => void;
}

const DURATION_PRESETS = [
  { hours: 12, label: '12 ម៉ោង' },
  { hours: 24, label: '24 ម៉ោង (1ថ្ងៃ)' },
  { hours: 48, label: '48 ម៉ោង (2ថ្ងៃ)' },
  { hours: 72, label: '72 ម៉ោង (3ថ្ងៃ)' },
  { hours: 168, label: '7 ថ្ងៃ' },
];

const COOLDOWN_PRESETS = [
  { hours: 0, label: '0h (បន្តភ្លាមៗ)' },
  { hours: 24, label: '1 ថ្ងៃ' },
  { hours: 72, label: '3 ថ្ងៃ' },
  { hours: 168, label: '7 ថ្ងៃ' },
];

const PERCENT_PRESETS = [10, 20, 30, 40, 50, 70];

export const AdminCoinEventTab: React.FC<AdminCoinEventTabProps> = ({
  settings,
  movies,
  onJumpToMovies,
}) => {
  const [draft, setDraft] = useState<CoinDiscountEventConfig>(() => {
    const normalized = normalizeEventConfig(settings.coinDiscountEvent);
    return {
      ...normalized,
      startDateIso: normalized.startDateIso || toDateTimeLocalValue(Date.now()),
    };
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sync if settings change externally
  useEffect(() => {
    if (!settings.coinDiscountEvent) return;
    const normalized = normalizeEventConfig(settings.coinDiscountEvent);
    setDraft({
      ...normalized,
      startDateIso: normalized.startDateIso || toDateTimeLocalValue(Date.now()),
    });
  }, [settings.coinDiscountEvent]);

  // 1s live clock for countdown preview
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const coinMovies = useMemo(() => movies.filter(hasMovieCoinPrice), [movies]);

  const previewResolved = useMemo(
    () => evaluateCoinDiscountEvent(draft, movies, nowMs, coinLabel),
    [draft, movies, nowMs, coinLabel]
  );

  const parsedStartMs = useMemo(() => {
    const parsed = draft.startDateIso ? Date.parse(draft.startDateIso) : NaN;
    return Number.isFinite(parsed) ? parsed : nowMs;
  }, [draft.startDateIso, nowMs]);

  const initialEndMs = parsedStartMs + draft.durationHours * 3_600_000;

  const updateDraft = (patch: Partial<CoinDiscountEventConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setSaveMsg(null);
  };

  const toggleSelectedMovie = (movieId: string) => {
    setDraft((prev) => {
      const exists = prev.selectedMovieIds.includes(movieId);
      const nextIds = exists
        ? prev.selectedMovieIds.filter((id) => id !== movieId)
        : [...prev.selectedMovieIds, movieId];
      return { ...prev, selectedMovieIds: nextIds };
    });
    setSaveMsg(null);
  };

  const handleApplyPreset = (presetPatch: Partial<CoinDiscountEventConfig>) => {
    setDraft((prev) => ({
      ...prev,
      ...presetPatch,
      enabled: true,
      startDateIso: prev.startDateIso || toDateTimeLocalValue(Date.now()),
    }));
    setSaveMsg(null);
  };

  const handleShuffleSeed = () => {
    const nextSeed = Math.floor(100000 + Math.random() * 899999);
    updateDraft({ randomSeed: nextSeed });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      const cleanEvent = normalizeEventConfig({
        ...draft,
        startDateIso: draft.startDateIso || toDateTimeLocalValue(Date.now()),
      });
      await saveChannelSettings({
        ...settings,
        coinDiscountEvent: cleanEvent,
      });
      setDraft(cleanEvent);
      setSaveMsg({
        type: 'ok',
        text: cleanEvent.enabled
          ? 'បានរក្សាទុក និងបើកដំណើរការ Event បញ្ចុះតម្លៃដោយស្វ័យប្រវត្តិរួចរាល់! ប្រព័ន្ធនឹងបន្តខែ/ឆ្នាំ និង Random រឿងដោយស្វ័យប្រវត្តិ។'
          : 'បានរក្សាទុកការកំណត់ Event រួចរាល់ (បច្ចុប្បន្នបានផ្អាក OFF)។',
      });
    } catch (err) {
      setSaveMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save discount event.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-rose-500" />
            <span>Event បញ្ចុះតម្លៃកាក់មាស (Auto Discount Event)</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            កំណត់តែម្តងគត់ — ប្រព័ន្ធនឹងបន្តខែ/ឆ្នាំ ចាប់ផ្តើម ផុតកំណត់ និង Random Generation រឿងបញ្ចុះតម្លៃដោយស្វ័យប្រវត្តិរហូត។
          </p>
        </div>

        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] shadow-sm self-start sm:self-auto">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => updateDraft({ enabled: e.target.checked })}
            className="w-4 h-4 accent-rose-500 rounded"
          />
          <span className="text-xs font-bold text-slate-900 dark:text-white">
            {draft.enabled ? 'Event កំពុងបើក (ENABLED)' : 'Event បានបិទ (OFF)'}
          </span>
        </label>
      </div>

      {/* Live Status Overview Card */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          previewResolved.status === 'active'
            ? 'border-rose-500/40 bg-gradient-to-r from-rose-500/10 via-amber-500/10 to-transparent'
            : previewResolved.status === 'upcoming'
            ? 'border-[#2AABEE]/40 bg-[#2AABEE]/10'
            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]'
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                previewResolved.status === 'active'
                  ? 'bg-rose-500 text-white'
                  : previewResolved.status === 'upcoming'
                  ? 'bg-[#0088CC] text-white'
                  : previewResolved.status === 'no_eligible_movies'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              {previewResolved.status === 'active'
                ? 'LIVE NOW'
                : previewResolved.status === 'upcoming'
                ? 'UPCOMING'
                : previewResolved.status === 'no_eligible_movies'
                ? 'NO COIN MOVIES'
                : previewResolved.status === 'ended'
                ? 'ENDED'
                : 'DISABLED'}
            </span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              វដ្តទី #{previewResolved.roundNumber} · {previewResolved.monthYearLabel}
            </span>
            <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400">
              {previewResolved.discountBadgeText}
            </span>
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            {draft.title || 'Event បញ្ចុះតម្លៃកាក់មាស'}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {previewResolved.status === 'active' && (
              <>
                កំពុងបញ្ចុះតម្លៃលើ{' '}
                <strong>{previewResolved.discountedMovies.length} រឿង</strong> · ផុតកំណត់ក្នុង{' '}
                <strong className="font-mono text-rose-600 dark:text-rose-400">
                  {formatEventCountdown(previewResolved.cycleEndMs, nowMs)}
                </strong>
              </>
            )}
            {previewResolved.status === 'upcoming' && (
              <>
                វដ្តបន្ទាប់នឹងចាប់ផ្តើមនៅ{' '}
                <strong className="font-mono">{formatEventDateTime(previewResolved.cycleStartMs)}</strong>{' '}
                (នៅសល់{' '}
                <strong className="font-mono text-[#0088CC] dark:text-[#2AABEE]">
                  {formatEventCountdown(previewResolved.cycleStartMs, nowMs)}
                </strong>
                )
              </>
            )}
            {previewResolved.status === 'no_eligible_movies' && (
              <>
                មិនទាន់មានរឿងណាដែលដាក់តម្លៃកាក់មាសនៅឡើយទេ (សូមទៅកំណត់តម្លៃកាក់មាសលើរឿងជាមុនសិន)។
              </>
            )}
            {previewResolved.status === 'disabled' && (
              <>បើកកុងតាក់ខាងលើ ឬជ្រើសរើសគំរូ Recommend ខាងក្រោម ដើម្បីចាប់ផ្តើមដំណើរការ។</>
            )}
            {previewResolved.status === 'ended' && (
              <>Event ១ ដងនេះបានផុតកំណត់ហើយ។ សូមប្តូរទៅ «រៀងរាល់ខែ/ឆ្នាំស្វ័យប្រវត្តិ» ដើម្បីឱ្យប្រព័ន្ធបន្តដោយស្វ័យប្រវត្តិ។</>
            )}
          </div>
        </div>

        {coinMovies.length === 0 && (
          <button
            type="button"
            onClick={onJumpToMovies}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shrink-0"
          >
            <Film className="w-4 h-4" />
            ទៅដាក់កាក់មាសលើរឿង
          </button>
        )}
      </div>

      {/* 1-Click Recommended Templates */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>គំរូ Recommend ស្តង់ដារ (ចុច ១ ដងដំណើរការភ្លាម — 1-Click Recommended Setup)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {RECOMMENDED_EVENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset.patch)}
              className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-amber-500/60 p-3.5 space-y-1.5 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400">
                  {preset.nameKh}
                </span>
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {preset.summaryKh}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Main Event Configuration Form */}
      <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
        {/* SECTION 1: Schedule & Auto Endless Month/Year Generation */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-white/10">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
              <span>១. កំណត់ពេលវេលា និងការបន្តខែ/ឆ្នាំដោយស្វ័យប្រវត្តិ (Schedule &amp; Auto-Renewal)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              កំណត់ថ្ងៃចាប់ផ្តើម និងរយៈពេលបញ្ចុះតម្លៃតែម្តង ប្រព័ន្ធនឹងបន្តបង្កើតវដ្តថ្មី ខែ និងឆ្នាំបន្តបន្ទាប់ដោយស្វ័យប្រវត្តិ។
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Event Title */}
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                ឈ្មោះ Event បង្ហាញលើទំព័រអ្នកប្រើប្រាស់ (Event Banner Title)
              </label>
              <input
                type="text"
                maxLength={120}
                value={draft.title}
                onChange={(e) => updateDraft({ title: e.target.value })}
                placeholder="ឧ. Event បញ្ចុះតម្លៃកាក់មាសប្រចាំខែ"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0088CC]"
              />
            </div>

            {/* Start Date & Time */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  ថ្ងៃ-ម៉ោងចាប់ផ្តើមដំបូង (Start Date &amp; Time)
                </label>
                <button
                  type="button"
                  onClick={() => updateDraft({ startDateIso: toDateTimeLocalValue(Date.now()) })}
                  className="text-[11px] font-semibold text-[#0088CC] dark:text-[#2AABEE] hover:underline"
                >
                  ដាក់ពេលឥឡូវនេះ (Now)
                </button>
              </div>
              <input
                type="datetime-local"
                value={draft.startDateIso}
                onChange={(e) => updateDraft({ startDateIso: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0088CC]"
              />
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ផុតកំណត់វដ្តដំបូង:{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">
                  {formatEventDateTime(initialEndMs)}
                </strong>
              </div>
            </div>

            {/* Active Duration */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                រយៈពេលបញ្ចុះតម្លៃក្នុង ១ វដ្ត (Duration Hours · 1–744 ម៉ោង)
              </label>
              <input
                type="number"
                min={1}
                max={744}
                value={draft.durationHours}
                onChange={(e) =>
                  updateDraft({
                    durationHours: Math.max(1, Math.min(744, Number(e.target.value) || 1)),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0088CC]"
              />
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    onClick={() => updateDraft({ durationHours: p.hours })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      draft.durationHours === p.hours
                        ? 'bg-[#0088CC] text-white border-[#0088CC]'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Recurrence / Auto-Generation Cycle Mode */}
          <div className="space-y-2.5 pt-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 text-amber-500" />
              <span>របៀបចាប់ផ្តើមថ្មី និងបន្តខែ/ឆ្នាំដោយស្វ័យប្រវត្តិ (Auto-Cycle Mode)</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'monthly_auto',
                    title: 'រៀងរាល់ខែ & ឆ្នាំស្វ័យប្រវត្តិ',
                    desc: 'បន្តខែបន្ទាប់ និងឆ្នាំថ្មីរហូត មិនបាច់កំណត់ម្តងទៀត (Recommended)',
                  },
                  {
                    id: 'weekly_auto',
                    title: 'រៀងរាល់សប្តាហ៍ស្វ័យប្រវត្តិ',
                    desc: 'ចាប់ផ្តើមថ្មីរៀងរាល់ 7 ថ្ងៃម្តងជាប់រហូត',
                  },
                  {
                    id: 'interval_auto',
                    title: 'កំណត់ពេលសម្រាកដោយសេរី',
                    desc: 'ផុតកំណត់ រង់ចាំ X ម៉ោង រួចចាប់ផ្តើមថ្មីភ្លាមៗ',
                  },
                  {
                    id: 'once',
                    title: 'ធ្វើតែ ១ ដងគត់',
                    desc: 'បញ្ចប់ពេលផុតកំណត់ មិនចាប់ផ្តើមថ្មីទេ',
                  },
                ] as Array<{ id: CoinEventRecurrence; title: string; desc: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateDraft({ recurrence: opt.id })}
                  className={`text-left rounded-xl border p-3 transition-colors ${
                    draft.recurrence === opt.id
                      ? 'border-[#0088CC] bg-[#0088CC]/10 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>

            {draft.recurrence === 'interval_auto' && (
              <div className="rounded-xl border border-[#2AABEE]/30 bg-[#2AABEE]/5 p-3.5 space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#0088CC]" />
                  <span>រយៈពេលសម្រាកមុនចាប់ផ្តើមវដ្តថ្មី (Cooldown Hours · 0 = ចាប់ផ្តើមថ្មីភ្លាមៗ)</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={8760}
                    value={draft.cooldownHours}
                    onChange={(e) =>
                      updateDraft({
                        cooldownHours: Math.max(0, Math.min(8760, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-28 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0E1621] text-xs font-mono font-bold"
                  />
                  {COOLDOWN_PRESETS.map((p) => (
                    <button
                      key={p.hours}
                      type="button"
                      onClick={() => updateDraft({ cooldownHours: p.hours })}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        draft.cooldownHours === p.hours
                          ? 'bg-[#0088CC] text-white border-[#0088CC]'
                          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2: Target Movies & Automatic Random Generation */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Shuffle className="w-4 h-4 text-amber-500" />
                <span>២. ជ្រើសរើសរឿង &amp; Random Generation ដោយស្វ័យប្រវត្តិ</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                បញ្ចុះតម្លៃលើរឿងជាប់កាក់មាសទាំងអស់ ឬរឿងដែល Admin កំណត់ — និងអាចបើក Random Generation ដើម្បីប្តូររឿងថ្មីៗដោយស្វ័យប្រវត្តិរៀងរាល់វដ្ត។
              </p>
            </div>
            <span className="text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 self-start sm:self-auto">
              រឿងជាប់កាក់មាស: {coinMovies.length} រឿង
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => updateDraft({ targetMode: 'all_coin_movies' })}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                draft.targetMode === 'all_coin_movies'
                  ? 'border-amber-500 bg-amber-500/10 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs font-bold">គ្រប់រឿងជាប់កាក់មាសទាំងអស់ (All Coin Movies)</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ប្រព័ន្ធទាញយករឿងជាប់កាក់មាសទាំងអស់ដោយស្វ័យប្រវត្តិ (រួមទាំងរឿងថ្មីដែលផុសនៅខែក្រោយៗផងដែរ)។
              </div>
            </button>

            <button
              type="button"
              onClick={() => updateDraft({ targetMode: 'selected_movies' })}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                draft.targetMode === 'selected_movies'
                  ? 'border-amber-500 bg-amber-500/10 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs font-bold">
                ជ្រើសរើសរឿងជាក់លាក់ដោយផ្ទាល់ ({draft.selectedMovieIds.length} បានជ្រើស)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                កំណត់តែរឿងណាមួយដែល Admin ចង់បញ្ចុះតម្លៃ (អាចបើក Random បង្វិលក្នុងបញ្ជីនេះក៏បាន)។
              </div>
            </button>
          </div>

          {/* Specific Movie Selector */}
          {draft.targetMode === 'selected_movies' && (
            <div className="space-y-2">
              {coinMovies.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-5 text-center space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    មិនទាន់មានរឿងណាដាក់តម្លៃកាក់មាសទេ។ សូមទៅដាក់តម្លៃកាក់មាសលើរឿងជាមុនសិន។
                  </p>
                  <button
                    type="button"
                    onClick={onJumpToMovies}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Go to Movies &amp; Episodes
                  </button>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                  {coinMovies.map((movie) => {
                    const checked = draft.selectedMovieIds.includes(movie.id);
                    const basePrice = Math.max(
                      Number(movie.coinPrice) || 0,
                      ...(movie.episodes || []).map((ep) => Number(ep.coinPrice) || 0)
                    );
                    return (
                      <button
                        key={movie.id}
                        type="button"
                        onClick={() => toggleSelectedMovie(movie.id)}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                          checked
                            ? 'border-amber-500 bg-amber-500/10'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-slate-300 dark:hover:border-white/20'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-amber-500 border-amber-500 text-slate-950'
                              : 'border-slate-300 dark:border-white/20'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                        <div className="w-12 h-8 rounded-lg overflow-hidden bg-slate-200 dark:bg-white/5 shrink-0">
                          <SmartImage
                            src={movie.thumbnail}
                            alt={movie.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {movie.khmerTitle || movie.title}
                          </div>
                          <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                            {basePrice} {coinLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Auto Random Generation Settings */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draft.autoRandomEnabled}
                  onChange={(e) => updateDraft({ autoRandomEnabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    បើក Random Generation រឿងថ្មីដោយស្វ័យប្រវត្តិរៀងរាល់វដ្តថ្មី
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ពេលវដ្តចាស់ផុតកំណត់ ប្រព័ន្ធនឹង Random ជ្រើសរឿងថ្មីដោយស្វ័យប្រវត្តិ (បើបិទ នឹងបញ្ចុះតម្លៃលើរឿងទាំងអស់ក្នុងបញ្ជីខាងលើ)។
                  </div>
                </div>
              </label>

              <button
                type="button"
                onClick={handleShuffleSeed}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-white dark:bg-[#17212B] hover:bg-amber-500/10 text-xs font-semibold text-amber-700 dark:text-amber-300 shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                សាប់ Random ថ្មី (Re-roll)
              </button>
            </div>

            {draft.autoRandomEnabled && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  ចំនួនរឿង Random ក្នុង ១ វដ្ត (Movies per Cycle):
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={draft.randomPickCount}
                  onChange={(e) =>
                    updateDraft({
                      randomPickCount: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0E1621] text-xs font-mono font-bold"
                />
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 5, 10].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => updateDraft({ randomPickCount: n })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border ${
                        draft.randomPickCount === n
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {n} រឿង
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 3: Discount Amount (Recommended OR Free Custom) */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-white/10">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-rose-500" />
              <span>៣. កំណត់អត្រាបញ្ចុះតម្លៃ (Custom Free ឬ តាមការ Recommend)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ជ្រើសរើសការបញ្ចុះតម្លៃដោយសេរីជាភាគរយ (%) កាត់កាក់ផ្ទាល់ ឬឱ្យប្រព័ន្ធ Random តាមការ Recommend រៀងរាល់វដ្តថ្មី។
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'recommended_auto',
                  title: 'តាមការ Recommend (Auto Random %)',
                  desc: 'ប្រព័ន្ធជ្រើសភាគរយស្អាតៗ (20%, 25%, 30%, 40%, 50%) ដោយស្វ័យប្រវត្តិរៀងរាល់វដ្តថ្មី',
                  icon: <Sparkles className="w-4 h-4 text-amber-500" />,
                },
                {
                  id: 'custom_percent',
                  title: 'កំណត់ភាគរយ % ដោយសេរី',
                  desc: 'កំណត់ភាគរយបញ្ចុះតម្លៃជាក់លាក់ពី 1% ដល់ 90%',
                  icon: <Percent className="w-4 h-4 text-rose-500" />,
                },
                {
                  id: 'custom_fixed',
                  title: `កាត់ចំនួន ${coinLabel} ផ្ទាល់`,
                  desc: `ឧ. កាត់ -5 ${coinLabel} ឬ -10 ${coinLabel} ពីតម្លៃដើម (តម្លៃអប្បបរមា 1 ${coinLabel})`,
                  icon: <Coins className="w-4 h-4 text-emerald-500" />,
                },
              ] as Array<{
                id: CoinEventDiscountMode;
                title: string;
                desc: string;
                icon: React.ReactNode;
              }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateDraft({ discountMode: m.id })}
                className={`text-left rounded-xl border p-3.5 space-y-1 transition-colors ${
                  draft.discountMode === m.id
                    ? 'border-rose-500 bg-rose-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  {m.icon}
                  <span>{m.title}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {m.desc}
                </div>
              </button>
            ))}
          </div>

          {draft.discountMode === 'recommended_auto' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 dark:bg-[#0E1621] p-4 border border-slate-200 dark:border-white/10">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  បញ្ចុះតិចបំផុត (Min Recommended %)
                </label>
                <input
                  type="number"
                  min={5}
                  max={80}
                  value={draft.recommendedMinPercent}
                  onChange={(e) => {
                    const nextMin = Math.max(5, Math.min(80, Number(e.target.value) || 5));
                    updateDraft({
                      recommendedMinPercent: nextMin,
                      recommendedMaxPercent: Math.max(nextMin, draft.recommendedMaxPercent),
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  បញ្ចុះច្រើនបំផុត (Max Recommended %)
                </label>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={draft.recommendedMaxPercent}
                  onChange={(e) => {
                    const nextMax = Math.max(
                      draft.recommendedMinPercent,
                      Math.min(90, Number(e.target.value) || 50)
                    );
                    updateDraft({ recommendedMaxPercent: nextMax });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                />
              </div>
            </div>
          )}

          {draft.discountMode === 'custom_percent' && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] p-4 border border-slate-200 dark:border-white/10 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                ភាគរយបញ្ចុះតម្លៃ (Discount % · 1–90%)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={draft.discountPercent}
                  onChange={(e) =>
                    updateDraft({
                      discountPercent: Math.max(1, Math.min(90, Number(e.target.value) || 10)),
                    })
                  }
                  className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                />
                {PERCENT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => updateDraft({ discountPercent: pct })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
                      draft.discountPercent === pct
                        ? 'bg-rose-500 text-white border-rose-500'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    -{pct}%
                  </button>
                ))}
              </div>
            </div>
          )}

          {draft.discountMode === 'custom_fixed' && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] p-4 border border-slate-200 dark:border-white/10 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                ចំនួន {coinLabel} ត្រូវកាត់បញ្ចុះ (Fixed Coins Off)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={draft.discountFixedCoins}
                  onChange={(e) =>
                    updateDraft({
                      discountFixedCoins: Math.max(1, Math.min(100000, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-32 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#17212B] text-sm font-mono font-bold"
                />
                {[2, 5, 10, 20, 50].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateDraft({ discountFixedCoins: val })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
                      draft.discountFixedCoins === val
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    -{val} {coinLabel}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Save Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="text-xs">
              {saveMsg ? (
                <span
                  className={
                    saveMsg.type === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-500 font-semibold'
                  }
                >
                  {saveMsg.text}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  ចុចរក្សាទុកដើម្បីអនុវត្តភ្លាមៗទៅកាន់ទំព័រអ្នកប្រើប្រាស់ទាំងអស់។
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក & ដំណើរការស្វ័យប្រវត្តិ (Save Event)'}
            </button>
          </div>
        </section>
      </form>

      {/* SECTION 4: Live Auto-Generated Future Schedule Preview (Months & Years Automatically!) */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" />
              <span>តារាងកាលវិភាគ Auto-Generation ខែ/ឆ្នាំបន្តបន្ទាប់ (Auto-Generated Schedule)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ប្រព័ន្ធបង្កើតទិន្នន័យ ខែ ឆ្នាំ រឿង Random និងអត្រាបញ្ចុះតម្លៃបន្តបន្ទាប់ដោយស្វ័យប្រវត្តិ មិនចាំបាច់កំណត់ឡើងវិញឡើយ។
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Seed #{draft.randomSeed}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">វដ្ត / ខែ-ឆ្នាំ</th>
                <th className="py-2 px-3 font-semibold">ចាប់ផ្តើម → ផុតកំណត់</th>
                <th className="py-2 px-3 font-semibold">បញ្ចុះតម្លៃ</th>
                <th className="py-2 pl-3 font-semibold">រឿងដែលត្រូវបញ្ចុះតម្លៃ (Auto Generated)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/5">
              {previewResolved.upcomingCycles.map((cycle) => (
                <tr
                  key={cycle.cycleIndex}
                  className={cycle.isLiveNow ? 'bg-rose-500/[0.06]' : undefined}
                >
                  <td className="py-3 pr-3 whitespace-nowrap">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>#{cycle.roundNumber} · {cycle.monthYearLabel}</span>
                      {cycle.isLiveNow && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold">
                          LIVE
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatEventDateTime(cycle.startMs)} → {formatEventDateTime(cycle.endMs)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 font-mono font-bold">
                      {cycle.discountBadgeText}
                    </span>
                  </td>
                  <td className="py-3 pl-3 text-slate-700 dark:text-slate-200">
                    {cycle.movieTitles.length === 0 ? (
                      <span className="text-slate-400 italic">
                        មិនទាន់មានរឿងជាប់កាក់មាស (Add coin prices to movies)
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {cycle.movieIds.map((mId, i) => {
                          const movieObj = movies.find((m) => m.id === mId);
                          const baseCoin = movieObj ? Number(movieObj.coinPrice) || 0 : 0;
                          const pricePreview =
                            cycle.isLiveNow && baseCoin > 0
                              ? computeDiscountedCoinPrice(baseCoin, previewResolved, mId)
                              : null;
                          return (
                            <span
                              key={mId}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 text-[11px]"
                            >
                              <span className="truncate max-w-[180px]">{cycle.movieTitles[i]}</span>
                              {pricePreview?.hasDiscount && (
                                <span className="font-mono text-amber-600 dark:text-amber-400 font-bold">
                                  ({pricePreview.originalPrice}→{pricePreview.finalPrice})
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
