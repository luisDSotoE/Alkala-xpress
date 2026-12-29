import { describe, expect, it } from 'vitest';
import { DriveSyncService } from '../../src/services/driveSync';
import type { DriveFileMeta, DriveTransport } from '../../src/services/driveClient';
import { createInitialDatabase } from '../../src/services/localStore';

function createMockDriveTransport(): {
  transport: DriveTransport;
  files: Map<string, { meta: DriveFileMeta; content: Uint8Array; parentId?: string }>;
} {
  let seq = 1;
  const files = new Map<
    string,
    { meta: DriveFileMeta; content: Uint8Array; parentId?: string }
  >();

  const transport: DriveTransport = {
    async list(q) {
      const nameMatch = q.match(/name = '([^']+)'/);
      const parentMatch = q.match(/'([^']+)' in parents/);
      const isFolder = q.includes("mimeType = 'application/vnd.google-apps.folder'");
      const result: DriveFileMeta[] = [];

      for (const item of files.values()) {
        if (nameMatch && item.meta.name !== nameMatch[1]) continue;
        if (parentMatch && item.parentId !== parentMatch[1]) continue;
        if (isFolder && item.meta.mimeType !== 'application/vnd.google-apps.folder')
          continue;
        result.push(item.meta);
      }
      return result.sort((a, b) =>
        b.modifiedTime.localeCompare(a.modifiedTime)
      );
    },
    async createFolder(name, parentId) {
      const id = `folder-${seq++}`;
      const meta: DriveFileMeta = {
        id,
        name,
        mimeType: 'application/vnd.google-apps.folder',
        modifiedTime: new Date(1000 * seq).toISOString(),
      };
      files.set(id, { meta, content: new Uint8Array(), parentId });
      return meta;
    },
    async readFile(fileId) {
      const entry = files.get(fileId);
      if (!entry) throw new Error('Not found');
      return entry.content;
    },
    async uploadFile(params) {
      const id = params.fileId ?? `file-${seq++}`;
      const existing = params.fileId ? files.get(params.fileId) : undefined;
      const meta: DriveFileMeta = {
        id,
        name: params.name,
        mimeType: params.mimeType,
        modifiedTime: new Date(1000 * seq++).toISOString(),
      };
      files.set(id, {
        meta,
        content: params.content,
        parentId: existing?.parentId ?? params.parentId,
      });
      return meta;
    },
    async deleteFile(fileId) {
      files.delete(fileId);
    },
  };

  return { transport, files };
}

describe('DriveSyncService', () => {
  it('creates_folder_tree_and_backup_before_overwriting_db_json', async () => {
    const { transport, files } = createMockDriveTransport();
    const service = new DriveSyncService(transport);

    const db1 = createInitialDatabase('2026-12-26T10:00:00.000Z');
    const firstPush = await service.pushDatabaseWithBackup(db1, 0);
    expect(firstPush.status).toBe('ok');

    const db2 = { ...db1, revision: 2 };
    const secondPush = await service.pushDatabaseWithBackup(db2, 1);
    expect(secondPush.status).toBe('ok');

    const names = Array.from(files.values()).map((f) => f.meta.name);
    expect(names).toContain('Alkalá Xpress - Inventario');
    expect(names).toContain('_sistema');
    expect(names).toContain('backups');
    expect(names).toContain('Alkalá');
    expect(names).toContain('Muelle Turístico');
    expect(names).toContain('Muelle Abajo');
    expect(names).toContain('db.json');
    expect(names.some((n) => n.startsWith('db-') && n.endsWith('.json'))).toBe(
      true
    );
  });

  it('aborts_push_and_returns_conflict_when_remote_revision_advanced', async () => {
    const { transport } = createMockDriveTransport();
    const service = new DriveSyncService(transport);

    const dbRemote = { ...createInitialDatabase(), revision: 5 };
    await service.pushDatabaseWithBackup(dbRemote, 0);

    const staleLocal = { ...createInitialDatabase(), revision: 4 };
    const result = await service.pushDatabaseWithBackup(staleLocal, 3);
    expect(result.status).toBe('conflict');
    if (result.status === 'conflict') {
      expect(result.remoteDb.revision).toBe(5);
    }
  });

  it('prunes_backups_keeping_latest_30', async () => {
    const { transport } = createMockDriveTransport();
    const service = new DriveSyncService(transport);

    let db = createInitialDatabase();
    await service.pushDatabaseWithBackup(db, 0);
    for (let i = 1; i <= 33; i++) {
      db = { ...db, revision: i + 1 };
      await service.pushDatabaseWithBackup(db, i);
    }

    const backups = await service.listBackups();
    expect(backups.length).toBeLessThanOrEqual(30);
  });

  it('uploads_xlsx_to_matching_location_folder', async () => {
    const { transport, files } = createMockDriveTransport();
    const service = new DriveSyncService(transport);

    const meta = await service.uploadCutExcel(
      'muelle_turistico',
      'Cierre_MuelleTuristico_2026-12-26_2200.xlsx',
      new Uint8Array([1, 2, 3])
    );

    expect(meta.name).toBe('Cierre_MuelleTuristico_2026-12-26_2200.xlsx');
    const reports = await service.listLocationReports('muelle_turistico');
    expect(reports).toHaveLength(1);
    expect(files.get(meta.id)?.content).toEqual(new Uint8Array([1, 2, 3]));
  });
});
