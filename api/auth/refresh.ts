import { z } from 'zod';
import {
  applyApiCorsAndHeaders,
  buildSessionCookie,
  checkRateLimit,
  getClientIp,
  requireAuthenticatedSession,
  safeErrorPayload,
  signSessionToken,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';
import { refreshGoogleAccessToken } from '../_lib/googleOAuth';

const DesktopRefreshBodySchema = z.object({
  refreshToken: z.string().min(1).max(512),
});

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (applyApiCorsAndHeaders(req, res)) return;
  if (req.method !== 'POST') {
    res.status(405).json(safeErrorPayload(405, 'Método no permitido.'));
    return;
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`refresh:ip:${ip}`, 15, 60_000);
  if (!ipLimit.allowed) {
    res.status(429).json(safeErrorPayload(429, 'Demasiadas solicitudes.'));
    return;
  }

  const cookieHeader =
    typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;

  // Web session refresh via HttpOnly cookie
  if (cookieHeader?.includes('alkala_session=')) {
    const auth = await requireAuthenticatedSession(cookieHeader);
    if (!auth.ok) {
      res.status(auth.status).json(safeErrorPayload(auth.status, auth.error));
      return;
    }
    if (!auth.session.refreshToken) {
      res.status(401).json(safeErrorPayload(401, 'No hay refresh token disponible.'));
      return;
    }

    const userLimit = checkRateLimit(`refresh:user:${auth.session.email}`, 15, 60_000);
    if (!userLimit.allowed) {
      res.status(429).json(safeErrorPayload(429, 'Límite de renovación alcanzado.'));
      return;
    }

    try {
      const refreshed = await refreshGoogleAccessToken(auth.session.refreshToken);
      const jwt = await signSessionToken(
        {
          email: auth.session.email,
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token ?? auth.session.refreshToken,
        },
        process.env.SESSION_SECRET ?? ''
      );
      res.setHeader('Set-Cookie', buildSessionCookie(jwt, 60 * 60 * 24 * 7));
      res.status(200).json({ ok: true, email: auth.session.email });
    } catch {
      res.status(401).json(safeErrorPayload(401, 'No se pudo renovar la sesión.'));
    }
    return;
  }

  // Desktop refresh via encrypted local refreshToken
  const parsed = DesktopRefreshBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(401).json(safeErrorPayload(401, 'Sesión no autorizada.'));
    return;
  }
  try {
    const refreshed = await refreshGoogleAccessToken(parsed.data.refreshToken);
    res.status(200).json({
      accessToken: refreshed.access_token,
      expiresIn: refreshed.expires_in ?? 3600,
    });
  } catch {
    res.status(401).json(safeErrorPayload(401, 'No se pudo renovar la sesión.'));
  }
}
