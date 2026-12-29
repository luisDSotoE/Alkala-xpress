# Reglas Permanentes de Seguridad e Ingeniería — Alkalá Xpress

## Seguridad (obligatorio)
- Valida toda entrada de usuario en frontend, rutas `/api/*` y canales IPC de Electron usando `Zod`.
- Nunca escribas claves, tokens ni `CLIENT_SECRET` en el código fuente o en el instalador `.exe`; usa `.env` (ignorado en `.gitignore`) y variables de entorno en Vercel.
- Usa cookies `HttpOnly; Secure; SameSite=Strict` en Web y `electron.safeStorage` en Escritorio.
- Verifica autenticación y lista blanca (`ALLOWED_OWNER_EMAILS`) en cada endpoint privado (deny-by-default).
- No muestres *stack traces* ni detalles internos en respuestas de error al usuario.
- Sanitiza toda celda de texto antes de escribir en `.xlsx` (prefijar `'` ante `=`, `+`, `-`, `@`, `\t`, `\r`) para prevenir *Excel Formula Injection*.
- Confirma que cada paquete `npm` existe y es oficial antes de instalarlo (*anti-slopsquatting*).

## Integridad Contable
- Un corte cerrado (`status: 'closed'`) es inmutable; las correcciones posteriores se registran como ajustes en el corte `draft` actual y quedan en `auditLog`.
- Ejecuta `npx vitest run` después de cada cambio en lógica contable o seguridad.
