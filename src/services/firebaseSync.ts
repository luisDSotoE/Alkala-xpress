import {
  doc,
  getDoc,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { AppDatabaseSchema } from '../domain/schemas';
import type { AppDatabase } from '../domain/types';

export interface FirestoreStorageAdapter {
  readMain(): Promise<unknown | null>;
  writeMain(data: AppDatabase): Promise<void>;
  writeBackup(backupId: string, data: unknown): Promise<void>;
}

export type CloudPushResult =
  | { status: 'ok'; db: AppDatabase }
  | { status: 'conflict'; remoteDb: AppDatabase };

export function createFirestoreAdapter(db: Firestore): FirestoreStorageAdapter {
  return {
    async readMain() {
      const snap = await getDoc(doc(db, 'alkala_app', 'main'));
      return snap.exists() ? snap.data() : null;
    },
    async writeMain(data) {
      const clean = JSON.parse(JSON.stringify(data)) as AppDatabase;
      await setDoc(doc(db, 'alkala_app', 'main'), clean);
    },
    async writeBackup(backupId, data) {
      const clean = JSON.parse(JSON.stringify(data)) as unknown;
      await setDoc(doc(db, 'alkala_app', 'main', 'backups', backupId), clean);
    },
  };
}

export class FirebaseSyncService {
  private readonly adapter: FirestoreStorageAdapter;

  constructor(adapter: FirestoreStorageAdapter) {
    this.adapter = adapter;
  }

  async pullDatabase(): Promise<AppDatabase | null> {
    const raw = await this.adapter.readMain();
    if (!raw) return null;
    return AppDatabaseSchema.parse(raw);
  }

  async pushDatabaseWithBackup(
    db: AppDatabase,
    expectedRemoteRevision: number
  ): Promise<CloudPushResult> {
    const validated = AppDatabaseSchema.parse(db);
    const currentRaw = await this.adapter.readMain();

    if (currentRaw) {
      const remoteDb = AppDatabaseSchema.parse(currentRaw);
      if (remoteDb.revision > expectedRemoteRevision) {
        return { status: 'conflict', remoteDb };
      }

      const backupId = `rev-${remoteDb.revision}-${Date.now()}`;
      await this.adapter.writeBackup(backupId, remoteDb);
    }

    await this.adapter.writeMain(validated);
    return { status: 'ok', db: validated };
  }
}
