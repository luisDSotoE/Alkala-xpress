# Alkalá Xpress — Plan de Implementación (Inventario, Mermas y Cuadre de Caja)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir el sistema privado de inventario por conteo, mermas, gastos, cuadre de caja y reportes Excel para los 3 locales de **Alkalá Xpress** (*Alcalá*, *Muelle Turístico*, *Muelle Abajo*), desplegable como **Web/PWA** (PC + Samsung S25) e **instalador Windows `.exe` (Electron)** con almacenamiento **100% en Google Drive** y caché offline.

**Architecture:** Un único frontend en React + TypeScript + Tailwind compartido entre Web/PWA (Vercel) y Escritorio (Electron `.exe`), respaldado por un motor contable puro validado con `Zod` y caché local `IndexedDB`. En Web, un BFF en Vercel Serverless (`/api/*`) maneja OAuth 2.0, cookies `HttpOnly` cifradas (`jose`), lista blanca del dueño y rate limiting; en Escritorio, Electron `main` ejecuta OAuth loopback delegando el intercambio de tokens al BFF (cero secretos en el `.exe`) y guarda tokens en `safeStorage`. Toda la información operativa (`db.json` + backups) y los reportes `.xlsx` viven en la carpeta del sistema dentro del Google Drive del dueño (`scope: drive.file`).

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Cliente Único (React + TS + Tailwind)"
        UI[Vistas Diferenciadas por Local y Módulo] --> Domain[Motor Contable + Zod + ExcelJS]
        Domain --> IDB[Caché Offline IndexedDB]
    end

    subgraph "Web / PWA (Vercel)"
        UI -->|HTTPS + Cookies HttpOnly| BFF[Vercel Serverless /api/*]
        BFF -->|Rate Limit + Whitelist + OAuth| GoogleAuth[Google OAuth 2.0]
        BFF -->|drive.file| GDrive[Google Drive del Dueño]
    end

    subgraph "Escritorio Windows (.exe Electron)"
        UI -->|IPC Validado Zod| Main[Electron Main + safeStorage]
        Main -->|Loopback PKCE via BFF| BFF
        Main -->|drive.file| GDrive
    end
```

**Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, `lucide-react`, `zod`, `jose`, `idb`, `exceljs`, `vite-plugin-pwa`, Electron, `electron-builder`, Vitest, Testing Library.

**Spec:** [2026-12-25-alkala-inventario-design.md](file:///c:/Users/User/Documents/Nueva%20carpeta%20(4)/docs/superpowers/specs/2026-12-25-alkala-inventario-design.md)

## Global Constraints

- **3 Sedes independientes:** `alcala` (*Alcalá*), `muelle_turistico` (*Muelle Turístico*), `muelle_abajo` (*Muelle Abajo*), con temas visuales propios (Ámbar/Dorado, Azul Oceánico, Verde Esmeralda).
- **Catálogo solo por nombre:** Sin fotografías de productos; cada producto tiene `costoCompra` y `preciosPorLocal`.
- **100% Google Drive (`drive.file`):** Sin bases de datos externas obligatorias (nada de Supabase/Firebase). Carpeta raíz `Alkalá Xpress - Inventario/` con `_sistema/db.json`, `_sistema/backups/` (últimos 30) y subcarpetas por sede para `.xlsx`.
- **Cero secretos en frontend, `.exe` o Git:** `CLIENT_SECRET` y llaves de sesión solo en variables de entorno del BFF; `.env` en `.gitignore` desde el primer commit; reglas permanentes en `CLAUDE.md` y `GEMINI.md`.
- **Dependencias verificadas únicamente:** `react`, `react-dom`, `typescript`, `vite`, `tailwindcss`, `lucide-react`, `zod`, `jose`, `idb`, `exceljs`, `vite-plugin-pwa`, `electron`, `electron-builder`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`.
- **Seguridad obligatoria:** Validación `Zod` en cliente/API/IPC, sanitización anti-*Excel Formula Injection*, cookies `HttpOnly; Secure; SameSite=Strict`, lista blanca `ALLOWED_OWNER_EMAILS`, rate limiting por IP y usuario (`429`) + bloqueo tras 5 intentos fallidos, cabeceras `CSP`/`HSTS`/`X-Frame-Options: DENY`/`X-Content-Type-Options: nosniff`, errores genéricos sin *stack traces*.

## Review Focus

- **Excel Formula Injection en nombres/conceptos:** Si el dueño o un dato importado incluye `=CMD|...`, `+SUM(...)`, `-1+1` o `@...` en nombre de producto, concepto de gasto o nota de merma, al abrir el `.xlsx` en Excel no debe ejecutarse como fórmula (debe quedar prefijado con `'`). → Cubierto por test en **Task 2** y **Task 4**.
- **Invariantes de stock negativo y mermas excesivas:** Si se intenta ingresar `danados > inicial + entradas` o `final > inicial + entradas - danados`, el sistema debe rechazar la entrada con error claro y nunca calcular `vendidas < 0`. → Cubierto por test en **Task 2** y **Task 3**.
- **Conflictos de sincronización offline (`revision`):** Si el portátil edita en modo offline y el celular cerró un corte mientras tanto, al reconectar el portátil no debe sobrescribir silenciosamente `db.json` en Drive; debe detectar la discrepancia de `revision` y exponer el conflicto. → Cubierto por test en **Task 5** y **Task 7**.
- **Rutas API sin autenticación o correo no autorizado:** Cualquier petición a `/api/drive/*`, `/api/auth/me` o `/api/auth/refresh` sin cookie válida o con un correo Google fuera de `ALLOWED_OWNER_EMAILS` debe devolver `401`/`403` sin filtrar detalles internos. → Cubierto por test en **Task 6**.
- **Gastos de turno vs administrativos en el cuadre:** Un gasto `'administrativo'` o `'personal'` debe restarse de `utilidadNeta` del dueño pero **nunca** descontarse del dinero que debe entregar el cantinero (`totalSoportado`), mientras que un gasto `'turno'` sí descuenta de ambos. → Cubierto por test en **Task 3**.

---

### Task 1: Project Scaffolding, Security Baseline & Brand Assets

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`
- Create: `.gitignore`, `.env.example`, `CLAUDE.md`, `GEMINI.md`
- Create: `src/assets/brand-logo.jpg` (copiado desde el logo provisional enviado), `src/index.css`, `src/App.tsx`, `src/main.tsx`
- Test: `tests/setup.test.ts`

**Interfaces:**
- Consumes: Ninguno (task inicial).
- Produces: Configuración TypeScript estricta, scripts `dev`, `build`, `test`, `audit:security`, y activo único `src/assets/brand-logo.jpg`.

- [ ] **Step 1: Crear `.gitignore`, `.env.example`, `CLAUDE.md` y `GEMINI.md` con reglas de seguridad obligatorias**
  - Incluir `.env`, `.env.*`, `dist/`, `dist-electron/`, `node_modules/` en `.gitignore`.
  - Documentar en `CLAUDE.md` y `GEMINI.md` las reglas de validación `Zod`, cero secretos en código, verificación de paquetes y prohibición de editar cortes cerrados.

- [ ] **Step 2: Crear `package.json` con las dependencias verificadas de la especificación y ejecutar `npm install`**
  - Run: `npm install`
  - Run: `npm audit --audit-level=high`
  - Expected: Instalación limpia sin vulnerabilidades críticas/altas.

- [ ] **Step 3: Configurar Vite, TypeScript (`strict: true`), Tailwind CSS, Vitest y copiar `src/assets/brand-logo.jpg`**
  - Copiar `C:\Users\User\.gemini\antigravity\brain\aa40d7e5-d0e3-4d34-b297-a8bcd644074f\.user_uploaded\media_1798316531893_9061b5b4.jpg` a `src/assets/brand-logo.jpg`.

- [ ] **Step 4: Escribir test humo `tests/setup.test.ts` y verificar que Vitest corre**
  - Run: `npx vitest run tests/setup.test.ts`
  - Expected: PASS (1 test passed).

- [ ] **Step 5: Commit inicial**
  - Run: `git init && git add . && git commit -m "chore: scaffold project with security baseline and brand asset"`

---

### Task 2: Domain Types, Zod Schemas & Input/Excel Sanitization

**Files:**
- Create: `src/domain/types.ts`
- Create: `src/domain/schemas.ts`
- Create: `src/domain/sanitizer.ts`
- Test: `tests/domain/schemas.test.ts`

**Interfaces:**
- Consumes: `zod`.
- Produces:
  - Tipos: `LocationId` (`'alcala' | 'muelle_turistico' | 'muelle_abajo'`), `ProductCategory`, `Product`, `CutLineItem`, `ExpenseItem`, `DamagedItem`, `CashDelivery`, `TransferItem`, `AdjustmentRecord`, `InventoryCut`, `AuditLogEntry`, `AppDatabase`.
  - Esquemas: `ProductSchema`, `CutLineItemSchema`, `ExpenseItemSchema`, `DamagedItemSchema`, `InventoryCutSchema`, `AppDatabaseSchema`.
  - Funciones: `sanitizeText(input: string): string`, `sanitizeExcelCell(value: string | number): string | number`.

- [ ] **Step 1: Escribir tests fallidos en `tests/domain/schemas.test.ts`**
  - `rejects_negative_quantities_or_prices`
  - `rejects_damaged_exceeding_available_stock`
  - `rejects_final_exceeding_available_minus_damaged`
  - `sanitizeExcelCell_prefixes_formula_triggers` (prueba `=CMD`, `+1`, `-1`, `@SUM`, `\t=1`, y deja textos normales intactos).

- [ ] **Step 2: Ejecutar Vitest para confirmar fallo**
  - Run: `npx vitest run tests/domain/schemas.test.ts`
  - Expected: FAIL (módulos no encontrados).

- [ ] **Step 3: Implementar `types.ts`, `sanitizer.ts` y `schemas.ts`**
  - Incluir validaciones cruzadas con `.superRefine()` en `CutLineItemSchema` para garantizar `danados <= inicial + entradas` y `final <= inicial + entradas - danados`.

- [ ] **Step 4: Ejecutar tests para verificar que pasan**
  - Run: `npx vitest run tests/domain/schemas.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/domain/ tests/domain/schemas.test.ts && git commit -m "feat: add strict Zod domain schemas and Excel injection sanitizer"`

---

### Task 3: Pure Accounting Engine, Cut Lifecycle & Audit Log

**Files:**
- Create: `src/domain/accounting.ts`
- Create: `src/domain/cutLifecycle.ts`
- Test: `tests/domain/accounting.test.ts`
- Test: `tests/domain/cutLifecycle.test.ts`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `src/domain/schemas.ts`.
- Produces:
  - `calculateLineMetrics(line: CutLineItem, cost: number, price: number): LineMetrics` (`disponible`, `vendidas`, `ventaTotal`, `costoTotal`, `perdidaMerma`).
  - `calculateCutSummary(cut: InventoryCut, productsById: Record<string, Product>): CutSummary` (`totalVentas`, `totalCostoVenta`, `totalPerdidaMermas`, `totalGastosTurno`, `totalGastosAdminPersonal`, `totalEfectivo`, `totalTransferencias`, `totalAResponder`, `totalSoportado`, `diferenciaCaja`, `utilidadBruta`, `utilidadNeta`).
  - `closeCutAndCarryOver(db: AppDatabase, locationId: LocationId, deviceLabel: string, nowIso: string): Promise<AppDatabase>` (calcula SHA-256 `integrityHash`, congela precios/costos en el corte cerrado, crea nuevo `draft` con `inicial = cerrado.final` y misma `baseCaja`, agrega entrada en `auditLog`).
  - `applyCatalogChangeToDrafts(db: AppDatabase, product: Product, isNew: boolean): AppDatabase`.
  - `addAdjustmentToDraft(db: AppDatabase, locationId: LocationId, closedCutId: string, description: string, amountDelta: number, deviceLabel: string): AppDatabase`.

- [ ] **Step 1: Escribir tests fallidos en `tests/domain/accounting.test.ts` y `tests/domain/cutLifecycle.test.ts`**
  - `calculates_sold_units_excluding_damaged_from_bartender_charge`
  - `distinguishes_shift_expenses_from_admin_personal_expenses_in_settlement`
  - `closeCutAndCarryOver_carries_final_stock_and_baseCaja_and_hashes_closed_cut`
  - `applyCatalogChangeToDrafts_updates_open_draft_prices_immediately_and_adds_new_product_with_zero_initial`
  - `addAdjustmentToDraft_leaves_closed_cut_immutable_and_logs_audit`

- [ ] **Step 2: Ejecutar Vitest para confirmar fallo**
  - Run: `npx vitest run tests/domain/`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `accounting.ts` y `cutLifecycle.ts`**
  - Usar Web Crypto API (`crypto.subtle.digest('SHA-256', ...)`) compatible con navegador, Node y Electron para el `integrityHash`.

- [ ] **Step 4: Ejecutar tests y confirmar que pasan**
  - Run: `npx vitest run tests/domain/`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/domain/ tests/domain/ && git commit -m "feat: implement pure accounting engine, cut carry-over and audit log"`

---

### Task 4: Secure Excel (`.xlsx`) Report Generator

**Files:**
- Create: `src/services/excelReport.ts`
- Test: `tests/services/excelReport.test.ts`

**Interfaces:**
- Consumes: `exceljs`, `src/domain/types.ts`, `src/domain/accounting.ts`, `src/domain/sanitizer.ts`.
- Produces:
  - `buildCutWorkbookBuffer(cut: InventoryCut, summary: CutSummary, productsById: Record<string, Product>): Promise<Uint8Array>`
  - `buildCutFilename(locationId: LocationId, closedAtIso: string): string` (`Cierre_Alcala_YYYY-MM-DD_HHmm.xlsx`).

- [ ] **Step 1: Escribir test fallido en `tests/services/excelReport.test.ts`**
  - `generates_valid_xlsx_with_4_sheets_and_sanitizes_formula_injection`: Genera buffer, lo vuelve a leer con `ExcelJS.Workbook.xlsx.load()`, verifica hojas (`Resumen`, `Inventario`, `Dañados y Gastos`, `Auditoría y Ajustes`), totales monetarios exactos y que un nombre de producto `=1+1` quede guardado como `'=1+1`.

- [ ] **Step 2: Ejecutar test para verificar fallo**
  - Run: `npx vitest run tests/services/excelReport.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `src/services/excelReport.ts`**
  - Dar formato limpio con encabezados en negrita, columnas con ancho adecuado, formato moneda COP/USD estándar y sanitización en cada celda de texto.

- [ ] **Step 4: Ejecutar test para verificar éxito**
  - Run: `npx vitest run tests/services/excelReport.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/services/excelReport.ts tests/services/excelReport.test.ts && git commit -m "feat: add sanitized ExcelJS report generator"`

---

### Task 5: Offline-First Local Cache (`IndexedDB`) & Optimistic Sync State

**Files:**
- Create: `src/services/localStore.ts`
- Test: `tests/services/localStore.test.ts`

**Interfaces:**
- Consumes: `idb`, `src/domain/types.ts`, `src/domain/schemas.ts`.
- Produces:
  - `LocalStore` con `loadDatabase(): Promise<StoredState | null>`, `saveLocalDatabase(db: AppDatabase, pendingSync: boolean): Promise<void>`, `markSynced(revision: number): Promise<void>`, `createInitialDatabase(): AppDatabase` (con las 3 sedes preconfiguradas).

- [ ] **Step 1: Escribir tests fallidos en `tests/services/localStore.test.ts`**
  - `persists_validated_database_and_tracks_pending_offline_flag`
  - `rejects_corrupted_data_via_zod_validation`
  - `detects_revision_conflict_helper` (`hasRevisionConflict(localRev, remoteRev)`).

- [ ] **Step 2: Ejecutar test para confirmar fallo**
  - Run: `npx vitest run tests/services/localStore.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `src/services/localStore.ts`**
  - Permitir inyección de backend `IDBFactory` o fallback en memoria para pruebas unitarias deterministas sin depender de navegador real.

- [ ] **Step 4: Ejecutar test para confirmar éxito**
  - Run: `npx vitest run tests/services/localStore.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/services/localStore.ts tests/services/localStore.test.ts && git commit -m "feat: add IndexedDB offline cache and revision conflict detection"`

---

### Task 6: Vercel BFF API (OAuth 2.0, Sessions, Rate Limiting & Drive Proxy)

**Files:**
- Create: `vercel.json`
- Create: `api/_lib/security.ts`
- Create: `api/_lib/googleOAuth.ts`
- Create: `api/health.ts`
- Create: `api/auth/login.ts`
- Create: `api/auth/callback.ts`
- Create: `api/auth/desktop-exchange.ts`
- Create: `api/auth/refresh.ts`
- Create: `api/auth/logout.ts`
- Create: `api/auth/me.ts`
- Create: `api/drive/sync.ts`
- Test: `tests/api/security.test.ts`

**Interfaces:**
- Consumes: `jose`, `zod`.
- Produces:
  - Middleware/helpers en `api/_lib/security.ts`: `verifySession(req)`, `checkRateLimit(key, limit, windowMs)`, `isAllowedOwnerEmail(email)`, `applySecurityHeaders(res, origin)`, `safeErrorResponse(res, status, publicMessage)`.
  - Endpoints protegidos (deny-by-default) con límite de payload (2 MB) y CORS restringido a `APP_ORIGIN`.

- [ ] **Step 1: Escribir tests fallidos en `tests/api/security.test.ts`**
  - `denies_email_outside_ALLOWED_OWNER_EMAILS_with_403`
  - `blocks_after_5_failed_attempts_with_429`
  - `rejects_unauthenticated_drive_sync_with_401`
  - `signs_and_verifies_httponly_session_jwt_with_jose`
  - `strips_stack_traces_in_safeErrorResponse`

- [ ] **Step 2: Ejecutar test para verificar fallo**
  - Run: `npx vitest run tests/api/security.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `api/_lib/security.ts`, `api/_lib/googleOAuth.ts`, `vercel.json` y los endpoints `/api/*`**
  - Configurar `vercel.json` con `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
  - Implementar rate limiting por IP y usuario (con soporte opcional para Upstash Redis REST si `UPSTASH_REDIS_REST_URL` está presente, y cookies firmadas + memoria como respaldo \$0/mes).

- [ ] **Step 4: Ejecutar test para verificar éxito**
  - Run: `npx vitest run tests/api/security.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add vercel.json api/ tests/api/ && git commit -m "feat: add Vercel BFF auth, whitelist, rate limiting and security headers"`

---

### Task 7: Google Drive Storage Adapter (`drive.file`)

**Files:**
- Create: `src/services/driveClient.ts`
- Create: `src/services/driveSync.ts`
- Test: `tests/services/driveSync.test.ts`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `src/domain/schemas.ts`, `src/services/excelReport.ts`, `/api/drive/sync` (en Web) o `window.electronAPI.drive` (en Electron).
- Produces:
  - `DriveSyncService`: `pullDatabase()`, `pushDatabaseWithBackup(db, previousRevision)`, `uploadCutExcel(locationId, filename, buffer)`, `listLocationReports(locationId)`, `downloadReport(fileId)`, `listBackups()`, `restoreBackup(fileId)`.

- [ ] **Step 1: Escribir tests fallidos en `tests/services/driveSync.test.ts`**
  - `creates_folder_tree_and_backup_before_overwriting_db_json`
  - `aborts_push_and_returns_conflict_when_remote_revision_advanced`
  - `prunes_backups_keeping_latest_30`
  - `uploads_xlsx_to_matching_location_folder`

- [ ] **Step 2: Ejecutar test para confirmar fallo**
  - Run: `npx vitest run tests/services/driveSync.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `driveClient.ts` y `driveSync.ts`**
  - Usar abstracción `DriveTransport` para operar idénticamente sobre fetch al BFF en Web o sobre IPC en Electron.

- [ ] **Step 4: Ejecutar test para confirmar éxito**
  - Run: `npx vitest run tests/services/driveSync.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/services/driveClient.ts src/services/driveSync.ts tests/services/driveSync.test.ts && git commit -m "feat: implement Google Drive folder sync, versioned backups and Excel upload"`

---

### Task 8: Differentiated UI Shell, Location Themes & Catalog Management

**Files:**
- Create: `src/theme/locations.ts`
- Create: `src/components/BrandLogo.tsx`
- Create: `src/components/LoginScreen.tsx`
- Create: `src/components/AppShell.tsx`
- Create: `src/components/CatalogModal.tsx`
- Test: `tests/ui/AppShell.test.tsx`

**Interfaces:**
- Consumes: `src/assets/brand-logo.jpg`, `src/domain/types.ts`, `lucide-react`.
- Produces:
  - `LOCATION_THEMES` (Alcalá = Ámbar `#D97706`, Muelle Turístico = Azul Oceánico `#0284C7`, Muelle Abajo = Verde Esmeralda `#059669`).
  - `<BrandLogo />`, `<LoginScreen />`, `<AppShell />` (selector de sede, 4 pestañas de módulo, insignia de estado Drive/Offline, botón Cerrar Sesión), `<CatalogModal />` (CRUD de productos solo por nombre + costo + precio por sede).

- [ ] **Step 1: Escribir tests fallidos en `tests/ui/AppShell.test.tsx`**
  - `switches_theme_classes_when_changing_between_3_locations`
  - `displays_sync_status_badge_and_brand_logo`
  - `catalog_modal_creates_product_by_name_without_image_fields`

- [ ] **Step 2: Ejecutar test para confirmar fallo**
  - Run: `npx vitest run tests/ui/AppShell.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `locations.ts`, `BrandLogo.tsx`, `LoginScreen.tsx`, `AppShell.tsx` y `CatalogModal.tsx`**

- [ ] **Step 4: Ejecutar test para confirmar éxito**
  - Run: `npx vitest run tests/ui/AppShell.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/theme/ src/components/ tests/ui/AppShell.test.tsx && git commit -m "feat: add location-themed AppShell, BrandLogo and name-only catalog modal"`

---

### Task 9: 4 Distinct Module Views & Responsive Mobile Layout

**Files:**
- Create: `src/views/InventoryView.tsx`
- Create: `src/views/DamagedExpensesView.tsx`
- Create: `src/views/SettlementView.tsx`
- Create: `src/views/HistoryAuditView.tsx`
- Modify: `src/App.tsx`
- Test: `tests/ui/views.test.tsx`

**Interfaces:**
- Consumes: `src/domain/accounting.ts`, `src/domain/cutLifecycle.ts`, `src/services/excelReport.ts`, `src/services/driveSync.ts`, `src/services/localStore.ts`.
- Produces:
  - 4 vistas con distribución visual diferenciada y responsiva (PC + Samsung S25):
    1. `InventoryView`: Tabla rápida con navegación por teclado, filtro por categoría/nombre y tarjetas móviles.
    2. `DamagedExpensesView`: Panel dual (Coral para Mermas con motivo vs Pizarra/Azul para Gastos Turno/Admin/Personal).
    3. `SettlementView`: Balance 2 columnas (Cuadre Cantinero + Utilidad Dueño) + botón Cerrar Corte + modal de Ajuste a corte cerrado.
    4. `HistoryAuditView`: Línea de tiempo con descarga de `.xlsx` desde Drive, restaurar backup y Bitácora de Auditoría.

- [ ] **Step 1: Escribir tests fallidos en `tests/ui/views.test.tsx`**
  - `inventory_view_updates_sold_units_and_prevents_final_above_available`
  - `damaged_expenses_view_adds_damaged_item_and_shift_expense`
  - `settlement_view_shows_exact_bartender_balance_and_closes_cut_with_carry_over`
  - `history_view_renders_closed_cuts_and_audit_log_entries`

- [ ] **Step 2: Ejecutar test para confirmar fallo**
  - Run: `npx vitest run tests/ui/views.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implementar las 4 vistas y conectar estado completo en `src/App.tsx`**

- [ ] **Step 4: Ejecutar test para confirmar éxito**
  - Run: `npx vitest run tests/ui/views.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/views/ src/App.tsx tests/ui/views.test.tsx && git commit -m "feat: implement 4 differentiated module views and full app state wiring"`

---

### Task 10: Electron Desktop `.exe`, PWA Config & Final Security Audit

**Files:**
- Create: `electron/main.ts`
- Create: `electron/preload.ts`
- Create: `electron/tsconfig.json`
- Create: `electron-builder.yml`
- Modify: `vite.config.ts` (agregar `vite-plugin-pwa` manifest con logo Alkalá Xpress)
- Modify: `package.json` (scripts `electron:dev`, `electron:build`)
- Test: `tests/electron/ipc.test.ts`

**Interfaces:**
- Consumes: `electron`, `electron-builder`, `vite-plugin-pwa`, `zod`.
- Produces:
  - `electron/main.ts` con `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `DevTools` deshabilitado en producción, flujo OAuth loopback PKCE delegando al BFF y almacenamiento cifrado con `safeStorage`.
  - `electron/preload.ts` exponiendo `window.electronAPI` validado con `Zod`.

- [ ] **Step 1: Escribir test fallido en `tests/electron/ipc.test.ts`**
  - Verifica que el validador IPC rechaza payloads inválidos con `Zod` y que la configuración de `BrowserWindow` exige `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.

- [ ] **Step 2: Ejecutar test para confirmar fallo**
  - Run: `npx vitest run tests/electron/ipc.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implementar `electron/main.ts`, `electron/preload.ts`, `electron-builder.yml` y configurar PWA en `vite.config.ts`**

- [ ] **Step 4: Ejecutar toda la suite de pruebas, build de producción y auditoría de seguridad**
  - Run: `npx vitest run`
  - Run: `npm run build`
  - Run: `npm audit --audit-level=high`
  - Expected: 100% de pruebas en verde, build sin errores TypeScript/Vite y 0 vulnerabilidades críticas/altas.

- [ ] **Step 5: Commit final**
  - `git add electron/ electron-builder.yml vite.config.ts package.json tests/electron/ && git commit -m "feat: add hardened Electron desktop wrapper and PWA manifest"`
