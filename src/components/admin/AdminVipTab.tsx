import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Eye,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  approveVipRequest,
  createManualVipPass,
  deleteVipPass,
  formatRelativeDate,
  rejectVipRequest,
  saveChannelSettings,
  setVipPassStatus,
} from '../../lib/firestoreService';
import { sanitizeImageSrc } from '../../lib/imageUtils';
import { ImageSourceInput } from '../ImageSourceInput';
import type {
  ChannelSettings,
  VipPassItem,
  VipPlanType,
  VipRequestItem,
} from '../../types/models';

interface AdminVipTabProps {
  settings: ChannelSettings;
  vipRequests: VipRequestItem[];
  vipPasses: VipPassItem[];
}

export const AdminVipTab: React.FC<AdminVipTabProps> = ({
  settings,
  vipRequests,
  vipPasses,
}) => {
  const [dailyPrice, setDailyPrice] = useState(settings.dailyVipPrice);
  const [dailyHours, setDailyHours] = useState(settings.dailyVipDurationHours || 24);
  const [monthlyPrice, setMonthlyPrice] = useState(settings.monthlyVipPrice);
  const [monthlyDays, setMonthlyDays] = useState(settings.monthlyVipDurationDays || 30);
  const [currency, setCurrency] = useState(settings.dailyVipCurrency || 'USD');
  const [paymentQrUrl, setPaymentQrUrl] = useState(settings.paymentQrUrl || '');
  const [accountName, setAccountName] = useState(settings.paymentAccountName || '');
  const [instructions, setInstructions] = useState(settings.paymentInstructions || '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [manualPlan, setManualPlan] = useState<VipPlanType>('monthly');
  const [manualHours, setManualHours] = useState(720);
  const [manualNote, setManualNote] = useState('');
  const [creatingManual, setCreatingManual] = useState(false);

  const pendingRequests = vipRequests.filter((r) => r.status === 'pending');
  const resolvedRequests = vipRequests.filter((r) => r.status !== 'pending');

  const handleSaveVipConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      await saveChannelSettings({
        ...settings,
        dailyVipPrice: dailyPrice,
        dailyVipCurrency: currency,
        dailyVipDurationHours: dailyHours,
        monthlyVipPrice: monthlyPrice,
        monthlyVipCurrency: currency,
        monthlyVipDurationDays: monthlyDays,
        paymentQrUrl,
        paymentAccountName: accountName,
        paymentInstructions: instructions,
      });
      setConfigMsg('VIP pricing and payment QR saved to Firestore.');
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : 'Failed to save VIP config.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApprove = async (req: VipRequestItem) => {
    setBusyId(req.id);
    try {
      await approveVipRequest(req, settings, 'Approved by Admin');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: VipRequestItem) => {
    setBusyId(req.id);
    try {
      await rejectVipRequest(req.id, 'Receipt could not be verified. Please re-upload or contact Support.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMintManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingManual(true);
    try {
      await createManualVipPass({
        planType: manualPlan,
        durationHours: manualHours,
        note: manualNote || 'Admin issued pass',
      });
      setManualNote('');
    } finally {
      setCreatingManual(false);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Pending QR Payment Receipts Queue */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Pending QR Payment Approvals ({pendingRequests.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clicking Approve atomically creates a VIP recovery code and unlocks the user&apos;s browser in real time.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {pendingRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No pending payment receipts right now. New user QR submissions appear here instantly.
            </div>
          ) : (
            pendingRequests.map((req) => {
              const receiptSrc = sanitizeImageSrc(req.receiptImage);
              return (
                <div
                  key={req.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {receiptSrc && (
                      <button
                        type="button"
                        onClick={() => setLightboxImg(receiptSrc)}
                        className="relative w-16 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-white/15 shrink-0 group bg-slate-100 dark:bg-[#0E1621]"
                      >
                        <img
                          src={receiptSrc}
                          alt="Payment receipt"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Eye className="w-4 h-4 text-white" />
                        </div>
                      </button>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {req.planType === 'daily' ? 'Daily VIP (ប្រចាំថ្ងៃ)' : 'Monthly VIP (ប្រចាំខែ)'} ·{' '}
                        <span className="font-mono text-[#0088CC] dark:text-[#2AABEE]">
                          {req.amount} {req.currency}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        Device: {req.deviceId} · {formatRelativeDate(req.createdAt)}
                      </div>
                      {req.note && (
                        <div className="text-xs text-slate-700 dark:text-slate-300">
                          Note: {req.note}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {receiptSrc && (
                      <button
                        type="button"
                        onClick={() => setLightboxImg(receiptSrc)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium"
                      >
                        Inspect Receipt
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleReject(req)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleApprove(req)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busyId === req.id ? 'Approving...' : 'Approve & Unlock'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 2. VIP Plans & Payment QR Code Editor */}
      <form
        onSubmit={handleSaveVipConfig}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4"
      >
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          VIP Plan Pricing &amp; Payment QR Code
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Daily VIP Price</span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={dailyPrice}
              onChange={(e) => setDailyPrice(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Daily Duration (hours)</span>
            <input
              type="number"
              min={1}
              value={dailyHours}
              onChange={(e) => setDailyHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Monthly VIP Price</span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={monthlyPrice}
              onChange={(e) => setMonthlyPrice(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Monthly Duration (days)</span>
            <input
              type="number"
              min={1}
              value={monthlyDays}
              onChange={(e) => setMonthlyDays(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Currency</span>
            <input
              type="text"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              placeholder="USD / KHR"
              className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
            />
          </label>
        </div>

        <ImageSourceInput
          label="Admin Payment QR Code (KHQR / ABA / Wing — URL or Free Compressed Upload)"
          value={paymentQrUrl}
          onChange={setPaymentQrUrl}
          maxWidth={640}
          maxHeight={640}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Account Display Name (e.g. MOVIE PLAY DRAMA HD — ABA)"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Payment Instructions shown to users"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#0088CC] dark:text-[#2AABEE]">{configMsg || ''}</span>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-5 py-2.5 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold disabled:opacity-50"
          >
            {savingConfig ? 'Saving...' : 'Save VIP & QR Settings'}
          </button>
        </div>
      </form>

      {/* 3. Active VIP Recovery Codes Manager */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#17212B] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              <span>Active &amp; Issued VIP Codes ({vipPasses.length})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate manual VIP codes for giveaways/direct buyers or revoke existing codes instantly.
            </p>
          </div>
        </div>

        <form onSubmit={handleMintManual} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <select
            value={manualPlan}
            onChange={(e) => {
              const p = e.target.value as VipPlanType;
              setManualPlan(p);
              setManualHours(p === 'daily' ? 24 : 720);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          >
            <option value="daily">Daily VIP</option>
            <option value="monthly">Monthly VIP</option>
          </select>
          <input
            type="number"
            min={1}
            value={manualHours}
            onChange={(e) => setManualHours(Number(e.target.value))}
            placeholder="Duration (hours)"
            className="px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
          <input
            type="text"
            value={manualNote}
            onChange={(e) => setManualNote(e.target.value)}
            placeholder="Note (e.g. Direct Telegram sale)"
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1621]"
          />
          <button
            type="submit"
            disabled={creatingManual}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {creatingManual ? 'Minting...' : 'Generate VIP Code'}
          </button>
        </form>

        <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
          {vipPasses.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No VIP codes issued yet.</div>
          ) : (
            vipPasses.map((pass) => {
              const expired = pass.expiresAtMs <= Date.now();
              return (
                <div
                  key={pass.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                        {pass.vipCode}
                      </span>
                      <span
                        className={
                          pass.status === 'revoked'
                            ? 'text-rose-500 font-semibold'
                            : expired
                            ? 'text-slate-400'
                            : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        }
                      >
                        {pass.status === 'revoked'
                          ? 'Revoked'
                          : expired
                          ? 'Expired'
                          : 'Active'}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono">
                      {pass.planType} · Expires {new Date(pass.expiresAtMs).toLocaleString()}
                      {pass.note ? ` · ${pass.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyCode(pass.vipCode)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      {copiedCode === pass.vipCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void setVipPassStatus(
                          pass.vipCode,
                          pass.status === 'active' ? 'revoked' : 'active'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 font-medium"
                    >
                      {pass.status === 'active' ? 'Revoke' : 'Reactivate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteVipPass(pass.vipCode)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* History of Resolved Requests */}
        {resolvedRequests.length > 0 && (
          <div className="pt-2 space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recent Payment History ({resolvedRequests.length})
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {resolvedRequests.slice(0, 15).map((r) => (
                <div
                  key={r.id}
                  className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0E1621] flex items-center justify-between text-xs"
                >
                  <span className="font-mono">
                    {r.planType} ({r.amount} {r.currency}) · {r.vipCode || r.id}
                  </span>
                  <span
                    className={
                      r.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-rose-500 font-semibold'
                    }
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Receipt Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute -top-11 right-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-semibold"
            >
              <X className="w-4 h-4" />
              Close
            </button>
            <img
              src={lightboxImg}
              alt="Full receipt inspection"
              referrerPolicy="no-referrer"
              className="w-full max-h-[82vh] object-contain rounded-2xl bg-slate-900"
            />
          </div>
        </div>
      )}
    </div>
  );
};
