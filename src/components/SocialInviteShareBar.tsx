import React from 'react';

interface SocialInviteShareBarProps {
  inviteLink: string;
  channelName: string;
  rewardCoins: number;
  coinLabel: string;
  welcomeCoins?: number;
  compact?: boolean;
  onAfterClick?: () => void;
}

export function buildInviteShareText(params: {
  channelName: string;
  rewardCoins: number;
  coinLabel: string;
  welcomeCoins?: number;
}): string {
  const { channelName, welcomeCoins = 0, coinLabel } = params;
  if (welcomeCoins > 0) {
    return `ទស្សនារឿងថ្មីៗ Full HD និងទទួលការ Update រឿងថ្មីៗរៀងរាល់ថ្ងៃនៅ ${channelName}! ចុចតាមតំណនេះដើម្បីទទួលបាន +${welcomeCoins} ${coinLabel} ហ្វ្រី៖`;
  }
  return `ទស្សនារឿងថ្មីៗ រឿងភាគ Full HD និងទទួលការ Update រឿងថ្មីៗដោយស្វ័យប្រវត្តិនៅ ${channelName}៖`;
}

export const SocialInviteShareBar: React.FC<SocialInviteShareBarProps> = ({
  inviteLink,
  channelName,
  rewardCoins,
  coinLabel,
  welcomeCoins = 0,
  compact = false,
  onAfterClick,
}) => {
  const shareText = buildInviteShareText({
    channelName,
    rewardCoins,
    coinLabel,
    welcomeCoins,
  });

  const encodedUrl = encodeURIComponent(inviteLink);
  const encodedText = encodeURIComponent(shareText);
  const encodedFullMessage = encodeURIComponent(`${shareText}\n${inviteLink}`);

  const platforms = [
    {
      id: 'facebook',
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`,
      bgClass: 'bg-[#1877F2] hover:bg-[#166FE5] text-white',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.84c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47H15.2c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.91h-2.34V22c4.78-.76 8.43-4.92 8.43-9.94z" />
        </svg>
      ),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
      bgClass: 'bg-[#26A5E4] hover:bg-[#1E96D1] text-white',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M21.94 4.66a1.5 1.5 0 0 0-1.66-.27L3.1 11.4a1.25 1.25 0 0 0 .06 2.34l4.18 1.38 1.62 5.05a1 1 0 0 0 1.69.39l2.43-2.37 4.46 3.28a1.45 1.45 0 0 0 2.28-.86l2.63-14.2a1.5 1.5 0 0 0-.51-1.75zM9.72 15.17l-.4 3.16-1.08-3.38 9.25-6.48-7.77 6.7z" />
        </svg>
      ),
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedFullMessage}`,
      bgClass: 'bg-[#25D366] hover:bg-[#1EBE5D] text-slate-950',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm5.77 14.02c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.68-.63-2.96-1.28-4.89-4.27-5.04-4.47-.14-.2-1.2-1.6-1.2-3.05s.76-2.16 1.03-2.46c.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.25.59.84 2.05.91 2.2.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.76 1.26 1.64 2.04 1.13 1.01 2.08 1.32 2.38 1.47.3.15.47.12.64-.07.18-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.81 2.02.96.3.15.49.22.57.35.07.12.07.72-.17 1.4z" />
        </svg>
      ),
    },
    {
      id: 'x',
      label: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
      bgClass:
        'bg-slate-900 hover:bg-black text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950',
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
  ];

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-4 ${compact ? 'gap-2' : 'gap-2.5'}`}>
      {platforms.map((p) => (
        <a
          key={p.id}
          href={p.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onAfterClick}
          className={`inline-flex items-center justify-center gap-2 rounded-xl font-bold shadow-sm transition-transform active:scale-[0.98] ${
            compact ? 'min-h-[40px] px-2.5 py-2 text-xs' : 'min-h-[44px] px-3 py-2.5 text-xs sm:text-sm'
          } ${p.bgClass}`}
        >
          {p.icon}
          <span>{p.label}</span>
        </a>
      ))}
    </div>
  );
};
