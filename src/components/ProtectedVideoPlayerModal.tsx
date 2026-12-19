import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  buildProtectedEmbedInfo,
  verifyWatchPassToken,
  type ProtectionViolationEvent,
  type WatchPassToken,
} from '../lib/contentProtection';
import type { ContentProtectionConfig, WatchTarget } from '../types/models';

interface ProtectedVideoPlayerModalProps {
  open: boolean;
  target: WatchTarget | null;
  watchToken: WatchPassToken | null;
  protectionConfig: ContentProtectionConfig;
  walletCode: string;
  deviceId: string;
  violationCount: number;
  isLocked: boolean;
  showDirectWatchButtons?: boolean;
  onViolation: (ev: ProtectionViolationEvent) => void;
  onClose: () => void;
}

const WATERMARK_POSITIONS = [
  'top-3 left-3',
  'top-3 right-16',
  'bottom-14 left-3',
  'bottom-14 right-3',
];

const AUTOPLAY_PREF_KEY = 'mpd_player_autoplay_v1';

function readAutoPlayPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(AUTOPLAY_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export const ProtectedVideoPlayerModal: React.FC<ProtectedVideoPlayerModalProps> = ({
  open,
  target,
  watchToken,
  protectionConfig,
  walletCode,
  deviceId,
  violationCount,
  isLocked,
  showDirectWatchButtons = false,
  onViolation,
  onClose,
}) => {
  const [useBackup, setUseBackup] = useState(false);
  const [privacyCurtain, setPrivacyCurtain] = useState(false);
  const [wmIndex, setWmIndex] = useState(0);
  const [clockLabel, setClockLabel] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [autoPlayEnabled, setAutoPlayEnabled] = useState<boolean>(() => readAutoPlayPref());

  // Google Drive Direct HTML5 Auto-Play stream state + seamless fallback to Drive Embed
  const [drivePlayerMode, setDrivePlayerMode] = useState<'direct_stream' | 'drive_embed'>('direct_stream');
  const [driveStreamUrl, setDriveStreamUrl] = useState<string | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  // Native HTML5 <video> Auto-Play state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const attemptedAutoPlayKeyRef = useRef<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [mutedByAutoplay, setMutedByAutoplay] = useState(false);
  const [needsManualPlay, setNeedsManualPlay] = useState(false);
  const [videoBuffering, setVideoBuffering] = useState(false);

  const toggleAutoPlay = () => {
    setAutoPlayEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTOPLAY_PREF_KEY, String(next));
      } catch {
        // Ignore storage write failure
      }
      return next;
    });
  };

  // Reset per-video state when switching movies/episodes/servers
  useEffect(() => {
    setUseBackup(false);
    setPrivacyCurtain(false);
    setReloadNonce(0);
    setDrivePlayerMode('direct_stream');
    setDriveStreamUrl(null);
    setFallbackNotice(null);
    setIsPlaying(false);
    setMutedByAutoplay(false);
    setNeedsManualPlay(false);
    setVideoBuffering(false);
    attemptedAutoPlayKeyRef.current = '';
  }, [target?.movieId, target?.episodeId, open]);

  // Verify watch-pass token strictly when modal opens
  const tokenValid = useMemo(() => {
    if (!open || !target) return false;
    if (!protectionConfig.enabled || !protectionConfig.blockAdBypass) return true;
    return verifyWatchPassToken(watchToken, target.movieId, target.episodeId);
  }, [open, target, watchToken, protectionConfig.enabled, protectionConfig.blockAdBypass]);

  const activeRawUrl = target
    ? useBackup && target.backupUrl
      ? target.backupUrl
      : target.primaryUrl
    : '';

  const embedInfo = useMemo(
    () =>
      target
        ? buildProtectedEmbedInfo(activeRawUrl, target.provider, { autoPlay: autoPlayEnabled })
        : { mode: 'guarded_external' as const, src: '', isGoogleDrive: false },
    [target, activeRawUrl, autoPlayEnabled]
  );

  // Request short-lived HMAC-signed stream URL for Google Drive videos (solves broken Drive iframe Play + enables Auto-Play)
  useEffect(() => {
    if (
      !open ||
      !target ||
      !tokenValid ||
      isLocked ||
      !embedInfo.driveFileId ||
      drivePlayerMode !== 'direct_stream'
    ) {
      return;
    }

    const controller = new AbortController();
    setStreamLoading(true);
    setDriveStreamUrl(null);
    setFallbackNotice(null);
    setIsPlaying(false);
    setMutedByAutoplay(false);
    setNeedsManualPlay(false);
    attemptedAutoPlayKeyRef.current = '';

    void (async () => {
      try {
        const res = await fetch('/api/video-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ driveId: embedInfo.driveFileId }),
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          ok?: boolean;
          streamUrl?: string;
          reason?: string;
        };
        if (!controller.signal.aborted) {
          if (res.ok && data.ok && data.streamUrl) {
            setDriveStreamUrl(data.streamUrl);
          } else {
            setDrivePlayerMode('drive_embed');
            if (data.reason === 'private_file') {
              setFallbackNotice('ឯកសារ Drive ជាប់សិទ្ធិ Private (សូម Share ជា Public)');
            } else if (data.reason === 'quota_exceeded') {
              setFallbackNotice('Drive ពេញកម្រិតទាញយកប្រចាំថ្ងៃ · ប្តូរទៅ Drive Player');
            } else {
              setFallbackNotice('បានប្តូរទៅ Drive Player ដោយស្វ័យប្រវត្តិ');
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setDrivePlayerMode('drive_embed');
          setFallbackNotice('បានប្តូរទៅ Drive Player ដោយស្វ័យប្រវត្តិ');
        }
      } finally {
        if (!controller.signal.aborted) {
          setStreamLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [open, target, tokenValid, isLocked, embedInfo.driveFileId, drivePlayerMode, reloadNonce]);

  useEffect(() => {
    if (open && target && !tokenValid) {
      onViolation({
        eventType: 'ad_bypass',
        reason: 'ព្យាយាមបើកមើលវីដេអូដោយគ្មាន Watch-Pass Token ត្រឹមត្រូវ (Direct Playback Bypass)',
      });
    }
  }, [open, target, tokenValid, onViolation]);

  // Dynamic moving watermark position & timestamp (corners only — never covers center Play button)
  useEffect(() => {
    if (!open || !protectionConfig.enabled || !protectionConfig.dynamicWatermarkEnabled) return;
    const updateClock = () => {
      const d = new Date();
      setClockLabel(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    updateClock();
    const timer = window.setInterval(() => {
      setWmIndex((prev) => (prev + 1) % WATERMARK_POSITIONS.length);
      updateClock();
    }, 11000);
    return () => window.clearInterval(timer);
  }, [open, protectionConfig.enabled, protectionConfig.dynamicWatermarkEnabled]);

  // Screen-capture privacy curtain on tab switch / PrintScreen (never blocks mobile touch-to-play)
  useEffect(() => {
    if (!open || !protectionConfig.enabled || !protectionConfig.blockScreenCapture) return;

    const handleVisibility = () => {
      if (document.hidden) {
        setPrivacyCurtain(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        setPrivacyCurtain(true);
        onViolation({
          eventType: 'screen_capture',
          reason: 'ចាប់បានការចុច PrintScreen ក្នុងពេលកំពុងមើលវីដេអូ (Screen Capture Blocked)',
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('keyup', handleKeyUp, true);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keyup', handleKeyUp, true);
    };
  }, [open, protectionConfig.enabled, protectionConfig.blockScreenCapture, onViolation]);

  const activeNativeVideoSrc = useMemo(() => {
    if (embedInfo.mode === 'native_video') return embedInfo.src;
    if (embedInfo.mode === 'iframe_drive' && drivePlayerMode === 'direct_stream') {
      return driveStreamUrl || '';
    }
    return '';
  }, [embedInfo.mode, embedInfo.src, drivePlayerMode, driveStreamUrl]);

  const attemptAutoPlay = useCallback(
    async (videoEl: HTMLVideoElement | null, sourceKey: string) => {
      if (!videoEl || !autoPlayEnabled) return;
      if (attemptedAutoPlayKeyRef.current === sourceKey) return;
      attemptedAutoPlayKeyRef.current = sourceKey;

      try {
        videoEl.muted = false;
        await videoEl.play();
        setMutedByAutoplay(false);
        setNeedsManualPlay(false);
        setIsPlaying(true);
      } catch {
        // Browser autoplay policy blocked unmuted audio → start muted immediately so Auto-Play ALWAYS works
        try {
          videoEl.muted = true;
          await videoEl.play();
          setMutedByAutoplay(true);
          setNeedsManualPlay(false);
          setIsPlaying(true);
        } catch {
          // Strict low-power mode blocked all autoplay → show crisp one-tap Play button
          setNeedsManualPlay(true);
          setIsPlaying(false);
        }
      }
    },
    [autoPlayEnabled]
  );

  const handleManualPlayClick = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.muted = false;
      el.volume = 1;
      await el.play();
      setMutedByAutoplay(false);
      setNeedsManualPlay(false);
      setIsPlaying(true);
    } catch {
      try {
        el.muted = true;
        await el.play();
        setMutedByAutoplay(true);
        setNeedsManualPlay(false);
        setIsPlaying(true);
      } catch {
        // Fallback to Drive Embed if native video refuses playback
        if (embedInfo.isGoogleDrive) {
          setDrivePlayerMode('drive_embed');
          setFallbackNotice('បានប្តូរទៅ Drive Player ដោយស្វ័យប្រវត្តិ');
        }
      }
    }
  };

  const handleUnmuteClick = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1;
    setMutedByAutoplay(false);
    if (el.paused) {
      void el.play().catch(() => {});
    }
  };

  if (!open || !target) return null;

  // Programmatic guarded launch for external-only hosts OR when a device restricts embedded playback
  // Never renders raw <a href> in DOM for downloader extensions to scrape.
  const handleGuardedExternalLaunch = () => {
    if (!tokenValid || isLocked) return;
    const launchUrl = activeRawUrl || embedInfo.src;
    if (!launchUrl) return;
    const tempLink = document.createElement('a');
    tempLink.href = launchUrl;
    tempLink.target = '_blank';
    tempLink.rel = 'noopener noreferrer nofollow';
    document.body.appendChild(tempLink);
    tempLink.click();
    document.body.removeChild(tempLink);
  };

  const isNativeStreamActive = Boolean(activeNativeVideoSrc);
  const isWaitingForDriveStream =
    embedInfo.mode === 'iframe_drive' && drivePlayerMode === 'direct_stream' && streamLoading;
  const nativeSourceKey = `${activeNativeVideoSrc}:${reloadNonce}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-2 sm:p-4 select-none"
      data-protected-media="true"
      onContextMenu={(e) => {
        if (protectionConfig.enabled && protectionConfig.blockDownloadTools) {
          e.preventDefault();
          onViolation({
            eventType: 'piracy_download_tool',
            reason: 'ព្យាយាមចុច Right-Click លើផ្ទាំងវីដេអូ (Protected Player Guard)',
          });
        }
      }}
    >
      <div className="w-full max-w-4xl rounded-2xl bg-[#0F1722] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Player Top Header */}
        <div className="px-3.5 sm:px-4 py-3 border-b border-white/10 bg-[#141F2E] flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                <ShieldCheck className="w-3 h-3" />
                Protected Stream
              </span>
              {protectionConfig.blockScreenCapture && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                  Anti-Capture ON
                </span>
              )}
              {fallbackNotice && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                  {fallbackNotice}
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white truncate mt-1">
              {target.movieTitle}
              {target.episodeTitle ? ` — ${target.episodeTitle}` : ''}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Auto-Play Toggle */}
            <button
              type="button"
              onClick={toggleAutoPlay}
              title="បើក ឬ បិទការលេងវីដេអូដោយស្វ័យប្រវត្តិ (Auto-Play)"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                autoPlayEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/30'
                  : 'bg-white/10 border-white/10 text-slate-300 hover:bg-white/15'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Auto-Play:</span>
              <span>{autoPlayEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {/* Google Drive Mode Switcher (Direct HD Stream vs Drive Embed) */}
            {embedInfo.isGoogleDrive && embedInfo.driveFileId && (
              <button
                type="button"
                onClick={() => {
                  setFallbackNotice(null);
                  setDrivePlayerMode((prev) =>
                    prev === 'direct_stream' ? 'drive_embed' : 'direct_stream'
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-[11px] font-semibold transition-colors"
                title="ប្តូរប្រព័ន្ធចាក់វីដេអូ (HD Stream ឬ Drive Embed)"
              >
                <Play className="w-3 h-3 text-emerald-400" />
                <span className="hidden sm:inline">
                  {drivePlayerMode === 'direct_stream' ? 'Drive Embed' : 'HD Auto-Play'}
                </span>
              </button>
            )}

            {target.backupUrl && (
              <button
                type="button"
                onClick={() => {
                  setUseBackup((v) => !v);
                  setDrivePlayerMode('direct_stream');
                  setFallbackNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
              >
                <Server className="w-3.5 h-3.5 text-[#2AABEE]" />
                <span>{useBackup ? 'Server 1' : 'Server 2'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Close player"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Video Viewport */}
        <div className="relative w-full aspect-video bg-black overflow-hidden">
          {!tokenValid || isLocked ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0B1018] space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <div className="text-base font-bold text-white">
                {isLocked
                  ? 'ប្រព័ន្ធបានចាក់សោការមើលវីដេអូបណ្តោះអាសន្ន!'
                  : 'រកឃើញការ Bypass ដោយគ្មានសិទ្ធិអនុញ្ញាត!'}
              </div>
              <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                {protectionConfig.warningMessage}
              </p>
              <div className="text-[11px] font-mono text-rose-300">
                Violations: {violationCount}/{protectionConfig.autoLockAfterViolations} · Reported to Admin Manager
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
              >
                ត្រឡប់ក្រោយ (Close)
              </button>
            </div>
          ) : isWaitingForDriveStream ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B1018] text-white space-y-2.5">
              <Loader2 className="w-8 h-8 animate-spin text-[#2AABEE]" />
              <div className="text-xs font-semibold text-slate-200">
                កំពុងតភ្ជាប់វីដេអូ HD Auto-Play...
              </div>
            </div>
          ) : isNativeStreamActive ? (
            <div className="relative w-full h-full bg-black">
              <video
                ref={videoRef}
                key={nativeSourceKey}
                src={activeNativeVideoSrc}
                autoPlay={autoPlayEnabled}
                controls
                controlsList="nodownload noplaybackrate"
                disablePictureInPicture
                playsInline
                preload="auto"
                onContextMenu={(e) => e.preventDefault()}
                onLoadStart={() => setVideoBuffering(true)}
                onWaiting={() => setVideoBuffering(true)}
                onPlaying={() => {
                  setVideoBuffering(false);
                  setIsPlaying(true);
                  setNeedsManualPlay(false);
                }}
                onPause={() => setIsPlaying(false)}
                onLoadedMetadata={(e) => {
                  void attemptAutoPlay(e.currentTarget, nativeSourceKey);
                }}
                onCanPlay={(e) => {
                  setVideoBuffering(false);
                  void attemptAutoPlay(e.currentTarget, nativeSourceKey);
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  // Only fall back for unsupported video codec after playback actually advances with no video frames
                  if (
                    embedInfo.isGoogleDrive &&
                    drivePlayerMode === 'direct_stream' &&
                    vid.currentTime > 1.8 &&
                    vid.videoWidth === 0
                  ) {
                    setDrivePlayerMode('drive_embed');
                    setFallbackNotice('ទម្រង់វីដេអូមិនស្គាល់ Codec · ប្តូរទៅ Drive Player');
                  }
                }}
                onError={() => {
                  setVideoBuffering(false);
                  if (embedInfo.isGoogleDrive && drivePlayerMode === 'direct_stream') {
                    setDrivePlayerMode('drive_embed');
                    setFallbackNotice('បានប្តូរទៅ Drive Player ដោយស្វ័យប្រវត្តិ');
                  } else {
                    setNeedsManualPlay(true);
                  }
                }}
                className="w-full h-full bg-black"
              />

              {/* Subtle Buffering Indicator */}
              {videoBuffering && !needsManualPlay && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/75 border border-white/15 text-xs font-semibold text-white">
                    <Loader2 className="w-4 h-4 animate-spin text-[#2AABEE]" />
                    <span>កំពុងផ្ទុកវីដេអូ...</span>
                  </div>
                </div>
              )}

              {/* One-Tap Unmute Pill when browser autoplay policy required muted start */}
              {mutedByAutoplay && isPlaying && (
                <button
                  type="button"
                  onClick={handleUnmuteClick}
                  className="absolute top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold shadow-lg border border-white/20 animate-pulse"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>កំពុងលេងស្វ័យប្រវត្តិ (បិទសំឡេង) — ចុចបើកសំឡេង</span>
                  <Volume2 className="w-4 h-4" />
                </button>
              )}

              {/* Manual Play Overlay if device strict policy blocked autoplay or Auto-Play is OFF */}
              {(!isPlaying && !videoBuffering && (needsManualPlay || !autoPlayEnabled)) && (
                <button
                  type="button"
                  onClick={() => void handleManualPlayClick()}
                  className="absolute inset-0 z-10 flex items-center justify-center bg-black/35 hover:bg-black/25 transition-colors group"
                  aria-label="Play video"
                >
                  <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#0088CC]/90 group-hover:bg-[#0088CC] text-white flex items-center justify-center shadow-2xl border-2 border-white/30 transition-transform group-hover:scale-105">
                    <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-current ml-1" />
                  </span>
                </button>
              )}
            </div>
          ) : embedInfo.mode === 'iframe_drive' || embedInfo.mode === 'iframe_embed' ? (
            <>
              <iframe
                key={`${embedInfo.src}:${reloadNonce}`}
                src={embedInfo.src}
                title={target.movieTitle}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0 bg-black"
              />
              {/* Compact Google Drive Pop-Out Blocker Shield (covers ONLY the top-right external pop-out button) */}
              {embedInfo.isGoogleDrive && protectionConfig.blockDownloadTools && (
                <div
                  title="Download & Pop-out Protected"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onViolation({
                      eventType: 'piracy_download_tool',
                      reason: 'ព្យាយាមចុចប៊ូតុង Pop-out / Download លើ Google Drive Player',
                    });
                  }}
                  className="absolute top-0 right-0 w-14 h-12 sm:w-16 sm:h-14 z-20 bg-[#0F1722]/95 flex items-center justify-center cursor-not-allowed rounded-bl-xl border-b border-l border-white/10"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
              )}
              {embedInfo.isGoogleDrive && showDirectWatchButtons && (
                <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-black/80 border border-white/15 text-[11px] text-slate-200 backdrop-blur-sm">
                  <span>បើចុច Play លើទូរស័ព្ទមិនដើរ (Browser បិទ Cookie)៖</span>
                  <button
                    type="button"
                    onClick={handleGuardedExternalLaunch}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0088CC] hover:bg-[#0077B3] text-white font-bold"
                  >
                    <ExternalLink className="w-3 h-3" />
                    បើកមើលវីដេអូផ្ទាល់
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#132030] to-[#0B1018] space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#2AABEE]/20 border border-[#2AABEE]/40 text-[#2AABEE] flex items-center justify-center">
                <Play className="w-7 h-7 fill-current" />
              </div>
              <div className="space-y-1 max-w-md">
                <div className="text-sm sm:text-base font-bold text-white">
                  តំណវីដេអូត្រូវបានផ្ទៀងផ្ទាត់សុវត្ថិភាពរួចរាល់ (Verified Watch Pass)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Cloud Server នេះ ({target.provider === 'terabox' ? 'TeraBox' : 'External Stream'}) មិនអនុញ្ញាតឱ្យបង្ហាញក្នុង Frame ទេ។ សូមចុចប៊ូតុងខាងក្រោមដើម្បីបើកមើលដោយសុវត្ថិភាព (តំណមិនត្រូវបានបង្ហាញជា Raw Link ក្នុងទំព័រឡើយ)។
                </p>
              </div>
              <button
                type="button"
                onClick={handleGuardedExternalLaunch}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-bold shadow-lg transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                បើកមើលវីដេអូឥឡូវនេះ (Secure Watch)
              </button>
            </div>
          )}

          {/* Moving Anti-Leak Dynamic Watermark (strictly in corners — never covers Play button) */}
          {tokenValid &&
            !isLocked &&
            protectionConfig.enabled &&
            protectionConfig.dynamicWatermarkEnabled && (
              <div
                className={`pointer-events-none absolute z-10 transition-all duration-700 px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-[10px] font-mono text-white/55 tracking-wide ${WATERMARK_POSITIONS[wmIndex]}`}
              >
                {walletCode || deviceId.slice(0, 10)} · {clockLabel} · Protected
              </div>
            )}

          {/* Instant Privacy Blackout Curtain (triggers on PrintScreen / Tab Switch) */}
          {privacyCurtain && tokenValid && !isLocked && (
            <div className="absolute inset-0 z-30 bg-[#070B11] flex flex-col items-center justify-center p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="text-sm sm:text-base font-bold text-white">
                ផ្ទាំងការពារអេក្រង់ត្រូវបានបើក (Screen Capture Privacy Shield)
              </div>
              <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                ដើម្បីការពារការថតអេក្រង់ និងការលួចចម្លងវីដេអូ ប្រព័ន្ធបានបិទអេក្រង់បណ្តោះអាសន្ន។ សូមចុចប៊ូតុងខាងក្រោមដើម្បីបន្តមើល។
              </p>
              <button
                type="button"
                onClick={() => setPrivacyCurtain(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold"
              >
                <Eye className="w-4 h-4" />
                បន្តមើលវីដេអូ (Resume Watching)
              </button>
            </div>
          )}
        </div>

        {/* Footer Playback Helper & Security Notice */}
        <div className="px-3.5 sm:px-4 py-2.5 bg-[#0B111A] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">
              ហាមប្រើកម្មវិធីទាញយកវីដេអូ ឬថតអេក្រង់ — ប្រព័ន្ធជូនដំណឹង Admin ស្វ័យប្រវត្តិ។
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {tokenValid && !isLocked && embedInfo.mode !== 'guarded_external' && (
              <>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-semibold transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>ផ្ទុកឡើងវិញ</span>
                </button>
                {showDirectWatchButtons && (
                  <button
                    type="button"
                    onClick={handleGuardedExternalLaunch}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0088CC]/25 hover:bg-[#0088CC]/40 border border-[#2AABEE]/35 text-[#2AABEE] text-[11px] font-bold transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>បើកមើលផ្ទាល់</span>
                  </button>
                )}
              </>
            )}
            <span className="font-mono text-[10px] text-slate-500 hidden sm:inline">
              ID: {walletCode || deviceId.slice(0, 10)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
