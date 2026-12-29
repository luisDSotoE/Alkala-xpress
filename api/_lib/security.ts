import { EncryptJWT, jwtDecrypt } from 'jose';

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string | string[]): void;
  json(payload: unknown): void;
  end(body?: string): void;
  redirect?(url: string): void;
}

export interface SessionPayload {
  email: string;
  accessToken: string;
  refreshToken?: string;
}

export const SESSION_COOKIE_NAME = 'alkala_session';
export const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

const rateStore = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimitStoreForTests(): void {
  rateStore.clear();
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now()
): { allowed: true } | { allowed: false; status: 429; retryAfterSec: number } {
  const entry = rateStore.get(key);
  if (!entry || now >= entry.resetAt) {
    rateStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }
  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      status: 429,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true };
}

export function isAllowedOwnerEmail(
  email: string,
  allowedEnv = process.env.ALLOWED_OWNER_EMAILS ?? ''
): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const whitelist = allowedEnv
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return whitelist.includes(normalized);
}

async function deriveAesKey(secret: string): Promise<Uint8Array> {
  if (secret.length < 32) {
    throw new Error('SESSION_SECRET debe tener al menos 32 caracteres.');
  }
  const bytes = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

export async function signSessionToken(
  payload: SessionPayload,
  secret: string,
  ttlSeconds = 60 * 60 * 24 * 7
): Promise<string> {
  const key = await deriveAesKey(secret);
  return new EncryptJWT({
    email: payload.email,
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
  })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .encrypt(key);
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const key = await deriveAesKey(secret);
    const { payload } = await jwtDecrypt(token, key);
    if (typeof payload.email !== 'string' || typeof payload.accessToken !== 'string') {
      return null;
    }
    return {
      email: payload.email,
      accessToken: payload.accessToken,
      refreshToken:
        typeof payload.refreshToken === 'string'
          ? payload.refreshToken
          : undefined,
    };
  } catch {
    return null;
  }
}

export function parseCookieValue(
  cookieHeader: string | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export function buildSessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export async function requireAuthenticatedSession(
  cookieHeader: string | undefined,
  secret = process.env.SESSION_SECRET ?? '',
  allowedEnv = process.env.ALLOWED_OWNER_EMAILS ?? ''
): Promise<
  | { ok: true; session: SessionPayload }
  | { ok: false; status: 401 | 403; error: string }
> {
  const raw = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!raw) {
    return { ok: false, status: 401, error: 'Sesión no iniciada.' };
  }
  const session = await verifySessionToken(raw, secret);
  if (!session) {
    return { ok: false, status: 401, error: 'Sesión inválida o expirada.' };
  }
  if (!isAllowedOwnerEmail(session.email, allowedEnv)) {
    return { ok: false, status: 403, error: 'Acceso denegado para este usuario.' };
  }
  return { ok: true, session };
}

export function applyApiCorsAndHeaders(
  req: ApiRequest,
  res: ApiResponse
): boolean {
  const allowedOrigin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  const reqOrigin =
    typeof req.headers.origin === 'string' ? req.headers.origin : '';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');

  if (reqOrigin && reqOrigin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function getClientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

export function safeErrorPayload(_status: number, publicMessage: string) {
  return { error: publicMessage };
}
