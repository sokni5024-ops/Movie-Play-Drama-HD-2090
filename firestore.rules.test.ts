/**
 * Security Rules Verification Spec — "Dirty Dozen" Adversarial Payloads
 * Intended for verification against the Firestore Rules Emulator (`firebase emulators:exec`).
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  collection: string;
  docId?: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated movie creation rejected',
    collection: 'movies',
    docId: 'hack_movie_1',
    operation: 'create',
    auth: null,
    payload: { title: 'Injected', type: 'movie', category: 'Action', isVipOnly: false, isPinned: false, views: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow field injection during public view increment rejected',
    collection: 'movies',
    docId: 'movie_1',
    operation: 'update',
    auth: null,
    payload: { views: 2, isVipOnly: false, ghostField: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'View counter jump (+9999) rejected',
    collection: 'movies',
    docId: 'movie_1',
    operation: 'update',
    auth: null,
    payload: { views: 10000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Self-approved VIP request on create rejected',
    collection: 'vip_requests',
    docId: 'req_self_approve',
    operation: 'create',
    auth: null,
    payload: {
      deviceId: 'dev_attacker123',
      planType: 'monthly',
      amount: 5,
      currency: 'USD',
      receiptImage: 'data:image/jpeg;base64,abc',
      status: 'approved',
      vipCode: 'VIP-9999-AA',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Unauthenticated list scraping of vip_requests rejected',
    collection: 'vip_requests',
    operation: 'list',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Unauthenticated update of vip_request status rejected',
    collection: 'vip_requests',
    docId: 'req_existing',
    operation: 'update',
    auth: null,
    payload: { status: 'approved', vipCode: 'VIP-1234-XX' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Unauthenticated enumeration of vip_passes rejected',
    collection: 'vip_passes',
    operation: 'list',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Unauthenticated forgery of vip_passes rejected',
    collection: 'vip_passes',
    docId: 'VIP-FREE-99',
    operation: 'create',
    auth: null,
    payload: {
      vipCode: 'VIP-FREE-99',
      deviceId: 'dev_attacker123',
      planType: 'monthly',
      status: 'active',
      expiresAtMs: Date.now() + 86400000 * 365,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Email spoofing with email_verified=false rejected',
    collection: 'settings',
    docId: 'channel',
    operation: 'update',
    auth: { uid: 'spoofed', email: 'thaxjin168@gmail.com', email_verified: false },
    payload: { channelName: 'Hijacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'ID poisoning with invalid chars/length rejected',
    collection: 'vip_requests',
    docId: '../../evil$id$' + 'a'.repeat(200),
    operation: 'create',
    auth: null,
    payload: { status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Oversized receipt payload (>450KB) rejected',
    collection: 'vip_requests',
    docId: 'req_oversized',
    operation: 'create',
    auth: null,
    payload: {
      deviceId: 'dev_attacker123',
      planType: 'daily',
      amount: 1,
      currency: 'USD',
      receiptImage: 'x'.repeat(500000),
      status: 'pending',
      vipCode: '',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Client-forged timestamp on vip_request create rejected',
    collection: 'vip_requests',
    docId: 'req_forged_time',
    operation: 'create',
    auth: null,
    payload: {
      deviceId: 'dev_attacker123',
      planType: 'daily',
      amount: 1,
      currency: 'USD',
      receiptImage: 'data:image/jpeg;base64,abc',
      status: 'pending',
      vipCode: '',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
];
