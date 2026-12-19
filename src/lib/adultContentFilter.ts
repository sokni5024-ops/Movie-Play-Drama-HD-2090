import type { CommunityPost } from '../types/models';

export interface AdultContentCheckResult {
  blocked: boolean;
  reason: string;
  matchedTerms: string[];
}

const ADULT_DOMAINS = [
  'pornhub',
  'xvideos',
  'xnxx',
  'xhamster',
  'redtube',
  'youporn',
  'onlyfans',
  'stripchat',
  'chaturbate',
  'brazzers',
  'spankbang',
  'eporner',
  'tube8',
  'tnaflix',
  'beeg.com',
  'javhd',
  'missav',
  'njav',
  'hanime',
  'nhentai',
  'rule34',
  'livejasmin',
  'myfreecams',
  'cam4.com',
  'fansly',
  'manyvids',
  'porntrex',
  'hqporner',
  'drtuber',
  'txxx.com',
  'vporn',
  '4tube',
  'sex.com',
  'porn.com',
  'xvideo',
  'sexvid',
  'javguru',
  'javfree',
  'javmost',
  'supjav',
  'jable.tv',
  'avgle',
  '91porn',
  '18av',
  'sextb',
];

const ADULT_WORD_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: '18+', regex: /(?:^|[\s\-_([{/])(?:18\+|r18|r-18|nc-17|21\+)(?:$|[\s\-_)\]}.,!?/])/i },
  { label: 'xxx', regex: /(?:^|[\s\-_./([{/])xxx(?:$|[\s\-_./)\]}.,!?])/i },
  { label: 'nsfw', regex: /\bnsfw\b/i },
  { label: 'porn', regex: /\bporn(?:o|ography|hub|star|tube|vid)?\b/i },
  { label: 'hentai', regex: /\bhentai\b/i },
  { label: 'jav', regex: /\b(?:javhd|jav\s*uncensored|uncensored\s*jav|jav\s*movie|jav\s*18)\b/i },
  { label: 'sex video', regex: /\b(?:sex\s*video|sex\s*movie|sex\s*tape|sextape|hardcore\s*sex|live\s*sex|cam\s*sex|free\s*sex|hot\s*sex)\b/i },
  { label: 'nude/naked', regex: /\b(?:nude\s*video|naked\s*girl|strip\s*show|camgirl|cam\s*girl|escort\s*service)\b/i },
  { label: 'explicit', regex: /\b(?:blowjob|handjob|gangbang|creampie|threesome|milf|bdsm|fetish\s*porn|erotic\s*18|adult\s*18|adult\s*video|adult\s*only|only\s*18)\b/i },
  { label: 'profanity-adult', regex: /\b(?:pussy|dildo|vibrator|masturbat\w*|orgasm|cumshot|anal\s*sex|fuck\s*video)\b/i },
];

const KHMER_ADULT_KEYWORDS: string[] = [
  'រឿងសិច',
  'វីដេអូសិច',
  'កុនសិច',
  'រឿងអាសអាភាស',
  'អាសអាភាស',
  '១៨+',
  '១៨បូក',
  '18បូក',
  'រឿង១៨',
  'រឿង18',
  'រួមភេទ',
  'ស្រើបស្រាល',
  'រឿងក្តៅសាច់',
  'វីដេអូអាសអាភាស',
  'សិចសុទ្ធ',
  'កុន១៨',
  'កុន18',
  'លិង្គ',
  'យោនី',
  'ស្រាត',
  'អាក្រាតកាយ',
];

export function isValidExternalHttpUrl(raw: string | undefined | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function checkAdult18PlusContent(fields: {
  title?: string;
  khmerTitle?: string;
  description?: string;
  videoUrl?: string;
  thumbnail?: string;
  userAdTitle?: string;
  userAdUrl?: string;
}): AdultContentCheckResult {
  const matchedSet = new Set<string>();
  const combinedText = [
    fields.title || '',
    fields.khmerTitle || '',
    fields.description || '',
    fields.userAdTitle || '',
  ]
    .join(' ')
    .trim();

  const combinedUrls = [fields.videoUrl || '', fields.thumbnail || '', fields.userAdUrl || '']
    .join(' ')
    .toLowerCase();

  const fullSearchable = `${combinedText} ${combinedUrls}`.toLowerCase();

  for (const domain of ADULT_DOMAINS) {
    if (fullSearchable.includes(domain)) {
      matchedSet.add(domain);
    }
  }

  for (const pattern of ADULT_WORD_PATTERNS) {
    if (pattern.regex.test(combinedText) || pattern.regex.test(combinedUrls)) {
      matchedSet.add(pattern.label);
    }
  }

  for (const khTerm of KHMER_ADULT_KEYWORDS) {
    if (combinedText.includes(khTerm) || fullSearchable.includes(khTerm.toLowerCase())) {
      matchedSet.add(khTerm);
    }
  }

  // Also check decoded URL path segments for hidden adult terms
  for (const rawUrl of [fields.videoUrl, fields.userAdUrl, fields.thumbnail]) {
    if (!rawUrl) continue;
    try {
      const decoded = decodeURIComponent(rawUrl).toLowerCase();
      for (const domain of ADULT_DOMAINS) {
        if (decoded.includes(domain)) matchedSet.add(domain);
      }
      for (const pattern of ADULT_WORD_PATTERNS) {
        if (pattern.regex.test(decoded)) matchedSet.add(pattern.label);
      }
      for (const khTerm of KHMER_ADULT_KEYWORDS) {
        if (decoded.includes(khTerm.toLowerCase())) matchedSet.add(khTerm);
      }
    } catch {
      // ignore malformed URI encoding
    }
  }

  const matchedTerms = Array.from(matchedSet).slice(0, 6);
  if (matchedTerms.length > 0) {
    return {
      blocked: true,
      matchedTerms,
      reason: `ប្រព័ន្ធបានរកឃើញខ្លឹមសារ ឬតំណភ្ជាប់ 18+ / អាសអាភាស (${matchedTerms.join(', ')}) ហើយបាន Block ដោយស្វ័យប្រវត្តិ និងជូនដំណឹងទៅ Admin Manager។`,
    };
  }

  return {
    blocked: false,
    reason: '',
    matchedTerms: [],
  };
}

export function isCommunityPostPubliclyVisible(post: CommunityPost, nowMs = Date.now()): boolean {
  if (!post || post.isAdultBlocked) return false;
  if (post.status === 'approved') return true;
  if (post.status === 'pending_review' && post.reviewEligibleAtMs > 0 && nowMs >= post.reviewEligibleAtMs) {
    return true;
  }
  return false;
}

export function isCommunityPostPendingHold(post: CommunityPost, nowMs = Date.now()): boolean {
  if (!post || post.isAdultBlocked) return false;
  return post.status === 'pending_review' && nowMs < (post.reviewEligibleAtMs || 0);
}

export function getCommunityPostRemainingMinutes(post: CommunityPost, nowMs = Date.now()): number {
  const diffMs = Math.max(0, (post.reviewEligibleAtMs || 0) - nowMs);
  return Math.ceil(diffMs / 60000);
}
