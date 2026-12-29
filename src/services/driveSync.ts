import { AppDatabaseSchema } from '../domain/schemas';
import type { AppDatabase, LocationId } from '../domain/types';
import type { DriveFileMeta, DriveTransport } from './driveClient';

const ROOT_FOLDER_NAME = 'Alkalá Xpress - Inventario';
const SYSTEM_FOLDER_NAME = '_sistema';
const BACKUPS_FOLDER_NAME = 'backups';
const DB_FILE_NAME = 'db.json';
const MAX_BACKUP_FILES = 30;

const LOCATION_FOLDER_NAMES: Record<LocationId, string> = {
  alcala: 'Alkalá',
  muelle_turistico: 'Muelle Turístico',
  muelle_abajo: 'Muelle Abajo',
};

interface FolderTree {
  rootId: string;
  systemId: string;
  backupsId: string;
  locations: Record<LocationId, string>;
}

export type PushResult =
  | { status: 'ok'; db: AppDatabase }
  | { status: 'conflict'; remoteDb: AppDatabase };

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function encodeJson(obj: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(obj, null, 2));
}

function decodeJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(bytes));
}

function buildBackupFilename(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const min = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const ms = String(now.getUTCMilliseconds()).padStart(3, '0');
  return `db-${yyyy}${mm}${dd}-${hh}${min}${ss}${ms}.json`;
}

export class DriveSyncService {
  private readonly transport: DriveTransport;
  private cachedTree: FolderTree | null = null;

  constructor(transport: DriveTransport) {
    this.transport = transport;
  }

  private async ensureFolder(name: string, parentId?: string): Promise<string> {
    const escaped = escapeDriveQueryValue(name);
    const parentClause = parentId
      ? ` and '${escapeDriveQueryValue(parentId)}' in parents`
      : '';
    const q = `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`;
    const existing = await this.transport.list(q, 5);
    if (existing.length > 0) {
      return existing[0].id;
    }
    const created = await this.transport.createFolder(name, parentId);
    return created.id;
  }

  async ensureFolderTree(): Promise<FolderTree> {
    if (this.cachedTree) return this.cachedTree;
    const rootId = await this.ensureFolder(ROOT_FOLDER_NAME);
    const systemId = await this.ensureFolder(SYSTEM_FOLDER_NAME, rootId);
    const backupsId = await this.ensureFolder(BACKUPS_FOLDER_NAME, systemId);
    const alcala = await this.ensureFolder(LOCATION_FOLDER_NAMES.alcala, rootId);
    const muelle_turistico = await this.ensureFolder(
      LOCATION_FOLDER_NAMES.muelle_turistico,
      rootId
    );
    const muelle_abajo = await this.ensureFolder(
      LOCATION_FOLDER_NAMES.muelle_abajo,
      rootId
    );

    this.cachedTree = {
      rootId,
      systemId,
      backupsId,
      locations: { alcala, muelle_turistico, muelle_abajo },
    };
    return this.cachedTree;
  }

  private async findDbFile(systemId: string): Promise<DriveFileMeta | null> {
    const q = `name = '${DB_FILE_NAME}' and '${escapeDriveQueryValue(systemId)}' in parents and trashed = false`;
    const files = await this.transport.list(q, 5);
    return files[0] ?? null;
  }

  async pullDatabase(): Promise<AppDatabase | null> {
    const tree = await this.ensureFolderTree();
    const meta = await this.findDbFile(tree.systemId);
    if (!meta) return null;
    const bytes = await this.transport.readFile(meta.id);
    return AppDatabaseSchema.parse(decodeJson(bytes));
  }

  async pushDatabaseWithBackup(
    db: AppDatabase,
    expectedRemoteRevision: number
  ): Promise<PushResult> {
    const validated = AppDatabaseSchema.parse(db);
    const tree = await this.ensureFolderTree();
    const existingMeta = await this.findDbFile(tree.systemId);

    if (existingMeta) {
      const currentBytes = await this.transport.readFile(existingMeta.id);
      const remoteDb = AppDatabaseSchema.parse(decodeJson(currentBytes));
      if (remoteDb.revision > expectedRemoteRevision) {
        return { status: 'conflict', remoteDb };
      }

      // Backup current remote db.json before overwriting
      await this.transport.uploadFile({
        name: buildBackupFilename(),
        parentId: tree.backupsId,
        mimeType: 'application/json',
        content: currentBytes,
      });
      await this.pruneOldBackups(tree.backupsId);
    }

    await this.transport.uploadFile({
      fileId: existingMeta?.id,
      name: DB_FILE_NAME,
      parentId: tree.systemId,
      mimeType: 'application/json',
      content: encodeJson(validated),
    });

    return { status: 'ok', db: validated };
  }

  private async pruneOldBackups(backupsId: string): Promise<void> {
    const q = `'${escapeDriveQueryValue(backupsId)}' in parents and trashed = false`;
    const backups = await this.transport.list(q, 100);
    if (backups.length <= MAX_BACKUP_FILES) return;
    const excess = backups.slice(MAX_BACKUP_FILES);
    for (const old of excess) {
      await this.transport.deleteFile(old.id);
    }
  }

  async uploadCutExcel(
    locationId: LocationId,
    filename: string,
    buffer: Uint8Array
  ): Promise<DriveFileMeta> {
    const tree = await this.ensureFolderTree();
    return this.transport.uploadFile({
      name: filename,
      parentId: tree.locations[locationId],
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      content: buffer,
    });
  }

  async listLocationReports(locationId: LocationId): Promise<DriveFileMeta[]> {
    const tree = await this.ensureFolderTree();
    const q = `'${escapeDriveQueryValue(tree.locations[locationId])}' in parents and trashed = false`;
    return this.transport.list(q, 50);
  }

  async downloadReport(fileId: string): Promise<Uint8Array> {
    return this.transport.readFile(fileId);
  }

  async listBackups(): Promise<DriveFileMeta[]> {
    const tree = await this.ensureFolderTree();
    const q = `'${escapeDriveQueryValue(tree.backupsId)}' in parents and trashed = false`;
    return this.transport.list(q, MAX_BACKUP_FILES);
  }

  async restoreBackup(fileId: string): Promise<AppDatabase> {
    const bytes = await this.transport.readFile(fileId);
    return AppDatabaseSchema.parse(decodeJson(bytes));
  }
}
