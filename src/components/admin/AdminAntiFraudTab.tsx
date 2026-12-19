import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bot,
  CameraOff,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  Lock,
  Monitor,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Unlock,
  Video,
  Wifi,
} from 'lucide-react';
import {
  applyFraudActionAdmin,
  deleteFraudAlertAdmin,
  formatRelativeDate,
  saveChannelSettings,
  updateWalletFraudRestrictionAdmin,
} from '../../lib/firestoreService';
import {
  DEFAULT_ANTI_FRAUD_CONFIG,
  DEFAULT_CONTENT_PROTECTION,
  RECOMMENDED_ANTI_FRAUD_PRESETS,
  RECOMMENDED_PROTECTION_PRESETS,
  RECOMMENDED_WARNING_TEMPLATES,
} from '../../lib/seedData';
import type {
  AntiFraudConfig,
  ChannelSettings,
  ContentProtectionConfig,
  FraudAlertItem,
  FraudAlertStatus,
  SecurityAlertEventType,
  UserWallet,
} from '../../types/models';

interface AdminAntiFraudTabProps {
  settings: ChannelSettings;
  fraudAlerts: FraudAlertItem[];
  wallets: UserWallet[];
}

export const AdminAntiFraudTab: React.FC<AdminAntiFraudTabProps> = ({
  settings,
  fraudAlerts,
  wallets,
}) => {
  const [subView, setSubView] = useState<'alerts' | 'settings' | 'wallets'>('alerts');
  const [statusFilter, setStatusFilter] = useState<'all' | FraudAlertStatus>('open');
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | SecurityAlertEventType>('all');
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);

  // Per-alert moderation form state
  const [actionTarget, setActionTarget] = useState<'referrer' | 'suspect'>('referrer');
  const [warningDraft, setWarningDraft] = useState('');
  const [deductCoinsDraft, setDeductCoinsDraft] = useState(0);
  const [adminNoteDraft, setAdminNoteDraft] = useState('');
  const [processingAlertId, setProcessingAlertId] = useState<string | null>(null);

  // Anti-fraud rules configuration state
  const [config, setConfig] = useState<AntiFraudConfig>({
    ...DEFAULT_ANTI_FRAUD_CONFIG,
    ...(settings.antiFraudConfig || {}),
  });
  const [protectionConfig, setProtectionConfig] = useState<ContentProtectionConfig>({
    ...DEFAULT_CONTENT_PROTECTION,
    ...(settings.contentProtection || {}),
  });
  const [showDirectWatchButtons, setShowDirectWatchButtons] = useState<boolean>(
    Boolean(settings.showDirectWatchButtons)
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [savedConfigNotice, setSavedConfigNotice] = useState(false);
  const [savingProtection, setSavingProtection] = useState(false);
  const [savedProtectionNotice, setSavedProtectionNotice] = useState(false);

  // Direct wallet moderation state
  const [walletSearch, setWalletSearch] = useState('');
  const [editingWalletCode, setEditingWalletCode] = useState<string | null>(null);
  const [walletWarnDraft, setWalletWarnDraft] = useState('');
  const [walletBlockRefDraft, setWalletBlockRefDraft] = useState(false);
  const [walletFreezeDraft, setWalletFreezeDraft] = useState(false);
  const [savingWallet, setSavingWallet] = useState(false);

  useEffect(() => {
    setConfig({
      ...DEFAULT_ANTI_FRAUD_CONFIG,
      ...(settings.antiFraudConfig || {}),
    });
  }, [settings.antiFraudConfig]);

  useEffect(() => {
    setProtectionConfig({
      ...DEFAULT_CONTENT_PROTECTION,
      ...(settings.contentProtection || {}),
    });
    setShowDirectWatchButtons(Boolean(settings.showDirectWatchButtons));
  }, [settings.contentProtection, settings.showDirectWatchButtons]);

  const stats = useMemo(() => {
    const openCount = fraudAlerts.filter((a) => a.status === 'open').length;
    const vpnVpsCount = fraudAlerts.filter((a) => a.isVpn || a.isVps).length;
    const piracyCaptureCount = fraudAlerts.filter(
      (a) =>
        a.eventType === 'piracy_download_tool' ||
        a.eventType === 'screen_capture' ||
        a.eventType === 'ad_bypass'
    ).length;
    const restrictedWallets = wallets.filter(
      (w) => w.isReferralBlocked || w.isWalletFrozen || (w.warningCount || 0) > 0
    ).length;
    return { openCount, vpnVpsCount, piracyCaptureCount, restrictedWallets };
  }, [fraudAlerts, wallets]);

  const filteredAlerts = useMemo(() => {
    return fraudAlerts.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (eventTypeFilter !== 'all' && a.eventType !== eventTypeFilter) return false;
      return true;
    });
  }, [fraudAlerts, statusFilter, eventTypeFilter]);

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    const sorted = [...wallets].sort((a, b) => {
      const aScore = (a.isWalletFrozen ? 10 : 0) + (a.isReferralBlocked ? 5 : 0) + (a.warningCount || 0);
      const bScore = (b.isWalletFrozen ? 10 : 0) + (b.isReferralBlocked ? 5 : 0) + (b.warningCount || 0);
      return bScore - aScore;
    });
    if (!q) return sorted.slice(0, 60);
    return sorted
      .filter(
        (w) =>
          w.walletCode.toLowerCase().includes(q) ||
          (w.lastIpAddress || '').toLowerCase().includes(q) ||
          (w.lastDeviceType || '').toLowerCase().includes(q) ||
          (w.lastBrowser || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [wallets, walletSearch]);

  const handleOpenAlertPanel = (alert: FraudAlertItem) => {
    if (expandedAlertId === alert.id) {
      setExpandedAlertId(null);
      return;
    }
    setExpandedAlertId(alert.id);
    setActionTarget(alert.referrerWalletCode ? 'referrer' : 'suspect');
    setWarningDraft(alert.warningMessage || config.defaultWarningMessage);
    setDeductCoinsDraft(0);
    setAdminNoteDraft(alert.adminNote || '');
  };

  const handleExecuteAlertAction = async (
    alert: FraudAlertItem,
    action: 'warn' | 'block_referral' | 'freeze_wallet' | 'unblock_all' | 'dismiss'
  ) => {
    setProcessingAlertId(alert.id);
    try {
      const targetWalletCode =
        actionTarget === 'referrer' && alert.referrerWalletCode
          ? alert.referrerWalletCode
          : alert.suspectWalletCode;
      await applyFraudActionAdmin({
        alert,
        targetWalletCode,
        action,
        warningMessage: warningDraft.trim() || config.defaultWarningMessage,
        deductCoins: action === 'warn' || action === 'dismiss' || action === 'unblock_all' ? 0 : deductCoinsDraft,
        adminNote: adminNoteDraft,
      });
      setExpandedAlertId(null);
    } finally {
      setProcessingAlertId(null);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setSavedConfigNotice(false);
    try {
      await saveChannelSettings({
        ...settings,
        antiFraudConfig: config,
        contentProtection: protectionConfig,
      });
      setSavedConfigNotice(true);
      window.setTimeout(() => setSavedConfigNotice(false), 3000);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveProtection = async () => {
    setSavingProtection(true);
    setSavedProtectionNotice(false);
    try {
      await saveChannelSettings({
        ...settings,
        antiFraudConfig: config,
        contentProtection: protectionConfig,
        showDirectWatchButtons,
      });
      setSavedProtectionNotice(true);
      window.setTimeout(() => setSavedProtectionNotice(false), 3000);
    } finally {
      setSavingProtection(false);
    }
  };

  const handleToggleDirectWatchNow = async () => {
    const nextShow = !showDirectWatchButtons;
    setShowDirectWatchButtons(nextShow);
    setSavingProtection(true);
    try {
      await saveChannelSettings({
        ...settings,
        antiFraudConfig: config,
        contentProtection: protectionConfig,
        showDirectWatchButtons: nextShow,
      });
      setSavedProtectionNotice(true);
      window.setTimeout(() => setSavedProtectionNotice(false), 3000);
    } finally {
      setSavingProtection(false);
    }
  };

  const renderEventTypeBadge = (eventType: SecurityAlertEventType) => {
    if (eventType === 'piracy_download_tool') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-700 dark:text-orange-300 text-[11px] font-bold">
          <Download className="w-3 h-3" />
          Download Tool / Piracy
        </span>
      );
    }
    if (eventType === 'screen_capture') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[11px] font-bold">
          <CameraOff className="w-3 h-3" />
          Screen Capture / Record
        </span>
      );
    }
    if (eventType === 'ad_bypass') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
          <Lock className="w-3 h-3" />
          Ad / Timer Bypass
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
        Referral / Device Fraud
      </span>
    );
  };

  const handleOpenWalletEditor = (w: UserWallet) => {
    setEditingWalletCode(w.walletCode);
    setWalletWarnDraft(w.warningMessage || '');
    setWalletBlockRefDraft(Boolean(w.isReferralBlocked));
    setWalletFreezeDraft(Boolean(w.isWalletFrozen));
  };

  const handleSaveWalletRestriction = async (walletCode: string, resetWarnings = false) => {
    setSavingWallet(true);
    try {
      await updateWalletFraudRestrictionAdmin({
        walletCode,
        warningMessage: walletWarnDraft,
        isReferralBlocked: walletBlockRefDraft,
        isWalletFrozen: walletFreezeDraft,
        resetWarnings,
      });
      setEditingWalletCode(null);
    } finally {
      setSavingWallet(false);
    }
  };

  const renderDeviceIcon = (deviceType: string) => {
    const lower = deviceType.toLowerCase();
    if (lower.includes('mobile') || lower.includes('phone')) return <Smartphone className="w-4 h-4" />;
    if (lower.includes('tablet')) return <Tablet className="w-4 h-4" />;
    return <Laptop className="w-4 h-4" />;
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-500/10 via-white to-amber-500/5 dark:from-rose-500/15 dark:via-[#17212B] dark:to-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/20">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Anti-Fraud Shield · ប្រព័ន្ធការពារការក្លែងបន្លំកាក់មាស
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  config.enabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                }`}
              >
                {config.enabled ? 'ACTIVE · កំពុងការពារ' : 'PAUSED'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              ចាប់ឧបករណ៍ ទូរស័ព្ទ / Computer / Laptop / Browser Fingerprint / IP Address / VPN / VPS / Bot ដោយស្វ័យប្រវត្តិ។ បើរកឃើញការក្លែងបន្លំ ប្រព័ន្ធ <strong className="text-rose-600 dark:text-rose-300">មិនផ្តល់កាក់មាសដាច់ខាត</strong> និងផ្ញើដំណឹងមក Admin Manager ភ្លាមៗ។
            </p>
          </div>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Open Alerts (ថ្មីមិនទាន់ពិនិត្យ)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
              {stats.openCount}
            </span>
            <span className="text-[11px] text-slate-400">/ {fraudAlerts.length} សរុប</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Piracy / Screen / Bypass</div>
          <div className="mt-1 text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
            {stats.piracyCaptureCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">VPN / Proxy / VPS Blocked</div>
          <div className="mt-1 text-2xl font-bold font-mono text-purple-600 dark:text-purple-400">
            {stats.vpnVpsCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Warned / Restricted Wallets</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#0088CC] dark:text-[#2AABEE]">
            {stats.restrictedWallets}
          </div>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10">
        {(
          [
            { id: 'alerts', label: `Fraud Alerts (${stats.openCount} ថ្មី)` },
            { id: 'settings', label: 'Rules & Recommended Presets' },
            { id: 'wallets', label: `Wallets & Devices (${wallets.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubView(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              subView === tab.id
                ? 'bg-rose-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ==================== VIEW 1: LIVE FRAUD ALERTS QUEUE ==================== */}
      {subView === 'alerts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'open', label: 'Open (ថ្មី)' },
                  { id: 'warned', label: 'Warned (បានព្រមាន)' },
                  { id: 'restricted', label: 'Restricted (បានបិទសិទ្ធិ)' },
                  { id: 'dismissed', label: 'Dismissed' },
                  { id: 'all', label: 'ទាំងអស់ (All)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    statusFilter === f.id
                      ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'គ្រប់ប្រភេទ' },
                  { id: 'piracy_download_tool', label: 'Download Tools' },
                  { id: 'screen_capture', label: 'Screen Capture' },
                  { id: 'ad_bypass', label: 'Ad Bypass' },
                  { id: 'referral_fraud', label: 'Invite Fraud' },
                ] as const
              ).map((et) => (
                <button
                  key={et.id}
                  type="button"
                  onClick={() => setEventTypeFilter(et.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    eventTypeFilter === et.id
                      ? 'border-[#0088CC] bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE]'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {et.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-10 text-center space-y-2">
              <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                មិនមានការជូនដំណឹងក្លែងបន្លំក្នុងផ្នែកនេះទេ
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ប្រព័ន្ធកំពុងតាមដាន Device, Browser, IP, VPN និង VPS ដោយស្វ័យប្រវត្តិ 24/7។
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAlerts.map((alert) => {
                const isExpanded = expandedAlertId === alert.id;
                const isBusy = processingAlertId === alert.id;
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border bg-white dark:bg-[#17212B] overflow-hidden transition-colors ${
                      alert.status === 'open'
                        ? 'border-rose-500/40'
                        : alert.status === 'restricted'
                          ? 'border-amber-500/35'
                          : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="p-4 space-y-3">
                      {/* Top Row */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                                alert.status === 'open'
                                  ? 'bg-rose-500 text-white'
                                  : alert.status === 'warned'
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                    : alert.status === 'restricted'
                                      ? 'bg-purple-500/20 text-purple-700 dark:text-purple-300'
                                      : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                              }`}
                            >
                              {alert.status}
                            </span>
                            {renderEventTypeBadge(alert.eventType)}
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-300 font-mono text-[11px] font-bold">
                              Risk {alert.riskScore}/100
                            </span>
                            {alert.eventType === 'referral_fraud' && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                0 កាក់មាស (Blocked ✓)
                              </span>
                            )}
                            <span className="text-[11px] text-slate-400">
                              {formatRelativeDate(alert.createdAt)}
                            </span>
                          </div>

                          <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                            <span>
                              អ្នកណែនាំ (Inviter):{' '}
                              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono text-[#0088CC] dark:text-[#2AABEE]">
                                {alert.referrerWalletCode || 'N/A'}
                              </code>
                            </span>
                            <span className="text-slate-400">→</span>
                            <span>
                              កាបូបសង្ស័យ:{' '}
                              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono text-rose-600 dark:text-rose-300">
                                {alert.suspectWalletCode || alert.suspectDeviceId}
                              </code>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenAlertPanel(alert)}
                            className="px-3 py-1.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-semibold transition-colors"
                          >
                            {isExpanded ? 'បិទផ្ទាំងគ្រប់គ្រង' : 'ចាត់វិធានការ / ព្រមាន'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteFraudAlertAdmin(alert.id)}
                            title="Delete Alert"
                            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-rose-500 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Forensic Hardware / Browser / IP / VPN / VPS Badges */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                        <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10">
                          <span className="text-[#0088CC] dark:text-[#2AABEE] shrink-0">
                            {renderDeviceIcon(alert.deviceType)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {alert.deviceType}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 truncate">{alert.osName}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10">
                          <Monitor className="w-4 h-4 text-sky-500 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {alert.browserName}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              FP: {alert.fingerprintHash.slice(0, 14)}…
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10">
                          <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                              {alert.ipAddress}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 truncate">
                              {alert.country || 'Unknown'} · {alert.isp || 'Unknown ISP'}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10">
                          {alert.isSameDeviceOrFp && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 font-bold">
                              Same Device/FP
                            </span>
                          )}
                          {alert.isSameIp && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                              Same IP
                            </span>
                          )}
                          {alert.isVpn && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 font-bold">
                              VPN/Proxy
                            </span>
                          )}
                          {alert.isVps && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold">
                              VPS/Cloud
                            </span>
                          )}
                          {alert.isHeadless && (
                            <span className="px-1.5 py-0.5 rounded bg-red-600/20 text-red-600 dark:text-red-300 font-bold">
                              Bot/Headless
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Detected Reasons */}
                      <div className="rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-500/20 p-3 space-y-1">
                        <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          មូលហេតុដែលប្រព័ន្ធរកឃើញ៖
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-700 dark:text-slate-200">
                          {alert.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Expandable Admin Action & Custom/Recommended Warning Panel */}
                    {isExpanded && (
                      <div className="border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            ជ្រើសរើសកាបូបដែលត្រូវអនុវត្តវិធានការ និងសារព្រមាន (សេរី ឬ តាមការ Recommend)
                          </div>
                          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#17212B] border border-slate-200 dark:border-white/10 text-[11px]">
                            {alert.referrerWalletCode && (
                              <button
                                type="button"
                                onClick={() => setActionTarget('referrer')}
                                className={`px-2.5 py-1 rounded-md font-semibold ${
                                  actionTarget === 'referrer'
                                    ? 'bg-[#0088CC] text-white'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                Inviter ({alert.referrerWalletCode})
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActionTarget('suspect')}
                              className={`px-2.5 py-1 rounded-md font-semibold ${
                                actionTarget === 'suspect'
                                  ? 'bg-rose-600 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Suspect ({alert.suspectWalletCode})
                            </button>
                          </div>
                        </div>

                        {/* Recommended Warning Templates */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            ជ្រើសសារព្រមានតាមការ Recommend (1-Click):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {RECOMMENDED_WARNING_TEMPLATES.map((tpl) => (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => setWarningDraft(tpl.message)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] hover:border-[#0088CC] text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                              >
                                {tpl.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Free Custom Warning Textarea */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                          <label className="lg:col-span-2 space-y-1 text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              សារព្រមានបង្ហាញលើកាបូប User (កែសម្រួលដោយសេរី)
                            </span>
                            <textarea
                              rows={3}
                              value={warningDraft}
                              onChange={(e) => setWarningDraft(e.target.value)}
                              placeholder="សរសេរសារព្រមានទៅកាន់ User..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs"
                            />
                          </label>

                          <div className="space-y-2.5">
                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                ដកកាក់មាសពិន័យ (ជម្រើសបន្ថែម)
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={1000000}
                                value={deductCoinsDraft}
                                onChange={(e) =>
                                  setDeductCoinsDraft(Math.max(0, Number(e.target.value) || 0))
                                }
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-xs font-bold"
                              />
                            </label>
                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                កំណត់ចំណាំ Admin (Internal)
                              </span>
                              <input
                                type="text"
                                value={adminNoteDraft}
                                onChange={(e) => setAdminNoteDraft(e.target.value)}
                                placeholder="e.g. Repeat VPN self-invite"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleExecuteAlertAction(alert, 'warn')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            ផ្ញើសារព្រមាន (Warn User)
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleExecuteAlertAction(alert, 'block_referral')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            បិទសិទ្ធិ Invite (Block Referral)
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleExecuteAlertAction(alert, 'freeze_wallet')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            បង្កកកាបូប (Freeze Wallet{deductCoinsDraft > 0 ? ` · -${deductCoinsDraft}` : ''})
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleExecuteAlertAction(alert, 'unblock_all')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            ដោះលែង (Unblock)
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleExecuteAlertAction(alert, 'dismiss')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300 text-xs font-medium transition-colors"
                          >
                            រំលង (Dismiss)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== VIEW 2: RULES & RECOMMENDED PRESETS ==================== */}
      {subView === 'settings' && (
        <div className="space-y-4">
          {/* 1-Click Recommended Presets */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Sparkles className="w-4 h-4 text-amber-500" />
              ជ្រើសរើសតាមការ Recommend ឬ កំណត់ដោយសេរី (1-Click Presets)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {RECOMMENDED_ANTI_FRAUD_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setConfig({ ...preset.config })}
                  className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-[#0088CC] transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {preset.label}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] text-[10px] font-bold shrink-0">
                      {preset.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Individual Detection Toggles */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Shield className="w-4 h-4 text-rose-500" />
                កំណត់ច្បាប់ចាប់ការក្លែងបន្លំដោយសេរី (Custom Anti-Fraud Rules)
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                  className="accent-rose-600"
                />
                <span>បើកប្រព័ន្ធ Anti-Fraud</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockSameFingerprint}
                  onChange={(e) => setConfig({ ...config, blockSameFingerprint: e.target.checked })}
                  className="mt-0.5 accent-[#0088CC]"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-[#0088CC]" />
                    ចាប់ឧបករណ៍ដដែល (Mobile / PC / Laptop / Browser Fingerprint)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ការពារការលុប Cache, បើក Incognito ឬប្តូរ Browser លើទូរស័ព្ទ/កុំព្យូទ័រតែមួយដើម្បី Invite ខ្លួនឯង។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockSameIp}
                  onChange={(e) => setConfig({ ...config, blockSameIp: e.target.checked })}
                  className="mt-0.5 accent-[#0088CC]"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-amber-500" />
                    ចាប់ IP Address ដដែល (Same IP Block)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ទប់ស្កាត់ការបើកកាបូបច្រើនពី IP Address តែមួយដើម្បីក្លែងបន្លំទទួលកាក់មាស។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockVpnProxy}
                  onChange={(e) => setConfig({ ...config, blockVpnProxy: e.target.checked })}
                  className="mt-0.5 accent-[#0088CC]"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-purple-500" />
                    ចាប់ VPN / Proxy / Tor / ប្តូរ IP ក្លែងក្លាយ
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    រកឃើញ VPN/Proxy ISP និងការខុសគ្នារវាង IP Country និង Timezone ឧបករណ៍។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockVpsDatacenter}
                  onChange={(e) => setConfig({ ...config, blockVpsDatacenter: e.target.checked })}
                  className="mt-0.5 accent-[#0088CC]"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-indigo-500" />
                    ចាប់ VPS / Cloud Server / Virtual Machine
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ចាប់ AWS, DigitalOcean, GCP, Azure, Vultr, Hetzner, OVH, VMware, VirtualBox និង Software GPU។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockBotHeadless}
                  onChange={(e) => setConfig({ ...config, blockBotHeadless: e.target.checked })}
                  className="mt-0.5 accent-[#0088CC]"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-rose-500" />
                    ចាប់ Bot / Headless Browser / Auto-Script
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    រារាំង Puppeteer, Playwright, Selenium និង Browser ស្វ័យប្រវត្តិដែលប្រើសម្រាប់ Farm កាក់។
                  </span>
                </span>
              </label>

              <label className="flex flex-col justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]">
                <span className="font-bold text-slate-900 dark:text-white">
                  ចំនួនព្រមានអតិបរមាមុនណែនាំឱ្យបិទសិទ្ធិ
                </span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.maxWarningsBeforeBlock}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      maxWarningsBeforeBlock: Math.max(1, Math.min(20, Number(e.target.value) || 2)),
                    })
                  }
                  className="w-28 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-sm font-bold"
                />
              </label>
            </div>

            {/* Default Warning Message */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  សារព្រមានលំនាំដើមពេលប្រព័ន្ធចាប់បានការក្លែងបន្លំ (កំណត់ដោយសេរី)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      defaultWarningMessage: DEFAULT_ANTI_FRAUD_CONFIG.defaultWarningMessage,
                    })
                  }
                  className="text-[11px] font-semibold text-[#0088CC] dark:text-[#2AABEE] hover:underline"
                >
                  ប្រើសារព្រមានតាមការ Recommend
                </button>
              </div>
              <textarea
                rows={3}
                value={config.defaultWarningMessage}
                onChange={(e) => setConfig({ ...config, defaultWarningMessage: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              {savedConfigNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  បានរក្សាទុកការកំណត់ Anti-Fraud!
                </span>
              )}
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleSaveConfig()}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm transition-colors"
              >
                {savingConfig ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ Anti-Fraud'}
              </button>
            </div>
          </div>

          {/* ==================== VIDEO ANTI-PIRACY, SCREEN CAPTURE & BYPASS SHIELD ==================== */}
          <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Video className="w-4 h-4 text-indigo-500" />
                ប្រព័ន្ធការពារវីដេអូ (Anti-Download Tools · Anti-Screen Capture · Anti-Bypass)
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.enabled}
                  onChange={(e) =>
                    setProtectionConfig({ ...protectionConfig, enabled: e.target.checked })
                  }
                  className="accent-indigo-600"
                />
                <span>បើកការពារវីដេអូ (Active)</span>
              </label>
            </div>

            {/* 1-Click Protection Presets */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {RECOMMENDED_PROTECTION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setProtectionConfig({ ...preset.config })}
                  className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] hover:border-indigo-500 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {preset.label}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold shrink-0">
                      {preset.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>

            {/* Individual Protection Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.blockDownloadTools}
                  onChange={(e) =>
                    setProtectionConfig({ ...protectionConfig, blockDownloadTools: e.target.checked })
                  }
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-orange-500" />
                    រារាំងកម្មវិធីទាញយកវីដេអូ (IDM / FDM / DownloadHelper / DevTools)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    បិទ F12, Ctrl+S/U, Right-Click, បិទប៊ូតុង Pop-out Google Drive និងស្កេនរក Browser Downloader Extensions។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.blockScreenCapture}
                  onChange={(e) =>
                    setProtectionConfig({ ...protectionConfig, blockScreenCapture: e.target.checked })
                  }
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <CameraOff className="w-3.5 h-3.5 text-purple-500" />
                    ការពារការថតអេក្រង់ (PrintScreen / Snipping / Screen Record)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    បិទអេក្រង់ភ្លាមៗ (Privacy Curtain) ពេលចុចថតអេក្រង់ ឬបើកកម្មវិធីថតអេក្រង់ និងរារាំង Screen Recording API។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.blockAdBypass}
                  onChange={(e) =>
                    setProtectionConfig({ ...protectionConfig, blockAdBypass: e.target.checked })
                  }
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-rose-500" />
                    ការពារការ Bypass Ads &amp; Timer (Signed Watch-Pass Token)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    តម្រូវឱ្យមាន Token ផ្ទៀងផ្ទាត់ពិតប្រាកដទើបអាចមើលវីដេអូបាន និងចាប់ការកែម៉ោង/បង្កើនល្បឿន Timer។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.useProtectedPlayer}
                  onChange={(e) =>
                    setProtectionConfig({ ...protectionConfig, useProtectedPlayer: e.target.checked })
                  }
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    បើកវីដេអូក្នុង Protected Player (លាក់តំណ Raw Link)
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    បង្ហាញ Google Drive ក្នុងផ្ទាំងការពារផ្ទាល់ខ្លួនដោយបិទប៊ូតុង Download/Pop-out ដើម្បីការពារការលួចតំណ។
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectionConfig.dynamicWatermarkEnabled}
                  onChange={(e) =>
                    setProtectionConfig({
                      ...protectionConfig,
                      dynamicWatermarkEnabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    បង្ហាញ Dynamic Watermark (Wallet ID + ម៉ោង) លើអេក្រង់វីដេអូ
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ផ្លាស់ទីស្វ័យប្រវត្តិរៀងរាល់ ១១ វិនាទី ដើម្បីដឹងអត្តសញ្ញាណអ្នកលួចថតវីដេអូយកទៅបង្ហោះបន្ត។
                  </span>
                </span>
              </label>

              {/* Toggle Button to Hide / Show Direct-Watch Buttons */}
              <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-[#0E1621]">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    {showDirectWatchButtons ? (
                      <Eye className="w-3.5 h-3.5 text-[#0088CC]" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    <span>បិទ/បើក លាក់ប៊ូតុង «បើកមើលផ្ទាល់» និង «បើកមើលវីដេអូផ្ទាល់»</span>
                  </div>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    លាក់ទាំងប៊ូតុង «បើកមើលផ្ទាល់» និងរបារ «បើចុច Play លើទូរស័ព្ទមិនដើរ · បើកមើលវីដេអូផ្ទាល់» ក្នុងផ្ទាំងវីដេអូ។
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingProtection}
                  onClick={() => void handleToggleDirectWatchNow()}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                    showDirectWatchButtons
                      ? 'bg-[#0088CC] hover:bg-[#0077B3] text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {showDirectWatchButtons ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>កំពុងបង្ហាញ (ចុចដើម្បីលាក់)</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>កំពុងលាក់ ✓ (ចុចដើម្បីបង្ហាញ)</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    ចាក់សោការមើលក្រោយល្មើស (Auto-Lock)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={protectionConfig.autoLockAfterViolations}
                    onChange={(e) =>
                      setProtectionConfig({
                        ...protectionConfig,
                        autoLockAfterViolations: Math.max(1, Math.min(20, Number(e.target.value) || 3)),
                      })
                    }
                    className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] font-mono text-xs font-bold"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={protectionConfig.notifyAdminOnViolation}
                      onChange={(e) =>
                        setProtectionConfig({
                          ...protectionConfig,
                          notifyAdminOnViolation: e.target.checked,
                        })
                      }
                      className="accent-indigo-600"
                    />
                    <span>ផ្ញើ Alert មក Admin</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={protectionConfig.notifyUserWarning}
                      onChange={(e) =>
                        setProtectionConfig({
                          ...protectionConfig,
                          notifyUserWarning: e.target.checked,
                        })
                      }
                      className="accent-indigo-600"
                    />
                    <span>បង្ហាញសារព្រមានដល់ User</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                សារព្រមានពេលចាប់បានការលួចទាញយក ថតអេក្រង់ ឬ Bypass (កែសម្រួលដោយសេរី)
              </span>
              <textarea
                rows={2}
                value={protectionConfig.warningMessage}
                onChange={(e) =>
                  setProtectionConfig({ ...protectionConfig, warningMessage: e.target.value })
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              {savedProtectionNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  បានរក្សាទុកប្រព័ន្ធការពារវីដេអូ!
                </span>
              )}
              <button
                type="button"
                disabled={savingProtection}
                onClick={() => void handleSaveProtection()}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm transition-colors"
              >
                {savingProtection ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការការពារវីដេអូ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 3: USER WALLETS & DEVICE TELEMETRY ==================== */}
      {subView === 'wallets' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                គ្រប់គ្រងកាបូប User &amp; ព័ត៌មាន Device / IP / Browser
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Admin អាចកំណត់សារព្រមាន បិទសិទ្ធិ Invite ឬបង្កកកាបូបដោយសេរីលើ User ណាម្នាក់។
              </div>
            </div>
            <input
              type="text"
              value={walletSearch}
              onChange={(e) => setWalletSearch(e.target.value)}
              placeholder="ស្វែងរកតាម Wallet Code, IP, Browser..."
              className="w-full sm:w-64 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621] text-xs"
            />
          </div>

          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {filteredWallets.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">រកមិនឃើញកាបូប User ទេ។</div>
            ) : (
              filteredWallets.map((w) => {
                const isEditing = editingWalletCode === w.walletCode;
                return (
                  <div key={w.walletCode} className="py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="text-xs font-mono font-bold text-[#0088CC] dark:text-[#2AABEE]">
                            {w.walletCode}
                          </code>
                          <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-300">
                            {w.balance} {settings.coinLabel || 'កាក់មាស'} · {w.referralCount} Invites
                          </span>
                          {w.isWalletFrozen && (
                            <span className="px-2 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold">
                              FROZEN
                            </span>
                          )}
                          {w.isReferralBlocked && !w.isWalletFrozen && (
                            <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-700 dark:text-orange-300 text-[10px] font-bold">
                              REFERRAL BLOCKED
                            </span>
                          )}
                          {(w.warningCount || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              Warnings: {w.warningCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{w.lastDeviceType || 'Unknown Device'}</span>
                          <span>·</span>
                          <span>{w.lastOs || 'Unknown OS'}</span>
                          <span>·</span>
                          <span>{w.lastBrowser || 'Unknown Browser'}</span>
                          <span>·</span>
                          <span className="font-mono">IP: {w.lastIpAddress || 'N/A'}</span>
                        </div>
                        {w.warningMessage && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-300">
                            សារព្រមាន: {w.warningMessage}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingWalletCode(null) : handleOpenWalletEditor(w)
                        }
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0088CC] text-xs font-semibold transition-colors"
                      >
                        {isEditing ? 'បិទ' : 'កំណត់ការព្រមាន / សិទ្ធិ'}
                      </button>
                    </div>

                    {isEditing && (
                      <div className="rounded-xl bg-slate-50 dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 p-3.5 space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          {RECOMMENDED_WARNING_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => setWalletWarnDraft(tpl.message)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-[11px]"
                            >
                              {tpl.label}
                            </button>
                          ))}
                        </div>
                        <textarea
                          rows={2}
                          value={walletWarnDraft}
                          onChange={(e) => setWalletWarnDraft(e.target.value)}
                          placeholder="សារព្រមានផ្ទាល់ខ្លួន (ទុកទទេដើម្បីលុបសារព្រមាន)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] text-xs"
                        />
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={walletBlockRefDraft}
                              onChange={(e) => setWalletBlockRefDraft(e.target.checked)}
                              className="accent-orange-600"
                            />
                            <span className="font-semibold">បិទសិទ្ធិទទួលកាក់ពី Invite Friends</span>
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={walletFreezeDraft}
                              onChange={(e) => setWalletFreezeDraft(e.target.checked)}
                              className="accent-rose-600"
                            />
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              បង្កកកាបូបទាំងស្រុង (Freeze Wallet)
                            </span>
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={savingWallet}
                            onClick={() => {
                              setWalletWarnDraft('');
                              setWalletBlockRefDraft(false);
                              setWalletFreezeDraft(false);
                              void updateWalletFraudRestrictionAdmin({
                                walletCode: w.walletCode,
                                warningMessage: '',
                                isReferralBlocked: false,
                                isWalletFrozen: false,
                                resetWarnings: true,
                              }).then(() => setEditingWalletCode(null));
                            }}
                            className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                          >
                            ដោះលែង &amp; លុបការព្រមានទាំងអស់
                          </button>
                          <button
                            type="button"
                            disabled={savingWallet}
                            onClick={() => void handleSaveWalletRestriction(w.walletCode)}
                            className="px-4 py-1.5 rounded-lg bg-[#0088CC] text-white text-xs font-bold"
                          >
                            {savingWallet ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
