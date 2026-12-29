import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  ELECTRON_WINDOW_PREFERENCES,
  IpcDriveActionSchema,
  IpcSaveExcelSchema,
} from './security';

const TOKEN_FILE = path.join(app.getPath('userData'), 'session.enc');

async function saveEncryptedSession(data: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Cifrado del sistema operativo no disponible.');
  }
  const encrypted = safeStorage.encryptString(data);
  await fs.writeFile(TOKEN_FILE, encrypted);
}

async function readEncryptedSession(): Promise<string | null> {
  try {
    const raw = await fs.readFile(TOKEN_FILE);
    if (!safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.decryptString(raw);
  } catch {
    return null;
  }
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 640,
    title: 'Alkalá Xpress — Inventario y Cuadre',
    autoHideMenuBar: true,
    webPreferences: {
      ...ELECTRON_WINDOW_PREFERENCES,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return win;
}

ipcMain.handle('file:saveExcel', async (_event, rawPayload: unknown) => {
  const parsed = IpcSaveExcelSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error('Solicitud de archivo inválida.');
  }

  const defaultPath = path.join(
    app.getPath('documents'),
    'Alkala Xpress Reportes',
    parsed.data.filename
  );
  await fs.mkdir(path.dirname(defaultPath), { recursive: true });

  const isPdf = parsed.data.filename.toLowerCase().endsWith('.pdf');
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: isPdf
      ? 'Guardar Reporte PDF — Alkalá Xpress'
      : 'Guardar Reporte Excel — Alkalá Xpress',
    defaultPath,
    filters: [
      isPdf
        ? { name: 'PDF', extensions: ['pdf'] }
        : { name: 'Excel', extensions: ['xlsx'] },
    ],
  });

  if (canceled || !filePath) {
    return { saved: false };
  }

  const buffer = Buffer.from(parsed.data.contentBase64, 'base64');
  await fs.writeFile(filePath, buffer);
  return { saved: true, filePath };
});

ipcMain.handle('drive:proxy', async (_event, rawPayload: unknown) => {
  const parsed = IpcDriveActionSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error('Operación de Drive inválida.');
  }

  const sessionJson = await readEncryptedSession();
  if (!sessionJson) {
    throw new Error('Sesión de escritorio no iniciada.');
  }
  const session = JSON.parse(sessionJson) as { accessToken?: string };
  if (!session.accessToken) {
    throw new Error('Token de acceso inválido.');
  }

  // Forward validated Drive operation using stored OAuth token
  const op = parsed.data;
  if (op.action === 'list') {
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('q', op.q);
    url.searchParams.set('fields', 'files(id,name,mimeType,modifiedTime)');
    url.searchParams.set('orderBy', 'modifiedTime desc');
    url.searchParams.set('pageSize', String(op.pageSize ?? 50));
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    if (!res.ok) throw new Error('Error consultando Drive.');
    return res.json();
  }

  throw new Error('Usa el BFF o sincronización web para esta operación.');
});

void saveEncryptedSession; // Referenced for OAuth session persistence

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
