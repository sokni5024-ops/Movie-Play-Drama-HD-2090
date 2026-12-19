import React, { useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Coins,
  Crown,
  ExternalLink,
  HardDrive,
  HelpCircle,
  PlayCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { computePreLinkStepDurations, formatCountdownLabel } from './PreLinkAdModal';
import { sanitizeExternalUrl } from '../lib/imageUtils';
import type { ChannelSettings } from '../types/models';

interface UsageNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ChannelSettings;
  onOpenVip: () => void;
  onOpenInvite: () => void;
}

type GuideSectionId = 'watch' | 'coins' | 'vip' | 'tips';

export const UsageNotesModal: React.FC<UsageNotesModalProps> = ({
  isOpen,
  onClose,
  settings,
  onOpenVip,
  onOpenInvite,
}) => {
  const [activeTab, setActiveTab] = useState<GuideSectionId>('watch');

  if (!isOpen) return null;

  const durations = computePreLinkStepDurations(settings);
  const hasStep2 = durations.step2Enabled && durations.step2Seconds > 0;
  const requireScroll = settings.preLinkRequireScroll !== false;
  const coinLabel = settings.coinLabel || 'កាក់មាស';
  const rewardCoins = Math.max(0, Number(settings.referralRewardCoins ?? 10) || 0);
  const supportUrl = sanitizeExternalUrl(settings.supportLink);

  const tabs: Array<{ id: GuideSectionId; label: string; icon: React.ReactNode }> = [
    { id: 'watch', label: 'របៀបមើលរឿង', icon: <PlayCircle className="w-3.5 h-3.5" /> },
    { id: 'coins', label: coinLabel, icon: <Coins className="w-3.5 h-3.5" /> },
    { id: 'vip', label: 'គណនី VIP', icon: <Crown className="w-3.5 h-3.5" /> },
    { id: 'tips', label: 'គន្លឹះខ្លីៗ', icon: <Sparkles className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="របៀបប្រើប្រាស់ និងមើលរឿង"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#17212B] border border-slate-200 dark:border-white/10 shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-white dark:bg-[#17212B] border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2AABEE]/15 text-[#0088CC] dark:text-[#2AABEE] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                កំណត់ចំណាំ &amp; របៀបប្រើប្រាស់ (Notes)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                ណែនាំខ្លីៗ ងាយយល់ សម្រាប់ការទស្សនារឿងលើ {settings.channelName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="shrink-0 px-4 py-2.5 bg-slate-100/90 dark:bg-[#0E1621]/90 border-b border-slate-200 dark:border-white/10">
          <div className="grid grid-cols-4 gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#0088CC] text-white shadow-sm'
                    : 'bg-white dark:bg-[#17212B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-[#2AABEE]/50'
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {/* TAB 1: HOW TO WATCH MOVIES */}
          {activeTab === 'watch' && (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0088CC] dark:text-[#2AABEE]">
                  <HardDrive className="w-4 h-4" />
                  របៀបមើលរឿងឥតគិតថ្លៃ (Free Watch)
                </div>

                <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#0088CC] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      <strong className="text-slate-900 dark:text-white">ជ្រើសរើសរឿង ឬភាគ៖</strong> ចុចលើចំណងជើងរឿង ឬភាគដែលអ្នកចង់ទស្សនា (ឧ. <em>រឿងភាគ ក១</em>)។
                    </span>
                  </li>

                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#0088CC] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      <strong className="text-slate-900 dark:text-white">
                        ផ្ទាំង Ads ដំបូង ({formatCountdownLabel(durations.step1Seconds)})៖
                      </strong>{' '}
                      រង់ចាំនាទីរាប់ថយក្រោយរហូតដល់ <span className="font-mono font-bold">0s</span> រួចចុចប៊ូតុង{' '}
                      <strong className="text-[#0088CC] dark:text-[#2AABEE]">Continue to Google Drive</strong>។
                    </span>
                  </li>

                  {hasStep2 && (
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        3
                      </span>
                      <span>
                        <strong className="text-slate-900 dark:text-white">
                          មើលគេហទំព័រ Ads ជំហានទី ២ ({formatCountdownLabel(durations.step2Seconds)})៖
                        </strong>{' '}
                        {requireScroll ? (
                          <>
                            សូម<strong className="text-amber-600 dark:text-amber-300"> អូសអេក្រង់ចុះឡើង (Scroll Down / Up)</strong>{' '}
                            ដើម្បីឱ្យនាទីដើរ *(បើឈប់អូស នាទីនឹងផ្អាកដោយស្វ័យប្រវត្តិ)*។
                          </>
                        ) : (
                          <>រង់ចាំនាទីជំហានទី ២ រហូតដល់ 0s។</>
                        )}
                      </span>
                    </li>
                  )}

                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {hasStep2 ? '4' : '3'}
                    </span>
                    <span>
                      {hasStep2 ? (
                        <>
                          <strong className="text-slate-900 dark:text-white">ចុចប៊ូតុង Back ខាងក្រោម៖</strong>{' '}
                          ពេលនាទីអស់ (<span className="font-mono font-bold">0s</span>) ចុច{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">← Back · Continue to Google Drive</strong>{' '}
                          ប្រព័ន្ធនឹងបើកវីដេអូ Google Drive / TeraBox ដោយស្វ័យប្រវត្តិ!
                        </>
                      ) : (
                        <>
                          <strong className="text-slate-900 dark:text-white">ទស្សនាវីដេអូ៖</strong>{' '}
                          ប្រព័ន្ធនឹងបើកតំណ Google Drive / TeraBox ភ្លាមៗ។
                        </>
                      )}
                    </span>
                  </li>
                </ol>
              </div>

              {hasStep2 && requireScroll && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <ArrowDownUp className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <strong>សម្គាល់សំខាន់៖</strong> នៅជំហានទី ២ ត្រូវអូសអេក្រង់ចុះក្រោម និងឡើងលើបន្តិចម្តងៗ ទើបនាទីរាប់ថយក្រោយ។ ពេលរួចរាល់ ចុច{' '}
                    <span className="inline-flex items-center gap-0.5 font-bold">
                      <ArrowLeft className="w-3 h-3" /> Back
                    </span>{' '}
                    ដើម្បីចូលមើលរឿងភ្លាម។
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: GOLD COINS & INVITE FRIENDS */}
          {activeTab === 'coins' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-300 uppercase tracking-wider">
                  <Coins className="w-4 h-4" />
                  របៀបរក និងប្រើ {coinLabel}
                </div>
                <ul className="space-y-2">
                  <li className="flex items-start gap-2">
                    <UserPlus className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-900 dark:text-white">ណែនាំមិត្តភក្តិ (Invite Friends)៖</strong>{' '}
                      ចុចប៊ូតុង <strong>Invite Friends</strong> ឬ <strong>Share</strong> ខាងក្រោម ដើម្បីចែករំលែក Link ទៅ Facebook, Telegram, WhatsApp ឬ X។ មិត្តចូលម្នាក់ទទួលបាន{' '}
                      <strong className="text-amber-600 dark:text-amber-300">+{rewardCoins} {coinLabel}</strong>!
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-900 dark:text-white">បើករឿងកាក់មាសម្តង មើលបានរហូត៖</strong>{' '}
                      រឿង ឬភាគដែលបានបើកដោយ {coinLabel} នឹងរក្សាទុកក្នុងកាបូបរបស់អ្នក អាចចូលមើលឡើងវិញបានគ្រប់ពេលដោយមិនកាត់កាក់ទៀតទេ។
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-900 dark:text-white">Event បញ្ចុះតម្លៃកាក់មាស៖</strong>{' '}
                      តាមដានស្លាក <strong className="text-rose-600 dark:text-rose-400">EVENT SALE</strong> លើរឿងពិសេស ដើម្បីសន្សំ {coinLabel}។
                    </span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInvite();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#0088CC] hover:bg-[#0077B3] text-white text-xs font-bold transition-colors"
              >
                <Share2 className="w-4 h-4" />
                បើកកាបូប &amp; ណែនាំមិត្តភក្តិឥឡូវនេះ
              </button>
            </div>
          )}

          {/* TAB 3: VIP INSTANT ACCESS */}
          {activeTab === 'vip' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-300 uppercase tracking-wider">
                  <Crown className="w-4 h-4" />
                  អត្ថប្រយោជន៍ និងរបៀបបើក VIP
                </div>
                <ol className="space-y-2">
                  <li>
                    <strong className="text-slate-900 dark:text-white">១. គ្មាន Ads &amp; គ្មាននាទីរង់ចាំ៖</strong>{' '}
                    ចុចលើរឿង ឬភាគណាក៏បាន (រួមទាំងរឿង VIP &amp; កាក់មាស) វានឹងបើក Google Drive / TeraBox ភ្លាមៗ។
                  </li>
                  <li>
                    <strong className="text-slate-900 dark:text-white">២. បង់ប្រាក់ងាយស្រួលតាម KHQR (មិនបាច់ Login)៖</strong>{' '}
                    ចុច <strong>Get VIP</strong> → ស្កេន QR → ផ្ញើរូបភាពវិក្កយបត្រ។
                  </li>
                  <li>
                    <strong className="text-slate-900 dark:text-white">៣. ដោះសោដោយស្វ័យប្រវត្តិ៖</strong>{' '}
                    ពេល Admin បញ្ជាក់ ទូរស័ព្ទអ្នកនឹងក្លាយជា VIP ដោយស្វ័យប្រវត្តិ ហើយទទួលបាន <strong>VIP Code</strong> សម្រាប់ប្តូរឧបករណ៍។
                  </li>
                </ol>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVip();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors"
              >
                <Crown className="w-4 h-4" />
                មើលកញ្ចប់ VIP (Daily / Monthly)
              </button>
            </div>
          )}

          {/* TAB 4: QUICK TIPS */}
          {activeTab === 'tips' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1621] p-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                <div className="flex items-center gap-2 font-bold text-[#0088CC] dark:text-[#2AABEE] uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  គន្លឹះប្រើប្រាស់ងាយៗ (Quick Tips)
                </div>
                <ul className="space-y-2">
                  <li>
                    • <strong className="text-slate-900 dark:text-white">បើតំណទី ១ មើលមិនចេញ ឬពេញអ្នកមើល៖</strong>{' '}
                    សូមចុចប៊ូតុង <strong>Backup Mirror</strong> (TeraBox ឬ Google Drive ជំនួស)។
                  </li>
                  <li>
                    • <strong className="text-slate-900 dark:text-white">ស្វែងរករឿងបានលឿន៖</strong>{' '}
                    ប្រើប្រអប់ <strong>Search</strong> ខាងលើ ដើម្បីវាយឈ្មោះរឿងជាភាសាខ្មែរ ឬអង់គ្លេស ឬចុច Filter តាមប្រភេទរឿង។
                  </li>
                  <li>
                    • <strong className="text-slate-900 dark:text-white">រក្សាទុកកូដកាបូប (Wallet Code)៖</strong>{' '}
                    ចុចលើចំនួន {coinLabel} ខាងលើ ដើម្បីចម្លងទុក Wallet Code និងមើលរបាយការណ៍ប្រើប្រាស់ ការពារបាត់កាក់ពេលប្តូរទូរស័ព្ទ។
                  </li>
                  <li>
                    • <strong className="text-slate-900 dark:text-white">ជ្រើសរើសកម្រិតច្បាស់ 1080p HD៖</strong>{' '}
                    ពេលវីដេអូលេងលើ Google Drive ចុចរូប ⚙️ (Settings) → Quality → 1080p។
                  </li>
                </ul>
              </div>

              {supportUrl && (
                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0E1621] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors"
                >
                  <HelpCircle className="w-4 h-4 text-[#0088CC] dark:text-[#2AABEE]" />
                  ត្រូវការជំនួយ? ទាក់ទងក្រុមការងារ Support
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3 bg-white dark:bg-[#17212B] border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            សូមរីករាយទស្សនារឿងកំសាន្ត HD!
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-xs font-semibold transition-colors"
          >
            យល់ព្រម (Got it)
          </button>
        </div>
      </div>
    </div>
  );
};
