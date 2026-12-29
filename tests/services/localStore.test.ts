import { describe, expect, it } from 'vitest';
import {
  createInitialDatabase,
  hasRevisionConflict,
  LocalStore,
  type StorageBackend,
} from '../../src/services/localStore';

function createMemoryBackend(): StorageBackend {
  let stored: unknown = null;
  return {
    async get() {
      return stored;
    },
    async set(val: unknown) {
      stored = val;
    },
  };
}

describe('LocalStore offline cache', () => {
  it('persists_validated_database_and_tracks_pending_offline_flag', async () => {
    const store = new LocalStore(createMemoryBackend());
    const db = createInitialDatabase('2026-12-26T10:00:00.000Z');

    await store.saveLocalDatabase(db, true);
    const loaded = await store.loadDatabase();

    expect(loaded).not.toBeNull();
    expect(loaded?.pendingSync).toBe(true);
    expect(loaded?.db.drafts.alcala).not.toBeNull();
    expect(loaded?.db.drafts.muelle_turistico).not.toBeNull();
    expect(loaded?.db.drafts.muelle_abajo).not.toBeNull();

    await store.markSynced(db.revision);
    const afterSync = await store.loadDatabase();
    expect(afterSync?.pendingSync).toBe(false);
  });

  it('rejects_corrupted_data_via_zod_validation', async () => {
    const backend = createMemoryBackend();
    await backend.set({
      db: { version: 'corrupt' },
      pendingSync: true,
      lastSavedAt: '2026-12-26T10:00:00.000Z',
    });
    const store = new LocalStore(backend);
    await expect(store.loadDatabase()).rejects.toThrow();
  });

  it('detects_revision_conflict_helper', () => {
    expect(hasRevisionConflict(3, 3)).toBe(false);
    expect(hasRevisionConflict(3, 4)).toBe(true);
  });
});
