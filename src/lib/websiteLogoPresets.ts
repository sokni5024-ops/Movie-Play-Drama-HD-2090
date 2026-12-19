export interface WebsiteLogoPreset {
  id: string;
  name: string;
  khmerName: string;
  category: 'Cinema' | 'Gold VIP' | 'Neon' | 'Khmer & Royal' | 'Action';
  svgDataUri: string;
}

function encodeSvg(svg: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim();
  return `data:image/svg+xml;utf8,${encodeURIComponent(compact)}`;
}

export const WEBSITE_LOGO_PRESETS: WebsiteLogoPreset[] = [
  {
    id: 'preset:telegram-cinema-blue',
    name: 'Telegram Cinema Blue',
    khmerName: 'ស្លាកភាពយន្តខៀវ',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2AABEE"/><stop offset="100%" stop-color="#005F99"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g1)"/>
        <circle cx="64" cy="64" r="50" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3"/>
        <polygon points="50,38 94,64 50,90" fill="#ffffff"/>
        <circle cx="94" cy="36" r="10" fill="#FBBF24"/>
      </svg>
    `),
  },
  {
    id: 'preset:crimson-hd-play',
    name: 'Crimson HD Play',
    khmerName: 'ភាពយន្តក្រហម HD',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#7F1D1D"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g2)"/>
        <rect x="24" y="34" width="80" height="60" rx="16" fill="#0F172A" fill-opacity="0.45" stroke="#FCA5A5" stroke-width="3"/>
        <polygon points="54,48 82,64 54,80" fill="#FFFFFF"/>
        <text x="64" y="112" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="16" fill="#FEF08A">HD</text>
      </svg>
    `),
  },
  {
    id: 'preset:gold-vip-crown',
    name: 'Gold VIP Crown',
    khmerName: 'ម្កុដមាស VIP',
    category: 'Gold VIP',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1E293B"/><stop offset="100%" stop-color="#090D16"/></linearGradient>
        <linearGradient id="g3b" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FDE047"/><stop offset="100%" stop-color="#D97706"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g3)"/>
        <circle cx="64" cy="64" r="54" fill="none" stroke="url(#g3b)" stroke-width="4"/>
        <path d="M30 82 L38 46 L54 62 L64 40 L74 62 L90 46 L98 82 Z" fill="url(#g3b)"/>
        <rect x="32" y="86" width="64" height="10" rx="5" fill="#FDE047"/>
      </svg>
    `),
  },
  {
    id: 'preset:clapperboard-studio',
    name: 'Studio Clapperboard',
    khmerName: 'ក្តារថតភាពយន្ត',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#0F172A"/>
        <rect x="26" y="48" width="76" height="50" rx="10" fill="#1E293B" stroke="#38BDF8" stroke-width="3"/>
        <path d="M26 48 L102 36 L104 48 L28 60 Z" fill="#38BDF8"/>
        <polygon points="56,60 80,73 56,86" fill="#FACC15"/>
      </svg>
    `),
  },
  {
    id: 'preset:film-reel-classic',
    name: 'Classic Film Reel',
    khmerName: 'រ៉ូឡូភាពយន្តបុរាណ',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g5" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#334155"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g5)"/>
        <circle cx="64" cy="64" r="42" fill="none" stroke="#F59E0B" stroke-width="6"/>
        <circle cx="64" cy="38" r="9" fill="#FDE68A"/>
        <circle cx="64" cy="90" r="9" fill="#FDE68A"/>
        <circle cx="38" cy="64" r="9" fill="#FDE68A"/>
        <circle cx="90" cy="64" r="9" fill="#FDE68A"/>
        <circle cx="64" cy="64" r="12" fill="#F59E0B"/>
      </svg>
    `),
  },
  {
    id: 'preset:neon-cyber-play',
    name: 'Neon Cyber Play',
    khmerName: 'ណេអុង Cyber Play',
    category: 'Neon',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g6" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#7C3AED"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="#090B1A"/>
        <circle cx="64" cy="64" r="50" fill="none" stroke="url(#g6)" stroke-width="6"/>
        <polygon points="50,40 92,64 50,88" fill="none" stroke="#22D3EE" stroke-width="6" stroke-linejoin="round"/>
        <polygon points="55,49 82,64 55,79" fill="#A855F7"/>
      </svg>
    `),
  },
  {
    id: 'preset:angkor-gold-play',
    name: 'Angkor Gold Cinema',
    khmerName: 'អង្គរមាស ភាពយន្ត',
    category: 'Khmer & Royal',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g7" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#7C2D12"/><stop offset="100%" stop-color="#1C1917"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g7)"/>
        <circle cx="64" cy="64" r="54" fill="none" stroke="#FBBF24" stroke-width="3.5"/>
        <path d="M26 88 L26 70 L40 70 L45 50 L54 50 L59 32 L64 24 L69 32 L74 50 L83 50 L88 70 L102 70 L102 88 Z" fill="#F59E0B"/>
        <polygon points="58,62 76,72 58,82" fill="#1C1917"/>
      </svg>
    `),
  },
  {
    id: 'preset:khmer-lotus-drama',
    name: 'Khmer Lotus Drama',
    khmerName: 'ផ្កាឈូករឿងភាគខ្មែរ',
    category: 'Khmer & Royal',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g8" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#BE185D"/><stop offset="100%" stop-color="#4C0519"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g8)"/>
        <path d="M64 24 C78 44 82 64 64 88 C46 64 50 44 64 24 Z" fill="#FBCFE8"/>
        <path d="M40 44 C56 54 62 70 54 90 C38 80 34 62 40 44 Z" fill="#F472B6"/>
        <path d="M88 44 C72 54 66 70 74 90 C90 80 94 62 88 44 Z" fill="#F472B6"/>
        <polygon points="58,54 75,64 58,74" fill="#831843"/>
      </svg>
    `),
  },
  {
    id: 'preset:emerald-stream-4k',
    name: 'Emerald Stream 4K',
    khmerName: 'ស្ទ្រីមបៃតង 4K',
    category: 'Neon',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g9" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10B981"/><stop offset="100%" stop-color="#064E3B"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g9)"/>
        <polygon points="64,18 104,42 104,86 64,110 24,86 24,42" fill="#022C22" fill-opacity="0.45" stroke="#6EE7B7" stroke-width="3.5"/>
        <text x="64" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="34" fill="#FFFFFF">4K</text>
      </svg>
    `),
  },
  {
    id: 'preset:gold-diamond-hd',
    name: 'Diamond HD Club',
    khmerName: 'ពេជ្រ HD ពិសេស',
    category: 'Gold VIP',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#0B1120"/>
        <polygon points="40,36 88,36 106,58 64,102 22,58" fill="#38BDF8" stroke="#E0F2FE" stroke-width="3"/>
        <polygon points="40,36 64,102 88,36" fill="#0284C7" fill-opacity="0.55"/>
        <polygon points="56,50 76,62 56,74" fill="#FFFFFF"/>
      </svg>
    `),
  },
  {
    id: 'preset:flame-action-movies',
    name: 'Flame Action Hub',
    khmerName: 'រឿងប្រយុទ្ធភ្លើង',
    category: 'Action',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g11" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#991B1B"/><stop offset="100%" stop-color="#111827"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g11)"/>
        <path d="M66 20 C84 40 94 56 90 78 C86 96 74 106 64 106 C46 106 34 92 38 72 C40 60 48 52 50 42 C54 50 58 50 60 38 C62 30 64 24 66 20 Z" fill="#F97316"/>
        <path d="M64 52 C74 64 78 76 74 88 C70 96 58 98 52 88 C48 78 54 66 64 52 Z" fill="#FDE047"/>
        <polygon points="58,66 74,76 58,86" fill="#7C2D12"/>
      </svg>
    `),
  },
  {
    id: 'preset:popcorn-theater',
    name: 'Popcorn Theater',
    khmerName: 'រោងកុនពោតលីង',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#1E1B4B"/>
        <circle cx="48" cy="46" r="14" fill="#FEF08A"/>
        <circle cx="64" cy="40" r="16" fill="#FDE047"/>
        <circle cx="80" cy="46" r="14" fill="#FEF08A"/>
        <path d="M36 52 L92 52 L84 104 L44 104 Z" fill="#DC2626"/>
        <rect x="50" y="52" width="10" height="52" fill="#FFFFFF"/>
        <rect x="68" y="52" width="10" height="52" fill="#FFFFFF"/>
      </svg>
    `),
  },
  {
    id: 'preset:golden-ticket',
    name: 'Golden Cinema Ticket',
    khmerName: 'សំបុត្រកុនមាស',
    category: 'Gold VIP',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#18181B"/>
        <rect x="20" y="40" width="88" height="48" rx="10" fill="#F59E0B"/>
        <circle cx="20" cy="64" r="10" fill="#18181B"/>
        <circle cx="108" cy="64" r="10" fill="#18181B"/>
        <polygon points="54,50 80,64 54,78" fill="#18181B"/>
      </svg>
    `),
  },
  {
    id: 'preset:midnight-star-tv',
    name: 'Star Premiere TV',
    khmerName: 'ផ្កាយភាពយន្ត TV',
    category: 'Gold VIP',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g14" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#312E81"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g14)"/>
        <polygon points="64,18 76,46 106,48 83,68 90,98 64,82 38,98 45,68 22,48 52,46" fill="#FACC15"/>
        <polygon points="58,52 76,63 58,74" fill="#1E1B4B"/>
      </svg>
    `),
  },
  {
    id: 'preset:retro-tv-box',
    name: 'Retro Drama TV',
    khmerName: 'ទូរទស្សន៍រឿងភាគ',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#0F766E"/>
        <line x1="46" y1="24" x2="62" y2="42" stroke="#CCFBF1" stroke-width="4" stroke-linecap="round"/>
        <line x1="82" y1="24" x2="66" y2="42" stroke="#CCFBF1" stroke-width="4" stroke-linecap="round"/>
        <rect x="24" y="42" width="80" height="58" rx="14" fill="#134E4A" stroke="#99F6E4" stroke-width="4"/>
        <polygon points="54,58 78,71 54,84" fill="#5EEAD4"/>
      </svg>
    `),
  },
  {
    id: 'preset:neon-magenta-drama',
    name: 'Neon Magenta Drama',
    khmerName: 'ណេអុងស្វាយរឿងភាគ',
    category: 'Neon',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g16" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EC4899"/><stop offset="100%" stop-color="#6D28D9"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g16)"/>
        <circle cx="64" cy="64" r="40" fill="#111827" fill-opacity="0.4"/>
        <polygon points="52,42 88,64 52,86" fill="#FFFFFF"/>
      </svg>
    `),
  },
  {
    id: 'preset:vip-shield-stream',
    name: 'VIP Shield Stream',
    khmerName: 'ខែលការពារ VIP',
    category: 'Gold VIP',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#0B1324"/>
        <path d="M64 20 L98 34 L98 66 C98 88 82 102 64 110 C46 102 30 88 30 66 L30 34 Z" fill="#1D4ED8" stroke="#60A5FA" stroke-width="4"/>
        <polygon points="54,48 82,64 54,80" fill="#FDE047"/>
      </svg>
    `),
  },
  {
    id: 'preset:dragon-cinema',
    name: 'Dragon Action HD',
    khmerName: 'នាគភាពយន្តចិន-ខ្មែរ',
    category: 'Action',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g18" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#B91C1C"/><stop offset="100%" stop-color="#450A0A"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g18)"/>
        <circle cx="64" cy="64" r="46" fill="none" stroke="#FBBF24" stroke-width="4" stroke-dasharray="10 6"/>
        <text x="64" y="60" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="24" fill="#FDE047">DRAMA</text>
        <text x="64" y="88" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="22" fill="#FFFFFF">HD</text>
      </svg>
    `),
  },
  {
    id: 'preset:samurai-blade-play',
    name: 'Samurai Cinema',
    khmerName: 'សាមូរ៉ៃភាពយន្ត',
    category: 'Action',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#111827"/>
        <circle cx="64" cy="64" r="38" fill="#DC2626"/>
        <line x1="22" y1="102" x2="106" y2="26" stroke="#F8FAFC" stroke-width="6" stroke-linecap="round"/>
        <polygon points="54,48 80,64 54,80" fill="#111827"/>
      </svg>
    `),
  },
  {
    id: 'preset:galaxy-stream',
    name: 'Galaxy Cinema',
    khmerName: 'កាឡាក់ស៊ីភាពយន្ត',
    category: 'Neon',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g20" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#020617"/><stop offset="50%" stop-color="#1E1B4B"/><stop offset="100%" stop-color="#0E7490"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g20)"/>
        <ellipse cx="64" cy="64" rx="50" ry="18" transform="rotate(-24 64 64)" fill="none" stroke="#38BDF8" stroke-width="4"/>
        <circle cx="64" cy="64" r="24" fill="#6366F1"/>
        <polygon points="57,52 77,64 57,76" fill="#FFFFFF"/>
      </svg>
    `),
  },
  {
    id: 'preset:thunder-fast-play',
    name: 'Thunder Fast HD',
    khmerName: 'ផ្លេកបន្ទោរលឿន HD',
    category: 'Action',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#0F172A"/>
        <circle cx="64" cy="64" r="52" fill="none" stroke="#FACC15" stroke-width="4"/>
        <polygon points="72,22 36,68 62,68 54,106 92,58 66,58" fill="#FACC15"/>
      </svg>
    `),
  },
  {
    id: 'preset:royal-blue-khmer',
    name: 'Royal Blue Khmer',
    khmerName: 'រាជវាំងខៀវ-មាស',
    category: 'Khmer & Royal',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g22" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1E3A8A"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g22)"/>
        <polygon points="64,18 110,64 64,110 18,64" fill="none" stroke="#FBBF24" stroke-width="4"/>
        <polygon points="54,46 84,64 54,82" fill="#FBBF24"/>
      </svg>
    `),
  },
  {
    id: 'preset:studio-spotlight',
    name: 'Studio Spotlight',
    khmerName: 'ពន្លឺរោងកុន Studio',
    category: 'Cinema',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="64" fill="#111827"/>
        <polygon points="24,106 58,24 70,24 104,106" fill="#FDE047" fill-opacity="0.22"/>
        <circle cx="64" cy="62" r="28" fill="#0EA5E9"/>
        <polygon points="56,48 80,62 56,76" fill="#FFFFFF"/>
      </svg>
    `),
  },
  {
    id: 'preset:movie-play-badge',
    name: 'Movie Play Badge',
    khmerName: 'ផ្លាកសញ្ញា MP HD',
    category: 'Khmer & Royal',
    svgDataUri: encodeSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs><linearGradient id="g24" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0088CC"/><stop offset="100%" stop-color="#10B981"/></linearGradient></defs>
        <rect width="128" height="128" rx="64" fill="url(#g24)"/>
        <rect x="20" y="20" width="88" height="88" rx="44" fill="#0B1324" fill-opacity="0.35"/>
        <text x="64" y="68" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="32" fill="#FFFFFF">MP</text>
        <text x="64" y="92" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="14" fill="#FDE047">DRAMA HD</text>
      </svg>
    `),
  },
];

const PRESET_MAP = new Map<string, WebsiteLogoPreset>(
  WEBSITE_LOGO_PRESETS.map((preset) => [preset.id, preset])
);

export function resolveWebsiteLogoPreset(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const found = PRESET_MAP.get(trimmed);
  return found ? found.svgDataUri : null;
}
