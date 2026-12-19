import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  KeyRound,
  QrCode,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  evaluateAnnualSubscriptionDiscount,
  formatAnnualCountdownKhmer,
  formatAnnualScheduleDate,
} from '../lib/annualEventsEngine';
import { formatRemainingCountdown, savePendingVipRequestId, saveStoredVipSession } from '../lib/deviceVip';
import { lookupVipPassByCode, submitVipPaymentRequest } from '../lib/firestoreService';
import { sanitizeImageSrc } from '../lib/imageUtils';
import { ImageSourceInput } from './ImageSourceInput';
import type {
  ChannelSettings,
  LocalVipSession,
  VipPlanType,
  VipRequestItem,
} from '../types/models';

interface VipModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ChannelSettings;
  deviceId: string;
  vipSession: LocalVipSession | null;
  pendingRequest: VipRequestItem | null;
  safeMode: boolean;
  onVipSessionChange: (next: LocalVipSession | null) => void;
  onPendingRequestIdChange: (requestId: string | null) => void;
}

export const VipModal: React.FC<VipModalProps> = ({
  isOpen,
  onClose,
  settings,
  deviceId,
  vipSession,
  pendingRequest,
  safeMode,
  onVipSessionChange,
  onPendingRequestIdChange,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<VipPlanType>('monthly');
  const [receiptImage, setReceiptImage] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [restoreCode, setRestoreCode] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (!isOpen) return null;

  const isActiveVip = Boolean(vipSession && vipSession.expiresAtMs > nowMs);
  const paymentQrSrc = sanitizeImageSrc(settings.paymentQrUrl);

  const annualDiscount = evaluateAnnualSubscriptionDiscount(
    settings.annualSubscriptionDiscount,
    settings.monthlyVipPrice,
    nowMs
  );
  const isAnnualSaleActive = annualDiscount.status === 'active' && annualDiscount.discountPercent > 0;
  const effectiveMonthlyPrice = isAnnualSaleActive
    ? annualDiscount.finalPrice
    : settings.monthlyVipPrice;

  const planAmount =
    selectedPlan === 'daily' ? settings.dailyVipPrice : effectiveMonthlyPrice;
  const planCurrency =
    selectedPlan === 'daily'
      ? settings.dailyVipCurrency || 'USD'
      : settings.monthlyVipCurrency || 'USD';

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (safeMode) {
      setSubmitError(
        'Quota Safe Mode is currently active to protect free-tier capacity. Receipt uploads are paused temporarily—please try again shortly or contact Support.'
      );
      return;
    }
    if (!receiptImage.trim()) {
      setSubmitError('Please upload your payment receipt screenshot first.');
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const taggedNote =
        selectedPlan === 'monthly' && isAnnualSaleActive
          ? `${note.trim() ? `${note.trim()} · ` : ''}[Annual -${annualDiscount.discountPercent}% Sale]`
          : note;
      const reqId = await submitVipPaymentRequest({
        deviceId,
        planType: selectedPlan,
        amount: planAmount,
        currency: planCurrency,
        receiptImage,
        note: taggedNote,
      });
      savePendingVipRequestId(reqId);
      onPendingRequestIdChange(reqId);
      setReceiptImage('');
      setNote('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit payment receipt. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreVip = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = restoreCode.trim().toUpperCase();
    if (!cleaned) return;
    setRestoring(true);
    setRestoreFeedback(null);
    try {
      const pass = await lookupVipPassByCode(cleaned);
      if (!pass) {
        setRestoreFeedback({ ok: false, msg: 'VIP code not found. Check spelling and try again.' });
        return;
      }
      if (pass.status !== 'active') {
        setRestoreFeedback({ ok: false, msg: 'This VIP code has been revoked by Admin.' });
        return;
      }
      if (pass.expiresAtMs <= Date.now()) {
        setRestoreFeedback({ ok: false, msg: 'This VIP code has expired.' });
        return;
      }
      const nextSession: LocalVipSession = {
        vipCode: pass.vipCode,
        planType: pass.planType,
        expiresAtMs: pass.expiresAtMs,
        restoredAtMs: Date.now(),
      };
      saveStoredVipSession(nextSession);
      onVipSessionChange(nextSession);
      setRestoreCode('');
      setRestoreFeedback({ ok: true, msg: `VIP Pass ${pass.vipCode} restored successfully!` });
    } catch (err) {
      setRestoreFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed to verify VIP code.',
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="VIP Access and QR Payment"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-[#17212B]/95 backdrop-blur border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                VIP Pass · No Account Required
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Skip all ads · Instant Google Drive &amp; TeraBox links · VIP Exclusives
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Active VIP Card */}
          {isActiveVip && vipSession && (
            <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 to-transparent p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    {vipSession.planType === 'daily' ? 'Daily VIP (ប្រចាំថ្ងៃ)' : 'Monthly VIP (ប្រចាំខែ)'} Active
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatRemainingCountdown(vipSession.expiresAtMs, nowMs)}
                </span>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#0E1621] border border-slate-200 dark:border-white/10 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Your VIP Recovery Code (save to restore on another phone)
                  </div>
                  <div className="text-lg font-mono font-bold tracking-wider text-slate-900 dark:text-slate-100 mt-0.5">
                    {vipSession.vipCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCode(vipSession.vipCode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-[#2AABEE] text-white dark:text-[#0E1621] text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}

          {/* Pending Payment Approval Live Tracker */}
          {!isActiveVip && pendingRequest && pendingRequest.status === 'pending' && (
            <div className="rounded-2xl border border-[#2AABEE]/40 bg-[#2AABEE]/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-[#0088CC] dark:text-[#2AABEE] font-semibold text-sm">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Pending Admin Approval</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                We received your{' '}
                <strong>
                  {pendingRequest.planType === 'daily' ? 'Daily VIP (ប្រចាំថ្ងៃ)' : 'Monthly VIP (ប្រចាំខែ)'}
                </strong>{' '}
                receipt ({pendingRequest.amount} {pendingRequest.currency}). Keep browsing—your browser will unlock VIP automatically the moment Admin approves.
              </p>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Request ID: {pendingRequest.id}
              </div>
            </div>
          )}

          {/* Rejected Notice */}
          {!isActiveVip && pendingRequest && pendingRequest.status === 'rejected' && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Previous Payment Not Approved</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    savePendingVipRequestId(null);
                    onPendingRequestIdChange(null);
                  }}
                  className="text-xs underline text-rose-700 dark:text-rose-300"
                >
                  Dismiss
                </button>
              </div>
              {pendingRequest.adminNote && (
                <p className="text-xs text-rose-700 dark:text-rose-200">{pendingRequest.adminNote}</p>
              )}
            </div>
          )}

          {/* Purchase / QR Payment Section */}
          {!isActiveVip && (!pendingRequest || pendingRequest.status !== 'pending') && (
            <form onSubmit={handleSubmitReceipt} className="space-y-4">
              {/* Annual End-of-Year Monthly VIP Sale Banner */}
              {isAnnualSaleActive ? (
                <div className="rounded-2xl border border-amber-500/45 bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-rose-500/15 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800 dark:text-amber-300">
                      <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      {annualDiscount.config.title}
                    </span>
                    <span className="rounded-md bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-black text-white shrink-0">
                      -{annualDiscount.discountPercent}% OFF
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                    បញ្ចុះតម្លៃពិសេសប្រចាំឆ្នាំសម្រាប់ VIP ប្រចាំខែ! នៅសល់ពេល:{' '}
                    <strong className="font-mono text-amber-700 dark:text-amber-300">
                      {formatAnnualCountdownKhmer(annualDiscount.endMs, nowMs)}
                    </strong>
                  </p>
                </div>
              ) : annualDiscount.status === 'upcoming' ? (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    បញ្ចុះតម្លៃ VIP ប្រចាំខែចុងឆ្នាំ ({formatAnnualScheduleDate(
                      annualDiscount.config.eventMonth,
                      annualDiscount.config.eventDay,
                      annualDiscount.config.eventHour,
                      annualDiscount.config.eventMinute
                    )})
                  </span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                    -{annualDiscount.discountPercent}%
                  </span>
                </div>
              ) : null}

              {/* Plan Selection */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedPlan('daily')}
                  className={`p-3.5 rounded-2xl border text-left transition-colors ${
                    selectedPlan === 'daily'
                      ? 'border-[#2AABEE] bg-[#2AABEE]/10 dark:bg-[#2AABEE]/15'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621]'
                  }`}
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">ប្រចាំថ្ងៃ</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    Daily VIP
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0088CC] dark:text-[#2AABEE] mt-2">
                    {settings.dailyVipPrice} {settings.dailyVipCurrency || 'USD'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {settings.dailyVipDurationHours || 24} hours full access
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedPlan('monthly')}
                  className={`relative p-3.5 rounded-2xl border text-left transition-colors ${
                    selectedPlan === 'monthly'
                      ? 'border-amber-500 bg-amber-500/10 dark:bg-amber-500/15'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621]'
                  }`}
                >
                  {isAnnualSaleActive && (
                    <span className="absolute right-2.5 top-2.5 rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                      -{annualDiscount.discountPercent}%
                    </span>
                  )}
                  <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                    ប្រចាំខែ · Best Value
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    Monthly VIP
                  </div>
                  <div className="mt-2 flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {effectiveMonthlyPrice} {settings.monthlyVipCurrency || 'USD'}
                    </span>
                    {isAnnualSaleActive && (
                      <span className="text-xs font-mono line-through text-slate-400">
                        {settings.monthlyVipPrice} {settings.monthlyVipCurrency || 'USD'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {settings.monthlyVipDurationDays || 30} days full access
                  </div>
                </button>
              </div>

              {/* Admin QR Code */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    1. Scan Channel QR Code
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#0088CC] dark:text-[#2AABEE]">
                    Pay {planAmount} {planCurrency}
                  </span>
                </div>

                {paymentQrSrc ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <img
                      src={paymentQrSrc}
                      alt="VIP Payment QR Code"
                      referrerPolicy="no-referrer"
                      className="w-52 h-52 object-contain rounded-xl border border-slate-200 dark:border-white/10 bg-white p-2"
                    />
                    {settings.paymentAccountName && (
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {settings.paymentAccountName}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 py-6 px-4 rounded-xl bg-slate-100 dark:bg-[#17212B] text-center">
                    <QrCode className="w-10 h-10 text-slate-400" />
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {settings.paymentAccountName || 'QR Code Not Uploaded Yet'}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                      Admin can upload the KHQR / bank payment QR code inside Admin Manager → VIP &amp; QR Payments.
                    </p>
                  </div>
                )}

                {settings.paymentInstructions && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {settings.paymentInstructions}
                  </p>
                )}
              </div>

              {/* Receipt Upload */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  2. Upload Payment Receipt ("Payment Already")
                </div>

                <ImageSourceInput
                  label="Transfer Screenshot"
                  value={receiptImage}
                  onChange={setReceiptImage}
                  allowUrl={false}
                  disabled={safeMode}
                  disabledReason="Quota Safe Mode is active: receipt uploads are temporarily paused to protect free-tier capacity."
                  maxWidth={720}
                  maxHeight={1080}
                  helperText="Automatically compressed on your device before sending to Admin."
                />

                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder="Optional note (e.g., last 4 digits of transfer ref)"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#17212B] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
                />

                {submitError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{submitError}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting || safeMode || !receiptImage}
                  className="w-full min-h-[48px] rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Submitting Receipt...' : 'Payment Already — Request Instant VIP'}
                </button>
              </div>
            </form>
          )}

          {/* Restore VIP Code Section */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10">
            <form onSubmit={handleRestoreVip} className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <KeyRound className="w-3.5 h-3.5 text-[#0088CC] dark:text-[#2AABEE]" />
                <span>Already have a VIP Recovery Code? Restore on this device</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={restoreCode}
                  onChange={(e) => setRestoreCode(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. VIP-8492-XK)"
                  className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2AABEE]/40"
                />
                <button
                  type="submit"
                  disabled={restoring || !restoreCode.trim()}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-sm font-medium whitespace-nowrap shrink-0 min-h-[44px] disabled:opacity-50 transition-colors"
                >
                  {restoring ? 'Checking...' : 'Restore'}
                </button>
              </div>
              {restoreFeedback && (
                <p
                  className={`text-xs ${
                    restoreFeedback.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {restoreFeedback.msg}
                </p>
              )}
            </form>
            <div className="mt-3 text-[11px] font-mono text-slate-400 dark:text-slate-500">
              Anonymous Device ID: {deviceId}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
