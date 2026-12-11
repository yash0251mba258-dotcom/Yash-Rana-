/**
 * Security test suite specification for AlgoAdvisor Firestore Rules.
 * Verifies all 12 adversarial ("Dirty Dozen") payloads fail with PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '01. Unauthenticated read on /analyses',
    auth: null,
    operation: 'get',
    path: '/analyses/analysis_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified email user attempting write on /users',
    auth: { uid: 'userA', token: { email_verified: false } },
    operation: 'create',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Cross-user profile read (/users/userA by userB)',
    auth: { uid: 'userB', token: { email_verified: true } },
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Enumeration list query on /users',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. OwnerId spoofing on analysis create',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'create',
    path: '/analyses/analysis_spoof',
    payload: { id: 'analysis_spoof', ownerId: 'userB', title: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Shadow field injection on create (isAdmin: true)',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'create',
    path: '/analyses/analysis_shadow',
    payload: { id: 'analysis_shadow', ownerId: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Shadow field injection on update',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'update',
    path: '/analyses/analysis_1',
    payload: { title: 'New Title', ghostField: 'injected' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Immutable ownerId tampering on update',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'update',
    path: '/analyses/analysis_1',
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Client-forged timestamp (not request.time)',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'create',
    path: '/analyses/analysis_time',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Path variable ID poisoning (invalid characters)',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'create',
    path: '/analyses/invalid$id.with.dots',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Oversized businessQuestion (>1000 chars)',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'create',
    path: '/analyses/analysis_big',
    payload: { businessQuestionLength: 1001 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Unscoped list query on /analyses without ownerId filter',
    auth: { uid: 'userA', token: { email_verified: true } },
    operation: 'list',
    path: '/analyses',
    expected: 'PERMISSION_DENIED',
  },
];
