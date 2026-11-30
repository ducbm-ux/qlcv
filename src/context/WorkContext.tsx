import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ActivityActionType,
  ActivityLog,
  AppWorkspaceState,
  AttachmentItem,
  DomainColorKey,
  ExamReminder,
  ExtensionRecord,
  ManagedYear,
  NavSection,
  PriorityLevel,
  StageStatus,
  SystemNotification,
  TaskStatus,
  UserSettings,
  WorkDomain,
  WorkNoteEntry,
  WorkStage,
  WorkTask,
  WorkTemplate,
  WorkTemplateStage,
  YearFilterValue,
  YearStatus,
} from '../types/work';
import {
  createInitialSeedState,
  DEFAULT_SETTINGS,
  INITIAL_MANAGED_YEARS,
  INITIAL_WORK_TEMPLATES,
} from '../data/seedData';
import {
  buildTemplateFromTask,
  calculateTaskProgress,
  canDeleteDomain,
  canDeleteManagedYear,
  canPauseTask,
  deriveStatusFromProgress,
  evaluateExamReminder,
  formatDisplayDate,
  formatIsoDateLocal,
  generateSystemNotifications,
  generateUniqueDomainCode,
  getEffectiveCreationYear,
  getResumedStatusFromProgress,
  getTaskManagementYear,
  getVietnamTodayIso,
  isYearLocked,
  resolveActiveDefaultYear,
  sortManagedYearsNewestFirst,
  validateYearInput,
} from '../utils/workRules';
import {
  allocateBatchTaskCodes,
  allocateNextTaskCode,
  reconcileTaskCounters,
} from '../utils/taskCode';
import {
  ClassifiedGoogleAuthError,
  classifyGoogleSignInError,
  DomainAuthorizationStatus,
} from '../utils/firebaseAuthDiagnostics';
import { ExamImportCommitPlan } from '../utils/examImport';
import {
  auth,
  checkProjectAuthorizedDomains,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../firebase';

const STORAGE_KEY = 'pwm_bmd_workspace_v1';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

interface WorkContextValue {
  state: AppWorkspaceState;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  selectedYear: YearFilterValue;
  setSelectedYear: (year: YearFilterValue) => void;
  configuredDefaultYear: number | null;
  isDefaultYearMissing: boolean;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  taskStatusQuickFilter: string;
  setTaskStatusQuickFilter: (f: string) => void;
  selectedTaskId: string | null;
  openTaskDetail: (taskId: string) => void;
  closeTaskDetail: () => void;
  selectedExamReminderId: string | null;
  openExamReminderDetail: (reminderId: string) => void;
  closeExamReminderDetail: () => void;
  nowTick: Date;
  notifications: SystemNotification[];
  unreadNotificationCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;

  // Auth & Cloud Sync
  authUser: User | null;
  authLoading: boolean;
  cloudSyncStatus: 'local' | 'syncing' | 'synced' | 'error';
  authError: ClassifiedGoogleAuthError | null;
  domainAuthStatus: DomainAuthorizationStatus | null;
  isCheckingAuthDomains: boolean;
  clearAuthError: () => void;
  recheckAuthorizedDomains: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncLocalToCloud: () => Promise<void>;

  // Managed Year CRUD
  createManagedYear: (input: {
    name: string;
    startDate: string;
    endDate: string;
    status: YearStatus;
    notes: string;
  }) => { ok: boolean; error?: string; year?: ManagedYear };
  updateManagedYear: (
    id: string,
    input: {
      name: string;
      startDate: string;
      endDate: string;
      status: YearStatus;
      notes: string;
    }
  ) => { ok: boolean; error?: string };
  deleteManagedYear: (id: string) => { ok: boolean; error?: string };
  setDefaultManagedYear: (year: number | null) => void;
  toggleYearLock: (id: string) => void;
  transferTaskYear: (taskId: string, targetYear: number) => { ok: boolean; error?: string };
  transferAllTasksBetweenYears: (
    sourceYear: number,
    targetYear: number
  ) => { ok: boolean; count?: number; error?: string };

  // Domain CRUD
  createDomain: (input: { name: string; description: string; colorKey: DomainColorKey }) => { ok: boolean; error?: string };
  updateDomain: (id: string, input: { name: string; description: string; colorKey?: DomainColorKey }) => void;
  deleteDomain: (id: string) => { ok: boolean; error?: string };

  // Task CRUD
  createTask: (input: {
    title: string;
    domainId: string;
    managementYear?: number;
    description: string;
    startDate: string;
    initialDueDate: string;
    priority: PriorityLevel;
    status: TaskStatus;
    notesSummary: string;
    waitingReason?: string;
    sourceTemplateId?: string;
    sourceTemplateName?: string;
    attachments: AttachmentItem[];
    stages?: Omit<WorkStage, 'id' | 'extensions' | 'workNotes'>[];
  }) => Promise<WorkTask | null>;
  updateTask: (
    taskId: string,
    updates: Partial<
      Pick<
        WorkTask,
        | 'title'
        | 'domainId'
        | 'description'
        | 'startDate'
        | 'priority'
        | 'status'
        | 'manualProgress'
        | 'notesSummary'
        | 'waitingReason'
        | 'actualCompletedDate'
        | 'attachments'
      >
    >
  ) => void;
  deleteTask: (taskId: string) => void;
  duplicateTask: (taskId: string) => Promise<WorkTask | null>;
  transferTaskDomain: (taskId: string, targetDomainId: string) => void;
  pauseTask: (taskId: string, reason: string) => { ok: boolean; error?: string };
  resumeTask: (taskId: string) => void;
  completeTaskWithDate: (taskId: string, actualCompletedDate: string) => void;
  extendTask: (
    taskId: string,
    input: { newDueDate: string; reason: string; extendedAt: string; notes: string }
  ) => { ok: boolean; error?: string };

  // Stage CRUD
  addStage: (
    taskId: string,
    input: {
      title: string;
      description: string;
      startDate: string;
      initialDueDate: string;
      priority: PriorityLevel;
      sequential: boolean;
      notes: string;
    }
  ) => void;
  updateStage: (
    taskId: string,
    stageId: string,
    updates: Partial<
      Pick<
        WorkStage,
        'title' | 'description' | 'startDate' | 'status' | 'priority' | 'sequential' | 'notes' | 'actualCompletedDate'
      >
    >
  ) => void;
  deleteStage: (taskId: string, stageId: string) => void;
  duplicateStage: (taskId: string, stageId: string) => void;
  reorderStages: (taskId: string, orderedStageIds: string[]) => void;
  extendStage: (
    taskId: string,
    stageId: string,
    input: { newDueDate: string; reason: string; extendedAt: string; notes: string }
  ) => { ok: boolean; error?: string };

  // Notes
  addWorkNote: (
    taskId: string,
    input: {
      targetType: 'task' | 'stage';
      targetId: string;
      performedContent: string;
      achievedResult: string;
      difficulties: string;
      nextSteps: string;
      attachments: AttachmentItem[];
    }
  ) => void;

  // Exam Reminders
  createExamReminder: (input: {
    title: string;
    examFormat?: string;
    examDate: string;
    startTime: string;
    endTime?: string;
    location: string;
    proctor?: string;
    notes: string;
    linkedTaskId?: string;
  }) => void;
  updateExamReminder: (
    id: string,
    input: {
      title: string;
      examFormat?: string;
      examDate: string;
      startTime: string;
      endTime?: string;
      location: string;
      proctor?: string;
      notes: string;
      linkedTaskId?: string;
    }
  ) => void;
  markExamReminderSeen: (id: string) => void;
  toggleExamReminderCompleted: (id: string) => void;
  deleteOrCancelExamReminder: (id: string, mode: 'cancel' | 'delete') => void;
  importExamRemindersBatch: (
    plan: ExamImportCommitPlan,
    fileName?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    invalidCount: number;
  }>;

  // Work Templates CRUD
  createTemplate: (input: {
    name: string;
    domainId: string;
    description: string;
    defaultNotes: string;
    defaultPriority: PriorityLevel;
    isFrequent: boolean;
    stages: Omit<WorkTemplateStage, 'id'>[];
  }) => { ok: boolean; error?: string; template?: WorkTemplate };
  updateTemplate: (
    id: string,
    input: {
      name: string;
      domainId: string;
      description: string;
      defaultNotes: string;
      defaultPriority: PriorityLevel;
      isFrequent: boolean;
      stages: Omit<WorkTemplateStage, 'id'>[];
    }
  ) => { ok: boolean; error?: string };
  deleteTemplate: (id: string) => void;
  toggleTemplateFrequent: (id: string) => void;
  saveTaskAsTemplate: (
    taskId: string,
    input: { name: string; domainId: string }
  ) => { ok: boolean; error?: string; template?: WorkTemplate };

  // Settings, Backup, Restore, Import
  updateSettings: (updates: Partial<UserSettings>) => void;
  restoreWorkspaceState: (newState: AppWorkspaceState) => void;
  importTasksBatch: (tasks: WorkTask[]) => Promise<void>;
}

const WorkContext = createContext<WorkContextValue | null>(null);

function ensureManagedYearsConsistency(
  rawYears: ManagedYear[] | undefined,
  tasks: WorkTask[],
  defaultYear: number | null
): ManagedYear[] {
  const base =
    Array.isArray(rawYears) && rawYears.length > 0
      ? [...rawYears]
      : [...INITIAL_MANAGED_YEARS];
  const presentYears = new Set(base.map((y) => y.year));
  const needed = new Set<number>();
  if (typeof defaultYear === 'number' && Number.isFinite(defaultYear)) {
    needed.add(defaultYear);
  }
  for (const t of tasks) {
    needed.add(getTaskManagementYear(t));
  }
  const refYear = typeof defaultYear === 'number' ? defaultYear : new Date().getFullYear();
  const nowIso = new Date().toISOString();
  for (const yr of needed) {
    if (!presentYears.has(yr) && Number.isFinite(yr) && yr >= 1900 && yr <= 2199) {
      presentYears.add(yr);
      base.push({
        id: `year-${yr}`,
        year: yr,
        name: `Năm ${yr}`,
        startDate: `${yr}-01-01`,
        endDate: `${yr}-12-31`,
        status: yr === refYear ? 'Đang hoạt động' : yr > refYear ? 'Lập kế hoạch' : 'Lưu trữ',
        notes: 'Năm quản lý được hệ thống tự động đồng bộ từ dữ liệu công việc hiện có.',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
  return sortManagedYearsNewestFirst(base);
}

function parseStoredDefaultYear(settingsObj: Partial<UserSettings> | undefined): number | null {
  if (!settingsObj || !Object.prototype.hasOwnProperty.call(settingsObj, 'defaultYear')) {
    return DEFAULT_SETTINGS.defaultYear;
  }
  const raw = settingsObj.defaultYear;
  if (raw === null || raw === undefined || (raw as unknown) === '') {
    return null;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num >= 1900 && num <= 2199 ? num : null;
}

function loadInitialLocalState(): AppWorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppWorkspaceState;
      if (parsed && Array.isArray(parsed.domains) && Array.isArray(parsed.tasks)) {
        const parsedDefaultYear = parseStoredDefaultYear(parsed.settings);
        const mergedSettings: UserSettings = {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          defaultYear: parsedDefaultYear,
        };
        const normalizedTasks = parsed.tasks.map((t) => ({
          ...t,
          managementYear: getTaskManagementYear(t),
        }));
        const managedYears = ensureManagedYearsConsistency(
          parsed.managedYears,
          normalizedTasks,
          mergedSettings.defaultYear
        );
        const normalizedReminders = Array.isArray(parsed.examReminders)
          ? parsed.examReminders.map((r) => ({
              ...r,
              examFormat: r.examFormat || '',
              endTime: r.endTime || '',
              proctor: r.proctor || '',
              linkedTaskId: r.linkedTaskId || '',
              completed: Boolean(r.completed),
            }))
          : createInitialSeedState().examReminders;
        return {
          ...createInitialSeedState(),
          ...parsed,
          tasks: normalizedTasks,
          taskCounters: reconcileTaskCounters(parsed.taskCounters, normalizedTasks, managedYears),
          examReminders: normalizedReminders,
          managedYears,
          templates: Array.isArray(parsed.templates) ? parsed.templates : INITIAL_WORK_TEMPLATES,
          settings: mergedSettings,
          readNotificationIds: Array.isArray(parsed.readNotificationIds)
            ? parsed.readNotificationIds
            : [],
        };
      }
    }
  } catch (err) {
    console.warn('Could not parse local workspace state, using seed data:', err);
  }
  const seed = createInitialSeedState();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // ignore quota errors
  }
  return seed;
}

function sanitizeForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

export const WorkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppWorkspaceState>(() => loadInitialLocalState());
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [selectedYear, setSelectedYear] = useState<YearFilterValue>(() =>
    resolveActiveDefaultYear(state.settings.defaultYear, state.managedYears)
  );
  const configuredDefaultYear = useMemo(
    () => resolveActiveDefaultYear(state.settings.defaultYear, state.managedYears),
    [state.settings.defaultYear, state.managedYears]
  );
  const isDefaultYearMissing = configuredDefaultYear === null;
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [taskStatusQuickFilter, setTaskStatusQuickFilter] = useState<string>('ALL');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedExamReminderId, setSelectedExamReminderId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [authError, setAuthError] = useState<ClassifiedGoogleAuthError | null>(null);
  const [domainAuthStatus, setDomainAuthStatus] = useState<DomainAuthorizationStatus | null>(null);
  const [isCheckingAuthDomains, setIsCheckingAuthDomains] = useState<boolean>(false);

  const stateRef = useRef(state);
  stateRef.current = state;

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const recheckAuthorizedDomains = useCallback(async () => {
    setIsCheckingAuthDomains(true);
    try {
      const status = await checkProjectAuthorizedDomains();
      setDomainAuthStatus(status);
    } finally {
      setIsCheckingAuthDomains(false);
    }
  }, []);

  const readMergedLocalStorageCounters = useCallback((): Record<string, number> => {
    let storageCounters: Record<string, number> = {};
    let storageTasks: Pick<WorkTask, 'code'>[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppWorkspaceState>;
        if (parsed && typeof parsed === 'object') {
          if (parsed.taskCounters && typeof parsed.taskCounters === 'object') {
            storageCounters = parsed.taskCounters;
          }
          if (Array.isArray(parsed.tasks)) {
            storageTasks = parsed.tasks;
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    const fromStorage = reconcileTaskCounters(
      storageCounters,
      storageTasks,
      stateRef.current.managedYears
    );
    const fromState = reconcileTaskCounters(
      stateRef.current.taskCounters,
      stateRef.current.tasks,
      stateRef.current.managedYears
    );
    const merged: Record<string, number> = { ...fromStorage };
    for (const [k, v] of Object.entries(fromState)) {
      merged[k] = Math.max(merged[k] ?? 0, v);
    }
    return merged;
  }, []);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist to localStorage on every state update
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed saving workspace to localStorage:', err);
    }
  }, [state]);

  // Real-time ticker (every 30s) for 24h exam reminder and deadline checks
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  // Firebase connectivity check, domain diagnostic & auth listener
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
    recheckAuthorizedDomains().catch(() => {});
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (user) {
        setAuthError(null);
      } else {
        setCloudSyncStatus('local');
      }
    });
    return () => unsub();
  }, [recheckAuthorizedDomains]);

  const syncYearDoc = useCallback(
    async (managedYear: ManagedYear, isNew = false) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/years/${managedYear.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'years', managedYear.id);
        const payload = sanitizeForFirestore({
          ...managedYear,
          ownerId: authUser.uid,
          serverUpdatedAt: serverTimestamp(),
          ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
        });
        await setDoc(ref, payload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      }
    },
    [authUser]
  );

  const syncDomainDoc = useCallback(
    async (domain: WorkDomain, isNew = false) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/domains/${domain.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'domains', domain.id);
        const payload = sanitizeForFirestore({
          ...domain,
          ownerId: authUser.uid,
          serverUpdatedAt: serverTimestamp(),
          ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
        });
        await setDoc(ref, payload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      }
    },
    [authUser]
  );

  const syncTaskDoc = useCallback(
    async (task: WorkTask, isNew = false) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/tasks/${task.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'tasks', task.id);
        const payload = sanitizeForFirestore({
          ...task,
          ownerId: authUser.uid,
          serverUpdatedAt: serverTimestamp(),
          ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
        });
        await setDoc(ref, payload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      }
    },
    [authUser]
  );

  const syncTemplateDoc = useCallback(
    async (template: WorkTemplate, isNew = false) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/templates/${template.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'templates', template.id);
        const payload = sanitizeForFirestore({
          ...template,
          ownerId: authUser.uid,
          serverUpdatedAt: serverTimestamp(),
          ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
        });
        await setDoc(ref, payload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      }
    },
    [authUser]
  );

  const syncReminderDoc = useCallback(
    async (rem: ExamReminder, isNew = false) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/examReminders/${rem.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'examReminders', rem.id);
        const payload = sanitizeForFirestore({
          ...rem,
          ownerId: authUser.uid,
          serverUpdatedAt: serverTimestamp(),
          ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
        });
        await setDoc(ref, payload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
      }
    },
    [authUser]
  );

  const syncLogDoc = useCallback(
    async (log: ActivityLog) => {
      if (!authUser) return;
      const path = `users/${authUser.uid}/activityLogs/${log.id}`;
      try {
        const ref = doc(db, 'users', authUser.uid, 'activityLogs', log.id);
        const payload = sanitizeForFirestore({
          ...log,
          ownerId: authUser.uid,
          serverCreatedAt: serverTimestamp(),
        });
        await setDoc(ref, payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [authUser]
  );

  const uploadStateToCloud = useCallback(
    async (user: User, sourceState: AppWorkspaceState) => {
      setCloudSyncStatus('syncing');
      try {
        const userRef = doc(db, 'users', user.uid);
        await setDoc(
          userRef,
          {
            uid: user.uid,
            email: user.email || 'duc.bm@hus.edu.vn',
            displayName: sourceState.settings.displayName || user.displayName || 'Bùi Minh Đức',
            defaultYear:
              typeof sourceState.settings.defaultYear === 'number'
                ? sourceState.settings.defaultYear
                : deleteField(),
            defaultReminderDays: sourceState.settings.defaultReminderDays,
            defaultPriority: sourceState.settings.defaultPriority,
            density: sourceState.settings.density,
            defaultTaskView: sourceState.settings.defaultTaskView,
            browserNotifications: sourceState.settings.browserNotifications,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const [
          yearsSnap,
          domainsSnap,
          tasksSnap,
          templatesSnap,
          remindersSnap,
          logsSnap,
          countersSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'users', user.uid, 'years'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'domains'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'tasks'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'templates'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'examReminders'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'activityLogs'), where('ownerId', '==', user.uid))),
          getDocs(query(collection(db, 'users', user.uid, 'taskCounters'), where('ownerId', '==', user.uid))),
        ]);

        const existingYearIds = new Set(yearsSnap.docs.map((d) => d.id));
        const existingDomainIds = new Set(domainsSnap.docs.map((d) => d.id));
        const existingTaskIds = new Set(tasksSnap.docs.map((d) => d.id));
        const existingTemplateIds = new Set(templatesSnap.docs.map((d) => d.id));
        const existingReminderIds = new Set(remindersSnap.docs.map((d) => d.id));
        const existingLogIds = new Set(logsSnap.docs.map((d) => d.id));
        const serverCounters: Record<string, number> = {};
        const existingCounterIds = new Set<string>();
        countersSnap.docs.forEach((d) => {
          existingCounterIds.add(d.id);
          const data = d.data() as { year?: number; lastSequence?: number };
          const yKey = String(data.year ?? d.id);
          serverCounters[yKey] = Math.max(serverCounters[yKey] ?? 0, Number(data.lastSequence || 0));
        });

        const mergedCounters = reconcileTaskCounters(
          { ...serverCounters, ...(sourceState.taskCounters || {}) },
          sourceState.tasks,
          sourceState.managedYears
        );

        const ops: Array<{
          ref: ReturnType<typeof doc>;
          payload: Record<string, unknown>;
          merge: boolean;
        }> = [];

        for (const y of sourceState.managedYears) {
          const isNew = !existingYearIds.has(y.id);
          ops.push({
            ref: doc(db, 'users', user.uid, 'years', y.id),
            payload: sanitizeForFirestore({
              ...y,
              ownerId: user.uid,
              ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
              serverUpdatedAt: serverTimestamp(),
            }),
            merge: !isNew,
          });
        }
        for (const d of sourceState.domains) {
          const isNew = !existingDomainIds.has(d.id);
          ops.push({
            ref: doc(db, 'users', user.uid, 'domains', d.id),
            payload: sanitizeForFirestore({
              ...d,
              ownerId: user.uid,
              ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
              serverUpdatedAt: serverTimestamp(),
            }),
            merge: !isNew,
          });
        }
        for (const t of sourceState.tasks) {
          const isNew = !existingTaskIds.has(t.id);
          ops.push({
            ref: doc(db, 'users', user.uid, 'tasks', t.id),
            payload: sanitizeForFirestore({
              ...t,
              ownerId: user.uid,
              ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
              serverUpdatedAt: serverTimestamp(),
            }),
            merge: !isNew,
          });
        }
        for (const tpl of sourceState.templates || []) {
          const isNew = !existingTemplateIds.has(tpl.id);
          ops.push({
            ref: doc(db, 'users', user.uid, 'templates', tpl.id),
            payload: sanitizeForFirestore({
              ...tpl,
              ownerId: user.uid,
              ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
              serverUpdatedAt: serverTimestamp(),
            }),
            merge: !isNew,
          });
        }
        for (const r of sourceState.examReminders) {
          const isNew = !existingReminderIds.has(r.id);
          ops.push({
            ref: doc(db, 'users', user.uid, 'examReminders', r.id),
            payload: sanitizeForFirestore({
              ...r,
              ownerId: user.uid,
              ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
              serverUpdatedAt: serverTimestamp(),
            }),
            merge: !isNew,
          });
        }
        const nowIso = new Date().toISOString();
        for (const [yearKey, lastSequence] of Object.entries(mergedCounters)) {
          const isNew = !existingCounterIds.has(yearKey);
          ops.push({
            ref: doc(db, 'users', user.uid, 'taskCounters', yearKey),
            payload: isNew
              ? {
                  id: yearKey,
                  ownerId: user.uid,
                  year: Number(yearKey),
                  lastSequence,
                  updatedAt: nowIso,
                  serverCreatedAt: serverTimestamp(),
                  serverUpdatedAt: serverTimestamp(),
                }
              : {
                  lastSequence,
                  updatedAt: nowIso,
                  serverUpdatedAt: serverTimestamp(),
                },
            merge: !isNew,
          });
        }
        for (const l of sourceState.activityLogs.slice(0, 100)) {
          if (existingLogIds.has(l.id)) continue;
          ops.push({
            ref: doc(db, 'users', user.uid, 'activityLogs', l.id),
            payload: sanitizeForFirestore({
              ...l,
              ownerId: user.uid,
              serverCreatedAt: serverTimestamp(),
            }),
            merge: false,
          });
        }

        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            if (op.merge) batch.set(op.ref, op.payload, { merge: true });
            else batch.set(op.ref, op.payload);
          }
          await batch.commit();
        }
        setCloudSyncStatus('synced');
      } catch (err) {
        setCloudSyncStatus('error');
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    []
  );

  // Attach Firestore real-time listeners when authenticated
  useEffect(() => {
    if (!authUser) return;
    let active = true;
    let unsubs: Array<() => void> = [];

    const setupSync = async () => {
      setCloudSyncStatus('syncing');
      try {
        const domainsQ = query(
          collection(db, 'users', authUser.uid, 'domains'),
          where('ownerId', '==', authUser.uid)
        );
        const yearsQ = query(
          collection(db, 'users', authUser.uid, 'years'),
          where('ownerId', '==', authUser.uid)
        );
        const templatesQ = query(
          collection(db, 'users', authUser.uid, 'templates'),
          where('ownerId', '==', authUser.uid)
        );
        const countersQ = query(
          collection(db, 'users', authUser.uid, 'taskCounters'),
          where('ownerId', '==', authUser.uid)
        );
        const [existingDomains, existingYears, existingTemplates, existingCounters] = await Promise.all([
          getDocs(domainsQ),
          getDocs(yearsQ),
          getDocs(templatesQ),
          getDocs(countersQ),
        ]);
        if (existingDomains.empty) {
          await uploadStateToCloud(authUser, stateRef.current);
        } else {
          if (existingYears.empty) {
            const batch = writeBatch(db);
            for (const y of stateRef.current.managedYears) {
              batch.set(
                doc(db, 'users', authUser.uid, 'years', y.id),
                sanitizeForFirestore({
                  ...y,
                  ownerId: authUser.uid,
                  serverCreatedAt: serverTimestamp(),
                  serverUpdatedAt: serverTimestamp(),
                })
              );
            }
            await batch.commit();
          }
          if (existingTemplates.empty && stateRef.current.templates.length > 0) {
            const batch = writeBatch(db);
            for (const tpl of stateRef.current.templates) {
              batch.set(
                doc(db, 'users', authUser.uid, 'templates', tpl.id),
                sanitizeForFirestore({
                  ...tpl,
                  ownerId: authUser.uid,
                  serverCreatedAt: serverTimestamp(),
                  serverUpdatedAt: serverTimestamp(),
                })
              );
            }
            await batch.commit();
          }
          if (existingCounters.empty) {
            const initialCounters = reconcileTaskCounters(
              stateRef.current.taskCounters,
              stateRef.current.tasks,
              stateRef.current.managedYears
            );
            const batch = writeBatch(db);
            const nowIso = new Date().toISOString();
            for (const [yrKey, lastSequence] of Object.entries(initialCounters)) {
              batch.set(doc(db, 'users', authUser.uid, 'taskCounters', yrKey), {
                id: yrKey,
                ownerId: authUser.uid,
                year: Number(yrKey),
                lastSequence,
                updatedAt: nowIso,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
        }

        if (!active) return;

        const uYears = onSnapshot(
          yearsQ,
          (snap) => {
            const list = snap.docs.map((d) => d.data() as ManagedYear);
            if (list.length > 0) {
              setState((prev) => ({
                ...prev,
                managedYears: sortManagedYearsNewestFirst(list),
              }));
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/years`)
        );

        const uDomains = onSnapshot(
          query(collection(db, 'users', authUser.uid, 'domains'), where('ownerId', '==', authUser.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => d.data() as WorkDomain)
              .sort((a, b) => a.order - b.order);
            if (list.length > 0) {
              setState((prev) => ({ ...prev, domains: list }));
            }
            setCloudSyncStatus('synced');
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/domains`)
        );

        const uTasks = onSnapshot(
          query(collection(db, 'users', authUser.uid, 'tasks'), where('ownerId', '==', authUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => {
              const raw = d.data() as WorkTask;
              return { ...raw, managementYear: getTaskManagementYear(raw) };
            });
            setState((prev) => ({
              ...prev,
              tasks: list,
              taskCounters: reconcileTaskCounters(prev.taskCounters, list, prev.managedYears),
            }));
            setCloudSyncStatus('synced');
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/tasks`)
        );

        const uCounters = onSnapshot(
          countersQ,
          (snap) => {
            const serverCounters: Record<string, number> = {};
            snap.docs.forEach((d) => {
              const data = d.data() as { year?: number; lastSequence?: number };
              const yrKey = String(data.year ?? d.id);
              serverCounters[yrKey] = Math.max(
                serverCounters[yrKey] ?? 0,
                Number(data.lastSequence || 0)
              );
            });
            setState((prev) => ({
              ...prev,
              taskCounters: reconcileTaskCounters(
                { ...(prev.taskCounters || {}), ...serverCounters },
                prev.tasks,
                prev.managedYears
              ),
            }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/taskCounters`)
        );

        const uTemplates = onSnapshot(
          templatesQ,
          (snap) => {
            const list = snap.docs
              .map((d) => d.data() as WorkTemplate)
              .sort((a, b) => {
                if (a.isFrequent !== b.isFrequent) return a.isFrequent ? -1 : 1;
                return b.updatedAt.localeCompare(a.updatedAt);
              });
            setState((prev) => ({ ...prev, templates: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/templates`)
        );

        const uReminders = onSnapshot(
          query(collection(db, 'users', authUser.uid, 'examReminders'), where('ownerId', '==', authUser.uid)),
          (snap) => {
            const list = snap.docs.map((d) => {
              const raw = d.data() as ExamReminder;
              return {
                ...raw,
                examFormat: raw.examFormat || '',
                endTime: raw.endTime || '',
                proctor: raw.proctor || '',
                linkedTaskId: raw.linkedTaskId || '',
                completed: Boolean(raw.completed),
              };
            });
            setState((prev) => ({ ...prev, examReminders: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/examReminders`)
        );

        const uLogs = onSnapshot(
          query(collection(db, 'users', authUser.uid, 'activityLogs'), where('ownerId', '==', authUser.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => d.data() as ActivityLog)
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
            setState((prev) => ({ ...prev, activityLogs: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${authUser.uid}/activityLogs`)
        );

        unsubs = [uYears, uDomains, uTasks, uCounters, uTemplates, uReminders, uLogs];
      } catch (err) {
        console.error('Firestore setup error:', err);
        setCloudSyncStatus('error');
      }
    };

    setupSync();

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [authUser, uploadStateToCloud]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
    try {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // Ignore persistence fallback restrictions in strict browser modes
      }
      await signInWithPopup(auth, googleProvider);
      setAuthError(null);
      pushToast('success', 'Đã đăng nhập Google và bật đồng bộ Cloud Firestore.');
    } catch (err) {
      const classified = classifyGoogleSignInError(err, currentHost);
      setAuthError(classified);
      if (classified.category === 'unauthorized-domain') {
        recheckAuthorizedDomains().catch(() => {});
      }
      pushToast('error', classified.message);
    }
  }, [pushToast, recheckAuthorizedDomains]);

  const signOutGoogle = useCallback(async () => {
    await signOut(auth);
    setAuthError(null);
    pushToast('info', 'Đã đăng xuất tài khoản Google. Dữ liệu tiếp tục lưu cục bộ.');
  }, [pushToast]);

  const syncLocalToCloud = useCallback(async () => {
    if (!authUser) {
      pushToast('warning', 'Vui lòng đăng nhập Google trước khi đồng bộ lên Cloud.');
      return;
    }
    try {
      await uploadStateToCloud(authUser, stateRef.current);
      pushToast('success', 'Đã đồng bộ toàn bộ dữ liệu lên Cloud Firestore.');
    } catch (err) {
      pushToast(
        'error',
        `Lỗi đồng bộ Cloud Firestore: ${err instanceof Error ? err.message : 'Không xác định'}`
      );
    }
  }, [authUser, pushToast, uploadStateToCloud]);

  // Helper to append immutable ActivityLog
  const makeLog = useCallback(
    (
      actionType: ActivityActionType,
      summary: string,
      details: string,
      refs?: {
        taskId?: string;
        taskCode?: string;
        taskTitle?: string;
        domainId?: string;
        stageId?: string;
        stageTitle?: string;
      }
    ): ActivityLog => ({
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actionType,
      summary,
      details,
      ...refs,
      actorName: stateRef.current.settings.displayName || 'Bùi Minh Đức',
    }),
    []
  );

  // Automatic 24h exam reminder trigger (deduplicated via notifiedKey)
  useEffect(() => {
    const updates: ExamReminder[] = [];
    const newLogs: ActivityLog[] = [];

    for (const rem of state.examReminders) {
      const ev = evaluateExamReminder(rem, nowTick);
      if (ev.shouldTrigger24hNotification) {
        const updatedRem: ExamReminder = {
          ...rem,
          notifiedKey: ev.scheduleKey,
          updatedAt: new Date().toISOString(),
        };
        updates.push(updatedRem);
        newLogs.push(
          makeLog(
            'EXAM_REMINDER_NOTIFIED',
            `Hệ thống nhắc trước 24h lịch: ${rem.title}`,
            `Thời gian thi/coi thi: ${rem.startTime} ngày ${formatDisplayDate(rem.examDate)}${rem.location ? ` tại ${rem.location}` : ''}.`,
            { domainId: 'domain-exam' }
          )
        );
        if (
          state.settings.browserNotifications &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(`Nhắc lịch thi/coi thi (còn dưới 24h)`, {
              body: `${rem.title} — ${rem.startTime} ngày ${formatDisplayDate(rem.examDate)}${rem.location ? ` · ${rem.location}` : ''}`,
            });
          } catch {
            // ignore notification errors in headless contexts
          }
        }
      }
    }

    if (updates.length > 0) {
      setState((prev) => ({
        ...prev,
        examReminders: prev.examReminders.map((r) => updates.find((u) => u.id === r.id) || r),
        activityLogs: [...newLogs, ...prev.activityLogs],
        lastUpdatedAt: new Date().toISOString(),
      }));
      if (authUser) {
        updates.forEach((u) => syncReminderDoc(u).catch(() => {}));
        newLogs.forEach((l) => syncLogDoc(l).catch(() => {}));
      }
    }
  }, [nowTick, state.examReminders, state.settings.browserNotifications, authUser, makeLog, syncReminderDoc, syncLogDoc]);

  const notifications = useMemo(() => {
    const readSet = new Set(state.readNotificationIds);
    return generateSystemNotifications(
      state.tasks,
      state.examReminders,
      state.settings.defaultReminderDays,
      nowTick,
      readSet
    );
  }, [state.tasks, state.examReminders, state.settings.defaultReminderDays, state.readNotificationIds, nowTick]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      readNotificationIds: Array.from(new Set([...prev.readNotificationIds, id])),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      readNotificationIds: Array.from(
        new Set([...prev.readNotificationIds, ...notifications.map((n) => n.id)])
      ),
      examReminders: prev.examReminders.map((r) => ({ ...r, seen: true })),
    }));
  }, [notifications]);

  const openTaskDetail = useCallback((taskId: string) => {
    setSelectedTaskId(taskId);
  }, []);

  const closeTaskDetail = useCallback(() => {
    setSelectedTaskId(null);
  }, []);

  const openExamReminderDetail = useCallback((reminderId: string) => {
    setSelectedExamReminderId(reminderId);
  }, []);

  const closeExamReminderDetail = useCallback(() => {
    setSelectedExamReminderId(null);
  }, []);

  const ensureTaskYearUnlocked = useCallback(
    (task: WorkTask): { ok: boolean; error?: string } => {
      const yr = getTaskManagementYear(task);
      if (isYearLocked(yr, stateRef.current.managedYears)) {
        const msg = `Năm quản lý ${yr} đang ở trạng thái Đã khóa. Vui lòng mở khóa năm trong Cài đặt -> Quản lý năm trước khi chỉnh sửa dữ liệu.`;
        pushToast('error', msg);
        return { ok: false, error: msg };
      }
      return { ok: true };
    },
    [pushToast]
  );

  // Managed Year CRUD
  const createManagedYear = useCallback(
    (input: {
      name: string;
      startDate: string;
      endDate: string;
      status: YearStatus;
      notes: string;
    }) => {
      const check = validateYearInput(input, stateRef.current.managedYears);
      if (!check.ok || !check.year) {
        return { ok: false, error: check.error || 'Dữ liệu năm không hợp lệ.' };
      }
      const nowIso = new Date().toISOString();
      const newYear: ManagedYear = {
        id: `year-${check.year}-${Date.now().toString(36)}`,
        year: check.year,
        name: input.name.trim(),
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
        notes: input.notes.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'YEAR_CREATED',
        `Thêm năm quản lý mới: ${newYear.name} (${newYear.year})`,
        `Thời gian: ${formatDisplayDate(newYear.startDate)} – ${formatDisplayDate(newYear.endDate)} · Trạng thái: ${newYear.status}. ${newYear.notes || ''}`
      );
      setState((prev) => ({
        ...prev,
        managedYears: sortManagedYearsNewestFirst([...prev.managedYears, newYear]),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncYearDoc(newYear, true).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã thêm "${newYear.name}" vào danh mục năm toàn hệ thống.`);
      return { ok: true, year: newYear };
    },
    [makeLog, pushToast, syncLogDoc, syncYearDoc]
  );

  const updateManagedYear = useCallback(
    (
      id: string,
      input: {
        name: string;
        startDate: string;
        endDate: string;
        status: YearStatus;
        notes: string;
      }
    ) => {
      const existing = stateRef.current.managedYears.find((y) => y.id === id);
      if (!existing) return { ok: false, error: 'Không tìm thấy năm quản lý.' };
      const check = validateYearInput(input, stateRef.current.managedYears, id);
      if (!check.ok) {
        return { ok: false, error: check.error || 'Dữ liệu năm không hợp lệ.' };
      }
      const linkedCount = stateRef.current.tasks.filter(
        (t) => getTaskManagementYear(t) === existing.year
      ).length;
      const nowIso = new Date().toISOString();
      const updated: ManagedYear = {
        ...existing,
        name: input.name.trim(),
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
        notes: input.notes.trim(),
        updatedAt: nowIso,
      };
      const log = makeLog(
        'YEAR_UPDATED',
        `Cập nhật thông tin năm quản lý: ${updated.name} (${updated.year})`,
        `Thời gian: ${formatDisplayDate(updated.startDate)} – ${formatDisplayDate(updated.endDate)} · Trạng thái: ${updated.status} · Công việc liên kết: ${linkedCount} (giữ nguyên mốc thời gian từng công việc).`
      );
      // Do NOT alter startDate, initialDueDate, currentDueDate, or actualCompletedDate of existing tasks (15.3)
      setState((prev) => ({
        ...prev,
        managedYears: sortManagedYearsNewestFirst(
          prev.managedYears.map((y) => (y.id === id ? updated : y))
        ),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncYearDoc(updated).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã cập nhật thông tin "${updated.name}".`);
      return { ok: true };
    },
    [makeLog, pushToast, syncLogDoc, syncYearDoc]
  );

  const deleteManagedYear = useCallback(
    (id: string) => {
      const target = stateRef.current.managedYears.find((y) => y.id === id);
      if (!target) return { ok: false, error: 'Không tìm thấy năm quản lý.' };
      const check = canDeleteManagedYear(
        target,
        stateRef.current.tasks,
        stateRef.current.settings.defaultYear
      );
      if (!check.ok) {
        pushToast('error', check.error || 'Không thể xóa năm quản lý này.');
        return check;
      }
      const nowIso = new Date().toISOString();
      const log = makeLog(
        'YEAR_DELETED',
        `Xóa năm quản lý: ${target.name} (${target.year})`,
        `Đã xác nhận xóa năm không có công việc liên kết và không phải năm mặc định.`
      );
      const remainingYears = stateRef.current.managedYears.filter((y) => y.id !== id);
      setState((prev) => ({
        ...prev,
        managedYears: prev.managedYears.filter((y) => y.id !== id),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      if (selectedYear === target.year) {
        setSelectedYear(resolveActiveDefaultYear(stateRef.current.settings.defaultYear, remainingYears));
      }
      if (authUser) {
        deleteDoc(doc(db, 'users', authUser.uid, 'years', id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${authUser.uid}/years/${id}`)
        );
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã xóa "${target.name}" khỏi danh mục năm.`);
      return { ok: true };
    },
    [authUser, makeLog, pushToast, selectedYear, syncLogDoc]
  );

  const setDefaultManagedYear = useCallback(
    (year: number | null) => {
      const nowIso = new Date().toISOString();
      if (year === null) {
        const log = makeLog(
          'DEFAULT_YEAR_CHANGED',
          'Bỏ thiết lập năm mặc định của hệ thống',
          'Chưa thiết lập năm mặc định. Hệ thống giữ bộ lọc ở trạng thái chờ thiết lập và không tự chọn Tất cả các năm.'
        );
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, defaultYear: null },
          activityLogs: [log, ...prev.activityLogs],
          lastUpdatedAt: nowIso,
        }));
        if (selectedYear !== 'ALL') {
          setSelectedYear(null);
        }
        if (authUser) {
          const merged = { ...stateRef.current.settings, defaultYear: null };
          setDoc(
            doc(db, 'users', authUser.uid),
            {
              uid: authUser.uid,
              email: authUser.email || 'duc.bm@hus.edu.vn',
              displayName: merged.displayName,
              defaultYear: deleteField(),
              defaultReminderDays: merged.defaultReminderDays,
              defaultPriority: merged.defaultPriority,
              density: merged.density,
              defaultTaskView: merged.defaultTaskView,
              browserNotifications: merged.browserNotifications,
              serverUpdatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${authUser.uid}`));
          syncLogDoc(log).catch(() => {});
        }
        pushToast(
          'warning',
          'Đã bỏ Năm mặc định. Vui lòng thiết lập Năm mặc định trong Quản lý năm.'
        );
        return;
      }

      const target = stateRef.current.managedYears.find((y) => y.year === year);
      if (!target) return;
      const log = makeLog(
        'DEFAULT_YEAR_CHANGED',
        `Đặt "${target.name}" (${year}) làm năm mặc định của hệ thống`,
        `Bộ lọc năm toàn hệ thống và các lần mở ứng dụng tiếp theo tự động hiển thị dữ liệu năm ${year}.`
      );
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, defaultYear: year },
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      setSelectedYear(year);
      if (authUser) {
        const merged = { ...stateRef.current.settings, defaultYear: year };
        setDoc(
          doc(db, 'users', authUser.uid),
          {
            uid: authUser.uid,
            email: authUser.email || 'duc.bm@hus.edu.vn',
            displayName: merged.displayName,
            defaultYear: year,
            defaultReminderDays: merged.defaultReminderDays,
            defaultPriority: merged.defaultPriority,
            density: merged.density,
            defaultTaskView: merged.defaultTaskView,
            browserNotifications: merged.browserNotifications,
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${authUser.uid}`));
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã đặt "${target.name}" làm năm mặc định và cập nhật bộ lọc toàn hệ thống.`);
    },
    [authUser, makeLog, pushToast, selectedYear, syncLogDoc]
  );

  const toggleYearLock = useCallback(
    (id: string) => {
      const target = stateRef.current.managedYears.find((y) => y.id === id);
      if (!target) return;
      const nextStatus: YearStatus =
        target.status === 'Đã khóa'
          ? target.year === stateRef.current.settings.defaultYear
            ? 'Đang hoạt động'
            : 'Lưu trữ'
          : 'Đã khóa';
      const nowIso = new Date().toISOString();
      const updated: ManagedYear = { ...target, status: nextStatus, updatedAt: nowIso };
      const log = makeLog(
        'YEAR_LOCK_CHANGED',
        nextStatus === 'Đã khóa'
          ? `Khóa dữ liệu năm quản lý: ${target.name} (${target.year})`
          : `Mở khóa năm quản lý: ${target.name} (${target.year})`,
        nextStatus === 'Đã khóa'
          ? 'Chuyển sang chế độ chỉ xem & xuất báo cáo để bảo toàn dữ liệu năm.'
          : `Khôi phục trạng thái "${nextStatus}", cho phép chỉnh sửa công việc thuộc năm này.`
      );
      setState((prev) => ({
        ...prev,
        managedYears: sortManagedYearsNewestFirst(
          prev.managedYears.map((y) => (y.id === id ? updated : y))
        ),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncYearDoc(updated).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast(
        nextStatus === 'Đã khóa' ? 'warning' : 'success',
        nextStatus === 'Đã khóa'
          ? `Đã khóa "${target.name}" (chỉ xem và xuất báo cáo).`
          : `Đã mở khóa "${target.name}" (${nextStatus}).`
      );
    },
    [makeLog, pushToast, syncLogDoc, syncYearDoc]
  );

  const transferTaskYear = useCallback(
    (taskId: string, targetYear: number) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return { ok: false, error: 'Không tìm thấy công việc.' };
      const sourceCheck = ensureTaskYearUnlocked(task);
      if (!sourceCheck.ok) return sourceCheck;
      if (isYearLocked(targetYear, stateRef.current.managedYears)) {
        const msg = `Không thể chuyển công việc sang năm ${targetYear} vì năm đích đang ở trạng thái Đã khóa.`;
        pushToast('error', msg);
        return { ok: false, error: msg };
      }
      const oldYear = getTaskManagementYear(task);
      if (oldYear === targetYear) return { ok: true };

      const nowIso = new Date().toISOString();
      const updatedTask: WorkTask = {
        ...task,
        managementYear: targetYear,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'TASK_YEAR_TRANSFERRED',
        `Chuyển năm quản lý công việc [${task.code}] từ năm ${oldYear} sang năm ${targetYear}`,
        `Giữ nguyên toàn bộ công đoạn, ngày thực hiện, ghi chú và lịch sử gia hạn.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã chuyển công việc [${task.code}] sang năm quản lý ${targetYear}.`);
      return { ok: true };
    },
    [ensureTaskYearUnlocked, makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const transferAllTasksBetweenYears = useCallback(
    (sourceYear: number, targetYear: number) => {
      if (sourceYear === targetYear) {
        return { ok: false, error: 'Năm đích phải khác năm nguồn.' };
      }
      if (isYearLocked(sourceYear, stateRef.current.managedYears)) {
        return { ok: false, error: `Năm ${sourceYear} đang bị khóa, không thể chuyển công việc đi.` };
      }
      if (isYearLocked(targetYear, stateRef.current.managedYears)) {
        return { ok: false, error: `Năm đích ${targetYear} đang bị khóa.` };
      }
      const affected = stateRef.current.tasks.filter(
        (t) => getTaskManagementYear(t) === sourceYear
      );
      if (affected.length === 0) {
        return { ok: false, error: `Năm ${sourceYear} không có công việc nào để chuyển.` };
      }
      const nowIso = new Date().toISOString();
      const updatedIds = new Set(affected.map((t) => t.id));
      const updatedTasks = stateRef.current.tasks.map((t) =>
        updatedIds.has(t.id) ? { ...t, managementYear: targetYear, updatedAt: nowIso } : t
      );
      const log = makeLog(
        'TASK_YEAR_TRANSFERRED',
        `Chuyển toàn bộ ${affected.length} công việc từ năm ${sourceYear} sang năm ${targetYear}`,
        `Danh sách mã: ${affected.map((t) => t.code).join(', ')}. Toàn bộ công đoạn và lịch sử được giữ nguyên.`
      );
      setState((prev) => ({
        ...prev,
        tasks: updatedTasks,
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      if (authUser) {
        updatedTasks
          .filter((t) => updatedIds.has(t.id))
          .forEach((t) => syncTaskDoc(t).catch(() => {}));
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã chuyển ${affected.length} công việc sang năm ${targetYear}.`);
      return { ok: true, count: affected.length };
    },
    [authUser, makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  // Domain CRUD
  const createDomain = useCallback(
    (input: { name: string; description: string; colorKey: DomainColorKey }) => {
      const trimmed = input.name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Vui lòng nhập tên mảng công việc.' };
      }
      const nowIso = new Date().toISOString();
      const newDomain: WorkDomain = {
        id: `domain-${Date.now()}`,
        code: generateUniqueDomainCode(stateRef.current.domains),
        name: trimmed,
        description: input.description.trim(),
        colorKey: input.colorKey,
        isCore: false,
        order: stateRef.current.domains.length + 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'DOMAIN_CREATED',
        `Thêm mảng công việc mới: ${newDomain.name}`,
        `Mã mảng: ${newDomain.code}. Nội dung: ${newDomain.description || 'Không có mô tả'}`,
        { domainId: newDomain.id }
      );
      setState((prev) => ({
        ...prev,
        domains: [...prev.domains, newDomain],
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncDomainDoc(newDomain, true).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã thêm mảng công việc "${newDomain.name}" (${newDomain.code}).`);
      return { ok: true };
    },
    [makeLog, pushToast, syncDomainDoc, syncLogDoc]
  );

  const updateDomain = useCallback(
    (id: string, input: { name: string; description: string; colorKey?: DomainColorKey }) => {
      const nowIso = new Date().toISOString();
      let updatedDomain: WorkDomain | null = null;
      setState((prev) => ({
        ...prev,
        domains: prev.domains.map((d) => {
          if (d.id !== id) return d;
          updatedDomain = {
            ...d,
            name: input.name.trim() || d.name,
            description: input.description.trim(),
            colorKey: input.colorKey || d.colorKey,
            updatedAt: nowIso,
          };
          return updatedDomain;
        }),
        lastUpdatedAt: nowIso,
      }));
      if (updatedDomain) {
        const log = makeLog(
          'DOMAIN_UPDATED',
          `Cập nhật thông tin mảng "${(updatedDomain as WorkDomain).name}"`,
          `Mô tả mới: ${(updatedDomain as WorkDomain).description}`,
          { domainId: id }
        );
        setState((prev) => ({ ...prev, activityLogs: [log, ...prev.activityLogs] }));
        syncDomainDoc(updatedDomain).catch(() => {});
        syncLogDoc(log).catch(() => {});
        pushToast('success', 'Đã cập nhật thông tin mảng công việc.');
      }
    },
    [makeLog, pushToast, syncDomainDoc, syncLogDoc]
  );

  const deleteDomain = useCallback(
    (id: string) => {
      const check = canDeleteDomain(id, stateRef.current.tasks);
      if (!check.ok) {
        pushToast('error', check.error || 'Không thể xóa mảng công việc.');
        return check;
      }
      const target = stateRef.current.domains.find((d) => d.id === id);
      if (!target) return { ok: false, error: 'Không tìm thấy mảng công việc.' };

      const nowIso = new Date().toISOString();
      const log = makeLog(
        'DOMAIN_DELETED',
        `Xóa mảng công việc trống: ${target.name} (${target.code})`,
        `Đã xóa mảng không còn công việc nào bên trong.`,
        { domainId: id }
      );
      setState((prev) => ({
        ...prev,
        domains: prev.domains.filter((d) => d.id !== id),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      if (authUser) {
        deleteDoc(doc(db, 'users', authUser.uid, 'domains', id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${authUser.uid}/domains/${id}`)
        );
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã xóa mảng công việc "${target.name}".`);
      return { ok: true };
    },
    [authUser, makeLog, pushToast, syncLogDoc]
  );

  // Task CRUD
  const createTask = useCallback(
    async (input: {
      title: string;
      domainId: string;
      managementYear?: number;
      description: string;
      startDate: string;
      initialDueDate: string;
      priority: PriorityLevel;
      status: TaskStatus;
      notesSummary: string;
      waitingReason?: string;
      sourceTemplateId?: string;
      sourceTemplateName?: string;
      attachments: AttachmentItem[];
      stages?: Omit<WorkStage, 'id' | 'extensions' | 'workNotes'>[];
    }): Promise<WorkTask | null> => {
      const targetYear =
        input.managementYear ??
        getEffectiveCreationYear(
          selectedYear,
          stateRef.current.settings.defaultYear,
          stateRef.current.managedYears
        );
      if (isYearLocked(targetYear, stateRef.current.managedYears)) {
        pushToast(
          'error',
          `Năm quản lý ${targetYear} đang ở trạng thái Đã khóa, không thể thêm công việc mới.`
        );
        return null;
      }

      const nowIso = new Date().toISOString();
      const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const stages: WorkStage[] = (input.stages || []).map((s, idx) => ({
        ...s,
        id: `st-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        order: idx + 1,
        extensions: [],
        workNotes: [],
      }));

      const effectiveStatus: TaskStatus =
        stages.length > 0
          ? deriveStatusFromProgress(
              calculateTaskProgress({ stages, manualProgress: 0 }),
              input.status,
              true
            )
          : input.status;

      const buildTaskAndLog = (code: string) => {
        const task: WorkTask = {
          id: taskId,
          code,
          title: input.title.trim(),
          domainId: input.domainId,
          managementYear: targetYear,
          description: input.description.trim(),
          startDate: input.startDate,
          initialDueDate: input.initialDueDate,
          currentDueDate: input.initialDueDate,
          actualCompletedDate:
            effectiveStatus === 'Hoàn thành' ? getVietnamTodayIso(new Date()) : undefined,
          priority: input.priority,
          status: effectiveStatus,
          manualProgress:
            effectiveStatus === 'Hoàn thành' ? 100 : effectiveStatus === 'Đang thực hiện' ? 25 : 0,
          notesSummary: input.notesSummary.trim(),
          ...(effectiveStatus === 'Chờ xử lý'
            ? {
                waitingReason: input.waitingReason?.trim() || '',
                waitingSince: nowIso,
              }
            : {}),
          ...(input.sourceTemplateId ? { sourceTemplateId: input.sourceTemplateId } : {}),
          ...(input.sourceTemplateName ? { sourceTemplateName: input.sourceTemplateName } : {}),
          stages,
          extensions: [],
          workNotes: [],
          pauseHistory: [],
          attachments: input.attachments,
          createdAt: `${input.startDate}T08:00:00.000Z`,
          updatedAt: nowIso,
        };

        const log: ActivityLog = {
          id: logId,
          timestamp: nowIso,
          actionType: 'TASK_CREATED',
          summary: input.sourceTemplateName
            ? `Tạo công việc [${task.code}] từ mẫu "${input.sourceTemplateName}"`
            : `Tạo công việc mới [${task.code}] ${task.title}`,
          details: `Năm quản lý: ${task.managementYear} · Hạn hoàn thành: ${formatDisplayDate(task.initialDueDate)} · Ưu tiên: ${task.priority} · Trạng thái: ${task.status}`,
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          actorName: stateRef.current.settings.displayName || 'Bùi Minh Đức',
        };
        return { task, log };
      };

      const matchedTemplate = input.sourceTemplateId
        ? stateRef.current.templates.find((tpl) => tpl.id === input.sourceTemplateId)
        : undefined;

      if (authUser) {
        try {
          const txResult = await runTransaction(db, async (tx) => {
            const yearKey = String(targetYear);
            const counterRef = doc(db, 'users', authUser.uid, 'taskCounters', yearKey);
            const taskRef = doc(db, 'users', authUser.uid, 'tasks', taskId);
            const logRef = doc(db, 'users', authUser.uid, 'activityLogs', logId);
            const templateRef = input.sourceTemplateId
              ? doc(db, 'users', authUser.uid, 'templates', input.sourceTemplateId)
              : null;

            const counterSnap = await tx.get(counterRef);
            const templateSnap = templateRef ? await tx.get(templateRef) : null;

            const serverLastSeq = counterSnap.exists()
              ? Number((counterSnap.data() as { lastSequence?: number }).lastSequence || 0)
              : 0;
            const localCounters = readMergedLocalStorageCounters();
            const combinedCounters: Record<string, number> = {
              ...localCounters,
              [yearKey]: Math.max(serverLastSeq, localCounters[yearKey] ?? 0),
            };

            const alloc = allocateNextTaskCode(
              targetYear,
              combinedCounters,
              stateRef.current.tasks
            );
            const { task, log } = buildTaskAndLog(alloc.code);

            let updatedTemplate: WorkTemplate | undefined;
            if (templateRef && templateSnap?.exists()) {
              const tplData = templateSnap.data() as WorkTemplate;
              const nextUsage = (Number(tplData.usageCount) || 0) + 1;
              updatedTemplate = {
                ...tplData,
                usageCount: nextUsage,
                updatedAt: nowIso,
              };
            } else if (matchedTemplate) {
              updatedTemplate = {
                ...matchedTemplate,
                usageCount: (matchedTemplate.usageCount || 0) + 1,
                updatedAt: nowIso,
              };
            }

            if (!counterSnap.exists()) {
              tx.set(counterRef, {
                id: yearKey,
                ownerId: authUser.uid,
                year: targetYear,
                lastSequence: alloc.seq,
                updatedAt: nowIso,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              });
            } else {
              tx.update(counterRef, {
                lastSequence: alloc.seq,
                updatedAt: nowIso,
                serverUpdatedAt: serverTimestamp(),
              });
            }

            tx.set(
              taskRef,
              sanitizeForFirestore({
                ...task,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              })
            );

            if (templateRef && templateSnap?.exists() && updatedTemplate) {
              tx.update(templateRef, {
                usageCount: updatedTemplate.usageCount,
                updatedAt: nowIso,
                serverUpdatedAt: serverTimestamp(),
              });
            }

            tx.set(
              logRef,
              sanitizeForFirestore({
                ...log,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
              })
            );

            return { task, log, nextCounters: alloc.nextCounters, updatedTemplate };
          });

          setState((prev) => ({
            ...prev,
            tasks: prev.tasks.some((t) => t.id === txResult.task.id)
              ? prev.tasks
              : [txResult.task, ...prev.tasks],
            taskCounters: reconcileTaskCounters(
              { ...(prev.taskCounters || {}), ...txResult.nextCounters },
              [txResult.task, ...prev.tasks],
              prev.managedYears
            ),
            templates: txResult.updatedTemplate
              ? prev.templates.map((tpl) =>
                  tpl.id === txResult.updatedTemplate!.id ? txResult.updatedTemplate! : tpl
                )
              : prev.templates,
            activityLogs: prev.activityLogs.some((l) => l.id === txResult.log.id)
              ? prev.activityLogs
              : [txResult.log, ...prev.activityLogs],
            lastUpdatedAt: nowIso,
          }));
          pushToast('success', `Đã tạo công việc "${txResult.task.title}" (${txResult.task.code}).`);
          return txResult.task;
        } catch (error) {
          pushToast(
            'error',
            `Không thể cấp mã và lưu công việc lên Cloud Firestore: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`
          );
          handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}/tasks/${taskId}`);
          return null;
        }
      }

      const mergedCounters = readMergedLocalStorageCounters();
      const alloc = allocateNextTaskCode(targetYear, mergedCounters, stateRef.current.tasks);
      const { task: newTask, log } = buildTaskAndLog(alloc.code);
      const updatedTemplate: WorkTemplate | undefined = matchedTemplate
        ? {
            ...matchedTemplate,
            usageCount: (matchedTemplate.usageCount || 0) + 1,
            updatedAt: nowIso,
          }
        : undefined;

      const nextState: AppWorkspaceState = {
        ...stateRef.current,
        tasks: [newTask, ...stateRef.current.tasks],
        taskCounters: alloc.nextCounters,
        templates: updatedTemplate
          ? stateRef.current.templates.map((tpl) =>
              tpl.id === updatedTemplate.id ? updatedTemplate : tpl
            )
          : stateRef.current.templates,
        activityLogs: [log, ...stateRef.current.activityLogs],
        lastUpdatedAt: nowIso,
      };
      stateRef.current = nextState;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // ignore storage quota errors
      }
      setState(nextState);
      pushToast('success', `Đã tạo công việc "${newTask.title}" (${newTask.code}).`);
      return newTask;
    },
    [authUser, pushToast, readMergedLocalStorageCounters, selectedYear]
  );

  const updateTask = useCallback(
    (
      taskId: string,
      updates: Partial<
        Pick<
          WorkTask,
          | 'title'
          | 'domainId'
          | 'description'
          | 'startDate'
          | 'priority'
          | 'status'
          | 'manualProgress'
          | 'notesSummary'
          | 'waitingReason'
          | 'actualCompletedDate'
          | 'attachments'
        >
      >
    ) => {
      const existingTarget = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!existingTarget || !ensureTaskYearUnlocked(existingTarget).ok) return;
      const nowIso = new Date().toISOString();
      let updatedTask: WorkTask | null = null;
      let prevTask: WorkTask | null = null;

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          prevTask = t;
          const nextStatus = updates.status ?? t.status;
          let nextManual = updates.manualProgress ?? t.manualProgress;
          if (t.stages.length === 0 && updates.status === 'Hoàn thành') {
            nextManual = 100;
          } else if (t.stages.length === 0 && updates.status === 'Chưa thực hiện') {
            nextManual = 0;
          } else if (
            t.stages.length === 0 &&
            updates.manualProgress !== undefined &&
            updates.status === undefined &&
            t.status !== 'Tạm hoãn'
          ) {
            const derived = deriveStatusFromProgress(updates.manualProgress, t.status, true);
            const waitingFields =
              derived === 'Chờ xử lý'
                ? {
                    waitingSince: t.waitingSince || nowIso,
                    waitingReason: updates.waitingReason ?? t.waitingReason ?? '',
                  }
                : { waitingSince: '', waitingReason: '' };
            updatedTask = {
              ...t,
              ...updates,
              ...waitingFields,
              manualProgress: nextManual,
              status: derived,
              actualCompletedDate:
                derived === 'Hoàn thành'
                  ? updates.actualCompletedDate || t.actualCompletedDate || getVietnamTodayIso(new Date())
                  : undefined,
              updatedAt: nowIso,
            };
            return updatedTask;
          }

          const waitingFields =
            nextStatus === 'Chờ xử lý'
              ? {
                  waitingSince: t.status === 'Chờ xử lý' && t.waitingSince ? t.waitingSince : nowIso,
                  waitingReason: updates.waitingReason ?? t.waitingReason ?? '',
                }
              : { waitingSince: '', waitingReason: '' };

          updatedTask = {
            ...t,
            ...updates,
            ...waitingFields,
            status: nextStatus,
            manualProgress: nextManual,
            actualCompletedDate:
              nextStatus === 'Hoàn thành'
                ? updates.actualCompletedDate || t.actualCompletedDate || getVietnamTodayIso(new Date())
                : updates.actualCompletedDate,
            updatedAt: nowIso,
          };
          return updatedTask;
        }),
        lastUpdatedAt: nowIso,
      }));

      if (updatedTask && prevTask) {
        const ut = updatedTask as WorkTask;
        const pt = prevTask as WorkTask;
        const actionType: ActivityActionType =
          ut.status !== pt.status
            ? ut.status === 'Hoàn thành'
              ? 'TASK_COMPLETED'
              : 'TASK_STATUS_CHANGED'
            : 'TASK_UPDATED';
        const log = makeLog(
          actionType,
          ut.status !== pt.status
            ? `Cập nhật trạng thái [${ut.code}] từ "${pt.status}" sang "${ut.status}"`
            : `Chỉnh sửa thông tin công việc [${ut.code}] ${ut.title}`,
          `Tiến độ hiện tại: ${calculateTaskProgress(ut)}% · Ưu tiên: ${ut.priority}`,
          {
            taskId: ut.id,
            taskCode: ut.code,
            taskTitle: ut.title,
            domainId: ut.domainId,
          }
        );
        setState((prev) => ({ ...prev, activityLogs: [log, ...prev.activityLogs] }));
        syncTaskDoc(ut).catch(() => {});
        syncLogDoc(log).catch(() => {});
      }
    },
    [ensureTaskYearUnlocked, makeLog, syncLogDoc, syncTaskDoc]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      const target = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!target || !ensureTaskYearUnlocked(target).ok) return;
      const nowIso = new Date().toISOString();
      const log = makeLog(
        'TASK_DELETED',
        `Xóa công việc [${target.code}] ${target.title}`,
        `Đã xác nhận xóa công việc khỏi hệ thống.`,
        {
          taskId: target.id,
          taskCode: target.code,
          taskTitle: target.title,
          domainId: target.domainId,
        }
      );
      const affectedReminders = stateRef.current.examReminders
        .filter((r) => r.linkedTaskId === taskId)
        .map((r) => ({ ...r, linkedTaskId: '', updatedAt: nowIso }));

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
        examReminders:
          affectedReminders.length > 0
            ? prev.examReminders.map((r) => affectedReminders.find((u) => u.id === r.id) || r)
            : prev.examReminders,
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null);
      }
      if (authUser) {
        deleteDoc(doc(db, 'users', authUser.uid, 'tasks', taskId)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${authUser.uid}/tasks/${taskId}`)
        );
        affectedReminders.forEach((rem) => syncReminderDoc(rem).catch(() => {}));
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã xóa công việc "${target.title}".`);
    },
    [authUser, makeLog, pushToast, selectedTaskId, syncLogDoc, syncReminderDoc]
  );

  const duplicateTask = useCallback(
    async (taskId: string): Promise<WorkTask | null> => {
      const src = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!src) return null;
      const targetYear = getTaskManagementYear(src);
      if (isYearLocked(targetYear, stateRef.current.managedYears)) {
        pushToast(
          'error',
          `Năm quản lý ${targetYear} đang ở trạng thái Đã khóa, không thể nhân bản công việc.`
        );
        return null;
      }

      const nowIso = new Date().toISOString();
      const todayStr = formatIsoDateLocal(new Date());
      const clonedId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const buildCloneAndLog = (code: string) => {
        const cloned: WorkTask = {
          ...src,
          id: clonedId,
          code,
          managementYear: targetYear,
          title: `${src.title} (Bản sao)`,
          status: 'Chưa thực hiện',
          manualProgress: 0,
          actualCompletedDate: undefined,
          pauseReason: undefined,
          pausedAt: undefined,
          initialDueDate: src.currentDueDate >= todayStr ? src.currentDueDate : todayStr,
          currentDueDate: src.currentDueDate >= todayStr ? src.currentDueDate : todayStr,
          stages: src.stages.map((s, i) => ({
            ...s,
            id: `st-${Date.now()}-${i}`,
            status: 'Chưa thực hiện',
            actualCompletedDate: undefined,
            extensions: [],
            workNotes: [],
          })),
          extensions: [],
          workNotes: [],
          pauseHistory: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const log: ActivityLog = {
          id: logId,
          timestamp: nowIso,
          actionType: 'TASK_DUPLICATED',
          summary: `Nhân bản công việc [${src.code}] thành [${cloned.code}]`,
          details: `Tên bản sao: ${cloned.title}`,
          taskId: cloned.id,
          taskCode: cloned.code,
          taskTitle: cloned.title,
          domainId: cloned.domainId,
          actorName: stateRef.current.settings.displayName || 'Bùi Minh Đức',
        };
        return { cloned, log };
      };

      if (authUser) {
        try {
          const txResult = await runTransaction(db, async (tx) => {
            const yearKey = String(targetYear);
            const counterRef = doc(db, 'users', authUser.uid, 'taskCounters', yearKey);
            const taskRef = doc(db, 'users', authUser.uid, 'tasks', clonedId);
            const logRef = doc(db, 'users', authUser.uid, 'activityLogs', logId);

            const counterSnap = await tx.get(counterRef);
            const serverLastSeq = counterSnap.exists()
              ? Number((counterSnap.data() as { lastSequence?: number }).lastSequence || 0)
              : 0;
            const localCounters = readMergedLocalStorageCounters();
            const combinedCounters: Record<string, number> = {
              ...localCounters,
              [yearKey]: Math.max(serverLastSeq, localCounters[yearKey] ?? 0),
            };
            const alloc = allocateNextTaskCode(
              targetYear,
              combinedCounters,
              stateRef.current.tasks
            );
            const { cloned, log } = buildCloneAndLog(alloc.code);

            if (!counterSnap.exists()) {
              tx.set(counterRef, {
                id: yearKey,
                ownerId: authUser.uid,
                year: targetYear,
                lastSequence: alloc.seq,
                updatedAt: nowIso,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              });
            } else {
              tx.update(counterRef, {
                lastSequence: alloc.seq,
                updatedAt: nowIso,
                serverUpdatedAt: serverTimestamp(),
              });
            }

            tx.set(
              taskRef,
              sanitizeForFirestore({
                ...cloned,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              })
            );
            tx.set(
              logRef,
              sanitizeForFirestore({
                ...log,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
              })
            );
            return { cloned, log, nextCounters: alloc.nextCounters };
          });

          setState((prev) => ({
            ...prev,
            tasks: prev.tasks.some((t) => t.id === txResult.cloned.id)
              ? prev.tasks
              : [txResult.cloned, ...prev.tasks],
            taskCounters: reconcileTaskCounters(
              { ...(prev.taskCounters || {}), ...txResult.nextCounters },
              [txResult.cloned, ...prev.tasks],
              prev.managedYears
            ),
            activityLogs: prev.activityLogs.some((l) => l.id === txResult.log.id)
              ? prev.activityLogs
              : [txResult.log, ...prev.activityLogs],
            lastUpdatedAt: nowIso,
          }));
          pushToast('success', `Đã nhân bản công việc thành [${txResult.cloned.code}].`);
          return txResult.cloned;
        } catch (error) {
          pushToast(
            'error',
            `Không thể nhân bản công việc lên Cloud Firestore: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`
          );
          handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}/tasks/${clonedId}`);
          return null;
        }
      }

      const mergedCounters = readMergedLocalStorageCounters();
      const alloc = allocateNextTaskCode(targetYear, mergedCounters, stateRef.current.tasks);
      const { cloned, log } = buildCloneAndLog(alloc.code);
      const nextState: AppWorkspaceState = {
        ...stateRef.current,
        tasks: [cloned, ...stateRef.current.tasks],
        taskCounters: alloc.nextCounters,
        activityLogs: [log, ...stateRef.current.activityLogs],
        lastUpdatedAt: nowIso,
      };
      stateRef.current = nextState;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // ignore quota errors
      }
      setState(nextState);
      pushToast('success', `Đã nhân bản công việc thành [${cloned.code}].`);
      return cloned;
    },
    [authUser, pushToast, readMergedLocalStorageCounters]
  );

  const transferTaskDomain = useCallback(
    (taskId: string, targetDomainId: string) => {
      const targetDomain = stateRef.current.domains.find((d) => d.id === targetDomainId);
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!targetDomain || !task || task.domainId === targetDomainId) return;
      if (!ensureTaskYearUnlocked(task).ok) return;
      const oldDomain = stateRef.current.domains.find((d) => d.id === task.domainId);
      const nowIso = new Date().toISOString();
      const updatedTask: WorkTask = {
        ...task,
        domainId: targetDomainId,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'TASK_TRANSFERRED',
        `Chuyển mảng công việc [${task.code}] sang "${targetDomain.name}"`,
        `Chuyển từ mảng "${oldDomain?.name || task.domainId}" sang "${targetDomain.name}".`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: targetDomainId,
        }
      );
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã chuyển công việc sang mảng "${targetDomain.name}".`);
    },
    [ensureTaskYearUnlocked, makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const pauseTask = useCallback(
    (taskId: string, reason: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return { ok: false, error: 'Không tìm thấy công việc.' };
      const lockCheck = ensureTaskYearUnlocked(task);
      if (!lockCheck.ok) return lockCheck;
      const check = canPauseTask(task, reason);
      if (!check.ok) return check;

      const nowIso = new Date().toISOString();
      const progress = calculateTaskProgress(task);
      const updatedTask: WorkTask = {
        ...task,
        status: 'Tạm hoãn',
        pauseReason: reason.trim(),
        pausedAt: nowIso,
        pauseHistory: [
          ...task.pauseHistory,
          {
            id: `ph-${Date.now()}`,
            action: 'pause',
            timestamp: nowIso,
            reason: reason.trim(),
            progressAtAction: progress,
          },
        ],
        updatedAt: nowIso,
      };

      const log = makeLog(
        'TASK_PAUSED',
        `Tạm hoãn công việc [${task.code}] ${task.title}`,
        `Giữ nguyên tiến độ ${progress}%. Lý do tạm hoãn: ${reason.trim()}`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('warning', `Đã chuyển công việc "${task.title}" sang trạng thái Tạm hoãn.`);
      return { ok: true };
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const resumeTask = useCallback(
    (taskId: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'Tạm hoãn') return;
      if (!ensureTaskYearUnlocked(task).ok) return;
      const nowIso = new Date().toISOString();
      const progress = calculateTaskProgress(task);
      const resumedStatus = getResumedStatusFromProgress(progress);

      const updatedTask: WorkTask = {
        ...task,
        status: resumedStatus,
        pauseHistory: [
          ...task.pauseHistory,
          {
            id: `ph-${Date.now()}`,
            action: 'resume',
            timestamp: nowIso,
            progressAtAction: progress,
            resumedStatus,
          },
        ],
        updatedAt: nowIso,
      };

      const log = makeLog(
        'TASK_RESUMED',
        `Tiếp tục thực hiện công việc [${task.code}] (${resumedStatus})`,
        `Khôi phục trạng thái theo tiến độ ${progress}% thành "${resumedStatus}".`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã tiếp tục công việc "${task.title}" (${resumedStatus}).`);
    },
    [ensureTaskYearUnlocked, makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const completeTaskWithDate = useCallback(
    (taskId: string, actualCompletedDate: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const nowIso = new Date().toISOString();
      const updatedTask: WorkTask = {
        ...task,
        status: 'Hoàn thành',
        manualProgress: task.stages.length === 0 ? 100 : task.manualProgress,
        actualCompletedDate: actualCompletedDate || formatIsoDateLocal(new Date()),
        updatedAt: nowIso,
      };
      const log = makeLog(
        'TASK_COMPLETED',
        `Hoàn thành công việc [${task.code}] ${task.title}`,
        `Ngày hoàn thành thực tế: ${formatDisplayDate(updatedTask.actualCompletedDate)}.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã đánh dấu hoàn thành công việc [${task.code}].`);
    },
    [ensureTaskYearUnlocked, makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const extendTask = useCallback(
    (
      taskId: string,
      input: { newDueDate: string; reason: string; extendedAt: string; notes: string }
    ) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return { ok: false, error: 'Không tìm thấy công việc.' };
      const lockCheck = ensureTaskYearUnlocked(task);
      if (!lockCheck.ok) return lockCheck;
      if (!input.newDueDate) return { ok: false, error: 'Vui lòng chọn hạn hoàn thành mới.' };
      if (!input.reason.trim()) return { ok: false, error: 'Vui lòng nhập lý do gia hạn.' };

      const nowIso = new Date().toISOString();
      const record: ExtensionRecord = {
        id: `ext-${Date.now()}`,
        targetType: 'task',
        targetId: task.id,
        targetTitle: task.title,
        initialDueDate: task.initialDueDate,
        previousDueDate: task.currentDueDate,
        newDueDate: input.newDueDate,
        reason: input.reason.trim(),
        extendedAt: input.extendedAt || formatIsoDateLocal(new Date()),
        notes: input.notes.trim(),
        createdAt: nowIso,
      };

      const updatedTask: WorkTask = {
        ...task,
        currentDueDate: input.newDueDate,
        extensions: [...task.extensions, record],
        updatedAt: nowIso,
      };

      const log = makeLog(
        'TASK_EXTENDED',
        `Gia hạn công việc [${task.code}] lần thứ ${updatedTask.extensions.length} đến ${formatDisplayDate(input.newDueDate)}`,
        `Hạn ban đầu: ${formatDisplayDate(task.initialDueDate)} · Hạn trước: ${formatDisplayDate(task.currentDueDate)} -> Hạn mới: ${formatDisplayDate(input.newDueDate)}. Lý do: ${record.reason}`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã gia hạn công việc [${task.code}] đến ${formatDisplayDate(input.newDueDate)}.`);
      return { ok: true };
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  // Stage CRUD
  const addStage = useCallback(
    (
      taskId: string,
      input: {
        title: string;
        description: string;
        startDate: string;
        initialDueDate: string;
        priority: PriorityLevel;
        sequential: boolean;
        notes: string;
      }
    ) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const nowIso = new Date().toISOString();
      const newStage: WorkStage = {
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        order: task.stages.length + 1,
        title: input.title.trim(),
        description: input.description.trim(),
        startDate: input.startDate,
        initialDueDate: input.initialDueDate,
        currentDueDate: input.initialDueDate,
        status: 'Chưa thực hiện',
        priority: input.priority,
        sequential: input.sequential,
        notes: input.notes.trim(),
        extensions: [],
        workNotes: [],
      };
      const nextStages = [...task.stages, newStage];
      const nextProgress = calculateTaskProgress({ stages: nextStages, manualProgress: task.manualProgress });
      const nextStatus = deriveStatusFromProgress(nextProgress, task.status, true);

      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        status: nextStatus,
        actualCompletedDate: nextStatus === 'Hoàn thành' ? task.actualCompletedDate : undefined,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'STAGE_ADDED',
        `Thêm công đoạn "${newStage.title}" vào [${task.code}]`,
        `Tiến độ công việc tự động cập nhật thành ${nextProgress}%.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId: newStage.id,
          stageTitle: newStage.title,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã thêm công đoạn "${newStage.title}".`);
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const updateStage = useCallback(
    (
      taskId: string,
      stageId: string,
      updates: Partial<
        Pick<
          WorkStage,
          'title' | 'description' | 'startDate' | 'status' | 'priority' | 'sequential' | 'notes' | 'actualCompletedDate'
        >
      >
    ) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const nowIso = new Date().toISOString();
      const existingStage = task.stages.find((s) => s.id === stageId);
      const targetStageTitle = updates.title ?? existingStage?.title ?? '';
      const prevStageStatus = existingStage?.status ?? 'Chưa thực hiện';

      const nextStages = task.stages.map((s) => {
        if (s.id !== stageId) return s;
        const nextStStatus = updates.status ?? s.status;
        return {
          ...s,
          ...updates,
          actualCompletedDate:
            nextStStatus === 'Hoàn thành'
              ? updates.actualCompletedDate || s.actualCompletedDate || formatIsoDateLocal(new Date())
              : updates.status !== undefined
              ? undefined
              : s.actualCompletedDate,
        };
      });

      const nextProgress = calculateTaskProgress({ stages: nextStages, manualProgress: task.manualProgress });
      const nextTaskStatus = deriveStatusFromProgress(nextProgress, task.status, true);
      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        status: nextTaskStatus,
        actualCompletedDate:
          nextTaskStatus === 'Hoàn thành'
            ? task.actualCompletedDate || formatIsoDateLocal(new Date())
            : undefined,
        updatedAt: nowIso,
      };

      const isCompletedNow = updates.status === 'Hoàn thành' && prevStageStatus !== 'Hoàn thành';
      const log = makeLog(
        isCompletedNow ? 'STAGE_COMPLETED' : 'STAGE_UPDATED',
        isCompletedNow
          ? `Hoàn thành công đoạn "${targetStageTitle}" thuộc [${task.code}]`
          : `Cập nhật công đoạn "${targetStageTitle}" thuộc [${task.code}]`,
        `Tiến độ công việc: ${nextProgress}% · Trạng thái công việc: ${nextTaskStatus}.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId,
          stageTitle: targetStageTitle,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
    },
    [makeLog, syncLogDoc, syncTaskDoc]
  );

  const deleteStage = useCallback(
    (taskId: string, stageId: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const target = task.stages.find((s) => s.id === stageId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const nextStages = task.stages
        .filter((s) => s.id !== stageId)
        .map((s, idx) => ({ ...s, order: idx + 1 }));
      const nextProgress = calculateTaskProgress({ stages: nextStages, manualProgress: task.manualProgress });
      const nextTaskStatus =
        nextStages.length > 0
          ? deriveStatusFromProgress(nextProgress, task.status, true)
          : task.status;

      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        status: nextTaskStatus,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'STAGE_DELETED',
        `Xóa công đoạn "${target.title}" khỏi [${task.code}]`,
        `Tiến độ cập nhật: ${nextProgress}%.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId,
          stageTitle: target.title,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã xóa công đoạn "${target.title}".`);
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const duplicateStage = useCallback(
    (taskId: string, stageId: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const src = task.stages.find((s) => s.id === stageId);
      if (!src) return;
      const nowIso = new Date().toISOString();
      const copy: WorkStage = {
        ...src,
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: `${src.title} (Bản sao)`,
        status: 'Chưa thực hiện',
        actualCompletedDate: undefined,
        extensions: [],
        workNotes: [],
      };
      const nextStages = [...task.stages, copy].map((s, i) => ({ ...s, order: i + 1 }));
      const nextProgress = calculateTaskProgress({ stages: nextStages, manualProgress: task.manualProgress });
      const nextStatus = deriveStatusFromProgress(nextProgress, task.status, true);
      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        status: nextStatus,
        actualCompletedDate: undefined,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'STAGE_ADDED',
        `Sao chép công đoạn "${src.title}" trong [${task.code}]`,
        `Tạo bản sao công đoạn thứ ${copy.order}.`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId: copy.id,
          stageTitle: copy.title,
        }
      );
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã sao chép công đoạn "${src.title}".`);
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  const reorderStages = useCallback(
    (taskId: string, orderedStageIds: string[]) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const map = new Map(task.stages.map((s) => [s.id, s]));
      const nextStages = orderedStageIds
        .map((id) => map.get(id))
        .filter((s): s is WorkStage => Boolean(s))
        .map((s, idx) => ({ ...s, order: idx + 1 }));
      if (nextStages.length !== task.stages.length) return;
      const nowIso = new Date().toISOString();
      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'STAGE_REORDERED',
        `Thay đổi thứ tự công đoạn của [${task.code}]`,
        `Trình tự mới: ${nextStages.map((s) => `${s.order}. ${s.title}`).join(' -> ')}`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
        }
      );
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
    },
    [makeLog, syncLogDoc, syncTaskDoc]
  );

  const extendStage = useCallback(
    (
      taskId: string,
      stageId: string,
      input: { newDueDate: string; reason: string; extendedAt: string; notes: string }
    ) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return { ok: false, error: 'Không tìm thấy công việc.' };
      const lockCheck = ensureTaskYearUnlocked(task);
      if (!lockCheck.ok) return lockCheck;
      const stage = task.stages.find((s) => s.id === stageId);
      if (!stage) return { ok: false, error: 'Không tìm thấy công đoạn.' };
      if (!input.newDueDate) return { ok: false, error: 'Vui lòng chọn hạn mới.' };
      if (!input.reason.trim()) return { ok: false, error: 'Vui lòng nhập lý do gia hạn.' };

      const nowIso = new Date().toISOString();
      const rec: ExtensionRecord = {
        id: `ext-st-${Date.now()}`,
        targetType: 'stage',
        targetId: stage.id,
        targetTitle: stage.title,
        initialDueDate: stage.initialDueDate,
        previousDueDate: stage.currentDueDate,
        newDueDate: input.newDueDate,
        reason: input.reason.trim(),
        extendedAt: input.extendedAt || formatIsoDateLocal(new Date()),
        notes: input.notes.trim(),
        createdAt: nowIso,
      };

      const nextStages = task.stages.map((s) =>
        s.id === stageId
          ? {
              ...s,
              currentDueDate: input.newDueDate,
              extensions: [...s.extensions, rec],
            }
          : s
      );

      const updatedTask: WorkTask = {
        ...task,
        stages: nextStages,
        updatedAt: nowIso,
      };

      const log = makeLog(
        'STAGE_EXTENDED',
        `Gia hạn công đoạn "${stage.title}" thuộc [${task.code}] đến ${formatDisplayDate(input.newDueDate)}`,
        `Hạn ban đầu: ${formatDisplayDate(stage.initialDueDate)} -> Hạn mới: ${formatDisplayDate(input.newDueDate)}. Lý do: ${rec.reason}`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId: stage.id,
          stageTitle: stage.title,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã gia hạn công đoạn "${stage.title}".`);
      return { ok: true };
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  // Append-only Work Notes
  const addWorkNote = useCallback(
    (
      taskId: string,
      input: {
        targetType: 'task' | 'stage';
        targetId: string;
        performedContent: string;
        achievedResult: string;
        difficulties: string;
        nextSteps: string;
        attachments: AttachmentItem[];
      }
    ) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!task || !ensureTaskYearUnlocked(task).ok) return;
      const nowIso = new Date().toISOString();
      const targetStage =
        input.targetType === 'stage'
          ? task.stages.find((s) => s.id === input.targetId)
          : undefined;

      const entry: WorkNoteEntry = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetType: input.targetType,
        targetId: input.targetId,
        targetTitle: targetStage ? targetStage.title : task.title,
        createdAt: nowIso,
        performedContent: input.performedContent.trim(),
        achievedResult: input.achievedResult.trim(),
        difficulties: input.difficulties.trim(),
        nextSteps: input.nextSteps.trim(),
        attachments: input.attachments,
      };

      const updatedTask: WorkTask = {
        ...task,
        workNotes:
          input.targetType === 'task' ? [...task.workNotes, entry] : task.workNotes,
        stages:
          input.targetType === 'stage'
            ? task.stages.map((s) =>
                s.id === input.targetId ? { ...s, workNotes: [...s.workNotes, entry] } : s
              )
            : task.stages,
        updatedAt: nowIso,
      };

      const log = makeLog(
        'NOTE_ADDED',
        targetStage
          ? `Ghi chú công đoạn "${targetStage.title}" thuộc [${task.code}]`
          : `Thêm ghi chú nhật ký công việc [${task.code}]`,
        `Đã thực hiện: ${entry.performedContent || '—'} | Kết quả: ${entry.achievedResult || '—'}`,
        {
          taskId: task.id,
          taskCode: task.code,
          taskTitle: task.title,
          domainId: task.domainId,
          stageId: targetStage?.id,
          stageTitle: targetStage?.title,
        }
      );

      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTaskDoc(updatedTask).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', 'Đã lưu ghi chú mới vào lịch sử.');
    },
    [makeLog, pushToast, syncLogDoc, syncTaskDoc]
  );

  // Exam Reminders
  const createExamReminder = useCallback(
    (input: {
      title: string;
      examFormat?: string;
      examDate: string;
      startTime: string;
      endTime?: string;
      location: string;
      proctor?: string;
      notes: string;
      linkedTaskId?: string;
    }) => {
      const nowIso = new Date().toISOString();
      const rem: ExamReminder = {
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: input.title.trim(),
        examFormat: (input.examFormat || '').trim(),
        examDate: input.examDate,
        startTime: input.startTime,
        endTime: (input.endTime || '').trim(),
        location: input.location.trim(),
        proctor: (input.proctor || '').trim(),
        notes: input.notes.trim(),
        linkedTaskId: (input.linkedTaskId || '').trim(),
        seen: false,
        cancelled: false,
        completed: false,
        notifiedKey: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const timeRange = rem.endTime ? `${rem.startTime}–${rem.endTime}` : rem.startTime;
      const log = makeLog(
        'EXAM_REMINDER_CREATED',
        `Tạo lịch nhắc thi/coi thi: ${rem.title}`,
        `Thời gian: ${timeRange} ngày ${formatDisplayDate(rem.examDate)}${rem.examFormat ? ` · Hình thức: ${rem.examFormat}` : ''}${rem.location ? ` · Địa điểm: ${rem.location}` : ''}${rem.proctor ? ` · Cán bộ coi thi: ${rem.proctor}` : ''}. Hệ thống tự động nhắc trước 24 giờ.`,
        { domainId: 'domain-exam', taskId: rem.linkedTaskId || undefined }
      );
      setState((prev) => ({
        ...prev,
        examReminders: [...prev.examReminders, rem],
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncReminderDoc(rem, true).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã thiết lập lịch thi "${rem.title}" (tự động nhắc trước 24h).`);
    },
    [makeLog, pushToast, syncLogDoc, syncReminderDoc]
  );

  const updateExamReminder = useCallback(
    (
      id: string,
      input: {
        title: string;
        examFormat?: string;
        examDate: string;
        startTime: string;
        endTime?: string;
        location: string;
        proctor?: string;
        notes: string;
        linkedTaskId?: string;
      }
    ) => {
      const existing = stateRef.current.examReminders.find((r) => r.id === id);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const scheduleChanged =
        existing.examDate !== input.examDate || existing.startTime !== input.startTime;

      const updated: ExamReminder = {
        ...existing,
        title: input.title.trim(),
        examFormat: input.examFormat !== undefined ? input.examFormat.trim() : existing.examFormat || '',
        examDate: input.examDate,
        startTime: input.startTime,
        endTime: input.endTime !== undefined ? input.endTime.trim() : existing.endTime || '',
        location: input.location.trim(),
        proctor: input.proctor !== undefined ? input.proctor.trim() : existing.proctor || '',
        notes: input.notes.trim(),
        linkedTaskId:
          input.linkedTaskId !== undefined ? input.linkedTaskId.trim() : existing.linkedTaskId || '',
        seen: scheduleChanged ? false : existing.seen,
        notifiedKey: scheduleChanged ? '' : existing.notifiedKey,
        updatedAt: nowIso,
      };
      const timeRange = updated.endTime ? `${updated.startTime}–${updated.endTime}` : updated.startTime;
      const log = makeLog(
        'EXAM_REMINDER_UPDATED',
        `Cập nhật lịch thi/coi thi: ${updated.title}`,
        `Thời gian mới: ${timeRange} ngày ${formatDisplayDate(updated.examDate)}${updated.location ? ` tại ${updated.location}` : ''}. Thông báo nhắc trước 24h đã được tự động đồng bộ.`,
        { domainId: 'domain-exam', taskId: updated.linkedTaskId || undefined }
      );
      setState((prev) => ({
        ...prev,
        examReminders: prev.examReminders.map((r) => (r.id === id ? updated : r)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncReminderDoc(updated).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', 'Đã cập nhật lịch thi và đồng bộ nhắc lịch 24h.');
    },
    [makeLog, pushToast, syncLogDoc, syncReminderDoc]
  );

  const markExamReminderSeen = useCallback(
    (id: string) => {
      const existing = stateRef.current.examReminders.find((r) => r.id === id);
      if (!existing) return;
      const updated = { ...existing, seen: true, updatedAt: new Date().toISOString() };
      setState((prev) => ({
        ...prev,
        examReminders: prev.examReminders.map((r) => (r.id === id ? updated : r)),
      }));
      syncReminderDoc(updated).catch(() => {});
    },
    [syncReminderDoc]
  );

  const toggleExamReminderCompleted = useCallback(
    (id: string) => {
      const existing = stateRef.current.examReminders.find((r) => r.id === id);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const nextCompleted = !Boolean(existing.completed);
      const updated: ExamReminder = {
        ...existing,
        completed: nextCompleted,
        completedAt: nextCompleted ? nowIso : '',
        cancelled: nextCompleted ? false : existing.cancelled,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'EXAM_REMINDER_COMPLETED',
        nextCompleted
          ? `Hoàn thành lịch thi/coi thi: ${existing.title}`
          : `Mở lại lịch thi/coi thi: ${existing.title}`,
        nextCompleted
          ? `Lịch thi ngày ${formatDisplayDate(existing.examDate)} lúc ${existing.startTime} đã hoàn thành và tự động ẩn khỏi thanh nhắc lịch.`
          : `Lịch thi ngày ${formatDisplayDate(existing.examDate)} lúc ${existing.startTime} được mở lại theo dõi.`,
        { domainId: 'domain-exam', taskId: existing.linkedTaskId || undefined }
      );
      setState((prev) => ({
        ...prev,
        examReminders: prev.examReminders.map((r) => (r.id === id ? updated : r)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncReminderDoc(updated).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast(
        'success',
        nextCompleted
          ? `Đã đánh dấu hoàn thành "${existing.title}".`
          : `Đã mở lại lịch "${existing.title}".`
      );
    },
    [makeLog, pushToast, syncLogDoc, syncReminderDoc]
  );

  const deleteOrCancelExamReminder = useCallback(
    (id: string, mode: 'cancel' | 'delete') => {
      const existing = stateRef.current.examReminders.find((r) => r.id === id);
      if (!existing) return;
      const nowIso = new Date().toISOString();

      if (mode === 'cancel') {
        const updated: ExamReminder = {
          ...existing,
          cancelled: true,
          completed: false,
          updatedAt: nowIso,
        };
        const log = makeLog(
          'EXAM_REMINDER_CANCELLED',
          `Hủy lịch thi/coi thi: ${existing.title}`,
          `Đã ngừng nhắc lịch cho buổi thi ngày ${formatDisplayDate(existing.examDate)}. Lịch sử thông báo vẫn được lưu để xem lại.`,
          { domainId: 'domain-exam', taskId: existing.linkedTaskId || undefined }
        );
        setState((prev) => ({
          ...prev,
          examReminders: prev.examReminders.map((r) => (r.id === id ? updated : r)),
          activityLogs: [log, ...prev.activityLogs],
          lastUpdatedAt: nowIso,
        }));
        syncReminderDoc(updated).catch(() => {});
        syncLogDoc(log).catch(() => {});
        pushToast('info', `Đã hủy lịch nhắc "${existing.title}".`);
      } else {
        const log = makeLog(
          'EXAM_REMINDER_CANCELLED',
          `Xóa lịch nhắc thi/coi thi: ${existing.title}`,
          `Đã xóa khỏi danh sách lịch nhắc (không ảnh hưởng công việc Khảo thí liên kết).`,
          { domainId: 'domain-exam', taskId: existing.linkedTaskId || undefined }
        );
        setState((prev) => ({
          ...prev,
          examReminders: prev.examReminders.filter((r) => r.id !== id),
          activityLogs: [log, ...prev.activityLogs],
          lastUpdatedAt: nowIso,
        }));
        if (selectedExamReminderId === id) {
          setSelectedExamReminderId(null);
        }
        if (authUser) {
          deleteDoc(doc(db, 'users', authUser.uid, 'examReminders', id)).catch((err) =>
            handleFirestoreError(err, OperationType.DELETE, `users/${authUser.uid}/examReminders/${id}`)
          );
          syncLogDoc(log).catch(() => {});
        }
        pushToast('success', `Đã xóa lịch thi "${existing.title}".`);
      }
    },
    [authUser, makeLog, pushToast, selectedExamReminderId, syncLogDoc, syncReminderDoc]
  );

  const importExamRemindersBatch = useCallback(
    async (plan: ExamImportCommitPlan, fileName = '') => {
      const { toCreate, toUpdate, skippedCount, invalidCount, successCount } = plan;
      if (successCount === 0) {
        return {
          ok: true,
          createdCount: 0,
          updatedCount: 0,
          skippedCount,
          invalidCount,
        };
      }

      const nowIso = new Date().toISOString();
      const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
      const log = makeLog(
        'EXAM_REMINDER_IMPORTED',
        `Nhập ${successCount} lịch tổ chức thi, coi thi từ file Excel${fileName ? ` (${fileName})` : ''}`,
        `Thêm mới: ${toCreate.length} · Cập nhật: ${toUpdate.length} · Bỏ qua trùng: ${skippedCount} · Không hợp lệ: ${invalidCount}. Các lịch "Sắp diễn ra" đã tự động đồng bộ nhắc trước 24h.`,
        { domainId: 'domain-exam' }
      );

      if (authUser) {
        try {
          const ops: Array<{
            ref: ReturnType<typeof doc>;
            payload: Record<string, unknown>;
            merge: boolean;
          }> = [];
          for (const rem of toCreate) {
            ops.push({
              ref: doc(db, 'users', authUser.uid, 'examReminders', rem.id),
              payload: sanitizeForFirestore({
                ...rem,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              }),
              merge: false,
            });
          }
          for (const rem of toUpdate) {
            ops.push({
              ref: doc(db, 'users', authUser.uid, 'examReminders', rem.id),
              payload: sanitizeForFirestore({
                ...rem,
                ownerId: authUser.uid,
                serverUpdatedAt: serverTimestamp(),
              }),
              merge: true,
            });
          }
          ops.push({
            ref: doc(db, 'users', authUser.uid, 'activityLogs', log.id),
            payload: sanitizeForFirestore({
              ...log,
              ownerId: authUser.uid,
              serverCreatedAt: serverTimestamp(),
            }),
            merge: false,
          });

          const CHUNK_SIZE = 400;
          for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            for (const op of ops.slice(i, i + CHUNK_SIZE)) {
              if (op.merge) batch.set(op.ref, op.payload, { merge: true });
              else batch.set(op.ref, op.payload);
            }
            await batch.commit();
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${authUser.uid}/examReminders`);
          return {
            ok: false,
            error: 'Lỗi đồng bộ dữ liệu lên Cloud Firestore. Đã hủy lưu để đảm bảo toàn vẹn dữ liệu.',
            createdCount: 0,
            updatedCount: 0,
            skippedCount,
            invalidCount,
          };
        }
      }

      setState((prev) => {
        const mergedUpdated = prev.examReminders.map((r) => updateMap.get(r.id) || r);
        return {
          ...prev,
          examReminders: [...mergedUpdated, ...toCreate],
          activityLogs: [log, ...prev.activityLogs],
          lastUpdatedAt: nowIso,
        };
      });

      pushToast(
        'success',
        `Đã nhập ${successCount} lịch thi (${toCreate.length} mới, ${toUpdate.length} cập nhật).`
      );
      return {
        ok: true,
        createdCount: toCreate.length,
        updatedCount: toUpdate.length,
        skippedCount,
        invalidCount,
      };
    },
    [authUser, makeLog, pushToast]
  );

  // Settings, Restore, Import
  const updateSettings = useCallback(
    (updates: Partial<UserSettings>) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...updates },
        lastUpdatedAt: nowIso,
      }));
      if (Object.prototype.hasOwnProperty.call(updates, 'defaultYear')) {
        const resolved = resolveActiveDefaultYear(
          updates.defaultYear,
          stateRef.current.managedYears
        );
        setSelectedYear(resolved);
      }
      if (authUser) {
        const merged = { ...stateRef.current.settings, ...updates };
        setDoc(
          doc(db, 'users', authUser.uid),
          {
            uid: authUser.uid,
            email: authUser.email || 'duc.bm@hus.edu.vn',
            displayName: merged.displayName,
            defaultYear:
              typeof merged.defaultYear === 'number' ? merged.defaultYear : deleteField(),
            defaultReminderDays: merged.defaultReminderDays,
            defaultPriority: merged.defaultPriority,
            density: merged.density,
            defaultTaskView: merged.defaultTaskView,
            browserNotifications: merged.browserNotifications,
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${authUser.uid}`));
      }
      pushToast('success', 'Đã lưu cài đặt hệ thống.');
    },
    [authUser, pushToast]
  );

  // Work Templates CRUD (18.1 - 18.7)
  const createTemplate = useCallback(
    (input: {
      name: string;
      domainId: string;
      description: string;
      defaultNotes: string;
      defaultPriority: PriorityLevel;
      isFrequent: boolean;
      stages: Omit<WorkTemplateStage, 'id'>[];
    }) => {
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Vui lòng nhập tên mẫu công việc.' };
      }
      if (!input.domainId) {
        return { ok: false, error: 'Vui lòng chọn mảng công việc cho mẫu.' };
      }
      const nowIso = new Date().toISOString();
      const newTemplate: WorkTemplate = {
        id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        domainId: input.domainId,
        description: input.description.trim(),
        defaultNotes: input.defaultNotes.trim(),
        defaultPriority: input.defaultPriority,
        isFrequent: input.isFrequent,
        stages: input.stages
          .filter((s) => s.title.trim().length > 0)
          .map((s, idx) => ({
            id: `tpl-st-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            order: idx + 1,
            title: s.title.trim(),
            description: (s.description || '').trim(),
            offsetDays: Math.max(0, Math.round(Number(s.offsetDays) || 0)),
            sequential: Boolean(s.sequential),
            defaultNotes: (s.defaultNotes || '').trim(),
          })),
        usageCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const log = makeLog(
        'TEMPLATE_CREATED',
        `Tạo mẫu công việc mới: ${newTemplate.name}`,
        `Số công đoạn mẫu: ${newTemplate.stages.length} · Ưu tiên mặc định: ${newTemplate.defaultPriority}.`,
        { domainId: newTemplate.domainId }
      );
      setState((prev) => ({
        ...prev,
        templates: [newTemplate, ...prev.templates],
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTemplateDoc(newTemplate, true).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã thêm mẫu công việc "${newTemplate.name}".`);
      return { ok: true, template: newTemplate };
    },
    [makeLog, pushToast, syncLogDoc, syncTemplateDoc]
  );

  const updateTemplate = useCallback(
    (
      id: string,
      input: {
        name: string;
        domainId: string;
        description: string;
        defaultNotes: string;
        defaultPriority: PriorityLevel;
        isFrequent: boolean;
        stages: Omit<WorkTemplateStage, 'id'>[];
      }
    ) => {
      const existing = stateRef.current.templates.find((tpl) => tpl.id === id);
      if (!existing) return { ok: false, error: 'Không tìm thấy mẫu công việc.' };
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Vui lòng nhập tên mẫu công việc.' };
      }
      const nowIso = new Date().toISOString();
      const updated: WorkTemplate = {
        ...existing,
        name: trimmedName,
        domainId: input.domainId || existing.domainId,
        description: input.description.trim(),
        defaultNotes: input.defaultNotes.trim(),
        defaultPriority: input.defaultPriority,
        isFrequent: input.isFrequent,
        stages: input.stages
          .filter((s) => s.title.trim().length > 0)
          .map((s, idx) => ({
            id: `tpl-st-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            order: idx + 1,
            title: s.title.trim(),
            description: (s.description || '').trim(),
            offsetDays: Math.max(0, Math.round(Number(s.offsetDays) || 0)),
            sequential: Boolean(s.sequential),
            defaultNotes: (s.defaultNotes || '').trim(),
          })),
        updatedAt: nowIso,
      };
      const log = makeLog(
        'TEMPLATE_UPDATED',
        `Cập nhật mẫu công việc: ${updated.name}`,
        `Số công đoạn mẫu: ${updated.stages.length}. Các công việc đã tạo trước đó vẫn giữ nguyên dữ liệu độc lập.`,
        { domainId: updated.domainId }
      );
      // Do NOT alter any tasks created from this template (18.7)
      setState((prev) => ({
        ...prev,
        templates: prev.templates.map((tpl) => (tpl.id === id ? updated : tpl)),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTemplateDoc(updated).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã cập nhật mẫu công việc "${updated.name}".`);
      return { ok: true };
    },
    [makeLog, pushToast, syncLogDoc, syncTemplateDoc]
  );

  const deleteTemplate = useCallback(
    (id: string) => {
      const target = stateRef.current.templates.find((tpl) => tpl.id === id);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const log = makeLog(
        'TEMPLATE_DELETED',
        `Xóa mẫu công việc: ${target.name}`,
        `Đã xóa mẫu khỏi thư viện. Các công việc đã tạo từ mẫu trước đây vẫn được bảo toàn nguyên vẹn.`,
        { domainId: target.domainId }
      );
      // Do NOT delete or alter any tasks created from this template (18.7)
      setState((prev) => ({
        ...prev,
        templates: prev.templates.filter((tpl) => tpl.id !== id),
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      if (authUser) {
        deleteDoc(doc(db, 'users', authUser.uid, 'templates', id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `users/${authUser.uid}/templates/${id}`)
        );
        syncLogDoc(log).catch(() => {});
      }
      pushToast('success', `Đã xóa mẫu công việc "${target.name}".`);
    },
    [authUser, makeLog, pushToast, syncLogDoc]
  );

  const toggleTemplateFrequent = useCallback(
    (id: string) => {
      const target = stateRef.current.templates.find((tpl) => tpl.id === id);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const updated: WorkTemplate = {
        ...target,
        isFrequent: !target.isFrequent,
        updatedAt: nowIso,
      };
      setState((prev) => ({
        ...prev,
        templates: prev.templates.map((tpl) => (tpl.id === id ? updated : tpl)),
        lastUpdatedAt: nowIso,
      }));
      syncTemplateDoc(updated).catch(() => {});
      pushToast(
        'info',
        updated.isFrequent
          ? `Đã đánh dấu "${updated.name}" là mẫu thường xuyên sử dụng.`
          : `Đã bỏ đánh dấu thường xuyên sử dụng cho "${updated.name}".`
      );
    },
    [pushToast, syncTemplateDoc]
  );

  const saveTaskAsTemplate = useCallback(
    (taskId: string, input: { name: string; domainId: string }) => {
      const src = stateRef.current.tasks.find((t) => t.id === taskId);
      if (!src) return { ok: false, error: 'Không tìm thấy công việc nguồn.' };
      if (!input.name.trim()) return { ok: false, error: 'Vui lòng nhập tên mẫu công việc.' };
      const nowIso = new Date().toISOString();
      const newTemplate = buildTemplateFromTask(src, input.name.trim(), input.domainId || src.domainId, nowIso);
      const log = makeLog(
        'TEMPLATE_CREATED',
        `Lưu công việc [${src.code}] thành mẫu "${newTemplate.name}"`,
        `Đã sao chép cấu trúc gồm ${newTemplate.stages.length} công đoạn (không sao chép tiến độ, gia hạn và nhật ký cũ).`,
        {
          taskId: src.id,
          taskCode: src.code,
          taskTitle: src.title,
          domainId: newTemplate.domainId,
        }
      );
      setState((prev) => ({
        ...prev,
        templates: [newTemplate, ...prev.templates],
        activityLogs: [log, ...prev.activityLogs],
        lastUpdatedAt: nowIso,
      }));
      syncTemplateDoc(newTemplate, true).catch(() => {});
      syncLogDoc(log).catch(() => {});
      pushToast('success', `Đã lưu mẫu công việc "${newTemplate.name}".`);
      return { ok: true, template: newTemplate };
    },
    [makeLog, pushToast, syncLogDoc, syncTemplateDoc]
  );

  const restoreWorkspaceState = useCallback(
    (newState: AppWorkspaceState) => {
      const nowIso = new Date().toISOString();
      const normalizedTasks = newState.tasks.map((t) => ({
        ...t,
        managementYear: getTaskManagementYear(t),
      }));
      const defaultYear = parseStoredDefaultYear(newState.settings);
      const managedYears = ensureManagedYearsConsistency(
        newState.managedYears,
        normalizedTasks,
        defaultYear
      );
      const taskCounters = reconcileTaskCounters(
        newState.taskCounters,
        normalizedTasks,
        managedYears
      );
      const log = makeLog(
        'DATA_RESTORED',
        'Khôi phục dữ liệu từ bản sao lưu JSON',
        `Đã khôi phục ${newState.domains.length} mảng công việc, ${normalizedTasks.length} công việc và ${managedYears.length} năm quản lý.`
      );
      const restored: AppWorkspaceState = {
        ...newState,
        tasks: normalizedTasks,
        taskCounters,
        managedYears,
        templates: Array.isArray(newState.templates) ? newState.templates : INITIAL_WORK_TEMPLATES,
        settings: { ...DEFAULT_SETTINGS, ...(newState.settings || {}), defaultYear },
        activityLogs: [log, ...(newState.activityLogs || [])],
        lastUpdatedAt: nowIso,
      };
      setState(restored);
      setSelectedYear(resolveActiveDefaultYear(defaultYear, managedYears));
      if (authUser) {
        uploadStateToCloud(authUser, restored).catch(() => {});
      }
      pushToast('success', 'Đã khôi phục dữ liệu thành công.');
    },
    [authUser, makeLog, pushToast, uploadStateToCloud]
  );

  const importTasksBatch = useCallback(
    async (tasksToImport: WorkTask[]) => {
      if (tasksToImport.length === 0) return;
      const unlockedTasks = tasksToImport.filter(
        (t) => !isYearLocked(getTaskManagementYear(t), stateRef.current.managedYears)
      );
      const skippedCount = tasksToImport.length - unlockedTasks.length;
      if (unlockedTasks.length === 0) {
        pushToast('error', 'Không thể nhập vì năm quản lý của các công việc đều đang Đã khóa.');
        return;
      }

      const nowIso = new Date().toISOString();
      const taskYears = unlockedTasks.map((t) => getTaskManagementYear(t));
      const uniqueYears = Array.from(new Set(taskYears));

      let finalTasks: WorkTask[] = [];
      let nextCounters: Record<string, number> = {};

      if (authUser) {
        try {
          const reserved = await runTransaction(db, async (tx) => {
            const localCounters = readMergedLocalStorageCounters();
            const counterDocs = new Map<
              number,
              { ref: ReturnType<typeof doc>; exists: boolean; serverLastSeq: number }
            >();

            for (const yr of uniqueYears) {
              const yearKey = String(yr);
              const ref = doc(db, 'users', authUser.uid, 'taskCounters', yearKey);
              const snap = await tx.get(ref);
              const serverLastSeq = snap.exists()
                ? Number((snap.data() as { lastSequence?: number }).lastSequence || 0)
                : 0;
              counterDocs.set(yr, { ref, exists: snap.exists(), serverLastSeq });
            }

            const combinedCounters: Record<string, number> = { ...localCounters };
            for (const [yr, info] of counterDocs.entries()) {
              const yKey = String(yr);
              combinedCounters[yKey] = Math.max(info.serverLastSeq, combinedCounters[yKey] ?? 0);
            }

            const batchAlloc = allocateBatchTaskCodes(
              taskYears,
              combinedCounters,
              stateRef.current.tasks
            );

            for (const [yr, info] of counterDocs.entries()) {
              const yKey = String(yr);
              const targetSeq = batchAlloc.nextCounters[yKey] ?? info.serverLastSeq;
              if (!info.exists) {
                tx.set(info.ref, {
                  id: yKey,
                  ownerId: authUser.uid,
                  year: yr,
                  lastSequence: targetSeq,
                  updatedAt: nowIso,
                  serverCreatedAt: serverTimestamp(),
                  serverUpdatedAt: serverTimestamp(),
                });
              } else if (targetSeq > info.serverLastSeq) {
                tx.update(info.ref, {
                  lastSequence: targetSeq,
                  updatedAt: nowIso,
                  serverUpdatedAt: serverTimestamp(),
                });
              }
            }

            return batchAlloc;
          });

          finalTasks = unlockedTasks.map((t, idx) => ({
            ...t,
            managementYear: taskYears[idx],
            code: reserved.codes[idx],
          }));
          nextCounters = reserved.nextCounters;
        } catch (error) {
          pushToast(
            'error',
            `Không thể cấp mã và nhập công việc lên Cloud Firestore: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`
          );
          handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}/taskCounters`);
          return;
        }
      } else {
        const localCounters = readMergedLocalStorageCounters();
        const batchAlloc = allocateBatchTaskCodes(
          taskYears,
          localCounters,
          stateRef.current.tasks
        );
        finalTasks = unlockedTasks.map((t, idx) => ({
          ...t,
          managementYear: taskYears[idx],
          code: batchAlloc.codes[idx],
        }));
        nextCounters = batchAlloc.nextCounters;
      }

      const mergedYears = ensureManagedYearsConsistency(
        stateRef.current.managedYears,
        [...finalTasks, ...stateRef.current.tasks],
        stateRef.current.settings.defaultYear
      );
      const log = makeLog(
        'DATA_IMPORTED',
        `Nhập ${finalTasks.length} công việc từ tệp Excel`,
        `Danh sách mã nhập: ${finalTasks.map((t) => t.code).join(', ')}.${skippedCount > 0 ? ` Bỏ qua ${skippedCount} dòng thuộc năm đã khóa.` : ''}`
      );

      const nextState: AppWorkspaceState = {
        ...stateRef.current,
        managedYears: mergedYears,
        tasks: [...finalTasks, ...stateRef.current.tasks],
        taskCounters: reconcileTaskCounters(
          { ...(stateRef.current.taskCounters || {}), ...nextCounters },
          [...finalTasks, ...stateRef.current.tasks],
          mergedYears
        ),
        activityLogs: [log, ...stateRef.current.activityLogs],
        lastUpdatedAt: nowIso,
      };
      stateRef.current = nextState;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // ignore quota errors
      }
      setState(nextState);

      if (authUser) {
        try {
          const ops: Array<{
            ref: ReturnType<typeof doc>;
            payload: Record<string, unknown>;
          }> = [];
          for (const t of finalTasks) {
            ops.push({
              ref: doc(db, 'users', authUser.uid, 'tasks', t.id),
              payload: sanitizeForFirestore({
                ...t,
                ownerId: authUser.uid,
                serverCreatedAt: serverTimestamp(),
                serverUpdatedAt: serverTimestamp(),
              }),
            });
          }
          ops.push({
            ref: doc(db, 'users', authUser.uid, 'activityLogs', log.id),
            payload: sanitizeForFirestore({
              ...log,
              ownerId: authUser.uid,
              serverCreatedAt: serverTimestamp(),
            }),
          });
          const CHUNK_SIZE = 400;
          for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            for (const op of ops.slice(i, i + CHUNK_SIZE)) {
              batch.set(op.ref, op.payload);
            }
            await batch.commit();
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}/tasks`);
        }
      }

      pushToast(
        skippedCount > 0 ? 'warning' : 'success',
        skippedCount > 0
          ? `Đã nhập ${finalTasks.length} công việc (bỏ qua ${skippedCount} công việc thuộc năm đã khóa).`
          : `Đã nhập thành công ${finalTasks.length} công việc từ Excel.`
      );
    },
    [authUser, makeLog, pushToast, readMergedLocalStorageCounters]
  );

  const value: WorkContextValue = {
    state,
    activeNav,
    setActiveNav,
    selectedYear,
    setSelectedYear,
    configuredDefaultYear,
    isDefaultYearMissing,
    globalSearch,
    setGlobalSearch,
    taskStatusQuickFilter,
    setTaskStatusQuickFilter,
    selectedTaskId,
    openTaskDetail,
    closeTaskDetail,
    selectedExamReminderId,
    openExamReminderDetail,
    closeExamReminderDetail,
    nowTick,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    toasts,
    pushToast,
    dismissToast,
    authUser,
    authLoading,
    cloudSyncStatus,
    authError,
    domainAuthStatus,
    isCheckingAuthDomains,
    clearAuthError,
    recheckAuthorizedDomains,
    signInWithGoogle,
    signOutGoogle,
    syncLocalToCloud,
    createManagedYear,
    updateManagedYear,
    deleteManagedYear,
    setDefaultManagedYear,
    toggleYearLock,
    transferTaskYear,
    transferAllTasksBetweenYears,
    createDomain,
    updateDomain,
    deleteDomain,
    createTask,
    updateTask,
    deleteTask,
    duplicateTask,
    transferTaskDomain,
    pauseTask,
    resumeTask,
    completeTaskWithDate,
    extendTask,
    addStage,
    updateStage,
    deleteStage,
    duplicateStage,
    reorderStages,
    extendStage,
    addWorkNote,
    createExamReminder,
    updateExamReminder,
    markExamReminderSeen,
    toggleExamReminderCompleted,
    deleteOrCancelExamReminder,
    importExamRemindersBatch,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    toggleTemplateFrequent,
    saveTaskAsTemplate,
    updateSettings,
    restoreWorkspaceState,
    importTasksBatch,
  };

  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
};

export function useWork(): WorkContextValue {
  const ctx = useContext(WorkContext);
  if (!ctx) throw new Error('useWork must be used inside WorkProvider');
  return ctx;
}
