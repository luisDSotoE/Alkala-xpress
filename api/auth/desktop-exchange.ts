import { z } from 'zod';
import {
  applyApiCorsAndHeaders,
  checkRateLimit,
  getClientIp,
  isAllowedOwnerEmail,
  safeErrorPayload,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';
import { exchangeGoogleCode, fetchGoogleUserEmail } from '../_lib/googleOAuth';

const DesktopExchangeSchema = z.object({
  code: z.string().min(1).max(512),
  codeVerifier: z.string().min(43).max(128),
  redirectUri: z.string().regex(/^http:\/\/127\.0\.0\.1:\d+\/callback$/),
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
  const rl = checkRateLimit(`desktop-exchange:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    res.status(429).json(safeErrorPayload(429, 'Demasiados intentos.'));
    return;
  }

  const parsed = DesktopExchangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(safeErrorPayload(400, 'Datos de intercambio inválidos.'));
    return;
  }

  try {
    const tokens = await exchangeGoogleCode({
      code: parsed.data.code,
      redirectUri: parsed.data.redirectUri,
      codeVerifier: parsed.data.codeVerifier,
    });
    const email = await fetchGoogleUserEmail(tokens.access_token);
    if (!isAllowedOwnerEmail(email)) {
      res.status(403).json(safeErrorPayload(403, 'Usuario no autorizado.'));
      return;
    }

    res.status(200).json({
      email,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in ?? 3600,
    });
  } catch {
    res.status(500).json(safeErrorPayload(500, 'Error al validar sesión de escritorio.'));
  }
}
