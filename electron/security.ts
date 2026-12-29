import { z } from 'zod';

export const ELECTRON_WINDOW_PREFERENCES = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  devTools: process.env.NODE_ENV !== 'production',
} as const;

export const IpcDriveActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list'),
    q: z.string().min(1).max(500),
    pageSize: z.number().int().min(1).max(100).optional(),
  }),
  z.object({
    action: z.literal('createFolder'),
    name: z.string().min(1).max(120),
    parentId: z.string().min(1).max(120).optional(),
  }),
  z.object({
    action: z.literal('readFile'),
    fileId: z.string().min(1).max(120),
  }),
  z.object({
    action: z.literal('uploadFile'),
    fileId: z.string().min(1).max(120).optional(),
    name: z.string().min(1).max(160),
    parentId: z.string().min(1).max(120),
    mimeType: z.enum([
      'application/json',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ]),
    contentBase64: z.string().min(1).max(2 * 1024 * 1024),
  }),
  z.object({
    action: z.literal('deleteFile'),
    fileId: z.string().min(1).max(120),
  }),
]);

export const IpcSaveExcelSchema = z.object({
  filename: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9_.-]+\.(xlsx|pdf)$/),
  contentBase64: z.string().min(1).max(4 * 1024 * 1024),
});
