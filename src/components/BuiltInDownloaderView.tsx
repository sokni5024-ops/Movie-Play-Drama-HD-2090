import React, { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  CheckCircle2,
  CheckSquare,
  ClipboardPaste,
  Download,
  FileText,
  Film,
  Globe,
  Loader2,
  Music,
  Play,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';

interface ResolvedVideoItem {
  id: string;
  title: string;
  author: string;
  authorAvatar?: string;
  cover?: string;
  duration: number;
  playUrl: string;
  hdPlayUrl: string;
  musicUrl?: string;
  sizeBytes?: number;
  sourceUrl: string;
}

type QualityMode = 'hd' | 'mp4' | 'mp3';
type ListInsertMode = 'append' | 'replace';
type QueueFilter = 'all' | 'ready' | 'downloaded' | 'error';

interface QueueEntry {
  url: string;
  status: 'pending' | 'loading' | 'done' | 'error';
  selected: boolean;
  downloaded: boolean;
  item?: ResolvedVideoItem;
  error?: string;
}

interface BuiltInDownloaderViewProps {
  title: string;
  onNotify?: (msg: string) => void;
}

const SUPPORTED_HOSTS = new Set([
  'v.douyin.com',
  'www.douyin.com',
  'douyin.com',
  'iesdouyin.com',
  'www.iesdouyin.com',
  'm.douyin.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'www.tiktok.com',
  'tiktok.com',
  'm.tiktok.com',
]);

const SAMPLE_DOUYIN_LINK = 'https://v.douyin.com/UfVgc_amN3E/';

function extractSupportedVideoUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s"'<>\]\)]+/gi) || [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;!?，。；！？、]+$/g, '');
    try {
      const parsed = new URL(cleaned);
      const host = parsed.hostname.toLowerCase();
      if (SUPPORTED_HOSTS.has(host)) {
        parsed.protocol = 'https:';
        const normalized = parsed.toString();
        if (!seen.has(normalized)) {
          seen.add(normalized);
          out.push(normalized);
        }
      }
    } catch {
      // ignore invalid URL token
    }
  }
  return out;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function sanitizeHttps(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = trimmed.startsWith('/') ? `https://www.tikwm.com${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

async function resolveVideoUrl(sourceUrl: string): Promise<ResolvedVideoItem> {
  // 1. Call same-origin API (works on both Express server.ts and Vercel /api/downloader/resolve)
  const res = await fetch('/api/downloader/resolve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: sourceUrl }),
  });

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const data = (await res.json()) as {
      ok?: boolean;
      item?: ResolvedVideoItem;
      error?: string;
    };
    if (data.ok && data.item) {
      return data.item;
    }
    throw new Error(data.error || 'មិនអាចដោះស្រាយតំណវីដេអូបានទេ។');
  }

  // 2. Fallback only if /api route is absent (404/405 static hosting)
  const fallbackRes = await fetch(
    `https://www.tikwm.com/api/?url=${encodeURIComponent(sourceUrl)}&hd=1`
  );
  if (!fallbackRes.ok) {
    throw new Error(`មិនអាចភ្ជាប់សេវាទាញយកបានទេ (HTTP ${fallbackRes.status})។`);
  }
  const payload = (await fallbackRes.json()) as {
    code?: number;
    msg?: string;
    data?: {
      id?: string;
      title?: string;
      cover?: string;
      origin_cover?: string;
      duration?: number;
      play?: string;
      hdplay?: string;
      size?: number;
      hd_size?: number;
      music?: string;
      author?: { nickname?: string; unique_id?: string; avatar?: string };
    };
  };

  if (payload.code !== 0 || !payload.data) {
    throw new Error(payload.msg || 'មិនអាចស្វែងរកវីដេអូគ្មាន Logo ពីតំណនេះទេ។');
  }
  const d = payload.data;
  const playUrl = sanitizeHttps(d.play);
  const hdPlayUrl = sanitizeHttps(d.hdplay) || playUrl;
  if (!playUrl && !hdPlayUrl) {
    throw new Error('រកមិនឃើញឯកសារវីដេអូសម្រាប់ទាញយកទេ។');
  }
  return {
    id: String(d.id || Date.now()),
    title: (d.title || 'Douyin / TikTok Video').slice(0, 220),
    author: (d.author?.nickname || d.author?.unique_id || 'Creator').slice(0, 80),
    authorAvatar: sanitizeHttps(d.author?.avatar),
    cover: sanitizeHttps(d.cover) || sanitizeHttps(d.origin_cover),
    duration: typeof d.duration === 'number' && d.duration >= 0 ? d.duration : 0,
    playUrl,
    hdPlayUrl,
    musicUrl: sanitizeHttps(d.music),
    sizeBytes:
      typeof d.hd_size === 'number' && d.hd_size > 0
        ? d.hd_size
        : typeof d.size === 'number' && d.size > 0
        ? d.size
        : 0,
    sourceUrl,
  };
}

function getTargetMediaForQuality(
  item: ResolvedVideoItem,
  quality: QualityMode
): { url: string; ext: 'mp4' | 'mp3' } {
  if (quality === 'mp3' && item.musicUrl) {
    return { url: item.musicUrl, ext: 'mp3' };
  }
  if (quality === 'mp4') {
    return { url: item.playUrl || item.hdPlayUrl, ext: 'mp4' };
  }
  return { url: item.hdPlayUrl || item.playUrl, ext: 'mp4' };
}

function buildProxyMediaUrl(
  targetUrl: string,
  name: string,
  ext: 'mp4' | 'mp3',
  inline = false
): string {
  const safeName = (name || 'ntb_video').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'ntb_video';
  return `/api/downloader/file?url=${encodeURIComponent(targetUrl)}&name=${encodeURIComponent(
    safeName
  )}&ext=${ext}${inline ? '&inline=1' : ''}`;
}

function triggerDownloadUrl(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const BuiltInDownloaderView: React.FC<BuiltInDownloaderViewProps> = ({
  title,
  onNotify,
}) => {
  const [lang, setLang] = useState<'km' | 'en'>('km');
  const [activeSection, setActiveSection] = useState<'downloader' | 'queue'>('downloader');
  const [rawInput, setRawInput] = useState('');
  const [entries, setEntries] = useState<QueueEntry[]>([]);

  // Batch & Quality Settings (matching screenshot)
  const [batchPreset, setBatchPreset] = useState<number>(0); // 0 = All, -1 = Custom
  const [customCount, setCustomCount] = useState<string>('10');
  const [qualityMode, setQualityMode] = useState<QualityMode>('hd');
  const [concurrency, setConcurrency] = useState<1 | 3 | 5>(3);
  const [insertMode, setInsertMode] = useState<ListInsertMode>('append');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');

  const [fetching, setFetching] = useState(false);
  const [fetchProgress, setFetchProgress] = useState({ done: 0, total: 0 });
  const [zipping, setZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState({ done: 0, total: 0 });
  const [batchDownloading, setBatchDownloading] = useState(false);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<QueueEntry | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputBoxRef = useRef<HTMLTextAreaElement | null>(null);
  const queueSectionRef = useRef<HTMLDivElement | null>(null);

  const detectedLinks = useMemo(() => extractSupportedVideoUrls(rawInput), [rawInput]);
  const effectiveBatchLimit = useMemo(() => {
    if (batchPreset === 0) return 0;
    if (batchPreset === -1) {
      const parsed = Math.floor(Number(customCount));
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return batchPreset;
  }, [batchPreset, customCount]);

  const counts = useMemo(() => {
    let ready = 0;
    let downloaded = 0;
    let error = 0;
    let selected = 0;
    for (const e of entries) {
      if (e.status === 'done' && e.item) ready++;
      if (e.downloaded) downloaded++;
      if (e.status === 'error') error++;
      if (e.selected && e.status === 'done' && e.item) selected++;
    }
    return { all: entries.length, ready, downloaded, error, selected };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (queueFilter === 'ready') return entries.filter((e) => e.status === 'done' && e.item);
    if (queueFilter === 'downloaded') return entries.filter((e) => e.downloaded);
    if (queueFilter === 'error') return entries.filter((e) => e.status === 'error');
    return entries;
  }, [entries, queueFilter]);

  const t = useMemo(
    () =>
      lang === 'km'
        ? {
            tabDownload: 'ទាញយកវីដេអូ',
            tabQueue: 'បញ្ជីវីដេអូ',
            pasteBtn: 'បិទភ្ជាប់ Link',
            heading: 'ទាញយកវីដេអូ Douyin គ្មាន Logo ជាក្រុម',
            subheading:
              'បិទភ្ជាប់ Link វីដេអូ Douyin / TikTok គ្មានដែនកំណត់ (Unlimited) ជ្រើសរើសចំនួនវីដេអូដែលត្រូវការ ហើយទាញយកព្រមគ្នាក្នុងគុណភាព HD។',
            card1Title: 'បិទភ្ជាប់ Link វីដេអូ Douyin (គ្មានដែនកំណត់)',
            pasteClip: 'Paste ពី Clipboard',
            uploadTxt: 'Upload .txt',
            sampleLink: '+ សាកល្បង Link គំរូ',
            placeholder:
              'Paste Link វីដេអូ Douyin / TikTok ចូលទីនេះ (អាច Paste ម្តងច្រើន Link ឬអត្ថបទ Copy ពី Douyin ផ្ទាល់)...\nឧទាហរណ៍៖\nhttps://v.douyin.com/UfVgc_amN3E/\nhttps://www.douyin.com/video/7719897013202128339',
            foundPrefix: 'រកឃើញ',
            foundSuffix: 'Link ត្រឹមត្រូវ',
            card2Title: 'កំណត់ចំនួន និងគុណភាពទាញយក',
            countLabel: 'ជ្រើសរើសចំនួនវីដេអូត្រូវទាញយក',
            allLabel: 'ទាំងអស់',
            customLabel: 'កំណត់ចំនួន',
            noLinksHint: 'មិនទាន់មាន Link នៅឡើយ',
            qualityLabel: 'គុណភាពលំនាំដើម',
            qHd: 'ច្បាស់បំផុត (HD)',
            qMp4: 'H.264 MP4',
            qMp3: 'សំឡេង MP3',
            speedLabel: 'ល្បឿនទាញយកព្រមគ្នា',
            insertLabel: 'របៀបបញ្ចូលបញ្ជី',
            appendLabel: 'បន្ថែមចូលបញ្ជី',
            replaceLabel: 'ជំនួសបញ្ជីចាស់',
            fetchBtn: 'ទាញយកទិន្នន័យវីដេអូ',
            fetchingBtn: 'កំពុងទាញយកទិន្នន័យ...',
            card3Title: 'បញ្ជីវីដេអូត្រៀមទាញយក',
            filterAll: 'ទាំងអស់',
            filterReady: 'រួចរាល់',
            filterDownloaded: 'បានទាញយក',
            filterError: 'មានបញ្ហា',
            downloadZip: 'ទាញយកជា ZIP',
            downloadSelected: 'ទាញយកដែលបានជ្រើស',
            selectAll: 'ជ្រើសទាំងអស់',
            clearAll: 'សម្អាត',
            emptyTitle: 'មិនទាន់មានវីដេអូក្នុងបញ្ជីនៅឡើយទេ',
            emptyDesc:
              'សូម Paste Link វីដេអូ Douyin នៅប្រអប់ខាងលើ រួចជ្រើសរើសចំនួនវីដេអូ និងចុច “ទាញយកទិន្នន័យវីដេអូ”។',
            preview: 'មើលសាកល្បង',
            downloadOne: 'ទាញយក',
            downloaded: 'រួចរាល់',
            retry: 'សាកម្តងទៀត',
          }
        : {
            tabDownload: 'Downloader',
            tabQueue: 'Video Queue',
            pasteBtn: 'Paste Links',
            heading: 'Batch Download Douyin Videos Without Watermark',
            subheading:
              'Paste unlimited Douyin / TikTok links, choose how many videos to grab, pick HD / MP4 / MP3, and download together or as a ZIP directly on this website.',
            card1Title: 'Paste Douyin / TikTok Links (Unlimited)',
            pasteClip: 'Paste Clipboard',
            uploadTxt: 'Upload .txt',
            sampleLink: '+ Sample Link',
            placeholder:
              'Paste Douyin or TikTok links here (multiple links or full share captions supported)...\nExample:\nhttps://v.douyin.com/UfVgc_amN3E/',
            foundPrefix: 'Detected',
            foundSuffix: 'valid link(s)',
            card2Title: 'Batch Count & Quality Settings',
            countLabel: 'Select number of videos to fetch',
            allLabel: 'All',
            customLabel: 'Custom',
            noLinksHint: 'No links added yet',
            qualityLabel: 'Default Quality',
            qHd: 'Best Quality (HD)',
            qMp4: 'H.264 MP4',
            qMp3: 'Audio MP3',
            speedLabel: 'Parallel Speed',
            insertLabel: 'Queue Mode',
            appendLabel: 'Append to List',
            replaceLabel: 'Replace Old List',
            fetchBtn: 'Fetch Video Details',
            fetchingBtn: 'Fetching Details...',
            card3Title: 'Video Download Queue',
            filterAll: 'All',
            filterReady: 'Ready',
            filterDownloaded: 'Downloaded',
            filterError: 'Errors',
            downloadZip: 'Download ZIP',
            downloadSelected: 'Download Selected',
            selectAll: 'Select All',
            clearAll: 'Clear',
            emptyTitle: 'No videos in queue yet',
            emptyDesc:
              'Paste Douyin / TikTok links above, pick your batch count, and click “Fetch Video Details”.',
            preview: 'Preview',
            downloadOne: 'Download',
            downloaded: 'Downloaded',
            retry: 'Retry',
          },
    [lang]
  );

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
        setStatusNotice(
          lang === 'km'
            ? `បានបិទភ្ជាប់អត្ថបទ និងរកឃើញ ${extractSupportedVideoUrls(text).length} Link!`
            : `Pasted clipboard and found ${extractSupportedVideoUrls(text).length} link(s)!`
        );
      }
    } catch {
      inputBoxRef.current?.focus();
      setStatusNotice(
        lang === 'km'
          ? 'សូម Paste ដោយផ្ទាល់ក្នុងប្រអប់ខាងក្រោម (Browser មិនទាន់អនុញ្ញាត Clipboard)។'
          : 'Please paste directly into the box below.'
      );
    }
  };

  const handleUploadTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
      const n = extractSupportedVideoUrls(text).length;
      setStatusNotice(
        lang === 'km'
          ? `បានអានឯកសារ .txt និងរកឃើញ ${n} Link!`
          : `Loaded .txt file with ${n} valid link(s)!`
      );
    } finally {
      e.target.value = '';
    }
  };

  const runFetchWorkerPool = async (urlsToFetch: string[]) => {
    if (urlsToFetch.length === 0) return;
    setFetching(true);
    setFetchProgress({ done: 0, total: urlsToFetch.length });
    setStatusNotice(null);

    let cursor = 0;
    let completed = 0;

    const worker = async () => {
      while (cursor < urlsToFetch.length) {
        const myIndex = cursor++;
        const url = urlsToFetch[myIndex];

        setEntries((prev) =>
          prev.map((e) => (e.url === url ? { ...e, status: 'loading', error: undefined } : e))
        );

        try {
          const resolved = await resolveVideoUrl(url);
          setEntries((prev) =>
            prev.map((e) =>
              e.url === url
                ? { ...e, status: 'done', item: resolved, selected: true, error: undefined }
                : e
            )
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to resolve video.';
          setEntries((prev) =>
            prev.map((e) => (e.url === url ? { ...e, status: 'error', error: msg } : e))
          );
        } finally {
          completed++;
          setFetchProgress({ done: completed, total: urlsToFetch.length });
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, urlsToFetch.length) }, () => worker());
    await Promise.all(workers);
    setFetching(false);
    onNotify?.(
      lang === 'km'
        ? `បានទាញយកទិន្នន័យរួចរាល់ ${urlsToFetch.length} Link!`
        : `Finished resolving ${urlsToFetch.length} link(s)!`
    );
  };

  const handleFetchData = async () => {
    const incoming = extractSupportedVideoUrls(rawInput);
    const cappedIncoming =
      effectiveBatchLimit > 0 ? incoming.slice(0, effectiveBatchLimit) : incoming;

    let nextEntries: QueueEntry[];
    if (insertMode === 'replace' && incoming.length > 0) {
      nextEntries = cappedIncoming.map((url) => ({
        url,
        status: 'pending',
        selected: true,
        downloaded: false,
      }));
    } else {
      const existingSet = new Set(entries.map((e) => e.url));
      const newOnes: QueueEntry[] = cappedIncoming
        .filter((url) => !existingSet.has(url))
        .map((url) => ({
          url,
          status: 'pending',
          selected: true,
          downloaded: false,
        }));
      nextEntries = [...entries, ...newOnes];
    }

    setEntries(nextEntries);
    if (incoming.length > 0) setRawInput('');

    const pendingUrls = nextEntries
      .filter((e) => e.status === 'pending' || e.status === 'error')
      .map((e) => e.url);

    const targetUrls =
      effectiveBatchLimit > 0 ? pendingUrls.slice(0, effectiveBatchLimit) : pendingUrls;

    if (targetUrls.length === 0) {
      setStatusNotice(
        lang === 'km'
          ? 'សូម Paste Link Douyin ឬ TikTok យ៉ាងតិច ១ ជាមុនសិន!'
          : 'Please paste at least 1 valid Douyin or TikTok link first!'
      );
      return;
    }

    queueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await runFetchWorkerPool(targetUrls);
  };

  const handleDownloadEntry = async (entry: QueueEntry) => {
    if (!entry.item) return;
    const { url: mediaUrl, ext } = getTargetMediaForQuality(entry.item, qualityMode);
    if (!mediaUrl) return;
    setDownloadingUrl(entry.url);
    const safeName = `ntb_${entry.item.id || Date.now()}`;
    const proxyUrl = buildProxyMediaUrl(mediaUrl, safeName, ext, false);
    try {
      triggerDownloadUrl(proxyUrl, `${safeName}.${ext}`);
      setEntries((prev) =>
        prev.map((e) => (e.url === entry.url ? { ...e, downloaded: true } : e))
      );
    } finally {
      window.setTimeout(() => setDownloadingUrl(null), 500);
    }
  };

  const handleDownloadSelected = async () => {
    const targets = entries.filter((e) => e.selected && e.status === 'done' && e.item);
    if (targets.length === 0) return;
    setBatchDownloading(true);
    for (const entry of targets) {
      await handleDownloadEntry(entry);
      await new Promise((r) => window.setTimeout(r, 700));
    }
    setBatchDownloading(false);
  };

  const handleDownloadZip = async () => {
    const targets = entries.filter((e) => e.selected && e.status === 'done' && e.item);
    if (targets.length === 0) return;
    setZipping(true);
    setZipProgress({ done: 0, total: targets.length });
    setStatusNotice(null);
    try {
      const zip = new JSZip();
      let successCount = 0;

      for (let i = 0; i < targets.length; i++) {
        const entry = targets[i];
        const item = entry.item!;
        const { url: mediaUrl, ext } = getTargetMediaForQuality(item, qualityMode);
        const safeName = `ntb_${i + 1}_${item.id || Date.now()}`;
        const proxyUrl = buildProxyMediaUrl(mediaUrl, safeName, ext, false);
        try {
          const res = await fetch(proxyUrl);
          if (res.ok) {
            const blob = await res.blob();
            zip.file(`${safeName}.${ext}`, blob);
            successCount++;
            setEntries((prev) =>
              prev.map((e) => (e.url === entry.url ? { ...e, downloaded: true } : e))
            );
          }
        } catch {
          // skip failed single item
        }
        setZipProgress({ done: i + 1, total: targets.length });
      }

      if (successCount === 0) {
        setStatusNotice(
          lang === 'km'
            ? 'មិនអាចបង្កើតឯកសារ ZIP បានទេ។ សូមសាកល្បងចុចទាញយកម្តងមួយៗ។'
            : 'Could not bundle ZIP. Try downloading individually.'
        );
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const blobUrl = URL.createObjectURL(zipBlob);
      triggerDownloadUrl(blobUrl, `NTB_Downloader_${successCount}_files.zip`);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } finally {
      setZipping(false);
    }
  };

  const allReadySelected = counts.ready > 0 && counts.selected === counts.ready;
  const toggleSelectAll = () => {
    setEntries((prev) =>
      prev.map((e) => (e.status === 'done' && e.item ? { ...e, selected: !allReadySelected } : e))
    );
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-[#F4F6F9] dark:bg-[#0B111A] text-slate-900 dark:text-slate-100">
      {/* Top NTB Downloader Sub-Header (mirrors Screenshot 4, ZERO Remix / ZERO AI Studio) */}
      <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-4 min-w-0">
          <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
            {title}
          </span>
          <div className="hidden sm:flex items-center gap-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveSection('downloader')}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                activeSection === 'downloader'
                  ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {t.tabDownload}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection('queue');
                queueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                activeSection === 'queue'
                  ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {t.tabQueue} ({counts.all})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handlePasteClipboard()}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm shrink-0 transition-colors"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span>{t.pasteBtn}</span>
        </button>
      </div>

      <div className="max-w-3xl mx-auto px-3.5 sm:px-6 py-5 sm:py-6 space-y-4">
        {/* Hero Heading & Language Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug">
              {t.heading}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.subheading}
            </p>
          </div>
          <div className="inline-flex items-center self-start rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang('km')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                lang === 'km'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ខ្មែរ
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                lang === 'en'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3 h-3" />
              English
            </button>
          </div>
        </div>

        {/* CARD 1: Paste Unlimited Douyin Links */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              {t.card1Title}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handlePasteClipboard()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-semibold text-slate-800 dark:text-slate-100 transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#0088CC] dark:text-[#2AABEE]" />
                <span>{t.pasteClip}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-semibold text-slate-800 dark:text-slate-100 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-500" />
                <span>{t.uploadTxt}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setRawInput((prev) =>
                    prev.includes(SAMPLE_DOUYIN_LINK)
                      ? prev
                      : prev.trim()
                      ? `${prev.trim()}\n${SAMPLE_DOUYIN_LINK}`
                      : SAMPLE_DOUYIN_LINK
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <span>{t.sampleLink}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={(e) => void handleUploadTxt(e)}
              />
            </div>
          </div>

          <textarea
            ref={inputBoxRef}
            rows={4}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={t.placeholder}
            className="w-full px-3.5 py-3 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-xs sm:text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-rose-500/35 resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {t.foundPrefix}{' '}
              <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                {detectedLinks.length}
              </span>{' '}
              {t.foundSuffix}
            </span>
            {statusNotice && (
              <span className="text-[11px] font-medium text-[#0088CC] dark:text-[#2AABEE]">
                {statusNotice}
              </span>
            )}
          </div>
        </section>

        {/* CARD 2: Batch Count & Quality Settings */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 shadow-sm space-y-4">
          <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            {t.card2Title}
          </h2>

          {/* Count Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span>{t.countLabel}</span>
              <span className="font-mono">
                {effectiveBatchLimit > 0
                  ? `${Math.min(effectiveBatchLimit, detectedLinks.length || counts.all)}/${detectedLinks.length || counts.all}`
                  : `${detectedLinks.length || counts.all}/${detectedLinks.length || counts.all}`}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                { val: 0, label: t.allLabel },
                { val: 5, label: '5' },
                { val: 10, label: '10' },
                { val: 20, label: '20' },
                { val: 50, label: '50' },
                { val: -1, label: t.customLabel },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setBatchPreset(opt.val)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    batchPreset === opt.val
                      ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
                      : 'bg-slate-50 dark:bg-[#0E1621] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {batchPreset === -1 && (
              <input
                type="number"
                min={1}
                max={9999}
                value={customCount}
                onChange={(e) => setCustomCount(e.target.value)}
                placeholder="បញ្ចូលចំនួន (ឧ. 15)"
                className="w-full sm:w-40 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />
            )}
            {detectedLinks.length === 0 && counts.all === 0 && (
              <p className="text-[11px] text-slate-400">{t.noLinksHint}</p>
            )}
          </div>

          {/* Quality Selector */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t.qualityLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'hd' as QualityMode, label: t.qHd, icon: <Film className="w-3.5 h-3.5" /> },
                { id: 'mp4' as QualityMode, label: t.qMp4, icon: <Download className="w-3.5 h-3.5" /> },
                { id: 'mp3' as QualityMode, label: t.qMp3, icon: <Music className="w-3.5 h-3.5" /> },
              ].map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQualityMode(q.id)}
                  className={`min-h-[38px] px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors ${
                    qualityMode === q.id
                      ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900'
                      : 'bg-slate-50 dark:bg-[#0E1621] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {q.icon}
                  <span>{q.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Concurrency & Queue Insert Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {t.speedLabel}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([1, 3, 5] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setConcurrency(n)}
                    className={`min-h-[34px] rounded-xl text-xs font-bold border transition-colors ${
                      concurrency === n
                        ? 'bg-[#0088CC] border-[#0088CC] text-white'
                        : 'bg-slate-50 dark:bg-[#0E1621] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {n}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {t.insertLabel}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'append' as ListInsertMode, label: t.appendLabel },
                  { id: 'replace' as ListInsertMode, label: t.replaceLabel },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInsertMode(m.id)}
                    className={`min-h-[34px] rounded-xl text-xs font-bold border transition-colors ${
                      insertMode === m.id
                        ? 'bg-[#0088CC] border-[#0088CC] text-white'
                        : 'bg-slate-50 dark:bg-[#0E1621] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary Fetch Button */}
          <button
            type="button"
            disabled={fetching || (detectedLinks.length === 0 && counts.all === 0)}
            onClick={() => void handleFetchData()}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            {fetching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {t.fetchingBtn} ({fetchProgress.done}/{fetchProgress.total})
                </span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>
                  {t.fetchBtn}
                  {detectedLinks.length > 0 ? ` (${detectedLinks.length})` : ''}
                </span>
              </>
            )}
          </button>
        </section>

        {/* CARD 3: Download Queue & Results */}
        <section
          ref={queueSectionRef}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              {t.card3Title}
            </h2>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: 'all' as QueueFilter, label: `${t.filterAll} (${counts.all})` },
                { id: 'ready' as QueueFilter, label: `${t.filterReady} (${counts.ready})` },
                {
                  id: 'downloaded' as QueueFilter,
                  label: `${t.filterDownloaded} (${counts.downloaded})`,
                },
                { id: 'error' as QueueFilter, label: `${t.filterError} (${counts.error})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    queueFilter === tab.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Batch Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={zipping || counts.selected === 0}
              onClick={() => void handleDownloadZip()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-45 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors"
            >
              {zipping ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>
                {zipping
                  ? `ZIP (${zipProgress.done}/${zipProgress.total})`
                  : `${t.downloadZip} (${counts.selected})`}
              </span>
            </button>

            <button
              type="button"
              disabled={batchDownloading || counts.selected === 0}
              onClick={() => void handleDownloadSelected()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold transition-colors"
            >
              {batchDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {t.downloadSelected} ({counts.selected})
              </span>
            </button>

            {counts.ready > 0 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                {allReadySelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#0088CC]" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
                <span>{t.selectAll}</span>
              </button>
            )}

            {counts.all > 0 && (
              <button
                type="button"
                onClick={() => setEntries([])}
                className="ml-auto min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearAll}</span>
              </button>
            )}
          </div>

          {/* Empty State or Cards */}
          {filteredEntries.length === 0 ? (
            <div className="py-10 px-4 rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-center space-y-2">
              <Film className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                {t.emptyTitle}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                {t.emptyDesc}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEntries.map((entry) => (
                <div
                  key={entry.url}
                  className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  {/* Thumbnail + Checkbox */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    {entry.status === 'done' && entry.item ? (
                      <button
                        type="button"
                        onClick={() =>
                          setEntries((prev) =>
                            prev.map((e) =>
                              e.url === entry.url ? { ...e, selected: !e.selected } : e
                            )
                          )
                        }
                        aria-label="Toggle select video"
                        className="text-slate-500 hover:text-[#0088CC]"
                      >
                        {entry.selected ? (
                          <CheckSquare className="w-4 h-4 text-[#0088CC]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    ) : entry.status === 'loading' ? (
                      <Loader2 className="w-4 h-4 text-[#0088CC] animate-spin" />
                    ) : (
                      <span className="w-4 h-4" />
                    )}

                    <div className="relative w-20 h-14 rounded-lg bg-slate-900 overflow-hidden shrink-0">
                      {entry.item?.cover ? (
                        <img
                          src={entry.item.cover}
                          alt={entry.item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                      {entry.item && entry.item.duration > 0 && (
                        <span className="absolute bottom-1 right-1 px-1 rounded bg-black/75 text-white text-[9px] font-mono">
                          {formatDuration(entry.item.duration)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Metadata */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                      {entry.item?.title || entry.url}
                    </div>
                    {entry.item ? (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                        <span>@{entry.item.author}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold uppercase">
                          {qualityMode === 'mp3' ? 'MP3' : qualityMode === 'hd' ? 'HD · No Logo' : 'MP4'}
                        </span>
                        {entry.item.sizeBytes ? (
                          <span className="font-mono">{formatBytes(entry.item.sizeBytes)}</span>
                        ) : null}
                        {entry.downloaded && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            {t.downloaded}
                          </span>
                        )}
                      </div>
                    ) : entry.error ? (
                      <div className="text-[11px] font-medium text-rose-500">{entry.error}</div>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        {entry.status === 'loading' ? t.fetchingBtn : 'Pending'}
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {entry.item && (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewEntry(entry)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#17212B] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" />
                          <span className="hidden sm:inline">{t.preview}</span>
                        </button>
                        <button
                          type="button"
                          disabled={downloadingUrl === entry.url}
                          onClick={() => void handleDownloadEntry(entry)}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          {downloadingUrl === entry.url ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{t.downloadOne}</span>
                        </button>
                      </>
                    )}
                    {entry.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => void runFetchWorkerPool([entry.url])}
                        className="min-h-[34px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{t.retry}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEntries((prev) => prev.filter((e) => e.url !== entry.url))}
                      aria-label="Remove item"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Inline Video Preview Sub-Modal (streams through /api/downloader/file?inline=1 so Douyin never blocks hotlinking!) */}
      {previewEntry?.item && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewEntry(null)}
        >
          <div
            className="max-w-sm w-full rounded-2xl bg-[#0E1621] border border-white/15 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/10">
              <div className="text-xs font-bold text-white truncate">{previewEntry.item.title}</div>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              controls
              autoPlay
              playsInline
              poster={previewEntry.item.cover}
              src={buildProxyMediaUrl(
                previewEntry.item.hdPlayUrl || previewEntry.item.playUrl,
                `ntb_${previewEntry.item.id}`,
                'mp4',
                true
              )}
              className="w-full max-h-[70vh] bg-black"
            />
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => void handleDownloadEntry(previewEntry)}
                className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>{t.downloadOne}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
