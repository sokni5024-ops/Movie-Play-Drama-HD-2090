import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  HardDriveDownload,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteIndexedDbSnapshot,
  downloadSnapshotAsJson,
  listIndexedDbSnapshots,
  markAutoBackupCompleted,
  saveSnapshotToIndexedDb,
} from '../../lib/backupEngine';
import {
  exportFullFirestoreBackup,
  importFullFirestoreBackup,
  saveChannelSettings,
} from '../../lib/firestoreService';
import { ACTIVE_FIREBASE_PROJECT_ID, ACTIVE_FIRESTORE_DATABASE_ID, FIREBASE_CONFIG_SOURCE } from '../../lib/firebase';
import { WEBSITE_LOGO_PRESETS, type WebsiteLogoPreset } from '../../lib/websiteLogoPresets';
import { ImageSourceInput } from '../ImageSourceInput';
import { SmartImage } from '../SmartImage';
import type { BackupFrequency, BackupSnapshot, ChannelSettings } from '../../types/models';

interface AdminBackupSettingsTabProps {
  settings: ChannelSettings;
}

export const AdminBackupSettingsTab: React.FC<AdminBackupSettingsTabProps> = ({ settings }) => {
  const [form, setForm] = useState<ChannelSettings>(settings);
  const [logoCategory, setLogoCategory] = useState<'All' | WebsiteLogoPreset['category']>('All');
  const [togglingDirectWatch, setTogglingDirectWatch] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [snapshots, setSnapshots] = useState<BackupSnapshot[]>([]);
  const [backupBusy, setBackupBusy] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const filteredLogoPresets = useMemo(
    () =>
      logoCategory === 'All'
        ? WEBSITE_LOGO_PRESETS
        : WEBSITE_LOGO_PRESETS.filter((p) => p.category === logoCategory),
    [logoCategory]
  );

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const reloadSnapshots = async () => {
    const list = await listIndexedDbSnapshots();
    setSnapshots(list);
  };

  useEffect(() => {
    void reloadSnapshots();
  }, []);

  const handleToggleDirectWatch = async () => {
    const nextShow = !Boolean(form.showDirectWatchButtons);
    const updated: ChannelSettings = { ...form, showDirectWatchButtons: nextShow };
    setForm(updated);
    setTogglingDirectWatch(true);
    setSaveMsg(null);
    try {
      await saveChannelSettings(updated);
      setSaveMsg(
        nextShow
          ? 'បានបើកបង្ហាញប៊ូតុង «បើកមើលផ្ទាល់» និង «បើកមើលវីដេអូផ្ទាល់» រួចរាល់។'
          : 'បានលាក់ប៊ូតុង «បើកមើលផ្ទាល់» និង «បើកមើលវីដេអូផ្ទាល់» រួចរាល់។'
      );
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to update setting.');
    } finally {
      setTogglingDirectWatch(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      await saveChannelSettings(form);
      setSaveMsg('បានរក្សាទុក Logo Website និងការកំណត់ Channel រួចរាល់!');
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleManualExport = async () => {
    setBackupBusy('export');
    setBackupMsg(null);
    try {
      const snapshot = await exportFullFirestoreBackup('manual');
      await saveSnapshotToIndexedDb(snapshot);
      markAutoBackupCompleted();
      downloadSnapshotAsJson(snapshot);
      await reloadSnapshots();
      setBackupMsg(
        `Full JSON backup exported & archived in IndexedDB (${Object.values(snapshot.counts).reduce((a, b) => a + b, 0)} documents). Save it to PC, Google Drive, or TeraBox.`
      );
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBackupBusy(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupBusy('import');
    setBackupMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupSnapshot;
      const count = await importFullFirestoreBackup(parsed);
      setBackupMsg(`Successfully restored ${count} documents into Firestore with zero data loss.`);
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Import failed: invalid JSON backup.');
    } finally {
      setBackupBusy(null);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleRestoreLocalSnapshot = async (snap: BackupSnapshot) => {
    setBackupBusy(snap.id);
    setBackupMsg(null);
    try {
      const count = await importFullFirestoreBackup(snap);
      setBackupMsg(`Restored ${count} documents from local snapshot (${snap.exportedAt.slice(0, 19)}).`);
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBackupBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Channel Branding & Support Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-[#0088CC] dark:text-[#2AABEE]" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Channel Identity, Support &amp; Auto-Backup Schedule
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Channel Name</span>
            <input
              type="text"
              required
              value={form.channelName}
              onChange={(e) => setForm({ ...form, channelName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Channel Handle</span>
            <input
              type="text"
              required
              value={form.channelHandle}
              onChange={(e) => setForm({ ...form, channelHandle: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Channel Subtitle (optional)</span>
            <input
              type="text"
              value={form.subscriberCountLabel || ''}
              onChange={(e) => setForm({ ...form, subscriberCountLabel: e.target.value })}
              placeholder="Leave empty to show live post count"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
        </div>

        <textarea
          rows={2}
          value={form.channelDescription || ''}
          onChange={(e) => setForm({ ...form, channelDescription: e.target.value })}
          placeholder="Channel bio / description shown in Telegram sidebar"
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
        />

        {/* Website Logo Customizer (Upload / URL + 24 Built-In Logos) */}
        <div className="rounded-2xl border border-[#2AABEE]/30 bg-slate-50/70 dark:bg-[#0E1621]/70 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#2AABEE] bg-slate-900 shrink-0 shadow-sm">
                <SmartImage
                  src={form.channelLogo}
                  alt={form.channelName || 'Website Logo'}
                  aspectClass="aspect-square"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
                  <span>Logo Website (ដូរបានសេរី ឬ ជ្រើសរើសមានស្រាប់ {WEBSITE_LOGO_PRESETS.length} Logo)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  ចុចជ្រើសរើស Logo ស្អាតៗខាងក្រោម ឬ Upload រូបផ្ទាល់ខ្លួន / Paste តំណ URL — ប្តូរទាំងលើ Header និង Tab Website។
                </p>
              </div>
            </div>
          </div>

          {/* Category Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Cinema', 'Gold VIP', 'Neon', 'Khmer & Royal', 'Action'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setLogoCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  logoCategory === cat
                    ? 'bg-[#0088CC] text-white'
                    : 'bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-[#2AABEE]'
                }`}
              >
                {cat === 'All' ? `ទាំងអស់ (${WEBSITE_LOGO_PRESETS.length})` : cat}
              </button>
            ))}
          </div>

          {/* 24 Built-In Website Logo Grid */}
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
            {filteredLogoPresets.map((preset) => {
              const isSelected = form.channelLogo === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={`${preset.khmerName} (${preset.name})`}
                  onClick={() => setForm({ ...form, channelLogo: preset.id })}
                  className={`group relative flex flex-col items-center gap-1 p-2 rounded-xl border transition-all text-center ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-[#2AABEE]'
                  }`}
                >
                  <div className="relative w-11 h-11 rounded-full overflow-hidden shadow-xs">
                    <img
                      src={preset.svgDataUri}
                      alt={preset.name}
                      className="w-full h-full object-cover"
                    />
                    {isSelected && (
                      <span className="absolute inset-0 bg-emerald-600/35 flex items-center justify-center">
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 line-clamp-1 w-full">
                    {preset.khmerName}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Logo Upload/URL + Support QR */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <ImageSourceInput
              label="ឬ Upload Logo ផ្ទាល់ខ្លួន / Paste URL (Custom Website Logo)"
              value={form.channelLogo?.startsWith('preset:') ? '' : form.channelLogo || ''}
              onChange={(val) => setForm({ ...form, channelLogo: val })}
              maxWidth={400}
              maxHeight={400}
            />
            <ImageSourceInput
              label="Support Contact QR Code (optional)"
              value={form.supportQrUrl || ''}
              onChange={(val) => setForm({ ...form, supportQrUrl: val })}
              maxWidth={480}
              maxHeight={480}
            />
          </div>
        </div>

        {/* Toggle Switch to Hide / Show Direct-Watch Buttons inside Video Player */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {form.showDirectWatchButtons ? (
                <Eye className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
              <span>បិទ/បើក លាក់ប៊ូតុង «បើកមើលផ្ទាល់» និង «បើកមើលវីដេអូផ្ទាល់»</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              គ្រប់គ្រងការលាក់ ឬ បង្ហាញទាំង ២ កន្លែងក្នុងផ្ទាំងវីដេអូ (ប៊ូតុង «បើកមើលផ្ទាល់» និងរបារ «បើចុច Play លើទូរស័ព្ទមិនដើរ · បើកមើលវីដេអូផ្ទាល់»)។ លំនាំដើមគឺ <strong>លាក់ (Hidden)</strong>។
            </p>
          </div>
          <button
            type="button"
            disabled={togglingDirectWatch}
            onClick={() => void handleToggleDirectWatch()}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border disabled:opacity-60 ${
              form.showDirectWatchButtons
                ? 'bg-[#0088CC] hover:bg-[#0077B3] text-white border-[#0088CC]'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
            }`}
          >
            {form.showDirectWatchButtons ? (
              <>
                <Eye className="w-4 h-4" />
                <span>កំពុងបង្ហាញ (ចុចដើម្បីលាក់)</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" />
                <span>កំពុងលាក់ ✓ (ចុចដើម្បីបង្ហាញ)</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Support Link (Telegram / Messenger)</span>
            <input
              type="url"
              value={form.supportLink || ''}
              onChange={(e) => setForm({ ...form, supportLink: e.target.value })}
              placeholder="https://t.me/your_support"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Scheduled Browser Auto-Backup (IndexedDB)
            </span>
            <select
              value={form.backupFrequency}
              onChange={(e) =>
                setForm({ ...form, backupFrequency: e.target.value as BackupFrequency })
              }
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            >
              <option value="daily">Daily (Recommended)</option>
              <option value="every_3_days">Every 3 Days</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-semibold">
            Official Public Channel URL (តំណ Website ផ្លូវការសម្រាប់ Invite Friends &amp; Share Link · Optional)
          </span>
          <input
            type="url"
            value={form.publicChannelUrl || ''}
            onChange={(e) => setForm({ ...form, publicChannelUrl: e.target.value })}
            placeholder="https://your-channel-domain.com (ទុកទទេដើម្បីប្រើតំណ Website បច្ចុប្បន្នដោយស្វ័យប្រវត្តិ)"
            className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            កំណត់តំណផ្លូវការតែមួយគត់ (បើមាន Domain ផ្ទាល់ខ្លួន) ដើម្បីឱ្យតំណ Invite Friends និង Share Link ទាំងចាស់ ទាំងថ្មី និង Share បន្តបន្ទាប់គ្នា ភ្ជាប់មកទទួលរឿងថ្មីៗ និងការ Update ពី Admin ជានិច្ច។
          </span>
        </label>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-emerald-600 dark:text-emerald-400">{saveMsg || ''}</span>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Channel Settings'}
          </button>
        </div>
      </form>

      {/* 2. 100% Free JSON Backup & IndexedDB Snapshots */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <HardDriveDownload className="w-5 h-5 text-emerald-500" />
              <span>100% Free Automated &amp; 1-Click Database Backup</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Zero Cloud Functions. Export/Import full JSON snapshots to PC, Google Drive, or TeraBox, plus automatic IndexedDB &amp; GitHub Actions daily backups.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={backupBusy !== null}
              onClick={() => void handleManualExport()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {backupBusy === 'export' ? 'Exporting...' : '1-Click Export JSON'}
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={backupBusy !== null}
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {backupBusy === 'import' ? 'Restoring...' : 'Import / Restore JSON'}
            </button>
          </div>
        </div>

        {backupMsg && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{backupMsg}</span>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Browser IndexedDB Auto-Backup Snapshots ({snapshots.length})
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
            {snapshots.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">
                No local browser snapshots stored yet. Click &quot;1-Click Export JSON&quot; or wait for the automatic scheduled check.
              </div>
            ) : (
              snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">
                      {new Date(snap.exportedAt).toLocaleString()} ({snap.source})
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono">
                      Movies: {snap.counts.movies || 0} · Ads: {snap.counts.ads || 0} · VIPs:{' '}
                      {snap.counts.vip_passes || 0}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => downloadSnapshotAsJson(snap)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy !== null}
                      onClick={() => void handleRestoreLocalSnapshot(snap)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-[#0088CC] dark:text-[#2AABEE]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteIndexedDbSnapshot(snap.id);
                        await reloadSnapshots();
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 3. Deployment & GitHub Actions Free Backup Reference */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Firebase Spark + Vercel + GitHub Actions Status
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1621]">
            <div className="text-slate-400">Active Config Source</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {FIREBASE_CONFIG_SOURCE === 'env' ? 'Vercel VITE_FIREBASE_*' : 'AI Studio Provisioned'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1621]">
            <div className="text-slate-400">Firebase Project ID</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {ACTIVE_FIREBASE_PROJECT_ID}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1621]">
            <div className="text-slate-400">Firestore Database</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {ACTIVE_FIRESTORE_DATABASE_ID}
            </div>
          </div>
        </div>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          Your repository includes <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0E1621]">.github/workflows/auto-backup.yml</code> and <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0E1621]">SETUP.md</code> for 100% free daily GitHub Actions backups and zero-data-loss Vercel deployments.
        </p>
      </section>
    </div>
  );
};
