import { describe, expect, it } from 'vitest';
import {
  FirebaseSyncService,
  type FirestoreStorageAdapter,
} from '../../src/services/firebaseSync';
import { createInitialDatabase } from '../../src/services/localStore';

function createMemoryFirestoreAdapter(): {
  adapter: FirestoreStorageAdapter;
  backups: Map<string, unknown>;
} {
  let mainDoc: unknown = null;
  const backups = new Map<string, unknown>();

  return {
    backups,
    adapter: {
      async readMain() {
        return mainDoc;
      },
      async writeMain(data) {
        mainDoc = data;
      },
      async writeBackup(backupId, data) {
        backups.set(backupId, data);
      },
    },
  };
}

describe('FirebaseSyncService', () => {
  it('saves validated database and creates backup before overwriting', async () => {
    const { adapter, backups } = createMemoryFirestoreAdapter();
    const service = new FirebaseSyncService(adapter);

    const db1 = createInitialDatabase('2026-12-27T10:00:00.000Z');
    const r1 = await service.pushDatabaseWithBackup(db1, 0);
    expect(r1.status).toBe('ok');

    const db2 = { ...db1, revision: 2 };
    const r2 = await service.pushDatabaseWithBackup(db2, 1);
    expect(r2.status).toBe('ok');
    expect(backups.size).toBe(1);

    const pulled = await service.pullDatabase();
    expect(pulled?.revision).toBe(2);
  });

  it('aborts push and returns conflict when remote revision is newer', async () => {
    const { adapter } = createMemoryFirestoreAdapter();
    const service = new FirebaseSyncService(adapter);

    await service.pushDatabaseWithBackup(
      { ...createInitialDatabase(), revision: 5 },
      0
    );

    const res = await service.pushDatabaseWithBackup(
      { ...createInitialDatabase(), revision: 4 },
      3
    );
    expect(res.status).toBe('conflict');
    if (res.status === 'conflict') {
      expect(res.remoteDb.revision).toBe(5);
    }
  });
});
