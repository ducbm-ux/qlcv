import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteField, serverTimestamp } from 'firebase/firestore';
import {
  applyBackupRestorePlan,
  buildBackupRestorePreview,
  classifyExcelTaskDuplicates,
  classifyFirestoreSyncError,
  evaluateSparkQuotaStatus,
  hasEntityContentChanged,
  normalizeActivityLogForFirestore,
  normalizeDomainForFirestore,
  normalizeExamReminderForFirestore,
  normalizeInspectionReminderForFirestore,
  normalizeManagedYearForFirestore,
  normalizeTaskCounterForFirestore,
  normalizeTaskForFirestore,
  normalizeTemplateForFirestore,
  normalizeUserProfileForFirestore,
  reconcileCollections,
  sanitizeFirestoreId,
  sanitizeForFirestore,
} from './firebaseSync';
import { createInitialSeedState } from '../data/seedData';
import { WorkTask } from '../types/work';

function makeTask(overrides: Partial<WorkTask> & { id: string; code: string }): WorkTask {
  return {
    title: 'Công việc thử nghiệm',
    domainId: 'domain-qa',
    managementYear: 2026,
    description: 'Mô tả',
    startDate: '2026-11-10',
    initialDueDate: '2026-12-01',
    currentDueDate: '2026-12-01',
    priority: 'Trung bình',
    status: 'Đang thực hiện',
    manualProgress: 20,
    notesSummary: '',
    stages: [],
    extensions: [],
    workNotes: [],
    pauseHistory: [],
    attachments: [],
    createdAt: '2026-11-10T08:00:00.000Z',
    updatedAt: '2026-11-10T08:00:00.000Z',
    ...overrides,
  };
}

test('reconcileCollections never overwrites newer cloud task with older local task and detects concurrent conflict', () => {
  const localTask = makeTask({
    id: 'task-100',
    code: 'CV-2026-010',
    title: 'Bản cũ trên máy A',
    updatedAt: '2026-11-29T10:00:00.000Z',
  });
  const cloudTask = makeTask({
    id: 'task-100',
    code: 'CV-2026-010',
    title: 'Bản mới hơn trên điện thoại B',
    updatedAt: '2026-11-29T12:00:00.000Z',
  });

  const res = reconcileCollections({
    localItems: [localTask],
    cloudItems: [cloudTask],
    entityType: 'task',
    cloudHasRealData: true,
    knownCloudUpdatedAtMap: new Map([['task-100', '2026-11-29T09:00:00.000Z']]),
  });

  assert.equal(res.merged.length, 1);
  assert.equal(res.merged[0].title, 'Bản mới hơn trên điện thoại B');
  assert.equal(res.toUpload.length, 0);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].resolution, 'kept_cloud_newer');
});

test('reconcileCollections skips untouched default seed items on fresh device when cloud has real data, while keeping user-created local task', () => {
  const seedTask = makeTask({
    id: 'task-1',
    code: 'CV-2026-001',
    title: 'Seed mặc định chưa sửa',
    updatedAt: '2026-11-01T00:00:00.000Z',
  });
  const localUserTask = makeTask({
    id: 'task-user-1',
    code: 'CV-2026-015',
    title: 'Việc tạo offline trên thiết bị mới',
    updatedAt: '2026-11-29T14:00:00.000Z',
  });
  const cloudExistingTask = makeTask({
    id: 'task-cloud-1',
    code: 'CV-2026-001',
    title: 'Công việc thật trên Cloud',
    updatedAt: '2026-11-28T09:00:00.000Z',
  });

  const res = reconcileCollections({
    localItems: [seedTask, localUserTask],
    cloudItems: [cloudExistingTask],
    entityType: 'task',
    cloudHasRealData: true,
    untouchedSeedMap: new Map([['task-1', '2026-11-01T00:00:00.000Z']]),
  });

  assert.equal(res.merged.some((t) => t.id === 'task-1'), false);
  assert.equal(res.merged.some((t) => t.id === 'task-cloud-1'), true);
  assert.equal(res.merged.some((t) => t.id === 'task-user-1'), true);
  assert.deepEqual(
    res.toUpload.map((t) => t.id),
    ['task-user-1']
  );
});

test('hasEntityContentChanged ignores server metadata fields so unchanged records are not rewritten', () => {
  const localDoc = makeTask({
    id: 'task-5',
    code: 'CV-2026-005',
    title: 'Giống hệt nhau',
  });
  const cloudDoc = {
    ...localDoc,
    ownerId: 'uid-abc',
    serverCreatedAt: { seconds: 100 },
    serverUpdatedAt: { seconds: 200 },
  };
  assert.equal(hasEntityContentChanged(localDoc, cloudDoc), false);

  const modifiedLocal = { ...localDoc, title: 'Đã chỉnh sửa tiêu đề' };
  assert.equal(hasEntityContentChanged(modifiedLocal, cloudDoc), true);
});

test('buildBackupRestorePreview and applyBackupRestorePlan detect duplicates and safely merge without overwriting newer data', () => {
  const current = createInitialSeedState();
  const backup = createInitialSeedState();

  // Current has task-1 edited more recently; backup has an older task-1 plus a brand new task
  current.tasks[0] = {
    ...current.tasks[0],
    title: 'Bản mới hơn đang dùng hiện tại',
    updatedAt: '2026-11-30T10:00:00.000Z',
  };
  backup.tasks[0] = {
    ...backup.tasks[0],
    title: 'Bản cũ trong file sao lưu',
    updatedAt: '2026-11-20T10:00:00.000Z',
  };
  backup.tasks.push(
    makeTask({
      id: 'task-backup-new',
      code: 'CV-2026-099',
      title: 'Công việc khôi phục mới',
      updatedAt: '2026-11-25T10:00:00.000Z',
    })
  );

  backup.inspectionReminders.push({
    id: 'rem-inspect-new',
    title: 'Thanh tra đột xuất',
    content: 'Kiểm tra hồ sơ coi thi',
    inspectionDate: '2026-12-12',
    startTime: '08:00',
    location: 'Phòng 301',
    notes: '',
    seen: false,
    cancelled: false,
    completed: false,
    notifiedKey: '',
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
  });

  const preview = buildBackupRestorePreview(current, backup);
  assert.equal(preview.newTaskCount, 1);
  assert.equal(preview.newInspectionReminderCount, 1);
  assert.equal(preview.duplicateTaskIds, current.tasks.length);
  assert.equal(preview.newerInCurrentTaskCount >= 1, true);

  const merged = applyBackupRestorePlan(current, backup, 'merge');
  const t1 = merged.tasks.find((t) => t.id === current.tasks[0].id);
  const tNew = merged.tasks.find((t) => t.id === 'task-backup-new');
  assert.equal(t1?.title, 'Bản mới hơn đang dùng hiện tại');
  assert.equal(tNew?.code, 'CV-2026-099');
  assert.equal((merged.taskCounters?.['2026'] ?? 0) >= 99, true);
  assert.equal(merged.inspectionReminders.some((r) => r.id === 'rem-inspect-new'), true);

  const addOnly = applyBackupRestorePlan(current, backup, 'add_only');
  assert.equal(addOnly.tasks.find((t) => t.id === current.tasks[0].id)?.title, 'Bản mới hơn đang dùng hiện tại');
  assert.equal(addOnly.tasks.some((t) => t.id === 'task-backup-new'), true);
  assert.equal(addOnly.inspectionReminders.some((r) => r.id === 'rem-inspect-new'), true);
});

test('classifyExcelTaskDuplicates separates duplicate rows from new rows cleanly', () => {
  const existing = [
    makeTask({ id: 't1', code: 'CV-2026-001', title: 'Kiểm định CTĐT', startDate: '2026-11-01' }),
  ];
  const candidate = [
    makeTask({ id: 't-dup', code: 'CV-2026-002', title: 'kiểm định ctđt ', startDate: '2026-11-01' }),
    makeTask({ id: 't-new', code: 'CV-2026-003', title: 'Tổ chức thi cuối kỳ', startDate: '2026-11-15' }),
  ];
  const res = classifyExcelTaskDuplicates(candidate, existing);
  assert.equal(res.duplicateTasks.length, 1);
  assert.equal(res.uniqueTasks.length, 1);
  assert.equal(res.uniqueTasks[0].id, 't-new');
});

test('classifyFirestoreSyncError distinguishes all 6 error categories accurately', () => {
  const authErr = classifyFirestoreSyncError({ code: 'unauthenticated', message: 'ID token expired' });
  assert.equal(authErr.kind, 'auth-error');

  const permErr = classifyFirestoreSyncError({
    code: 'permission-denied',
    message: 'Missing or insufficient permissions.',
  });
  assert.equal(permErr.kind, 'permission-denied');

  const invalidDataErr = classifyFirestoreSyncError({
    code: 'invalid-argument',
    message: 'Unsupported field value: undefined',
  });
  assert.equal(invalidDataErr.kind, 'invalid-data');

  const offlineErr = classifyFirestoreSyncError(
    new Error('Failed to get document because the client is offline.')
  );
  assert.equal(offlineErr.kind, 'offline');

  const configErr = classifyFirestoreSyncError({
    code: 'not-found',
    message: 'Database not found for project',
  });
  assert.equal(configErr.kind, 'config-error');

  const quotaErr = classifyFirestoreSyncError(
    new Error("Quota exceeded for quota metric 'Free daily read units per project'")
  );
  assert.equal(quotaErr.kind, 'quota-exceeded');
  assert.match(quotaErr.message, /Blaze/i);

  const evalCrit = evaluateSparkQuotaStatus({
    date: '2026-11-30',
    reads: 45000,
    writes: 500,
    deletes: 0,
  });
  assert.equal(evalCrit.level, 'critical');
});

test('sanitizeForFirestore strips undefined and null from plain objects while preserving Firestore FieldValue sentinels and Date instances', () => {
  const tsSentinel = serverTimestamp();
  const delSentinel = deleteField();
  const dt = new Date('2026-11-30T08:00:00.000Z');

  const sanitized = sanitizeForFirestore({
    title: 'Kiểm thử sentinel',
    optionalUndef: undefined,
    optionalNull: null,
    nested: {
      keep: 42,
      dropUndef: undefined,
      dropNull: null,
    },
    arr: ['a', undefined, null, { ok: true, drop: null }],
    createdDate: dt,
    serverCreatedAt: tsSentinel,
    defaultYear: delSentinel,
  });

  assert.equal(sanitized.title, 'Kiểm thử sentinel');
  assert.equal('optionalUndef' in sanitized, false);
  assert.equal('optionalNull' in sanitized, false);
  assert.deepEqual(sanitized.nested, { keep: 42 });
  assert.deepEqual(sanitized.arr, ['a', { ok: true }]);
  assert.equal(sanitized.createdDate, dt);
  assert.equal(sanitized.serverCreatedAt, tsSentinel);
  assert.equal(sanitized.defaultYear, delSentinel);
  assert.equal(Object.getPrototypeOf(sanitized.serverCreatedAt), Object.getPrototypeOf(tsSentinel));
  assert.equal(Object.getPrototypeOf(sanitized.defaultYear), Object.getPrototypeOf(delSentinel));
});

test('schema normalizers enforce all Firestore Security Rules bounds on seed data and edge-case payloads', () => {
  const ownerId = 'otytDFrBj9ZsSGMLcrN5tTvUm5S2';
  const seed = createInitialSeedState();
  const idRegex = /^[a-zA-Z0-9_-]+$/;

  const profile = normalizeUserProfileForFirestore(
    { uid: ownerId, email: 'duc.bm@hus.edu.vn', displayName: 'Bùi Minh Đức' },
    { ...seed.settings, defaultYear: null }
  );
  assert.equal(profile.uid, ownerId);
  assert.equal('defaultYear' in profile, false);

  for (const yr of seed.managedYears) {
    const ny = normalizeManagedYearForFirestore(yr, ownerId);
    assert.match(String(ny.id), idRegex);
    assert.equal(ny.ownerId, ownerId);
    assert.equal(String(ny.endDate) >= String(ny.startDate), true);
  }

  for (const dom of seed.domains) {
    const nd = normalizeDomainForFirestore(dom, ownerId);
    assert.match(String(nd.id), idRegex);
    assert.equal(nd.ownerId, ownerId);
  }

  for (const t of seed.tasks) {
    const nt = normalizeTaskForFirestore(t, ownerId);
    assert.match(String(nt.id), idRegex);
    assert.match(String(nt.domainId), idRegex);
    assert.equal(nt.ownerId, ownerId);
    assert.equal(String(nt.description).length <= 5000, true);
  }

  for (const tpl of seed.templates) {
    const ntpl = normalizeTemplateForFirestore(tpl, ownerId);
    assert.match(String(ntpl.id), idRegex);
    assert.match(String(ntpl.domainId), idRegex);
    assert.equal(ntpl.ownerId, ownerId);
  }

  for (const rem of seed.examReminders) {
    const nrem = normalizeExamReminderForFirestore(rem, ownerId);
    assert.match(String(nrem.id), idRegex);
    assert.equal(nrem.ownerId, ownerId);
  }

  for (const irem of seed.inspectionReminders) {
    const nirem = normalizeInspectionReminderForFirestore(irem, ownerId);
    assert.match(String(nirem.id), idRegex);
    assert.equal(nirem.ownerId, ownerId);
    assert.match(String(nirem.inspectionDate), /^\d{4}-\d{2}-\d{2}$/);
    assert.match(String(nirem.startTime), /^\d{2}:\d{2}$/);
  }

  const hugeLog = normalizeActivityLogForFirestore(
    {
      id: sanitizeFirestoreId('log/123:test'),
      timestamp: '2026-11-30T08:00:00.000Z',
      actionType: 'DATA_IMPORTED',
      summary: 'A'.repeat(500),
      details: 'B'.repeat(4000),
      actorName: 'Bùi Minh Đức',
    },
    ownerId
  );
  assert.match(String(hugeLog.id), idRegex);
  assert.equal(String(hugeLog.summary).length <= 400, true);
  assert.equal(String(hugeLog.details).length <= 3000, true);

  const counter = normalizeTaskCounterForFirestore(
    {
      id: '2026',
      year: 2026,
      lastSequence: 12,
      reusableSequences: [0, -1, 3, 3, ...Array.from({ length: 600 }, (_, i) => i + 10)],
    },
    ownerId
  );
  assert.equal((counter.reusableSequences as number[]).length <= 500, true);
  assert.equal((counter.reusableSequences as number[])[0] >= 1, true);
});
