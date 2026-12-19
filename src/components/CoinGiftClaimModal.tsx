import React, { useState } from 'react';
import { CheckCircle2, Coins, Gift, Hash, PartyPopper, Sparkles, X } from 'lucide-react';
import { claimCoinTransfer, formatRelativeDate } from '../lib/firestoreService';
import type { CoinTransferItem, UserWallet } from '../types/models';

interface CoinGiftClaimModalProps {
  gifts: CoinTransferItem[];
  wallet: UserWallet | null;
  coinLabel: string;
  onClaimed: (updatedWallet: UserWallet, claimedTransfer: CoinTransferItem) => void;
  onClose: () => void;
}

export const CoinGiftClaimModal: React.FC<CoinGiftClaimModalProps> = ({
  gifts,
  wallet,
  coinLabel,
  onClaimed,
  onClose,
}) => {
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [justClaimedAmount, setJustClaimedAmount] = useState<number | null>(null);

  if (!wallet || gifts.length === 0) return null;

  const activeGift = gifts[0];
  const isGiveaway = activeGift.source === 'annual_giveaway';

  const handleClaim = async () => {
    setErrorMsg('');
    setClaimingId(activeGift.id);
    try {
      const updated = await claimCoinTransfer({ wallet, transfer: activeGift });
      setJustClaimedAmount(activeGift.amount);
      window.setTimeout(() => {
        setJustClaimedAmount(null);
        onClaimed(updated, activeGift);
      }, 650);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចទទួលយកកាក់មាសបានទេ សូមសាកល្បងម្តងទៀត។');
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="ប្រអប់សារទទួលកាក់មាស"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#F59E0B]/40 bg-[#131A24] shadow-2xl">
        {/* Top Glow Banner */}
        <div
          className={`relative px-5 pb-5 pt-6 text-center ${
            isGiveaway
              ? 'bg-gradient-to-b from-amber-500/25 via-amber-500/10 to-transparent'
              : 'bg-gradient-to-b from-[#2AABEE]/20 via-amber-500/10 to-transparent'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded-lg p-1.5 text-[#94A3B8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          {gifts.length > 1 && (
            <div className="mb-2 inline-flex items-center gap-1 rounded bg-[#0D1117]/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#FBBF24]">
              <Sparkles className="h-3 w-3" />
              មានកាដូ {gifts.length} ប្រអប់រង់ចាំទទួល
            </div>
          )}

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FBBF24] shadow-lg shadow-amber-500/15">
            {isGiveaway ? <PartyPopper className="h-7 w-7" /> : <Gift className="h-7 w-7" />}
          </div>

          <div className="mt-3 text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
            {isGiveaway
              ? `រង្វាន់ចែកកាក់មាសប្រចាំឆ្នាំ ${activeGift.roundYear || ''}`
              : 'ប្រអប់សារកាដូកាក់មាសពី Admin Manager'}
          </div>
          <h3 className="mt-1 text-lg font-extrabold text-[#F3F6FA]">{activeGift.title}</h3>

          <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#243244] bg-[#0D1117] px-3 py-1 font-mono text-xs text-[#CBD5E1]">
            <Hash className="h-3.5 w-3.5 text-[#F59E0B]" />
            កូដអ្នកទទួល: <strong className="text-[#FBBF24]">{activeGift.recipientShortCode}</strong>
          </div>
        </div>

        {/* Amount & Message Body */}
        <div className="space-y-4 px-5 pb-5">
          <div className="rounded-xl border border-[#F59E0B]/30 bg-[#0D1117] px-4 py-4 text-center">
            <div className="text-[11px] font-semibold text-[#94A3B8]">ចំនួនកាក់មាសដែលអ្នកទទួលបាន</div>
            <div className="mt-1 flex items-center justify-center gap-2 text-3xl font-black tabular-nums text-[#FBBF24]">
              <Coins className="h-7 w-7 text-[#F59E0B]" />
              +{activeGift.amount.toLocaleString()}
              <span className="text-base font-bold text-amber-300">{coinLabel}</span>
            </div>
            <p className="mt-2.5 rounded-lg bg-[#131A24] px-3 py-2 text-xs leading-relaxed text-[#E2E8F0]">
              “{activeGift.message}”
            </p>
            <div className="mt-2 text-[11px] text-[#64748B]">
              ផ្ញើនៅ: {formatRelativeDate(activeGift.createdAt)}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {justClaimedAmount !== null ? (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/20 py-3 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              បានទទួល +{justClaimedAmount.toLocaleString()} {coinLabel} ចូលកាបូបហើយ!
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                disabled={claimingId !== null}
                onClick={handleClaim}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F59E0B] to-amber-400 px-4 py-3 text-sm font-extrabold text-[#0D1117] shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-60"
              >
                <Coins className="h-4 w-4" />
                {claimingId ? 'កំពុងបញ្ចូលកាក់មាស...' : `ទទួលយក +${activeGift.amount.toLocaleString()} ${coinLabel} ឥឡូវនេះ`}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-lg py-2 text-xs font-medium text-[#94A3B8] hover:text-white"
              >
                ទុកទទួលពេលក្រោយ
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
