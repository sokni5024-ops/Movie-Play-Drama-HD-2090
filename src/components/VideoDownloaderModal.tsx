import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Download,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  admitDownloaderDailyVisitor,
  fetchVideoDownloaderTarget,
  quickToggleVideoDownloaderLock,
} from '../lib/firestoreService';
import {
  buildProtectedLaunchUrl,
  isAiStudioEditorUrl,
  normalizeVideoDownloaderConfig,
  verifyDownloaderPin,
} from '../lib/videoDownloaderConfig';
import { BuiltInDownloaderView } from './BuiltInDownloaderView';
import type { ChannelSettings } from '../types/models';

interface VideoDownloaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ChannelSettings;
  isVip: boolean;
  isAdmin: boolean;
  deviceId?: string;
  onOpenVip?: () => void;
}

export const VideoDownloaderModal: React.FC<VideoDownloaderModalProps> = ({
  isOpen,
  onClose,
  settings,
  isVip,
  isAdmin,
  deviceId = 'guest',
  onOpenVip,
}) => {
  const cfg = useMemo(
    () => normalizeVideoDownloaderConfig(settings.videoDownloaderConfig),
    [settings.videoDownloaderConfig]
  );

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);

  const [embedUrl, setEmbedUrl] = useState('');
  const [viewMode, setViewMode] = useState<'builtin' | 'embed'>('builtin');
  const [checkingTarget, setCheckingTarget] = useState(false);

  const [dailyStatus, setDailyStatus] = useState<{
    checking: boolean;
    allowed: boolean;
    usedCount: number;
    limit: number;
  }>({
    checking: false,
    allowed: true,
    usedCount: 0,
    limit: cfg.dailyMaxUsers || 100,
  });
  const [togglingLock, setTogglingLock] = useState(false);

  const [deviceMode, setDeviceMode] = useState<'desktop' | 'mobile'>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [privacyVeilActive, setPrivacyVeilActive] = useState(false);
  const [shieldNotice, setShieldNotice] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Access gate checks
  const isDisabledForUser = !cfg.enabled && !isAdmin;
  const isHiddenForUser = cfg.isHidden && !isAdmin;
  const needsAdmin = cfg.accessMode === 'admin_only' && !isAdmin;
  const needsVip = cfg.accessMode === 'vip_only' && !isVip && !isAdmin;
  const needsPin =
    cfg.accessMode === 'pin_lock' && Boolean(cfg.pinHash) && !pinUnlocked && !isAdmin;
  const canAccess =
    isOpen && !isDisabledForUser && !isHiddenForUser && !needsAdmin && !needsVip && !needsPin;

  // Reset transient state on open/close
  useEffect(() => {
    if (!isOpen) {
      setPrivacyVeilActive(false);
      setShieldNotice(null);
      setPinError(null);
      setFrameLoaded(false);
      return;
    }
    setPinInput('');
    setPinError(null);
    setFrameLoaded(false);
  }, [isOpen]);

  // Check daily visitor limit atomically for non-admins (and count unique visitors even if limit is off)
  useEffect(() => {
    if (!canAccess) return;
    const limitEnabled = Boolean(cfg.dailyUserLimitEnabled);
    const vipBypass = isVip && cfg.vipBypassDailyLimit !== false;
    if (isAdmin || vipBypass) {
      setDailyStatus({
        checking: false,
        allowed: true,
        usedCount: 0,
        limit: cfg.dailyMaxUsers || 100,
      });
      return;
    }

    let cancelled = false;
    setDailyStatus((prev) => ({
      ...prev,
      checking: limitEnabled,
      limit: cfg.dailyMaxUsers || 100,
    }));

    void admitDownloaderDailyVisitor({
      deviceId,
      dailyMaxUsers: cfg.dailyMaxUsers || 100,
      limitEnabled,
    }).then((res) => {
      if (cancelled) return;
      setDailyStatus({
        checking: false,
        allowed: limitEnabled ? res.allowed : true,
        usedCount: res.usedCount,
        limit: res.limit,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [canAccess, isAdmin, isVip, deviceId, cfg.dailyUserLimitEnabled, cfg.dailyMaxUsers, cfg.vipBypassDailyLimit]);

  const isDailyLimitBlocked =
    !isAdmin &&
    !(isVip && cfg.vipBypassDailyLimit !== false) &&
    Boolean(cfg.dailyUserLimitEnabled) &&
    !dailyStatus.checking &&
    !dailyStatus.allowed;

  const isUnlockedForUsers =
    cfg.enabled && !cfg.isHidden && cfg.accessMode !== 'admin_only';

  const handleAdminToggleLock = async () => {
    if (!isAdmin || togglingLock) return;
    setTogglingLock(true);
    try {
      await quickToggleVideoDownloaderLock(settings, !isUnlockedForUsers);
      setShieldNotice(
        !isUnlockedForUsers
          ? 'បានដោះសោរ! ឥឡូវ User ទាំងអស់អាចឃើញ និងប្រើ Video Downloader បានហើយ។'
          : 'បានចាក់សោរ! Video Downloader ត្រូវបានលាក់ពី User ទូទៅ។'
      );
      window.setTimeout(() => setShieldNotice(null), 3200);
    } finally {
      setTogglingLock(false);
    }
  };

  // Check if Admin configured a safe non-AI-Studio published URL; otherwise run Built-in Live mode
  // (NEVER exposes or redirects to aistudio.google.com/apps/... so nobody can click Remix or clone!)
  useEffect(() => {
    if (!canAccess || isDailyLimitBlocked) return;
    let cancelled = false;
    setCheckingTarget(true);

    void fetchVideoDownloaderTarget()
      .then((res) => {
        if (cancelled) return;
        const primary = res?.targetUrl || '';
        const backup = res?.backupUrl || '';
        const safePrimary =
          primary && !isAiStudioEditorUrl(primary)
            ? buildProtectedLaunchUrl(primary, cfg.stripAssistantParams)
            : '';
        const safeBackup =
          backup && !isAiStudioEditorUrl(backup)
            ? buildProtectedLaunchUrl(backup, cfg.stripAssistantParams)
            : '';
        const chosenEmbed = safeBackup || safePrimary;
        setEmbedUrl(chosenEmbed);
        setViewMode(chosenEmbed ? 'embed' : 'builtin');
      })
      .catch(() => {
        if (cancelled) return;
        setEmbedUrl('');
        setViewMode('builtin');
      })
      .finally(() => {
        if (!cancelled) setCheckingTarget(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canAccess, isDailyLimitBlocked, cfg.stripAssistantParams]);

  // Privacy Veil: blur workspace when switching tabs or losing focus
  useEffect(() => {
    if (!isOpen || !cfg.blurOnInactive || !canAccess) return;

    const handleVisibility = () => {
      if (document.hidden) {
        setPrivacyVeilActive(true);
      }
    };
    const handleWindowBlur = () => {
      window.setTimeout(() => {
        if (document.activeElement !== iframeRef.current) {
          setPrivacyVeilActive(true);
        }
      }, 60);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isOpen, cfg.blurOnInactive, canAccess]);

  // Anti-Copy / Anti-Inspect keyboard guard (keeps input/textarea typing & pasting working)
  useEffect(() => {
    if (!isOpen || !cfg.blockContextMenu) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (ctrlOrMeta && (key === 'u' || key === 's')) ||
        (!isTextInput && ctrlOrMeta && key === 'c')
      ) {
        e.preventDefault();
        e.stopPropagation();
        setShieldNotice('Privacy Shield បានទប់ស្កាត់ការចម្លង និង Inspect ដើម្បីការពារឯកជនភាព។');
        window.setTimeout(() => setShieldNotice(null), 2600);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, cfg.blockContextMenu, onClose]);

  if (!isOpen) return null;

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim();
    if (clean.length < 4) {
      setPinError('សូមបញ្ចូលលេខកូដសម្ងាត់យ៉ាងតិច ៤ ខ្ទង់។');
      return;
    }
    setVerifyingPin(true);
    setPinError(null);
    try {
      const ok = await verifyDownloaderPin(clean, cfg.pinHash);
      if (ok) {
        setPinUnlocked(true);
        setPinInput('');
      } else {
        setPinError('លេខកូដសម្ងាត់មិនត្រឹមត្រូវទេ។ សូមព្យាយាមម្តងទៀត!');
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleProtectedContextMenu = (e: React.MouseEvent) => {
    if (!cfg.blockContextMenu) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return; // Allow native Paste menu inside the link box
    }
    e.preventDefault();
    setShieldNotice('Privacy Shield បានបិទម៉ឺនុយចុចស្តាំដើម្បីការពារប្រព័ន្ធ។');
    window.setTimeout(() => setShieldNotice(null), 2200);
  };

  const showEmbedIframe = viewMode === 'embed' && Boolean(embedUrl);

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-4'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={cfg.title}
      onContextMenu={handleProtectedContextMenu}
      onDragStart={(e) => cfg.blockContextMenu && e.preventDefault()}
    >
      <div
        className={`w-full bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden transition-all ${
          isFullscreen
            ? 'h-full rounded-none'
            : 'max-w-5xl h-[94vh] sm:h-[90vh] rounded-2xl'
        }`}
      >
        {/* Shielded Top Toolbar — Zero external URL, Zero Remix button */}
        <div className="shrink-0 px-3 sm:px-4 py-2.5 bg-slate-50 dark:bg-[#0E1621] border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Download className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  {cfg.title}
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  Live · Protected
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {cfg.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* 1-Tap Admin Lock/Unlock Toggle */}
            {isAdmin && (
              <button
                type="button"
                disabled={togglingLock}
                onClick={() => void handleAdminToggleLock()}
                title={
                  isUnlockedForUsers
                    ? 'កំពុងបើកឱ្យ User ប្រើ — ចុចដើម្បីចាក់សោរ'
                    : 'កំពុងចាក់សោរ — ចុចដើម្បីដោះសោរឱ្យ User ប្រើ'
                }
                className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors shrink-0 disabled:opacity-50 ${
                  isUnlockedForUsers
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                }`}
              >
                {isUnlockedForUsers ? (
                  <Unlock className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isUnlockedForUsers ? 'បើកឱ្យ User' : 'ចាក់សោរ'}
                </span>
              </button>
            )}

            {/* Switch between Built-in Live and Custom Published Embed if configured */}
            {canAccess && embedUrl && (
              <div className="hidden md:inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-white/5 p-0.5 mr-1">
                <button
                  type="button"
                  onClick={() => setViewMode('builtin')}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                    viewMode === 'builtin'
                      ? 'bg-white dark:bg-[#17212B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Built-in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFrameLoaded(false);
                    setViewMode('embed');
                  }}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                    viewMode === 'embed'
                      ? 'bg-white dark:bg-[#17212B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  App Embed
                </button>
              </div>
            )}

            {canAccess && showEmbedIframe && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setDeviceMode((prev) => (prev === 'desktop' ? 'mobile' : 'desktop'))
                  }
                  title={deviceMode === 'desktop' ? 'Switch to Mobile view' : 'Switch to Desktop view'}
                  className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
                >
                  {deviceMode === 'desktop' ? (
                    <Smartphone className="w-4 h-4" />
                  ) : (
                    <Monitor className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFrameLoaded(false);
                    setReloadNonce((n) => n + 1);
                  }}
                  title="Reload tool"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Video Downloader"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-rose-500/15 hover:text-rose-500 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Shield Alert Strip */}
        {shieldNotice && (
          <div className="shrink-0 px-4 py-1.5 bg-amber-500/15 border-b border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{shieldNotice}</span>
          </div>
        )}

        {/* Main Workspace */}
        <div className="relative flex-1 min-h-0 bg-[#F8FAFC] dark:bg-[#0B111A] flex items-center justify-center overflow-hidden">
          {isDisabledForUser || isHiddenForUser ? (
            <div className="max-w-sm w-full p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-200 dark:bg-white/10 text-slate-500 flex items-center justify-center mx-auto">
                <EyeOff className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                ឧបករណ៍នេះត្រូវបានលាក់ ឬបិទបណ្តោះអាសន្ន
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Admin Manager បានបិទ ឬលាក់ផ្នែក Video Downloader សម្រាប់ឯកជនភាព។
              </p>
            </div>
          ) : needsAdmin ? (
            <div className="max-w-sm w-full p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                តំបន់ឯកជន (Admin Only)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ឧបករណ៍នេះត្រូវបានការពារ និងអនុញ្ញាតឱ្យប្រើតែ Admin Manager ប៉ុណ្ណោះ។
              </p>
            </div>
          ) : needsVip ? (
            <div className="max-w-sm w-full p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto">
                <Crown className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  សម្រាប់តែសមាជិក VIP Pass
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {cfg.title} ត្រូវបានការពារឯកជនភាព។ សូមបើកកញ្ចប់ VIP ដើម្បីចូលប្រើផ្ទាល់លើវេបសាយ។
                </p>
              </div>
              {onOpenVip && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVip();
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-bold shadow-sm transition-colors"
                >
                  <Crown className="w-4 h-4" />
                  <span>បើកដំណើរការ VIP Pass</span>
                </button>
              )}
            </div>
          ) : needsPin ? (
            <form
              onSubmit={(e) => void handleVerifyPin(e)}
              className="max-w-xs w-full p-6 rounded-2xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-xl space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#0088CC]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  បញ្ចូលលេខកូដសម្ងាត់ (PIN Lock)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  សូមបញ្ចូលលេខកូដសុវត្ថិភាពដើម្បីបើក {cfg.title}
                </p>
              </div>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0E1621] text-center font-mono text-lg font-bold tracking-[0.35em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0088CC]"
              />
              {pinError && <p className="text-xs text-rose-500 font-medium">{pinError}</p>}
              <button
                type="submit"
                disabled={verifyingPin || pinInput.length < 4}
                className="w-full min-h-[44px] rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {verifyingPin ? 'កំពុងផ្ទៀងផ្ទាត់...' : 'ដោះសោបើកប្រើ (Unlock)'}
              </button>
            </form>
          ) : dailyStatus.checking ? (
            <div className="text-center space-y-2 p-6">
              <RefreshCw className="w-6 h-6 text-emerald-500 animate-spin mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                កំពុងពិនិត្យចំនួនអ្នកប្រើប្រាស់ប្រចាំថ្ងៃ...
              </p>
            </div>
          ) : isDailyLimitBlocked ? (
            <div className="max-w-sm w-full p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 flex items-center justify-center mx-auto">
                <Users className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  ពេញកំណត់អ្នកប្រើប្រចាំថ្ងៃហើយ
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  ថ្ងៃនេះមានអ្នកចូលប្រើពេញចំនួន{' '}
                  <strong className="font-mono text-amber-600 dark:text-amber-300">
                    {dailyStatus.usedCount}/{dailyStatus.limit}
                  </strong>{' '}
                  នាក់ហើយ។ ប្រព័ន្ធនឹងបើក និង Reset ដោយស្វ័យប្រវត្តិនៅម៉ោង <strong>00:00</strong> ថ្ងៃស្អែក។
                </p>
              </div>
              {cfg.vipBypassDailyLimit !== false && onOpenVip && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVip();
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-bold shadow-sm transition-colors"
                >
                  <Crown className="w-4 h-4" />
                  <span>បើក VIP ដើម្បីប្រើគ្មានដែនកំណត់</span>
                </button>
              )}
            </div>
          ) : showEmbedIframe ? (
            <div
              className={`relative w-full h-full flex items-center justify-center transition-all ${
                deviceMode === 'mobile' ? 'py-3 px-2' : ''
              }`}
            >
              {!frameLoaded && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#EEF2F6] dark:bg-[#0B111A]">
                  <RefreshCw className="w-6 h-6 text-emerald-500 animate-spin" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    កំពុងបើក {cfg.title} ផ្ទាល់លើវេបសាយ...
                  </p>
                </div>
              )}
              <iframe
                ref={iframeRef}
                key={`embed-${reloadNonce}-${embedUrl}`}
                src={embedUrl}
                title={cfg.title}
                referrerPolicy="no-referrer"
                onLoad={() => setFrameLoaded(true)}
                sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"
                allow="fullscreen; clipboard-write; clipboard-read"
                className={`bg-white dark:bg-[#0E1621] border-0 transition-opacity duration-300 ${
                  frameLoaded ? 'opacity-100' : 'opacity-0'
                } ${
                  deviceMode === 'mobile'
                    ? 'w-[390px] max-w-full h-full rounded-2xl border border-slate-300 dark:border-white/15 shadow-2xl'
                    : 'w-full h-full'
                }`}
              />
            </div>
          ) : (
            /* Default Live Native NTB Downloader — Zero External Redirect, Zero Remix, Zero Clone Risk */
            <div className="w-full h-full relative">
              {checkingTarget && (
                <div className="pointer-events-none absolute top-2 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[10px] font-medium">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Syncing...</span>
                </div>
              )}
              <BuiltInDownloaderView title={cfg.title} />
            </div>
          )}

          {/* Auto-Blur Privacy Veil Overlay */}
          {privacyVeilActive && canAccess && (
            <button
              type="button"
              onClick={() => setPrivacyVeilActive(false)}
              className="absolute inset-0 z-20 bg-slate-950/90 backdrop-blur-xl flex flex-col items-center justify-center gap-3 text-white p-6 text-center cursor-pointer"
            >
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                <EyeOff className="w-7 h-7" />
              </div>
              <div className="text-sm font-bold">Privacy Shield កំពុងបិទបាំងអេក្រង់</div>
              <div className="text-xs text-slate-300 max-w-xs">
                ចុចទីណាមួយលើអេក្រង់ដើម្បីបន្តប្រើ {cfg.title}។
              </div>
            </button>
          )}
        </div>

        {/* Clean Bottom Privacy Footer — Zero external URLs */}
        <div className="shrink-0 px-3 sm:px-4 py-2 bg-slate-50 dark:bg-[#0E1621] border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 select-none">
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">{cfg.privacyNotice}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {cfg.dailyUserLimitEnabled && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0088CC]/10 text-[#0077B3] dark:text-[#2AABEE] text-[10px] font-mono font-bold">
                <Users className="w-3 h-3" />
                {dailyStatus.usedCount}/{cfg.dailyMaxUsers || 100}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <Lock className="w-3 h-3" />
              {showEmbedIframe ? 'Protected Live Embed' : '100% Native In-Site'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
