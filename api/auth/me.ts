import {
  applyApiCorsAndHeaders,
  requireAuthenticatedSession,
  safeErrorPayload,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';

export default async function handler(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (applyApiCorsAndHeaders(req, res)) return;
  if (req.method !== 'GET') {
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

  res.status(200).json({
    authenticated: true,
    email: auth.session.email,
  });
}
