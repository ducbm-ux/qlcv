import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBatchTaskCodes,
  allocateNextTaskCode,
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
    { code: 'CV-2026-001' },
    { code: 'CV-2026-002' },
    { code: 'CV-2025-014' },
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

test('Rule 6: deleting the latest or middle task NEVER reuses its sequence code', () => {
  const initialTasks = [{ code: 'CV-2026-001' }, { code: 'CV-2026-002' }];
  let counters = reconcileTaskCounters({}, initialTasks);

  // Create 3rd task -> CV-2026-003
  const step1 = allocateNextTaskCode(2026, counters, initialTasks);
  assert.equal(step1.code, 'CV-2026-003');
  counters = step1.nextCounters;

  // Delete CV-2026-003 from the active task array (counter stays 3!)
  const afterDeleteTasks = [...initialTasks];

  // Preview & next allocation must issue CV-2026-004, NOT CV-2026-003
  const preview = getNextTaskCodePreview(2026, counters, afterDeleteTasks);
  assert.equal(preview.code, 'CV-2026-004');

  const step2 = allocateNextTaskCode(2026, counters, afterDeleteTasks);
  assert.equal(step2.code, 'CV-2026-004');
  assert.equal(step2.nextCounters['2026'], 4);
});

test('Rule 5: transferring a task to another managementYear keeps its code year in counter reconciliation', () => {
  // Task CV-2026-005 was moved to managementYear 2027, keeping code CV-2026-005
  const tasks = [{ code: 'CV-2026-005' }];
  const counters = reconcileTaskCounters({ '2026': 5, '2027': 0 }, tasks);
  assert.equal(counters['2026'], 5);
  assert.equal(counters['2027'], 0);

  // Next task created in 2027 still starts at 001; next task in 2026 starts at 006
  assert.equal(getNextTaskCodePreview(2027, counters, tasks).code, 'CV-2027-001');
  assert.equal(getNextTaskCodePreview(2026, counters, tasks).code, 'CV-2026-006');
});

test('Batch allocation across mixed management years produces sequential monotonic non-colliding codes', () => {
  const existingTasks = [{ code: 'CV-2026-009' }, { code: 'CV-2025-021' }];
  const res = allocateBatchTaskCodes([2026, 2027, 2026, 2025, 2027], { '2026': 10 }, existingTasks);
  assert.deepEqual(res.codes, [
    'CV-2026-011',
    'CV-2027-001',
    'CV-2026-012',
    'CV-2025-022',
    'CV-2027-002',
  ]);
  assert.equal(res.nextCounters['2026'], 12);
  assert.equal(res.nextCounters['2027'], 2);
  assert.equal(res.nextCounters['2025'], 22);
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
