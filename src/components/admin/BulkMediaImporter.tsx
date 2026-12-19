import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  FolderSearch,
  FolderUp,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractFromLocalFolderFiles,
  extractFromRarFile,
  extractFromSelectedImages,
  extractFromTextFile,
  extractFromZipFile,
  extractImageLinksAndFoldersFromText,
  extractUrlsFromText,
  scanCloudFolderForBanners,
} from '../../lib/archiveExtractor';
import {
  generateUniqueCampaignName,
  generateUniqueCampaignNameBatch,
} from '../../lib/campaignNameGenerator';
import { upsertAd, upsertSponsor } from '../../lib/firestoreService';
import { SmartImage } from '../SmartImage';
import type { AdPlacement, AdSizePreset, SponsorTier } from '../../types/models';

interface BulkMediaImporterProps {
  kind: 'ads' | 'sponsors';
  existingNames?: string[];
  onDone: () => void;
  onCancel: () => void;
}

interface CollectedBannerItem {
  src: string;
  hint: string;
}

export const BulkMediaImporter: React.FC<BulkMediaImporterProps> = ({
  kind,
  existingNames = [],
  onDone,
  onCancel,
}) => {
  const [placement, setPlacement] = useState<AdPlacement>('in_feed');
  const [sizePreset, setSizePreset] = useState<AdSizePreset>('full_width');
  const [sponsorTier, setSponsorTier] = useState<SponsorTier>('gold');
  const [autoGenerateName, setAutoGenerateName] = useState(true);
  const [titlePrefix, setTitlePrefix] = useState(() =>
    generateUniqueCampaignName({
      kind,
      placement: 'in_feed',
      sponsorTier: 'gold',
      existingNames,
    })
  );
  const [ctaOrTagline, setCtaOrTagline] = useState(
    kind === 'ads' ? 'Visit Now' : 'Official Channel Sponsor'
  );
  const [inFeedInterval, setInFeedInterval] = useState(3);
  // Locked ON (✓) so every Ad always runs with Human Verify protection active
  const requiresHumanVerify = true;

  const [pasteLinksText, setPasteLinksText] = useState('');
  const [cloudFolderUrl, setCloudFolderUrl] = useState('');
  const [collectedLinks, setCollectedLinks] = useState<string[]>([]);
  const [collectedBanners, setCollectedBanners] = useState<CollectedBannerItem[]>([]);

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const didMountRef = useRef(false);
  const txtInputRef = useRef<HTMLInputElement>(null);
  const imageFilesInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);

  const regeneratePreviewName = (
    overrideLinks?: string[],
    overrideHints?: string[]
  ) => {
    const pastedInline = extractUrlsFromText(pasteLinksText);
    const urls = overrideLinks ?? Array.from(new Set([...collectedLinks, ...pastedInline]));
    const imageHints = overrideHints ?? collectedBanners.map((b) => b.hint).filter(Boolean);
    const nextName = generateUniqueCampaignName({
      kind,
      urls,
      imageHints,
      placement,
      sponsorTier,
      existingNames,
    });
    setTitlePrefix(nextName);
  };

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (!autoGenerateName) return;
    regeneratePreviewName();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, placement, sponsorTier, collectedLinks.length, collectedBanners.length, autoGenerateName]);

  const mergeMedia = (
    newImages: string[],
    newLinks: string[],
    label: string,
    newImageNames: string[] = []
  ) => {
    let addedImg = 0;
    let addedLnk = 0;

    if (newImages.length > 0) {
      setCollectedBanners((prev) => {
        const seen = new Set(prev.map((b) => b.src));
        const next = [...prev];
        newImages.forEach((img, idx) => {
          if (img && !seen.has(img)) {
            seen.add(img);
            next.push({ src: img, hint: newImageNames[idx] || label });
            addedImg++;
          }
        });
        return next;
      });
    }
    if (newLinks.length > 0) {
      setCollectedLinks((prev) => {
        const seen = new Set(prev);
        const next = [...prev];
        for (const lnk of newLinks) {
          if (lnk && !seen.has(lnk)) {
            seen.add(lnk);
            next.push(lnk);
            addedLnk++;
          }
        }
        return next;
      });
    }

    setStatusNote(
      `បាននាំចូលពី ${label}: +${addedImg} រូបភាព, +${addedLnk} តំណ Link`
    );
  };

  // Auto-extract pasted links even when Android/mobile keyboards insert text via onChange instead of onPaste
  useEffect(() => {
    if (!pasteLinksText.trim()) return;
    const links = extractUrlsFromText(pasteLinksText);
    if (links.length === 0) return;

    const timer = window.setTimeout(() => {
      const latestLinks = extractUrlsFromText(pasteLinksText);
      if (latestLinks.length === 0) return;
      setError(null);
      mergeMedia([], latestLinks, 'Auto-Paste Links (Unlimited)');
      setPasteLinksText('');
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteLinksText]);

  const handleLinksPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    const links = extractUrlsFromText(pasted);
    if (links.length > 0) {
      e.preventDefault();
      setError(null);
      mergeMedia([], links, 'Auto-Paste Links (Unlimited)');
      setPasteLinksText('');
    }
  };

  const handleAddPastedLinks = () => {
    const links = extractUrlsFromText(pasteLinksText);
    if (links.length === 0) {
      setError('រកមិនឃើញតំណ Link (https://...) ក្នុងអត្ថបទដែលបាន Paste ទេ។');
      return;
    }
    setError(null);
    mergeMedia([], links, 'Paste Links');
    setPasteLinksText('');
  };

  const handleUploadTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setBusyMessage('កំពុងអានឯកសារ .txt / .csv...');
    try {
      const allLinks: string[] = [];
      for (const f of Array.from(files)) {
        const res = await extractFromTextFile(f);
        allLinks.push(...res.links);
      }
      mergeMedia([], allLinks, `${files.length} Text File(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចអានឯកសារ .txt បានទេ។');
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const handleUploadSelectedImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setBusyMessage(`កំពុងបង្ហាប់ និងបញ្ចូលរូបភាព (${files.length} រូប · Unlimited)...`);
    try {
      const res = await extractFromSelectedImages(files);
      if (res.images.length === 0) {
        setError('រកមិនឃើញឯកសាររូបភាព (.jpg, .png, .webp, .gif) ដែលអាចបញ្ចូលបានទេ។');
      } else {
        mergeMedia(res.images, res.links, res.sourceLabel, res.imageNames);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចបញ្ចូលរូបភាពបានទេ។');
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const handleUploadLocalFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setBusyMessage(`កំពុងបង្ហាប់ និងទាញយករូបភាពពី Folder (${files.length} files)...`);
    try {
      const res = await extractFromLocalFolderFiles(files);
      mergeMedia(res.images, res.links, res.sourceLabel, res.imageNames);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចអាន Folder រូបភាពបានទេ។');
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const handleImageLinkPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted.trim()) return;
    const parsed = extractImageLinksAndFoldersFromText(pasted);
    if (parsed.directImages.length > 0 && parsed.folderUrls.length === 0) {
      e.preventDefault();
      setError(null);
      mergeMedia(
        parsed.directImages,
        [],
        `Auto-Paste Image Link (${parsed.directImages.length} រូប)`,
        parsed.directImageNames
      );
      setCloudFolderUrl('');
    }
  };

  const handleScanCloudFolder = async () => {
    if (!cloudFolderUrl.trim()) return;
    setError(null);
    setBusyMessage('កំពុងពិនិត្យ និងបញ្ចូលតំណរូបភាព / Cloud Folder...');
    try {
      const res = await scanCloudFolderForBanners(cloudFolderUrl);
      if (res.images.length === 0) {
        setError(
          'រកមិនឃើញរូបភាពទេ។ សូម Paste តំណរូបភាពផ្ទាល់ (.jpg/.png/.webp/.gif) ឬ Google Drive Image Link ឬប្រើប៊ូតុង Upload រូបភាព (Unlimited)។'
        );
      } else {
        mergeMedia(res.images, res.links, res.sourceLabel, res.imageNames);
        setCloudFolderUrl('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចទាញយកតំណរូបភាពបានទេ។');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleUploadArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const lower = file.name.toLowerCase();
    setBusyMessage(
      lower.endsWith('.rar')
        ? `កំពុងពន្លាឯកសារ WinRAR (${file.name})...`
        : `កំពុងពន្លាឯកសារ ZIP (${file.name})...`
    );
    try {
      const res = lower.endsWith('.rar')
        ? await extractFromRarFile(file)
        : await extractFromZipFile(file);
      if (res.images.length === 0 && res.links.length === 0) {
        setError('រកមិនឃើញរូបភាព ឬឯកសារ .txt នៅក្នុង Archive នេះទេ។');
      } else {
        mergeMedia(res.images, res.links, res.sourceLabel, res.imageNames);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចពន្លា Archive (.zip/.rar) បានទេ។');
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const handleSaveBulkToFirestore = async () => {
    const pastedNow = extractUrlsFromText(pasteLinksText);
    const finalLinks = Array.from(new Set([...collectedLinks, ...pastedNow]));
    if (finalLinks.length === 0) {
      setError('សូមបញ្ចូលតំណ Target URL យ៉ាងតិច ១ (Paste ឬ Upload .txt) មុននឹងរក្សាទុក។');
      return;
    }

    setError(null);
    setBusyMessage('កំពុងរក្សាទុក Banner & Link Pool ចូលប្រព័ន្ធ...');

    try {
      // Split images cleanly into Firestore-safe chunks (never exceeding 450KB per doc on Spark Free Plan)
      const imageChunks: CollectedBannerItem[][] = [];
      if (collectedBanners.length === 0) {
        imageChunks.push([{ src: '', hint: '' }]);
      } else {
        let currentChunk: CollectedBannerItem[] = [];
        let currentBytes = 0;
        for (const banner of collectedBanners) {
          const imgSize = banner.src.length;
          if (
            currentChunk.length > 0 &&
            (currentBytes + imgSize > 420000 || currentChunk.length >= 180)
          ) {
            imageChunks.push(currentChunk);
            currentChunk = [];
            currentBytes = 0;
          }
          currentChunk.push(banner);
          currentBytes += imgSize;
        }
        if (currentChunk.length > 0) imageChunks.push(currentChunk);
      }

      // Split links into chunks of <= 500 per doc (matches firestore.rules limit)
      const linkChunks: string[][] = [];
      for (let i = 0; i < finalLinks.length; i += 500) {
        linkChunks.push(finalLinks.slice(i, i + 500));
      }

      const totalDocs = Math.max(imageChunks.length, linkChunks.length);
      const chunkDescriptors = Array.from({ length: totalDocs }, (_, idx) => {
        const imgs = imageChunks[idx % imageChunks.length] || [{ src: '', hint: '' }];
        const lnks = linkChunks[idx % linkChunks.length] || finalLinks.slice(0, 500);
        return {
          urls: lnks,
          imageHints: imgs.map((b) => b.hint).filter(Boolean),
        };
      });

      const normalizedExisting = new Set(existingNames.map((n) => n.trim().toLowerCase()));
      const customTrimmed = titlePrefix.trim();
      const useSingleCustomTitle =
        totalDocs === 1 &&
        !autoGenerateName &&
        customTrimmed.length > 0 &&
        !normalizedExisting.has(customTrimmed.toLowerCase());

      // Guarantee every saved document receives a fresh, unique, banner/sponsor-matched Campaign Name
      const generatedTitles = useSingleCustomTitle
        ? [customTrimmed]
        : generateUniqueCampaignNameBatch(chunkDescriptors, {
            kind,
            placement,
            sponsorTier,
            existingNames,
          });

      for (let idx = 0; idx < totalDocs; idx++) {
        const imgs = imageChunks[idx % imageChunks.length] || [{ src: '', hint: '' }];
        const lnks = linkChunks[idx % linkChunks.length] || finalLinks.slice(0, 500);
        const primaryImg = imgs[0]?.src || '';
        const poolImgs = imgs.slice(1).map((b) => b.src).filter(Boolean);
        const primaryUrl = lnks[0] || finalLinks[0];
        const poolUrls = lnks.slice(1);
        const docTitle = generatedTitles[idx];

        if (kind === 'ads') {
          await upsertAd(
            {
              id: '',
              title: docTitle,
              imageUrl: primaryImg,
              imagePool: poolImgs,
              targetUrl: primaryUrl,
              linkPool: poolUrls,
              ctaText: ctaOrTagline.trim() || 'Visit Now',
              sizePreset,
              customWidth: 0,
              customHeight: 0,
              placement,
              inFeedInterval,
              cssAnimation: 'none',
              isActive: true,
              startDate: '',
              endDate: '',
              requiresHumanVerify,
              clicks: 0,
            },
            true
          );
        } else {
          await upsertSponsor(
            {
              id: '',
              name: docTitle,
              tagline: ctaOrTagline.trim() || 'Official Sponsor',
              tier: sponsorTier,
              imageUrl: primaryImg,
              imagePool: poolImgs,
              targetUrl: primaryUrl,
              linkPool: poolUrls,
              sizePreset,
              customWidth: 0,
              customHeight: 0,
              placement,
              inFeedInterval,
              isActive: true,
              clicks: 0,
            },
            true
          );
        }
      }

      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'មិនអាចរក្សាទុក Bulk Import បានទេ។');
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/40 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-4 overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
        <div className="min-w-0">
          <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Archive className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Bulk Import {kind === 'ads' ? 'Ads' : 'Sponsors'} (Unlimited Links &amp; Images · .txt · Folder · ZIP/WinRAR)
            </span>
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Paste តំណ Link មិនកំណត់ចូលភ្លាម បន្ថែមចូលបញ្ជីស្វ័យប្រវត្តិ និង Upload រូបភាព ១ ឬ ច្រើនមិនកំណត់ ដើម្បីឱ្យប្រព័ន្ធប្តូររូបភាព &amp; Random Link ស្វ័យប្រវត្តិ!
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Campaign Metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="space-y-1 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              ឈ្មោះ Campaign *
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <Sparkles className="w-3 h-3" />
              Auto ថ្មីជានិច្ច
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={titlePrefix}
              onChange={(e) => {
                setTitlePrefix(e.target.value);
                setAutoGenerateName(false);
              }}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
            <button
              type="button"
              onClick={() => {
                setAutoGenerateName(true);
                regeneratePreviewName();
              }}
              title="បង្កើតឈ្មោះ Campaign ថ្មីមិនជាន់គ្នា"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              បង្កើតថ្មី
            </button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={autoGenerateName}
              onChange={(e) => {
                setAutoGenerateName(e.target.checked);
                if (e.target.checked) regeneratePreviewName();
              }}
              className="accent-emerald-600"
            />
            <span>បង្កើតឈ្មោះថ្មីស្វ័យប្រវត្តិ (សមស្របតាម Banner/Link · មិនជាន់គ្នា)</span>
          </label>
        </div>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            {kind === 'ads' ? 'CTA Button Text' : 'Sponsor Tagline'}
          </span>
          <input
            type="text"
            value={ctaOrTagline}
            onChange={(e) => setCtaOrTagline(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">ទីតាំងបង្ហាញ (Placement)</span>
          <select
            value={placement}
            onChange={(e) => setPlacement(e.target.value as AdPlacement)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          >
            <option value="pre_link">Pre-Link Screen</option>
            <option value="top_banner">Top Banner</option>
            <option value="in_feed">In-Feed (ចន្លោះរឿង)</option>
            <option value="sticky_bottom">Sticky Bottom</option>
            <option value="popup">Popup Modal</option>
          </select>
        </label>
        {kind === 'sponsors' ? (
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Sponsor Tier</span>
            <select
              value={sponsorTier}
              onChange={(e) => setSponsorTier(e.target.value as SponsorTier)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            >
              <option value="platinum">Platinum</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="partner">Channel Partner</option>
            </select>
          </label>
        ) : (
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Banner Size</span>
            <select
              value={sizePreset}
              onChange={(e) => setSizePreset(e.target.value as AdSizePreset)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            >
              <option value="full_width">Full-Width</option>
              <option value="728x90">728 × 90 Leaderboard</option>
              <option value="300x250">300 × 250 Rectangle</option>
              <option value="320x50">320 × 50 Mobile</option>
              <option value="square">Square</option>
            </select>
          </label>
        )}
      </div>

      {/* Import Sources Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Source 1: Auto-Paste Unlimited Links + Upload .txt */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5">
              <ClipboardPaste className="w-3.5 h-3.5 text-[#0088CC] shrink-0" />
              <span>១. Paste តំណ Link មិនកំណត់ ឬ Upload .txt</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                <Sparkles className="w-3 h-3" />
                Auto-Add ស្វ័យប្រវត្តិ
              </span>
              <button
                type="button"
                onClick={() => txtInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 text-[11px] font-semibold hover:border-[#0088CC]"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-500" />
                Upload .txt
              </button>
            </div>
            <input
              ref={txtInputRef}
              type="file"
              accept=".txt,.csv,text/plain"
              multiple
              onChange={(e) => void handleUploadTxt(e)}
              className="hidden"
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            គ្រាន់តែ Paste តំណ Link ចូលប្រអប់ខាងក្រោម ប្រព័ន្ធនឹងបន្ថែមចូលបញ្ជីដោយស្វ័យប្រវត្តិភ្លាមៗ (Unlimited · ដាក់ប៉ុន្មានក៏បាន)។
          </p>
          <textarea
            rows={3}
            value={pasteLinksText}
            onPaste={handleLinksPaste}
            onChange={(e) => setPasteLinksText(e.target.value)}
            placeholder={`Paste តំណ Link ១ ឬ ច្រើនជួរ (មិនកំណត់ចំនួន · បន្ថែមស្វ័យប្រវត្តិ):\nhttps://example-ad-1.com\nhttps://example-ad-2.com`}
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
          />
          <button
            type="button"
            onClick={handleAddPastedLinks}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold"
          >
            + បន្ថែមតំណដែលបាន Paste ទៅក្នុងបញ្ជី
          </button>
        </div>

        {/* Source 2: Unlimited Images Upload (1 or Many) + Local Folder + ZIP/RAR + Direct Image Links / Cloud Folder */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] space-y-3 min-w-0">
          <div className="text-xs font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>២. បញ្ចូលរូបភាព Banner (១ ឬ ច្រើន Unlimited · Folder · ZIP/RAR · Link រូបភាព)</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {/* Primary Unlimited 1-or-Many Image Upload */}
            <button
              type="button"
              onClick={() => imageFilesInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Upload រូបភាព (១ ឬ ច្រើន · Unlimited)
            </button>
            <input
              ref={imageFilesInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => void handleUploadSelectedImages(e)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 hover:border-emerald-500 text-xs font-semibold"
            >
              <FolderUp className="w-3.5 h-3.5 text-emerald-500" />
              Upload Folder រូបភាព
            </button>
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              onChange={(e) => void handleUploadLocalFolder(e)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => archiveInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 hover:border-amber-500 text-xs font-semibold"
            >
              <Archive className="w-3.5 h-3.5 text-amber-500" />
              Upload .ZIP ឬ .RAR (WinRAR)
            </button>
            <input
              ref={archiveInputRef}
              type="file"
              accept=".zip,.rar,application/zip,application/x-rar-compressed,application/vnd.rar"
              onChange={(e) => void handleUploadArchive(e)}
              className="hidden"
            />
          </div>

          <div className="space-y-2">
            <textarea
              rows={2}
              value={cloudFolderUrl}
              onPaste={handleImageLinkPaste}
              onChange={(e) => setCloudFolderUrl(e.target.value)}
              placeholder={`Paste តំណរូបភាពផ្ទាល់ (.jpg/.png/.webp/.gif) ១ ឬ ច្រើនជួរ, Google Drive Image Link ឬ Folder Link...`}
              className="w-full min-w-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B]"
            />
            <button
              type="button"
              disabled={!cloudFolderUrl.trim() || Boolean(busyMessage)}
              onClick={() => void handleScanCloudFolder()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              បន្ថែមរូបពី Link / Scan Folder
            </button>
          </div>
        </div>
      </div>

      {/* Live Collected Summary & Preview */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-semibold">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <ImageIcon className="w-3.5 h-3.5" />
              រូបភាព Banner សរុប៖ {collectedBanners.length}
            </span>
            <span className="inline-flex items-center gap-1 text-[#0088CC] dark:text-[#2AABEE]">
              <Link2 className="w-3.5 h-3.5" />
              តំណ Link សរុប៖ {collectedLinks.length}
            </span>
          </div>
          {(collectedBanners.length > 0 || collectedLinks.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setCollectedBanners([]);
                setCollectedLinks([]);
                setStatusNote(null);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline"
            >
              <Trash2 className="w-3 h-3" />
              សម្អាតទាំងអស់
            </button>
          )}
        </div>

        {collectedBanners.length > 0 && (
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-32 overflow-y-auto pt-1">
            {collectedBanners.slice(0, 24).map((banner, idx) => (
              <div
                key={`${idx}-${banner.src.slice(0, 24)}`}
                className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-black/20"
              >
                <SmartImage src={banner.src} alt={banner.hint || `Banner ${idx + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() =>
                    setCollectedBanners((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/70 text-white hover:bg-rose-600"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
            {collectedBanners.length > 24 && (
              <div className="aspect-video rounded-lg border border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center text-[11px] font-bold text-slate-500">
                +{collectedBanners.length - 24}
              </div>
            )}
          </div>
        )}

        {busyMessage && (
          <div className="flex items-center gap-2 text-xs text-[#0088CC] dark:text-[#2AABEE] font-semibold">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{busyMessage}</span>
          </div>
        )}
        {statusNote && !busyMessage && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNote}</span>
          </div>
        )}
        {error && <p className="text-xs text-rose-500 font-medium leading-relaxed">{error}</p>}
      </div>

      {/* Options & Save */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {placement === 'in_feed' && (
            <label className="inline-flex items-center gap-1.5">
              <span>បង្ហាញរៀងរាល់</span>
              <input
                type="number"
                min={1}
                max={30}
                value={inFeedInterval}
                onChange={(e) => setInFeedInterval(Math.max(1, Math.min(30, Number(e.target.value) || 3)))}
                className="w-14 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] font-mono font-bold"
              />
              <span>រឿង</span>
            </label>
          )}
          {kind === 'ads' && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-semibold select-none">
              <span className="w-4 h-4 rounded bg-emerald-500 text-white inline-flex items-center justify-center shrink-0">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span>មានផ្ទាំង Verify you are human</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-[10px] font-bold">
                <Lock className="w-2.5 h-2.5" />
                Lock ✓ 10s
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
          >
            បោះបង់
          </button>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onClick={() => void handleSaveBulkToFirestore()}
            className="flex-1 sm:flex-none px-4 sm:px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 shadow-sm"
          >
            រក្សាទុកចូលប្រព័ន្ធ Auto-Rotate ({collectedBanners.length} រូប · {collectedLinks.length} Links)
          </button>
        </div>
      </div>
    </div>
  );
};
