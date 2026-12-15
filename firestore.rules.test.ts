/**
 * Phase 0 Security Verification Specification for TimeOut: Warthog Firestore Rules.
 * Covers positive and negative assertions across /leaderboard and /pilotProfiles.
 */
export interface RuleTestCase {
  name: string;
  collection: 'leaderboard' | 'pilotProfiles' | 'other';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; emailVerified: boolean } | null;
  expected: 'ALLOW' | 'DENY';
  rationale: string;
}

export const FIRESTORE_RULE_TEST_CASES: RuleTestCase[] = [
  {
    name: 'Anonymous user can list public leaderboard entries filtered by isPublic == true',
    collection: 'leaderboard',
    operation: 'list',
    auth: null,
    expected: 'ALLOW',
    rationale: 'Global standings contain zero PII and require resource.data.isPublic == true',
  },
  {
    name: 'Anonymous user cannot create a leaderboard entry',
    collection: 'leaderboard',
    operation: 'create',
    auth: null,
    expected: 'DENY',
    rationale: 'All writes require authenticated, email-verified accounts',
  },
  {
    name: 'Unverified user cannot create a leaderboard entry',
    collection: 'leaderboard',
    operation: 'create',
    auth: { uid: 'pilotA', emailVerified: false },
    expected: 'DENY',
    rationale: 'request.auth.token.email_verified == true is strictly enforced',
  },
  {
    name: 'Verified user can create own {uid}_{mode} leaderboard entry with valid schema & server timestamps',
    collection: 'leaderboard',
    operation: 'create',
    auth: { uid: 'pilotA', emailVerified: true },
    expected: 'ALLOW',
    rationale: 'Matches owner uid, strict ID format, bounded numeric stats, and request.time timestamps',
  },
  {
    name: 'Verified user cannot spoof another user leaderboard entry',
    collection: 'leaderboard',
    operation: 'update',
    auth: { uid: 'pilotB', emailVerified: true },
    expected: 'DENY',
    rationale: 'Updates require resource.data.uid == request.auth.uid',
  },
  {
    name: 'Verified user cannot tamper with immutable createdAt or mode on update',
    collection: 'leaderboard',
    operation: 'update',
    auth: { uid: 'pilotA', emailVerified: true },
    expected: 'DENY',
    rationale: 'createdAt, uid, and mode are immutable and excluded from affectedKeys().hasOnly()',
  },
  {
    name: 'Verified user can read and update their own /pilotProfiles/{uid}',
    collection: 'pilotProfiles',
    operation: 'get',
    auth: { uid: 'pilotA', emailVerified: true },
    expected: 'ALLOW',
    rationale: 'Owner-only profile access via isOwner(userId)',
  },
  {
    name: 'No user can list /pilotProfiles collection',
    collection: 'pilotProfiles',
    operation: 'list',
    auth: { uid: 'pilotA', emailVerified: true },
    expected: 'DENY',
    rationale: 'Profile enumeration is explicitly forbidden',
  },
  {
    name: 'Default catch-all denies arbitrary paths',
    collection: 'other',
    operation: 'get',
    auth: { uid: 'pilotA', emailVerified: true },
    expected: 'DENY',
    rationale: 'Default-deny catch-all match /{document=**} blocks unknown paths',
  },
];
