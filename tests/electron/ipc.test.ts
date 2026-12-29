import { describe, expect, it } from 'vitest';
import {
  ELECTRON_WINDOW_PREFERENCES,
  IpcDriveActionSchema,
  IpcSaveExcelSchema,
} from '../../electron/security';

describe('Electron IPC & Window Security', () => {
  it('enforces hardened BrowserWindow webPreferences', () => {
    expect(ELECTRON_WINDOW_PREFERENCES.contextIsolation).toBe(true);
    expect(ELECTRON_WINDOW_PREFERENCES.nodeIntegration).toBe(false);
    expect(ELECTRON_WINDOW_PREFERENCES.sandbox).toBe(true);
    expect(ELECTRON_WINDOW_PREFERENCES.webSecurity).toBe(true);
  });

  it('rejects invalid IPC payloads with Zod', () => {
    expect(
      IpcDriveActionSchema.safeParse({
        action: 'uploadFile',
        name: '../evil.exe',
        parentId: 'p1',
        mimeType: 'application/x-msdownload',
        contentBase64: 'abc',
      }).success
    ).toBe(false);

    expect(
      IpcSaveExcelSchema.safeParse({
        filename: 'Cierre_Alkala_2026-12-26_2000.xlsx',
        contentBase64: 'AQID',
      }).success
    ).toBe(true);

    expect(
      IpcSaveExcelSchema.safeParse({
        filename: 'Cierre_Alkala_2026-12-26_2000.pdf',
        contentBase64: 'AQID',
      }).success
    ).toBe(true);
  });
});
