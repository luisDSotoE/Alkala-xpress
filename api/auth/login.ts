import {
  applyApiCorsAndHeaders,
  checkRateLimit,
  getClientIp,
  safeErrorPayload,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';
import { buildGoogleAuthUrl } from '../_lib/googleOAuth';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (applyApiCorsAndHeaders(req, res)) return;
  if (req.method !== 'GET') {
    res.status(405).json(safeErrorPayload(405, 'Método no permitido.'));
    return;
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`login:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json(safeErrorPayload(429, 'Demasiados intentos. Intenta más tarde.'));
    return;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID ?? '';
  const redirectUri = process.env.GOOGLE_REDIRECT_URI ?? '';
  if (!clientId || !redirectUri) {
    const appOrigin = process.env.APP_ORIGIN ?? '/';
    const target = `${appOrigin}?auth_error=${encodeURIComponent('Falta configurar GOOGLE_CLIENT_ID y GOOGLE_REDIRECT_URI en tu archivo .env')}`;
    if (res.redirect) {
      res.redirect(target);
      return;
    }
    res.setHeader('Location', target);
    res.status(302).end();
    return;
  }

  const state = crypto.randomUUID();
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `alkala_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`
  );

  const authUrl = buildGoogleAuthUrl({ clientId, redirectUri, state });
  if (res.redirect) {
    res.redirect(authUrl);
    return;
  }
  res.setHeader('Location', authUrl);
  res.status(302).end();
}
