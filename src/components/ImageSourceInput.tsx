import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Image as ImageIcon, Link2, Upload, X } from 'lucide-react';
import {
  compressImageFileForFirestore,
  getImageFallbackCandidates,
  sanitizeImageSrc,
} from '../lib/imageUtils';
import { formatBytes } from '../lib/quotaGuard';

interface ImageSourceInputProps {
  label: string;
  value: string;
  onChange: (nextUrlOrBase64: string) => void;
  disabled?: boolean;
  disabledReason?: string;
  maxWidth?: number;
  maxHeight?: number;
  helperText?: string;
  allowUrl?: boolean;
}

export const ImageSourceInput: React.FC<ImageSourceInputProps> = ({
  label,
  value,
  onChange,
  disabled = false,
  disabledReason,
  maxWidth = 960,
  maxHeight = 960,
  helperText,
  allowUrl = true,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewLoaded, setPreviewLoaded] = useState(false);

  const candidates = useMemo(() => getImageFallbackCandidates(value), [value]);

  useEffect(() => {
    setPreviewIdx(0);
    setPreviewLoaded(false);
  }, [value]);

  const activePreview = candidates[previewIdx] || '';
  const allCandidatesFailed = candidates.length > 0 && previewIdx >= candidates.length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const result = await compressImageFileForFirestore(file, { maxWidth, maxHeight });
      onChange(result.dataUrl);
      setStatusMsg(
        result.isGif
          ? `Animated GIF ready (${formatBytes(result.byteSize)})`
          : `Auto-compressed for Spark Free Firestore (${formatBytes(result.byteSize)})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUrlInputChange = (rawText: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const trimmed = rawText.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    // Auto-convert Google Drive / Dropbox / Imgur / YouTube links on paste so thumbnail always works
    const normalized = sanitizeImageSrc(trimmed);
    if (normalized && normalized !== trimmed && /^https?:\/\//i.test(trimmed)) {
      onChange(normalized);
      setStatusMsg('បានបំប្លែង Link រូបភាពដោយស្វ័យប្រវត្តិ (Auto-converted Direct Thumbnail URL)');
    } else {
      onChange(rawText);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-700 dark:text-slate-300">{label}</label>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setStatusMsg(null);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        {allowUrl && (
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={value.startsWith('data:image/') ? '[Uploaded Base64 Image]' : value}
              disabled={disabled || value.startsWith('data:image/')}
              onChange={(e) => handleUrlInputChange(e.target.value)}
              placeholder="Paste Direct Image URL, Google Drive, Imgur, Dropbox, ឬ YouTube link..."
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2AABEE]/40 disabled:opacity-60"
            />
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFileChange}
          disabled={disabled || busy}
          className="hidden"
        />

        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#1F2C3A] hover:bg-slate-200 dark:hover:bg-[#263647] text-slate-800 dark:text-slate-100 text-sm font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 min-h-[44px]"
        >
          <Upload className="w-4 h-4" />
          {busy ? 'Compressing...' : 'Upload Image'}
        </button>
      </div>

      {disabled && disabledReason && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{disabledReason}</p>
      )}
      {helperText && !errorMsg && !statusMsg && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      )}
      {statusMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{statusMsg}</p>}
      {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}

      {candidates.length > 0 && (
        <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0E1621] max-w-xs">
          {activePreview ? (
            <img
              src={activePreview}
              alt={label}
              referrerPolicy="no-referrer"
              onLoad={() => setPreviewLoaded(true)}
              onError={() => {
                setPreviewLoaded(false);
                setPreviewIdx((prev) => prev + 1);
              }}
              className="w-full max-h-44 object-contain bg-slate-900/5 dark:bg-black/20"
            />
          ) : allCandidatesFailed ? (
            <div className="p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2 bg-amber-500/10">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                រូបភាពពី Link នេះមិនអាចផ្ទុកបានទេ (ប្រសិនបើជា Google Drive សូមបើកសិទ្ធិ "Anyone with the link" ឬចុច Upload Image)។
              </span>
            </div>
          ) : null}
          <div className="px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 border-t border-slate-200 dark:border-white/10">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              {value.startsWith('data:image/')
                ? `Firestore Base64 · ${formatBytes(value.length)}`
                : 'Auto-Resolved Direct Thumbnail'}
            </span>
            {previewLoaded && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3 h-3" />
                OK
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
