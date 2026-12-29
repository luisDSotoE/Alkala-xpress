import {
  deleteApp,
  getApps,
  initializeApp,
  type FirebaseApp,
} from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signOut,
  updatePassword,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import type { LocationId, UserProfile, UserRole } from '../domain/types';

export interface FirebaseBundle {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  googleProvider: GoogleAuthProvider;
}

let cachedBundle: FirebaseBundle | null = null;

function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId);
}

export function isAllowedOwnerEmailClient(
  email: string | null | undefined
): boolean {
  if (!email) return false;
  const raw =
    import.meta.env.VITE_ALLOWED_OWNER_EMAILS ?? 'ldsoto@unicesar.edu.co';
  const list = raw
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export function resolveUserAccess(
  email: string | null | undefined,
  phoneNumber: string | null | undefined,
  dbUsers: UserProfile[] = []
):
  | {
      authorized: true;
      role: UserRole;
      locationId: LocationId | 'all';
      nombre: string;
    }
  | { authorized: false } {
  if (isAllowedOwnerEmailClient(email)) {
    return {
      authorized: true,
      role: 'admin',
      locationId: 'all',
      nombre: email ?? 'Administrador',
    };
  }

  if (phoneNumber) {
    const rawPhones = import.meta.env.VITE_ALLOWED_OWNER_PHONES ?? '';
    const phones = rawPhones
      .split(',')
      .map((p: string) => p.trim())
      .filter(Boolean);
    if (phones.includes(phoneNumber.trim())) {
      return {
        authorized: true,
        role: 'admin',
        locationId: 'all',
        nombre: phoneNumber,
      };
    }
  }

  if (email) {
    const normalized = email.trim().toLowerCase();
    const found = dbUsers.find(
      (u) => u.activo && u.email.trim().toLowerCase() === normalized
    );
    if (found) {
      return {
        authorized: true,
        role: found.role,
        locationId: found.locationId,
        nombre: found.nombre,
      };
    }
  }

  return { authorized: false };
}

export function getFirebaseBundle(): FirebaseBundle {
  if (cachedBundle) return cachedBundle;

  const existing = getApps().find((a) => a.name === '[DEFAULT]');
  const app = existing ?? initializeApp(getFirebaseConfig());

  const auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => null);

  const db = getFirestore(app);
  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  cachedBundle = { app, auth, db, googleProvider };
  return cachedBundle;
}

/**
 * Creates a new Firebase Auth user without signing out the currently logged-in Admin
 * by using a short-lived secondary Firebase App instance.
 */
export async function createUserAsAdmin(
  email: string,
  password: string
): Promise<string> {
  const secondaryName = `admin-creator-${Date.now()}`;
  const secondaryApp = initializeApp(getFirebaseConfig(), secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      email.trim(),
      password
    );
    await signOut(secondaryAuth).catch(() => null);
    return cred.user.uid;
  } finally {
    await deleteApp(secondaryApp).catch(() => null);
  }
}

export async function changeOwnPassword(newPassword: string): Promise<void> {
  const { auth } = getFirebaseBundle();
  if (!auth.currentUser) {
    throw new Error('No hay sesión activa.');
  }
  await updatePassword(auth.currentUser, newPassword);
}
