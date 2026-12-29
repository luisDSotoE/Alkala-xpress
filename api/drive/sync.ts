import { z } from 'zod';
import {
  applyApiCorsAndHeaders,
  checkRateLimit,
  getClientIp,
  MAX_PAYLOAD_BYTES,
  requireAuthenticatedSession,
  safeErrorPayload,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';

const DriveProxyActionSchema = z.discriminatedUnion('action', [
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
    contentBase64: z.string().min(1).max(MAX_PAYLOAD_BYTES),
  }),
  z.object({
    action: z.literal('deleteFile'),
    fileId: z.string().min(1).max(120),
  }),
]);

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (applyApiCorsAndHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json(safeErrorPayload(405, 'Método no permitido.'));
    return;
  }

  const cookieHeader =
    typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
  const auth = await requireAuthenticatedSession(cookieHeader);
  if (!auth.ok) {
    res.status(auth.status).json(safeErrorPayload(auth.status, auth.error));
    return;
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`drive:ip:${ip}`, 60, 60_000);
  const userLimit = checkRateLimit(`drive:user:${auth.session.email}`, 60, 60_000);
  if (!ipLimit.allowed || !userLimit.allowed) {
    res.status(429).json(safeErrorPayload(429, 'Límite de peticiones excedido.'));
    return;
  }

  const parsed = DriveProxyActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(safeErrorPayload(400, 'Operación de Drive inválida.'));
    return;
  }

  const token = auth.session.accessToken;
  const op = parsed.data;

  try {
    if (op.action === 'list') {
      const url = new URL('https://www.googleapis.com/drive/v3/files');
      url.searchParams.set('q', op.q);
      url.searchParams.set('fields', 'files(id,name,mimeType,modifiedTime)');
      url.searchParams.set('orderBy', 'modifiedTime desc');
      url.searchParams.set('pageSize', String(op.pageSize ?? 50));
      const gRes = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!gRes.ok) {
        res.status(gRes.status).json(safeErrorPayload(gRes.status, 'Error consultando Drive.'));
        return;
      }
      res.status(200).json(await gRes.json());
      return;
    }

    if (op.action === 'createFolder') {
      const gRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: op.name,
          mimeType: 'application/vnd.google-apps.folder',
          parents: op.parentId ? [op.parentId] : undefined,
        }),
      });
      if (!gRes.ok) {
        res.status(gRes.status).json(safeErrorPayload(gRes.status, 'Error creando carpeta en Drive.'));
        return;
      }
      res.status(200).json(await gRes.json());
      return;
    }

    if (op.action === 'readFile') {
      const gRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(op.fileId)}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!gRes.ok) {
        res.status(gRes.status).json(safeErrorPayload(gRes.status, 'Error leyendo archivo de Drive.'));
        return;
      }
      const buf = Buffer.from(await gRes.arrayBuffer());
      res.status(200).json({ contentBase64: buf.toString('base64') });
      return;
    }

    if (op.action === 'deleteFile') {
      const gRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(op.fileId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      if (!gRes.ok) {
        res.status(gRes.status).json(safeErrorPayload(gRes.status, 'Error limpiando respaldo en Drive.'));
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    // uploadFile (create or update multipart)
    const boundary = `alkala_${crypto.randomUUID()}`;
    const metadata = op.fileId
      ? { name: op.name }
      : { name: op.name, parents: [op.parentId] };

    const bodyBuffer = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
          `--${boundary}\r\nContent-Type: ${op.mimeType}\r\n\r\n`
      ),
      Buffer.from(op.contentBase64, 'base64'),
      Buffer.from(`\r\n--${boundary}--`),
    ]);

    const endpoint = op.fileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(op.fileId)}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

    const gRes = await fetch(endpoint, {
      method: op.fileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBuffer,
    });
    if (!gRes.ok) {
      res.status(gRes.status).json(safeErrorPayload(gRes.status, 'Error subiendo archivo a Drive.'));
      return;
    }
    res.status(200).json(await gRes.json());
  } catch {
    res.status(500).json(safeErrorPayload(500, 'Error de comunicación con Google Drive.'));
  }
}
