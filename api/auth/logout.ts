import {
  applyApiCorsAndHeaders,
  clearSessionCookie,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (applyApiCorsAndHeaders(req, res)) return;
  res.setHeader('Set-Cookie', clearSessionCookie());
  res.status(200).json({ ok: true });
}
