import { z } from 'zod';
import {
  applyApiCorsAndHeaders,
  buildSessionCookie,
  checkRateLimit,
  getClientIp,
  isAllowedOwnerEmail,
  parseCookieValue,
  safeErrorPayload,
  signSessionToken,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';
import { exchangeGoogleCode, fetchGoogleUserEmail } from '../_lib/googleOAuth';

const QuerySchema = z.object({
  code: z.string().min(1).max(512),
  state: z.string().min(1).max(128),
});

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (applyApiCorsAndHeaders(req, res)) return;
  if (req.method !== 'GET') {
    res.status(405).json(safeErrorPayload(405, 'Método no permitido.'));
    return;
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`callback:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    res.status(429).json(safeErrorPayload(429, 'Demasiados intentos.'));
    return;
  }

  const parsed = QuerySchema.safeParse(req.query ?? {});
  const cookieHeader =
    typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
  const expectedState = parseCookieValue(cookieHeader, 'alkala_oauth_state');

  if (!parsed.success || !expectedState || parsed.data.state !== expectedState) {
    res.status(400).json(safeErrorPayload(400, 'Solicitud OAuth inválida.'));
    return;
  }

  try {
    const tokens = await exchangeGoogleCode({
      code: parsed.data.code,
      redirectUri: process.env.GOOGLE_REDIRECT_URI ?? '',
    });
    const email = await fetchGoogleUserEmail(tokens.access_token);

    if (!isAllowedOwnerEmail(email)) {
      res.status(403).json(safeErrorPayload(403, 'Usuario no autorizado.'));
      return;
    }

    const sessionSecret = process.env.SESSION_SECRET ?? '';
    const jwt = await signSessionToken(
      {
        email,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
      },
      sessionSecret
    );

    res.setHeader('Set-Cookie', buildSessionCookie(jwt, 60 * 60 * 24 * 7));
    const appOrigin = process.env.APP_ORIGIN ?? '/';
    if (res.redirect) {
      res.redirect(appOrigin);
      return;
    }
    res.setHeader('Location', appOrigin);
    res.status(302).end();
  } catch {
    res.status(500).json(safeErrorPayload(500, 'Error al autenticar con Google.'));
  }
}
