import { openDB } from 'idb';
import { AppDatabaseSchema } from '../domain/schemas';
import { createEmptyDraft } from '../domain/cutLifecycle';
import type { AppDatabase } from '../domain/types';

export interface StoredState {
  db: AppDatabase;
  pendingSync: boolean;
  lastSavedAt: string;
}

export interface StorageBackend {
  get(): Promise<unknown>;
  set(value: unknown): Promise<void>;
}

const DB_NAME = 'alkala-inventario-db';
const STORE_NAME = 'state';
const RECORD_KEY = 'current';

export function createIndexedDbBackend(): StorageBackend {
  const dbPromise = openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  });

  return {
    async get() {
      const db = await dbPromise;
      return db.get(STORE_NAME, RECORD_KEY);
    },
    async set(value: unknown) {
      const db = await dbPromise;
      await db.put(STORE_NAME, value, RECORD_KEY);
    },
  };
}

export function createInitialDatabase(
  nowIso = new Date().toISOString()
): AppDatabase {
  return {
    version: 1,
    revision: 1,
    updatedAt: nowIso,
    products: [],
    drafts: {
      alcala: createEmptyDraft('alcala', [], 0, nowIso),
      muelle_turistico: createEmptyDraft('muelle_turistico', [], 0, nowIso),
      muelle_abajo: createEmptyDraft('muelle_abajo', [], 0, nowIso),
    },
    closedCuts: [],
    auditLog: [],
    users: [],
    accounts: [
      { id: 'acc-caja', nombre: 'Caja', tipo: 'caja', activo: true },
      { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco', activo: true },
      { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco', activo: true },
    ],
    thirdParties: [],
    transfers: [],
    purchases: [],
  };
}

export function hasRevisionConflict(
  localRevision: number,
  remoteRevision: number
): boolean {
  return remoteRevision > localRevision;
}

export class LocalStore {
  private readonly backend: StorageBackend;

  constructor(backend: StorageBackend = createIndexedDbBackend()) {
    this.backend = backend;
  }

  async loadDatabase(): Promise<StoredState | null> {
    const raw = (await this.backend.get()) as StoredState | undefined | null;
    if (!raw) return null;

    const validatedDb = AppDatabaseSchema.parse(raw.db);
    return {
      db: validatedDb,
      pendingSync: Boolean(raw.pendingSync),
      lastSavedAt: String(raw.lastSavedAt ?? validatedDb.updatedAt),
    };
  }

  async saveLocalDatabase(db: AppDatabase, pendingSync: boolean): Promise<void> {
    const validated = AppDatabaseSchema.parse(db);
    const payload: StoredState = {
      db: validated,
      pendingSync,
      lastSavedAt: new Date().toISOString(),
    };
    await this.backend.set(payload);
  }

  async markSynced(revision: number): Promise<void> {
    const current = await this.loadDatabase();
    if (!current) return;
    await this.saveLocalDatabase(
      { ...current.db, revision },
      false
    );
  }
}
