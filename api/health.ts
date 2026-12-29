import {
  applyApiCorsAndHeaders,
  type ApiRequest,
  type ApiResponse,
} from './_lib/security';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (applyApiCorsAndHeaders(req, res)) return;
  res.status(200).json({ ok: true, service: 'alkala-xpress-bff' });
}
