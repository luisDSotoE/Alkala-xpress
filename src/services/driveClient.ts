export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
}

export interface DriveUploadParams {
  fileId?: string;
  name: string;
  parentId: string;
  mimeType:
    | 'application/json'
    | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  content: Uint8Array;
}

export interface DriveTransport {
  list(q: string, pageSize?: number): Promise<DriveFileMeta[]>;
  createFolder(name: string, parentId?: string): Promise<DriveFileMeta>;
  readFile(fileId: string): Promise<Uint8Array>;
  uploadFile(params: DriveUploadParams): Promise<DriveFileMeta>;
  deleteFile(fileId: string): Promise<void>;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function postDriveProxy<T>(payload: unknown): Promise<T> {
  const res = await fetch('/api/drive/sync', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'Error al sincronizar con Google Drive.');
  }
  return (await res.json()) as T;
}

export function createWebDriveTransport(): DriveTransport {
  return {
    async list(q, pageSize = 50) {
      const data = await postDriveProxy<{ files?: DriveFileMeta[] }>({
        action: 'list',
        q,
        pageSize,
      });
      return data.files ?? [];
    },
    async createFolder(name, parentId) {
      return postDriveProxy<DriveFileMeta>({
        action: 'createFolder',
        name,
        parentId,
      });
    },
    async readFile(fileId) {
      const data = await postDriveProxy<{ contentBase64: string }>({
        action: 'readFile',
        fileId,
      });
      return base64ToUint8(data.contentBase64);
    },
    async uploadFile(params) {
      return postDriveProxy<DriveFileMeta>({
        action: 'uploadFile',
        fileId: params.fileId,
        name: params.name,
        parentId: params.parentId,
        mimeType: params.mimeType,
        contentBase64: uint8ToBase64(params.content),
      });
    },
    async deleteFile(fileId) {
      await postDriveProxy<{ ok: boolean }>({
        action: 'deleteFile',
        fileId,
      });
    },
  };
}
