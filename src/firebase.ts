import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  DomainAuthorizationStatus,
  evaluateDomainAuthorization,
  normalizeHostname,
} from './utils/firebaseAuthDiagnostics';

const app = initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
auth.useDeviceLanguage();

// Persist session reliably across reloads without altering auth security guarantees
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Some strict private browser contexts may fall back to default persistence
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PUBLIC_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  hasOAuthClientId: Boolean(firebaseConfig.oAuthClientId),
  planLabel: 'Spark (No-cost / Miễn phí)',
  consoleAuthSettingsUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`,
  consoleUsageUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/usage`,
  consoleFirestoreUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`,
} as const;

export async function checkProjectAuthorizedDomains(): Promise<DomainAuthorizationStatus> {
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : '';
  const normalizedHostname = normalizeHostname(currentHost);
  const fallback: DomainAuthorizationStatus = {
    checked: true,
    fetchFailed: true,
    normalizedHostname,
    isAuthorized: false,
    missingDomain: null,
    authorizedDomains: [],
    checkedAt: new Date().toISOString(),
  };

  if (!firebaseConfig.apiKey) return fallback;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      { method: 'GET' }
    );
    if (!res.ok) return fallback;
    const data = (await res.json()) as { authorizedDomains?: unknown };
    if (!Array.isArray(data.authorizedDomains)) return fallback;
    const domains = data.authorizedDomains.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0
    );
    return evaluateDomainAuthorization(currentHost, domains);
  } catch {
    return fallback;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{ online: boolean; message?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { online: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Vui lòng kiểm tra cấu hình kết nối Firebase Firestore.');
      return { online: false, message: 'Firestore đang ngoại tuyến' };
    }
    // Permission denied on /test/connection still indicates network reachability to Firestore
    return { online: true };
  }
}
