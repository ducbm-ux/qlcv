import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBatchTaskCodes,
  allocateNextTaskCode,
  allocateTaskCodeFromCounterState,
  computeCounterAfterTaskDeletion,
  formatTaskCode,
  getNextTaskCodePreview,
  parseTaskCode,
  reconcileTaskCounters,
} from './taskCode.ts';
import {
  classifyGoogleSignInError,
  evaluateDomainAuthorization,
} from './firebaseAuthDiagnostics.ts';

test('Rule 1 & 3: formatTaskCode starts at 001 per year and pads to 3 digits', () => {
  assert.equal(formatTaskCode(2026, 1), 'CV-2026-001');
  assert.equal(formatTaskCode(2026, 2), 'CV-2026-002');
  assert.equal(formatTaskCode(2026, 99), 'CV-2026-099');
  assert.equal(formatTaskCode(2026, 1000), 'CV-2026-1000');

  assert.deepEqual(parseTaskCode('CV-2026-001'), { year: 2026, seq: 1 });
  assert.deepEqual(parseTaskCode('cv-2027-015'), { year: 2027, seq: 15 });
  assert.equal(parseTaskCode('KT-2026-01'), null);
});

test('Rule 2 & 3: independent sequences per managementYear, never using current calendar year', () => {
  const existingTasks = [
    ...Array.from({ length: 14 }, (_, idx) => ({ code: formatTaskCode(2025, idx + 1) })),
    { code: 'CV-2026-001' },
    { code: 'CV-2026-002' },
  ];
  const counters = reconcileTaskCounters({}, existingTasks, [{ year: 2025 }, { year: 2026 }, { year: 2027 }]);
  assert.equal(counters['2025'], 14);
  assert.equal(counters['2026'], 2);
  assert.equal(counters['2027'], 0);

  const alloc2027 = allocateNextTaskCode(2027, counters, existingTasks);
  assert.equal(alloc2027.code, 'CV-2027-001');
  assert.equal(alloc2027.nextCounters['2027'], 1);
  assert.equal(alloc2027.nextCounters['2026'], 2);

  const alloc2026 = allocateNextTaskCode(2026, alloc2027.nextCounters, [
    ...existingTasks,
    { code: alloc2027.code },
  ]);
  assert.equal(alloc2026.code, 'CV-2026-003');
  assert.equal(alloc2026.nextCounters['2026'], 3);
});

test('Rule 6: deleting the latest or middle task REUSES its freed sequence code without collisions', () => {
  const initialTasks = [{ code: 'CV-2026-001' }, { code: 'CV-2026-002' }];
  let counters = reconcileTaskCounters({}, initialTasks);

  // Create 3rd task -> CV-2026-003
  const step1 = allocateNextTaskCode(2026, counters, initialTasks);
  assert.equal(step1.code, 'CV-2026-003');
  const threeTasks = [...initialTasks, { code: step1.code }];

  // Case A: Delete latest CV-2026-003 -> next preview & allocation reuses CV-2026-003
  const afterDeleteLatest = [...initialTasks];
  assert.equal(getNextTaskCodePreview(2026, counters, afterDeleteLatest).code, 'CV-2026-003');
  const reusedLatest = allocateNextTaskCode(2026, counters, afterDeleteLatest);
  assert.equal(reusedLatest.code, 'CV-2026-003');
  assert.equal(reusedLatest.nextCounters['2026'], 3);

  // Case B: Delete middle CV-2026-002 (leaving CV-2026-001 and CV-2026-003) -> reuses CV-2026-002 first, then CV-2026-004
  const afterDeleteMiddle = threeTasks.filter((t) => t.code !== 'CV-2026-002');
  assert.equal(getNextTaskCodePreview(2026, reusedLatest.nextCounters, afterDeleteMiddle).code, 'CV-2026-002');
  const reusedMiddle = allocateNextTaskCode(2026, reusedLatest.nextCounters, afterDeleteMiddle);
  assert.equal(reusedMiddle.code, 'CV-2026-002');
  const nextAfterFill = allocateNextTaskCode(2026, reusedMiddle.nextCounters, [
    ...afterDeleteMiddle,
    { code: reusedMiddle.code },
  ]);
  assert.equal(nextAfterFill.code, 'CV-2026-004');
  assert.equal(nextAfterFill.nextCounters['2026'], 4);
});

test('Firestore counter transaction state handles deletion reuse and prevents multi-device collisions', () => {
  // 1. Delete middle task CV-2026-002 while 001, 003 remain
  const delMiddle = computeCounterAfterTaskDeletion({
    deletedCode: 'CV-2026-002',
    remainingTasks: [{ code: 'CV-2026-001' }, { code: 'CV-2026-003' }],
    serverLastSeq: 3,
    serverReusableSequences: [],
  });
  assert.deepEqual(delMiddle, { year: 2026, nextLastSeq: 3, nextReusableSequences: [2] });

  // 2. Concurrent Device A pops 002; Device B sees reusable empty & allocates 004 without colliding with 003
  const allocA = allocateTaskCodeFromCounterState({
    managementYear: 2026,
    tasks: [{ code: 'CV-2026-001' }, { code: 'CV-2026-003' }],
    serverCounter: { exists: true, lastSequence: 3, reusableSequences: [2] },
  });
  assert.equal(allocA.code, 'CV-2026-002');
  assert.equal(allocA.nextLastSeq, 3);
  assert.deepEqual(allocA.nextReusableSequences, []);

  const allocB = allocateTaskCodeFromCounterState({
    managementYear: 2026,
    tasks: [{ code: 'CV-2026-001' }, { code: 'CV-2026-003' }],
    serverCounter: {
      exists: true,
      lastSequence: allocA.nextLastSeq,
      reusableSequences: allocA.nextReusableSequences,
    },
  });
  assert.equal(allocB.code, 'CV-2026-004');
  assert.equal(allocB.nextLastSeq, 4);

  // 3. Delete top task CV-2026-003 when only 001, 002 remain -> shrinks serverLastSeq to 2 so 003 is reused
  const delTop = computeCounterAfterTaskDeletion({
    deletedCode: 'CV-2026-003',
    remainingTasks: [{ code: 'CV-2026-001' }, { code: 'CV-2026-002' }],
    serverLastSeq: 3,
    serverReusableSequences: [],
  });
  assert.deepEqual(delTop, { year: 2026, nextLastSeq: 2, nextReusableSequences: [] });

  const reuseTop = allocateTaskCodeFromCounterState({
    managementYear: 2026,
    tasks: [{ code: 'CV-2026-001' }, { code: 'CV-2026-002' }],
    serverCounter: { exists: true, lastSequence: 2, reusableSequences: [] },
  });
  assert.equal(reuseTop.code, 'CV-2026-003');
});

test('Rule 5: transferring a task to another managementYear keeps its code year in counter reconciliation', () => {
  // Task CV-2026-005 was moved to managementYear 2027, keeping code CV-2026-005
  const tasks = [
    { code: 'CV-2026-001' },
    { code: 'CV-2026-002' },
    { code: 'CV-2026-003' },
    { code: 'CV-2026-004' },
    { code: 'CV-2026-005' },
  ];
  const counters = reconcileTaskCounters({ '2026': 5, '2027': 0 }, tasks, [{ year: 2026 }, { year: 2027 }]);
  assert.equal(counters['2026'], 5);
  assert.equal(counters['2027'], 0);

  // Next task created in 2027 starts at 001; next task in 2026 starts at 006
  assert.equal(getNextTaskCodePreview(2027, counters, tasks).code, 'CV-2027-001');
  assert.equal(getNextTaskCodePreview(2026, counters, tasks).code, 'CV-2026-006');
});

test('Batch allocation across mixed management years fills gaps first and increments sequentially without collisions', () => {
  const existingTasks = [
    { code: 'CV-2026-001' },
    { code: 'CV-2026-003' }, // gap at 002
    { code: 'CV-2025-001' },
  ];
  const res = allocateBatchTaskCodes([2026, 2027, 2026, 2025, 2027], {}, existingTasks);
  assert.deepEqual(res.codes, [
    'CV-2026-002',
    'CV-2027-001',
    'CV-2026-004',
    'CV-2025-002',
    'CV-2027-002',
  ]);
  assert.equal(res.nextCounters['2026'], 4);
  assert.equal(res.nextCounters['2027'], 2);
  assert.equal(res.nextCounters['2025'], 2);
});

test('Firebase auth diagnostics classify auth/unauthorized-domain and missing localhost domain cleanly', () => {
  const err = Object.assign(new Error('Firebase: Error (auth/unauthorized-domain).'), {
    code: 'auth/unauthorized-domain',
  });
  const classified = classifyGoogleSignInError(err, 'localhost:3000');
  assert.equal(classified.category, 'unauthorized-domain');
  assert.equal(classified.currentHostname, 'localhost');
  assert.equal(classified.missingDomain, 'localhost');
  assert.ok(classified.troubleshootingSteps.some((s) => s.includes('localhost')));

  const authorizedList = [
    'gen-lang-client-0193260397.firebaseapp.com',
    'ais-dev-blr2vahqikw35ti3h3nfo7-226578624012.asia-northeast1.run.app',
    'ais-pre-blr2vahqikw35ti3h3nfo7-226578624012.asia-northeast1.run.app',
  ];

  const localCheck = evaluateDomainAuthorization('localhost', authorizedList);
  assert.equal(localCheck.isAuthorized, false);
  assert.equal(localCheck.missingDomain, 'localhost');

  const cloudRunCheck = evaluateDomainAuthorization(
    'ais-dev-blr2vahqikw35ti3h3nfo7-226578624012.asia-northeast1.run.app',
    authorizedList
  );
  assert.equal(cloudRunCheck.isAuthorized, true);
  assert.equal(cloudRunCheck.missingDomain, null);
});
