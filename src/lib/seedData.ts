import type {
  AdItem,
  AdRotationConfig,
  AnnouncementItem,
  AnnualCoinGiveawayConfig,
  AnnualSubscriptionDiscountConfig,
  AntiFraudConfig,
  ChannelSettings,
  CoinTopUpPackage,
  ContentProtectionConfig,
  DistroKidPromoCard,
  HumanVerifyGuideConfig,
  HumanVerifyGuidePreset,
  Movie,
  PromoVideoItem,
  SponsorItem,
} from '../types/models';

export const ASSET_IMAGES = {
  channelLogo: '/src/assets/images/channel_logo_cinema_1797343436591.jpg',
  midnightMekong: '/src/assets/images/poster_midnight_mekong_1797343474039.jpg',
  goldenLotus: '/src/assets/images/poster_golden_lotus_1797343436353.jpg',
  skylineHeist: '/src/assets/images/poster_skyline_heist_1797343451280.jpg',
  monsoonLetters: '/src/assets/images/poster_monsoon_letters_1797343440324.jpg',
  sponsorAudio: '/src/assets/images/sponsor_banner_cinema_1797343439025.jpg',
  distroKidPromoSample: '/assets/aistudio/promo_card__1__cb8dfa32.jpg',
} as const;

export const DEFAULT_COIN_DISCOUNT_EVENT = {
  enabled: false,
  title: 'Event បញ្ចុះតម្លៃកាក់មាសប្រចាំខែ',
  startDateIso: '',
  durationHours: 72,
  recurrence: 'monthly_auto' as const,
  cooldownHours: 24,
  targetMode: 'all_coin_movies' as const,
  selectedMovieIds: [] as string[],
  autoRandomEnabled: true,
  randomPickCount: 3,
  randomSeed: 202612,
  discountMode: 'recommended_auto' as const,
  discountPercent: 30,
  discountFixedCoins: 5,
  recommendedMinPercent: 20,
  recommendedMaxPercent: 50,
};

export const RECOMMENDED_COIN_TOPUP_PACKAGES: CoinTopUpPackage[] = [
  {
    id: 'pack_starter',
    label: 'កញ្ចប់ចាប់ផ្តើម (Starter)',
    coins: 50,
    bonusCoins: 0,
    price: 1,
    isRecommended: false,
  },
  {
    id: 'pack_popular',
    label: 'កញ្ចប់ពេញនិយម (Popular)',
    coins: 150,
    bonusCoins: 20,
    price: 3,
    isRecommended: true,
  },
  {
    id: 'pack_pro',
    label: 'កញ្ចប់សន្សំសំចៃ (Super Value)',
    coins: 300,
    bonusCoins: 60,
    price: 5,
    isRecommended: false,
  },
  {
    id: 'pack_mega',
    label: 'កញ្ចប់ធំពិសេស (Mega Pack)',
    coins: 700,
    bonusCoins: 150,
    price: 10,
    isRecommended: false,
  },
];

export const DEFAULT_ANTI_FRAUD_CONFIG: AntiFraudConfig = {
  enabled: true,
  blockSameFingerprint: true,
  blockSameIp: true,
  blockVpnProxy: true,
  blockVpsDatacenter: true,
  blockBotHeadless: true,
  autoWarnOnFraud: true,
  maxWarningsBeforeBlock: 2,
  defaultWarningMessage:
    'ប្រព័ន្ធការពារសុវត្ថិភាពបានរកឃើញការប្រើប្រាស់ឧបករណ៍ដដែល IP ដដែល ឬ VPN/VPS ដើម្បីក្លែងបន្លំទទួលកាក់មាស។ ប្រព័ន្ធមិនផ្តល់កាក់មាសទេ — សូមគោរពគោលការណ៍របស់ Website។',
};

export const DEFAULT_CONTENT_PROTECTION: ContentProtectionConfig = {
  enabled: true,
  blockDownloadTools: true,
  blockScreenCapture: true,
  blockAdBypass: true,
  useProtectedPlayer: true,
  dynamicWatermarkEnabled: true,
  notifyAdminOnViolation: true,
  notifyUserWarning: true,
  autoLockAfterViolations: 3,
  warningMessage:
    'ប្រព័ន្ធការពារសុវត្ថិភាពបានរកឃើញការព្យាយាមទាញយកវីដេអូ ថតអេក្រង់ ឬ Bypass! សកម្មភាពនេះត្រូវបានរារាំង និងរាយការណ៍ទៅ Admin Manager ដោយស្វ័យប្រវត្តិ។',
};

export const RECOMMENDED_PROTECTION_PRESETS: Array<{
  id: 'standard' | 'maximum' | 'gentle';
  label: string;
  badge: string;
  description: string;
  config: ContentProtectionConfig;
}> = [
  {
    id: 'standard',
    label: 'Standard Shield (ណែនាំ · Recommended)',
    badge: 'Recommended',
    description:
      'ការពារ Tools Download, ការពារថតអេក្រង់ (PrintScreen / Privacy Curtain), ការពារ Bypass, Watermark លេខកាបូប និងជូនដំណឹង Admin ភ្លាមៗ។',
    config: { ...DEFAULT_CONTENT_PROTECTION },
  },
  {
    id: 'maximum',
    label: 'Maximum Fortress (ការពារកម្រិតខ្ពស់បំផុត)',
    badge: 'Strict',
    description:
      'បិទសិទ្ធិមើលភ្លាមៗក្រោយល្មើស ២ ដង (Auto-Lock) បើក Watermark ពេញអេក្រង់ និងជូនដំណឹង Admin រាល់ការព្យាយាម។',
    config: {
      ...DEFAULT_CONTENT_PROTECTION,
      autoLockAfterViolations: 2,
      warningMessage:
        'ការព្រមានកម្រិតខ្ពស់៖ ហាមប្រើកម្មវិធីទាញយកវីដេអូ ថតអេក្រង់ ឬ Bypass! ប្រព័ន្ធបានកត់ត្រា Device & IP របស់អ្នកផ្ញើទៅ Admin Manager រួចរាល់។',
    },
  },
  {
    id: 'gentle',
    label: 'Balanced Viewer Mode (ការពារស្រាល)',
    badge: 'Light',
    description:
      'ការពារ Bypass និង Tools Download ដោយអនុញ្ញាតឱ្យព្រមានដល់ ៥ ដង មុននឹងចាក់សោបណ្តោះអាសន្ន។',
    config: {
      ...DEFAULT_CONTENT_PROTECTION,
      dynamicWatermarkEnabled: false,
      autoLockAfterViolations: 5,
    },
  },
];

export const DEFAULT_AD_ROTATION_CONFIG: AdRotationConfig = {
  enabled: true,
  intervalMinutes: 5,
  mode: 'random',
  applyToAds: true,
  applyToSponsors: true,
  applyToDistroKid: true,
  rotateImages: true,
  rotateLinks: true,
};

export const RECOMMENDED_AD_ROTATION_PRESETS: Array<{
  label: string;
  minutes: number;
  badge?: string;
}> = [
  { label: '1 នាទី', minutes: 1 },
  { label: '3 នាទី', minutes: 3 },
  { label: '5 នាទី (ណែនាំ)', minutes: 5, badge: 'Recommended' },
  { label: '10 នាទី', minutes: 10 },
  { label: '15 នាទី', minutes: 15 },
  { label: '30 នាទី', minutes: 30 },
];

export const DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT: AnnualSubscriptionDiscountConfig = {
  enabled: true,
  title: 'Event បញ្ចុះតម្លៃ VIP ប្រចាំខែចុងឆ្នាំ (End-of-Year Monthly VIP Sale)',
  discountMode: 'recommended_auto',
  customPercent: 35,
  randomMinPercent: 20,
  randomMaxPercent: 50,
  durationHours: 24,
  eventMonth: 12,
  eventDay: 31,
  eventHour: 12,
  eventMinute: 0,
  randomSeed: 20261231,
};

export const RECOMMENDED_ANNUAL_SUB_PRESETS: Array<{
  id: string;
  label: string;
  badge: string;
  description: string;
  patch: Partial<AnnualSubscriptionDiscountConfig>;
}> = [
  {
    id: 'year_end_recommended',
    label: 'ចុងឆ្នាំ ម៉ោង 12 ថ្ងៃត្រង់ · Random 20%–50% (ណែនាំ)',
    badge: 'Recommended',
    description: 'ចាប់ផ្តើម 31 ធ្នូ ម៉ោង 12:00 PM (24 ម៉ោង) — ប្រព័ន្ធ Random % បញ្ចុះតម្លៃស្វ័យប្រវត្តិរៀងរាល់ឆ្នាំ។',
    patch: {
      enabled: true,
      discountMode: 'recommended_auto',
      randomMinPercent: 20,
      randomMaxPercent: 50,
      durationHours: 24,
      eventMonth: 12,
      eventDay: 31,
      eventHour: 12,
      eventMinute: 0,
    },
  },
  {
    id: 'year_end_mega_50',
    label: 'ចុងឆ្នាំបញ្ចុះ 50% ពេញ (48 ម៉ោង)',
    badge: 'Mega Sale',
    description: 'បញ្ចុះតម្លៃ VIP ប្រចាំខែ 50% ពេញចាប់ពី 31 ធ្នូ ម៉ោង 12:00 ថ្ងៃត្រង់ រហូតដល់ចូលឆ្នាំថ្មី។',
    patch: {
      enabled: true,
      discountMode: 'custom_percent',
      customPercent: 50,
      durationHours: 48,
      eventMonth: 12,
      eventDay: 31,
      eventHour: 12,
      eventMinute: 0,
    },
  },
  {
    id: 'year_end_mystery',
    label: 'Mystery Random 15%–60% (36 ម៉ោង)',
    badge: 'Random',
    description: 'Random អត្រាបញ្ចុះតម្លៃចៃដន្យពី 15% ដល់ 60% ជារៀងរាល់ឆ្នាំថ្មី។',
    patch: {
      enabled: true,
      discountMode: 'random_range',
      randomMinPercent: 15,
      randomMaxPercent: 60,
      durationHours: 36,
      eventMonth: 12,
      eventDay: 31,
      eventHour: 12,
      eventMinute: 0,
    },
  },
];

export const DEFAULT_ANNUAL_COIN_GIVEAWAY: AnnualCoinGiveawayConfig = {
  enabled: true,
  title: 'កម្មវិធីចែកកាក់មាសប្រចាំឆ្នាំចុងឆ្នាំ (Annual Year-End Gold Coin Giveaway)',
  totalPoolCoins: 1000,
  winnerCount: 20,
  minCoinsPerWinner: 10,
  eventMonth: 12,
  eventDay: 31,
  eventHour: 12,
  eventMinute: 0,
  autoRunOnOpen: true,
  messageTemplate:
    'អបអរសាទរឆ្នាំថ្មី! អ្នកជាអ្នកឈ្នះរង្វាន់ចែកកាក់មាសប្រចាំឆ្នាំដោយចៃដន្យ — ចុចទទួលយកកាក់មាសឥឡូវនេះ!',
};

export const RECOMMENDED_ANNUAL_GIVEAWAY_PRESETS: Array<{
  id: string;
  label: string;
  badge: string;
  pool: number;
  winners: number;
  minCoins: number;
}> = [
  { id: 'starter', label: '500 កាក់ · 10 នាក់', badge: 'Starter', pool: 500, winners: 10, minCoins: 10 },
  { id: 'standard', label: '1,000 កាក់ · 20 នាក់ (ណែនាំ)', badge: 'Recommended', pool: 1000, winners: 20, minCoins: 10 },
  { id: 'mega', label: '5,000 កាក់ · 50 នាក់', badge: 'Mega', pool: 5000, winners: 50, minCoins: 20 },
  { id: 'grand', label: '10,000 កាក់ · 100 នាក់', badge: 'Grand', pool: 10000, winners: 100, minCoins: 25 },
];

export const DEFAULT_HUMAN_VERIFY_GUIDE: HumanVerifyGuideConfig = {
  enabled: true,
  preset: 'character_guide',
  customSymbol: '👇',
  customImageUrl: '',
  khmerHeadline: 'សូមចុចប្រអប់ Verify ក្នុងផ្ទាំង Ads ខាងក្រោម!',
  khmerCondition: '១. ចុចប្រអប់ [ ] Verify ក្នុងផ្ទាំង Ads ខាងក្រោម → ២. រង់ចាំគ្រប់ {seconds} វិនាទី → ៣. ចុច Back ទៅមើលរឿង',
  englishHeadline: 'Tap the Verify box INSIDE the Ad below!',
  englishCondition: '1. Click Verify inside the Ad box below → 2. Wait {seconds} seconds → 3. Tap Back to continue',
};

export const HUMAN_VERIFY_GUIDE_PRESETS: Array<{
  id: HumanVerifyGuidePreset;
  category: 'character' | 'symbol' | 'custom';
  labelKh: string;
  labelEn: string;
  previewBadge: string;
}> = [
  {
    id: 'character_guide',
    category: 'character',
    labelKh: 'តួអង្គអ្នកណែនាំ',
    labelEn: 'Cinema Guide',
    previewBadge: 'Recommended',
  },
  {
    id: 'character_robot',
    category: 'character',
    labelKh: 'តួអង្គមនុស្សយន្តសុវត្ថិភាព',
    labelEn: 'Security Bot',
    previewBadge: 'Character',
  },
  {
    id: 'character_detective',
    category: 'character',
    labelKh: 'តួអង្គអ្នកត្រួតពិនិត្យ',
    labelEn: 'Inspector',
    previewBadge: 'Character',
  },
  {
    id: 'symbol_pointer',
    category: 'symbol',
    labelKh: 'និមិត្តសញ្ញាដៃចង្អុល',
    labelEn: 'Pointing Hand',
    previewBadge: 'Symbol',
  },
  {
    id: 'symbol_shield',
    category: 'symbol',
    labelKh: 'និមិត្តសញ្ញាខែលសុវត្ថិភាព',
    labelEn: 'Shield Arrow',
    previewBadge: 'Symbol',
  },
  {
    id: 'symbol_target',
    category: 'symbol',
    labelKh: 'និមិត្តសញ្ញាព្រួញគោលដៅ',
    labelEn: 'Target Pointer',
    previewBadge: 'Symbol',
  },
  {
    id: 'custom_symbol',
    category: 'custom',
    labelKh: 'កំណត់ Emoji / និមិត្តសញ្ញាសេរី',
    labelEn: 'Custom Symbol',
    previewBadge: 'Free',
  },
  {
    id: 'custom_image',
    category: 'custom',
    labelKh: 'រូបតួអង្គផ្ទាល់ខ្លួន (URL / Upload)',
    labelEn: 'Custom Character',
    previewBadge: 'Free',
  },
];

export interface AntiFraudPreset {
  id: 'balanced' | 'strict' | 'wifi_friendly';
  label: string;
  badge: string;
  description: string;
  config: AntiFraudConfig;
}

export const RECOMMENDED_ANTI_FRAUD_PRESETS: AntiFraudPreset[] = [
  {
    id: 'balanced',
    label: 'Standard Balanced (ណែនាំ · Recommended)',
    badge: 'Recommended',
    description:
      'ចាប់ Device ទូរស័ព្ទ/Computer/Laptop, Browser Fingerprint, IP ដដែល, VPN, VPS និង Bot/Headless ទាំងអស់ ជាមួយការព្រមានស្វ័យប្រវត្តិ។',
    config: { ...DEFAULT_ANTI_FRAUD_CONFIG },
  },
  {
    id: 'strict',
    label: 'Strict Fortress (ការពារកម្រិតខ្ពស់បំផុត)',
    badge: 'Strict',
    description:
      'ទប់ស្កាត់តឹងរ៉ឹងបំផុត ព្រមានតែ ១ ដងបិទសិទ្ធិ Invite ភ្លាមៗ សម្រាប់ការពារ Farm កាក់មាសទ្រង់ទ្រាយធំ។',
    config: {
      ...DEFAULT_ANTI_FRAUD_CONFIG,
      maxWarningsBeforeBlock: 1,
      defaultWarningMessage:
        'ការព្រមានកម្រិតខ្ពស់៖ ប្រព័ន្ធបានរកឃើញការក្លែងបន្លំ Invite Friends (Device/Browser/IP/VPN/VPS)។ កាក់មាសត្រូវបានបដិសេធ ហើយគណនីរបស់អ្នកត្រូវបានរាយការណ៍ទៅ Admin Manager។',
    },
  },
  {
    id: 'wifi_friendly',
    label: 'Wi-Fi Friendly (អនុញ្ញាត Wi-Fi ផ្ទះដូចគ្នា)',
    badge: 'Light',
    description:
      'ចាប់ Device/Browser Fingerprint, VPN, VPS និង Bot តែអនុញ្ញាតឧបករណ៍ផ្សេងគ្នាដែលប្រើ Wi-Fi IP ដូចគ្នាក្នុងផ្ទះតែមួយ។',
    config: {
      ...DEFAULT_ANTI_FRAUD_CONFIG,
      blockSameIp: false,
      maxWarningsBeforeBlock: 3,
    },
  },
];

export const RECOMMENDED_WARNING_TEMPLATES: Array<{
  id: string;
  label: string;
  severity: 'info' | 'warning' | 'danger';
  message: string;
}> = [
  {
    id: 'warn_first_policy',
    label: 'ការព្រមានលើកទី១ (ណែនាំ · Recommended)',
    severity: 'warning',
    message:
      'សូមគោរពគោលការណ៍ Website! ប្រព័ន្ធបានរកឃើញការព្យាយាម Invite ខ្លួនឯង ឬប្រើ Browser/Device ដដែល។ ប្រព័ន្ធមិនផ្តល់កាក់មាសទេ ហើយប្រសិនបើបន្តធ្វើទៀត កាបូបរបស់អ្នកនឹងត្រូវបិទសិទ្ធិ។',
  },
  {
    id: 'warn_vpn_vps',
    label: 'ព្រមានការប្រើ VPN / Proxy / VPS',
    severity: 'warning',
    message:
      'ប្រព័ន្ធបានរកឃើញការប្រើប្រាស់ VPN, Proxy ឬ VPS/Cloud Server ដើម្បីក្លែងបន្លំយកកាក់មាស។ សូមបិទ VPN/Proxy ហើយប្រើអ៊ីនធឺណិតពិតប្រាកដដើម្បីទទួលបានកាក់មាសត្រឹមត្រូវ។',
  },
  {
    id: 'warn_final_block',
    label: 'ព្រមានចុងក្រោយ — បិទសិទ្ធិ Invite & កាត់កាក់',
    severity: 'danger',
    message:
      'គណនីកាបូបរបស់អ្នកត្រូវបានដាក់កម្រិតដោយ Admin Manager ដោយសារល្មើសគោលការណ៍ក្លែងបន្លំប្រព័ន្ធ Invite Friends។ សូមទាក់ទង Admin ប្រសិនបើអ្នកគិតថាមានការយល់ច្រឡំ។',
  },
  {
    id: 'warn_frozen_wallet',
    label: 'បង្កកកាបូបកាក់មាសជាបណ្តោះអាសន្ន',
    severity: 'danger',
    message:
      'កាបូបកាក់មាសរបស់អ្នកត្រូវបានបង្កកជាបណ្តោះអាសន្នដោយ Admin ដោយសារសកម្មភាពក្លែងបន្លំធ្ងន់ធ្ងរ (Farm កាក់មាស / Bot / VPS)។',
  },
];

export const DEFAULT_CHANNEL_SETTINGS: ChannelSettings = {
  channelName: 'Movie Play Drama HD',
  channelHandle: '@movieplaydramahd',
  channelDescription:
    'Official Khmer & Asian Cinema Channel · Full HD Google Drive & TeraBox links · Daily new episodes & VIP instant access.',
  channelLogo: ASSET_IMAGES.channelLogo,
  subscriberCountLabel: '',
  supportLink: 'https://t.me/movieplaydramahd',
  supportQrUrl: '',
  preLinkCountdownSeconds: 10,
  autoRedirectAfterCountdown: false,
  preLinkStep2Enabled: true,
  preLinkTimerSplitMode: 'auto_50_50',
  preLinkStep2Seconds: 10,
  preLinkRequireScroll: true,
  preLinkStep2FallbackUrl: '',
  preLinkHumanVerifyMode: 'always_require',
  preLinkHumanVerifyWaitSeconds: 10,
  humanVerifyGuide: DEFAULT_HUMAN_VERIFY_GUIDE,
  publicChannelUrl: '',
  showDirectWatchButtons: false,
  dailyVipPrice: 1,
  dailyVipCurrency: 'USD',
  dailyVipDurationHours: 24,
  monthlyVipPrice: 5,
  monthlyVipCurrency: 'USD',
  monthlyVipDurationDays: 30,
  paymentQrUrl: '',
  paymentAccountName: 'MOVIE PLAY DRAMA HD (ABA / KHQR)',
  paymentInstructions:
    'Scan KHQR with ABA, ACLEDA, Wing, or any Bakong app. Upload your transfer screenshot below — VIP unlocks automatically once approved.',
  safeModeEnabled: false,
  safeModeAutoThreshold: 85,
  cacheTtlMinutes: 20,
  backupFrequency: 'daily',
  referralEnabled: true,
  referralRewardCoins: 10,
  referralWelcomeCoins: 0,
  coinLabel: 'កាក់មាស',
  coinDiscountEvent: DEFAULT_COIN_DISCOUNT_EVENT,
  coinTopUpEnabled: true,
  coinTopUpCurrency: 'USD',
  coinTopUpPackages: RECOMMENDED_COIN_TOPUP_PACKAGES,
  coinTopUpCustomRatePerUnit: 50,
  coinTopUpMinCustomCoins: 25,
  adRewardEnabled: true,
  adRewardCoinsPerClick: 0.05,
  adRewardDailyLimit: 10,
  adRewardCooldownSeconds: 15,
  adRewardMinViewSeconds: 5,
  adRewardRandomConfig: {
    enabled: true,
    scheduleMode: 'daily_weekly',
    minCoins: 0.001,
    maxCoins: 0.05,
    luckCurve: 'conservative',
    customValues: [0.001, 0.002, 0.003, 0.01, 0.02, 0.03, 0.04, 0.05],
    dailyVarianceEnabled: true,
    weeklyBoostEnabled: true,
    randomSeed: 777,
  },
  antiFraudConfig: DEFAULT_ANTI_FRAUD_CONFIG,
  contentProtection: DEFAULT_CONTENT_PROTECTION,
  adRotationConfig: DEFAULT_AD_ROTATION_CONFIG,
  communityEnabled: true,
  communityDailyLimit: 2,
  communityReviewMinutes: 60,
  annualSubscriptionDiscount: DEFAULT_ANNUAL_SUBSCRIPTION_DISCOUNT,
  annualCoinGiveaway: DEFAULT_ANNUAL_COIN_GIVEAWAY,
  videoDownloaderConfig: {
    enabled: true,
    isHidden: false,
    title: 'NTB Downloader',
    subtitle: 'ឧបករណ៍ទាញយកវីដេអូសុវត្ថិភាព · Protected Tool',
    buttonLabel: 'Downloader',
    accessMode: 'public',
    pinHash: '',
    hideUrlBar: true,
    stripAssistantParams: true,
    blockContextMenu: true,
    blurOnInactive: true,
    showInHeader: true,
    showInSidebar: true,
    privacyNotice:
      'តំណប្រភព និងទិន្នន័យឯកជនភាពត្រូវបានការពារ និងលាក់បាំងដោយប្រព័ន្ធ Privacy Shield។',
  },
};

export const STARTER_MOVIES: Array<Omit<Movie, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'movie_golden_lotus',
    title: 'The Golden Lotus Dynasty',
    khmerTitle: 'រឿងភាគ ផ្កាឈូកមាស',
    description:
      'Set in an ancient sandstone court along the river basin, a royal archivist uncovers a hidden succession decree that threatens to divide two noble houses. Full Khmer dubbed & English subtitles.',
    thumbnail: ASSET_IMAGES.goldenLotus,
    type: 'series',
    category: 'Historical Drama',
    tags: ['Khmer Dub', 'Historical', '4K HDR', 'Series'],
    year: 2026,
    quality: '1080p Full HD',
    isVipOnly: false,
    isPinned: true,
    provider: 'google_drive',
    primaryUrl: 'https://drive.google.com/file/d/1GoldenLotusEp01/view',
    backupUrl: 'https://terabox.com/s/1GoldenLotusBackup01',
    episodes: [
      {
        id: 'ep_gl_1',
        episodeNumber: 1,
        title: 'រឿងភាគ ក១ — The Imperial Seal',
        primaryUrl: 'https://drive.google.com/file/d/1GoldenLotusEp01/view',
        backupUrl: 'https://terabox.com/s/1GoldenLotusEp01',
        provider: 'google_drive',
        duration: '48m',
        isVipOnly: false,
      },
      {
        id: 'ep_gl_2',
        episodeNumber: 2,
        title: 'រឿងភាគ ក២ — Lanterns at Dusk',
        primaryUrl: 'https://drive.google.com/file/d/1GoldenLotusEp02/view',
        backupUrl: 'https://terabox.com/s/1GoldenLotusEp02',
        provider: 'google_drive',
        duration: '51m',
        isVipOnly: false,
      },
      {
        id: 'ep_gl_3',
        episodeNumber: 3,
        title: 'រឿងភាគ ក៣ — Oath of the Courtyard',
        primaryUrl: 'https://terabox.com/s/1GoldenLotusEp03',
        backupUrl: 'https://drive.google.com/file/d/1GoldenLotusEp03/view',
        provider: 'terabox',
        duration: '49m',
        isVipOnly: true,
      },
      {
        id: 'ep_gl_4',
        episodeNumber: 4,
        title: 'រឿងភាគ ក៤ — The Northern Envoy (VIP Early Access)',
        primaryUrl: 'https://drive.google.com/file/d/1GoldenLotusEp04/view',
        backupUrl: 'https://terabox.com/s/1GoldenLotusEp04',
        provider: 'google_drive',
        duration: '54m',
        isVipOnly: true,
      },
    ],
    views: 0,
  },
  {
    id: 'movie_midnight_mekong',
    title: 'Midnight on the Mekong',
    khmerTitle: 'រឿង រាត្រីមេគង្គ',
    description:
      'During a monsoon blackout on the Phnom Penh riverfront, a veteran investigator races through rain-slicked alleys to trace a vanished shipping manifest before dawn.',
    thumbnail: ASSET_IMAGES.midnightMekong,
    type: 'movie',
    category: 'Crime Thriller',
    tags: ['Neo-Noir', 'Khmer Sub', 'Full Movie'],
    year: 2026,
    quality: '4K BluRay',
    isVipOnly: false,
    isPinned: false,
    provider: 'google_drive',
    primaryUrl: 'https://drive.google.com/file/d/1MidnightMekongFull/view',
    backupUrl: 'https://terabox.com/s/1MidnightMekongFull',
    episodes: [],
    views: 0,
  },
  {
    id: 'movie_skyline_protocol',
    title: 'Skyline Protocol',
    khmerTitle: 'រឿង ប្រតិបត្តិការលើមេឃ',
    description:
      'An elite aviation extraction unit has ninety minutes to intercept an encrypted satellite relay perched atop a rain-lashed financial tower. Direct high-speed TeraBox & Google Drive mirrors.',
    thumbnail: ASSET_IMAGES.skylineHeist,
    type: 'movie',
    category: 'Action',
    tags: ['Action', 'VIP Exclusive', 'Dolby Atmos'],
    year: 2026,
    quality: '4K Remux',
    isVipOnly: true,
    isPinned: false,
    provider: 'terabox',
    primaryUrl: 'https://terabox.com/s/1SkylineProtocol4K',
    backupUrl: 'https://drive.google.com/file/d/1SkylineProtocol4K/view',
    episodes: [],
    views: 0,
  },
  {
    id: 'movie_monsoon_letters',
    title: 'Monsoon Letters',
    khmerTitle: 'រឿងភាគ សំបុត្ររដូវវស្សា',
    description:
      'Two architects separated by a decade reconnect through unsent letters discovered in a quiet corner coffeehouse every rainy season.',
    thumbnail: ASSET_IMAGES.monsoonLetters,
    type: 'series',
    category: 'Romance',
    tags: ['Romance', 'Khmer Sub', 'Ongoing'],
    year: 2025,
    quality: '1080p WEB-DL',
    isVipOnly: false,
    isPinned: false,
    provider: 'google_drive',
    primaryUrl: 'https://drive.google.com/file/d/1MonsoonLettersEp01/view',
    backupUrl: 'https://terabox.com/s/1MonsoonLettersEp01',
    episodes: [
      {
        id: 'ep_ml_1',
        episodeNumber: 1,
        title: 'រឿងភាគ ខ១ — First Rain in October',
        primaryUrl: 'https://drive.google.com/file/d/1MonsoonLettersEp01/view',
        backupUrl: 'https://terabox.com/s/1MonsoonLettersEp01',
        provider: 'google_drive',
        duration: '44m',
        isVipOnly: false,
      },
      {
        id: 'ep_ml_2',
        episodeNumber: 2,
        title: 'រឿងភាគ ខ២ — The Teak Table Note',
        primaryUrl: 'https://terabox.com/s/1MonsoonLettersEp02',
        backupUrl: 'https://drive.google.com/file/d/1MonsoonLettersEp02/view',
        provider: 'terabox',
        duration: '46m',
        isVipOnly: false,
      },
      {
        id: 'ep_ml_3',
        episodeNumber: 3,
        title: 'រឿងភាគ ខ៣ — Last Train South',
        primaryUrl: 'https://drive.google.com/file/d/1MonsoonLettersEp03/view',
        backupUrl: 'https://terabox.com/s/1MonsoonLettersEp03',
        provider: 'google_drive',
        duration: '47m',
        isVipOnly: true,
      },
    ],
    views: 0,
  },
];

export const STARTER_ADS: Array<Omit<AdItem, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'ad_prelink_cinema',
    title: 'Upgrade to VIP — Instant Direct Links & Zero Wait',
    imageUrl: ASSET_IMAGES.sponsorAudio,
    targetUrl: '#vip',
    ctaText: 'Unlock VIP Pass',
    sizePreset: 'full_width',
    customWidth: 0,
    customHeight: 0,
    placement: 'pre_link',
    inFeedInterval: 3,
    cssAnimation: 'shimmer',
    isActive: true,
    startDate: '',
    endDate: '',
    clicks: 0,
  },
  {
    id: 'ad_infeed_audio',
    title: 'KlangLab Studio Audio — Lossless Home Theater DAC',
    imageUrl: ASSET_IMAGES.sponsorAudio,
    targetUrl: 'https://example.com/klanglab-audio',
    ctaText: 'Explore Gear',
    sizePreset: '728x90',
    customWidth: 728,
    customHeight: 90,
    placement: 'in_feed',
    inFeedInterval: 2,
    cssAnimation: 'subtle_pulse',
    isActive: true,
    startDate: '',
    endDate: '',
    clicks: 0,
  },
];

export const STARTER_SPONSORS: Array<Omit<SponsorItem, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'sponsor_klanglab',
    name: 'KlangLab Cinema Audio',
    tagline: 'Studio reference headphones & DACs built for late-night movie marathons.',
    tier: 'platinum',
    imageUrl: ASSET_IMAGES.sponsorAudio,
    targetUrl: 'https://example.com/klanglab',
    sizePreset: 'full_width',
    customWidth: 0,
    customHeight: 0,
    placement: 'pre_link',
    inFeedInterval: 3,
    isActive: true,
    clicks: 0,
  },
];

export const STARTER_PROMO_VIDEOS: Array<Omit<PromoVideoItem, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'promo_autumn_slate',
    title: '2026 Khmer & Asian Cinema Lineup Preview',
    description: 'Watch our upcoming 4K releases arriving weekly on Google Drive & TeraBox.',
    videoUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    embedUrl: 'https://www.youtube.com/embed/aqz-KE-bpKQ',
    thumbnailUrl: ASSET_IMAGES.skylineHeist,
    placement: 'both',
    isActive: true,
    clicks: 0,
  },
];

export const STARTER_DISTROKID_CARDS: Array<Omit<DistroKidPromoCard, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'dk_promo_featured_1',
    title: 'New Release — Listen Now on All Platforms',
    artistName: 'DistroKid Release',
    badgeText: 'NEW RELEASE',
    ctaText: 'Listen Now / DistroKid Link',
    imageUrl: ASSET_IMAGES.distroKidPromoSample,
    aspectRatio: '9:16',
    customWidth: 0,
    customHeight: 0,
    primaryUrl: 'https://distrokid.com/hyperfollow/',
    spotifyUrl: 'https://open.spotify.com/',
    appleMusicUrl: 'https://music.apple.com/',
    youtubeUrl: 'https://www.youtube.com/',
    placement: 'all',
    inFeedInterval: 3,
    cssAnimation: 'shimmer',
    startDate: '',
    endDate: '',
    isActive: true,
    clicks: 0,
  },
];

export const STARTER_ANNOUNCEMENTS: Array<Omit<AnnouncementItem, 'createdAt'>> = [
  {
    id: 'ann_welcome_1',
    title: 'New Episode: រឿងភាគ ផ្កាឈូកមាស Ep 1–4 Live',
    message: 'Google Drive & TeraBox 1080p links are now live. Episodes 3 & 4 are available in early access for Daily & Monthly VIP members.',
    kind: 'new_episode',
    movieId: 'movie_golden_lotus',
  },
  {
    id: 'ann_vip_instant',
    title: 'Instant KHQR VIP Unlock Now Active',
    message: 'No account needed — scan the channel QR, upload your transfer receipt, and your browser unlocks automatically once approved.',
    kind: 'vip_promo',
    movieId: '',
  },
];
