# Diseño del Sistema: Alkalá Xpress — Inventario, Mermas y Cuadre de Caja

**Fecha:** 2026-12-25  
**Estado:** Pendiente de aprobación  
**Alcance:** Proyecto completo (Web/PWA + Escritorio Windows `.exe` + Integración 100% Google Drive)

---

## 1. Propósito y Contexto

**Alkalá Xpress** opera tres puntos de venta independientes: **Alcalá**, **Muelle Turístico** y **Muelle Abajo**. Actualmente el dueño lleva los inventarios y cuadres de caja a mano en un cuaderno (diario, semanal, cada 3 semanas o mensual), lo que consume mucho tiempo y genera errores de suma o transcripción.

El sistema busca reemplazar el cuaderno por una herramienta rápida, sin fricción y sin errores de cálculo, operada **exclusivamente por el dueño** (a menudo sentado junto al cantinero al momento del corte) desde su portátil Windows o consultada/operada desde su celular Android (Samsung S25), guardando toda la información y los reportes Excel en su propio Google Drive.

### Objetivos (Goals)
- **Una sola base de código** desplegada como **Aplicación Web / PWA** (navegador PC y celular Android) y empaquetada como **programa de escritorio instalado en Windows (`.exe`)**.
- **Almacenamiento 100% en Google Drive** (sin bases de datos externas de terceros que se pausen por inactividad), con caché local en `IndexedDB` para operar sin internet y sincronizar al reconectar.
- **Gestión independiente por local** (*Alcalá*, *Muelle Turístico*, *Muelle Abajo*) con identidad visual diferenciada por local y por módulo.
- **Catálogo solo por nombre** (sin imágenes de productos), con costo de compra y precio de venta configurable por local.
- **Arrastre automático de periodo:** Al cerrar un corte, el *Inventario Final* pasa automáticamente a ser el *Inventario Inicial* del siguiente corte.
- **Exportación automática a Excel (`.xlsx`)** a la carpeta del local correspondiente en Google Drive al cerrar cada corte.
- **Seguridad desde el diseño:** Modelado STRIDE, mínimo privilegio (`drive.file`), validación estricta, protección contra *Excel Formula Injection*, rate limiting por IP y usuario, auditoría de cambios y respaldo automático antes de sobrescribir.
- **Logo provisional:** Usar el logo enviado de *Alkalá Xpress (ESTD. 2025)* de forma centralizada para poder reemplazarlo fácilmente en el futuro.

### No-Objetivos (Non-Goals)
- **No es un POS (Punto de Venta) para cantineros:** Los empleados no registran ventas individuales en el sistema; el dueño ingresa únicamente los totales al cierre.
- **No maneja fotografías de productos:** El catálogo es exclusivamente textual (nombre + categoría).
- **No incluye facturación electrónica ni nómina compleja.**
- **No es un sistema multi-tenant SaaS público:** Es una aplicación privada para un único dueño autorizado (lista blanca de correos).

### Anti-Objetivos (Anti-Goals)
- No exponer secretos (`CLIENT_SECRET`, llaves de firma) en el frontend, en el instalador `.exe` ni en Git.
- No permitir que un cierre ya cerrado se modifique silenciosamente sin dejar rastro en la bitácora de auditoría.
- No permitir que texto ingresado por el usuario se ejecute como fórmula al abrir el `.xlsx` en Excel.
- No instalar paquetes `npm` no verificados (*anti-slopsquatting*).

---

## 2. Enfoques Evaluados (Approaches)

| Enfoque | Descripción | Ventajas | Compromisos | Decisión |
| :--- | :--- | :--- | :--- | :--- |
| **Opción A: React + Vite + TS + Tailwind + Electron (`.exe`) + Vercel Web/BFF + 100% Google Drive** | Frontend único + micro-API serverless para OAuth/sesiones en Web + proceso principal seguro en Electron. Datos en JSON ligero en Drive + reportes `.xlsx` + caché local `IndexedDB`. | \$0/mes; nunca se pausa por inactividad; toda la data y Excel viven en el Drive del cliente; acceso total a archivos locales en Windows si se desea copia local. | Requiere configurar OAuth 2.0 en Google Cloud Console y mantener un micro-BFF para no exponer `CLIENT_SECRET` en el navegador. | **Elegida** |
| **Opción B: 100% Google Sheets como Base de Datos** | Usar Google Sheets API directamente como tablas operativas. | El cliente puede ver la BD cruda en hojas de cálculo. | Más lenta (~1–2s por operación) y alto riesgo de que el usuario rompa columnas o fórmulas editando la hoja manualmente. | Descartada |
| **Opción C: Firebase Firestore + Google Drive** | BD operativa en Firestore y reportes en Drive. | Sincronización en tiempo real nativa. | Divide la información en dos lugares en lugar de centralizar todo en Drive. | Descartada |
| **Opción Supabase (PostgreSQL)** | BD relacional externa en la nube. | Potente para SQL complejo. | El plan gratuito se pausa a los 7 días de inactividad (inaceptable para cortes cada 3 semanas o mensuales). | Descartada |

---

## 3. Reglas de Negocio y Fórmulas Contables

### 3.1. Catálogo y Precios por Local
Cada producto contiene:
- `id`: UUID
- `nombre`: string (ej. *"Águila Light 330ml"*, *"Soda Bretaña"*) — **sin imágenes**
- `categoria`: `'cervezas' | 'tragos' | 'sodas' | 'otros'`
- `costoCompra`: número entero/decimal >= 0 (costo unitario para el dueño)
- `preciosPorLocal`: mapa `{ alcala: number, muelle_turistico: number, muelle_abajo: number }` (precio de venta configurable por sede)
- `activo`: boolean

### 3.2. Cálculo de Inventario por Producto (en un Corte)
Para cada producto en un local dado:
- `inicial`: Unidades heredadas del corte anterior (`>= 0`).
- `entradas`: Unidades ingresadas durante el periodo (`>= 0`).
- `danados`: Unidades marcadas en la pestaña de *Productos Dañados* (`>= 0`).
- `final`: Conteo físico restante al cierre (`>= 0`).

**Reglas de validación estricta:**
- `disponible = inicial + entradas`
- `danados <= disponible`
- `final <= disponible - danados`
- `vendidas = (inicial + entradas - danados) - final` (siempre `>= 0`).

- **Impacto de cambios en el catálogo sobre un borrador abierto (`draft`):**
  - Los cambios de `costoCompra` y `preciosPorLocal` aplican **de inmediato** al corte abierto en borrador (`draft`) y se congelan como *snapshot* definitivo únicamente al cerrar el corte (`closed`).
  - Si se crea un producto nuevo, aparece de inmediato en el `draft` abierto con `inicial = 0`.
  - Si se desactiva un producto (`activo = false`), deja de aparecer en futuros cortes nuevos, pero se mantiene visible en el `draft` actual si tiene `inicial > 0` o movimientos registrados.

**Impacto económico por producto:**
- `ventaProducto = vendidas * precioVentaLocal`
- `costoVentaProducto = vendidas * costoCompra`
- `perdidaMermaProducto = danados * costoCompra` (las unidades dañadas **se descuentan del stock para no cobrárselas al cantinero como vendidas**, y su costo lo asume el negocio como pérdida operacional).

### 3.3. Movimientos de Caja, Gastos y Mermas
En cada corte de un local se registran:
1. **Base de caja (`baseCaja`):** Monto base entregado al local para operar.
2. **Entregas parciales en efectivo (`entregasEfectivo[]`):** Lista de abonos en efectivo recibidos antes/durante el cierre (con fecha/nota opcional) + efectivo final entregado.
3. **Transferencias (`transferencias[]`):** Valores verificados en pantallazos por el dueño (con referencia/nota opcional).
4. **Gastos (`gastos[]`):** Cada gasto lleva `concepto`, `monto >= 0` y `tipo`:
   - `'turno'`: Gastos operativos pagados desde la caja del turno (descuentan de lo que debe entregar el cantinero y de la utilidad).
   - `'administrativo'` o `'personal'`: Gastos administrativos o de personal pagados por el dueño (no afectan el cuadre de caja del cantinero, pero sí se restan en la utilidad neta del dueño).
5. **Productos dañados (`mermas[]`):** Producto, cantidad, motivo (`'explotada_frio' | 'pico_partido' | 'sin_gas' | 'vencido' | 'otro'`) y nota opcional.

### 3.4. Cuadre de Caja y Estado de Resultados
- **Total Ventas (`totalVentas`):** Suma de `ventaProducto` de todos los productos.
- **Cuadre con el Cantinero:**
  - `totalAResponder = totalVentas + baseCaja`
  - `totalSoportado = totalEfectivoEntregado + totalTransferencias + totalGastosTurno`
  - `diferenciaCaja = totalSoportado - totalAResponder`
    - `diferenciaCaja === 0` → **Cuadrado exacto**
    - `diferenciaCaja < 0` → **Faltante** (dinero que debe el cantinero)
    - `diferenciaCaja > 0` → **Sobrante / Colchón** (propinas/cobros de más)
- **Estado de Resultados (Utilidad del Dueño):**
  - `utilidadBruta = totalVentas - totalCostoVenta`
  - `utilidadNeta = utilidadBruta - totalGastosTurno - totalGastosAdminYPersonal - totalPerdidaMermas`

### 3.5. Ciclo de Vida del Corte y Arrastre Automático
- Un local tiene como máximo **un corte en estado `draft` (borrador)** a la vez.
- Al pulsar **"Cerrar Corte y Guardar en Drive"**:
  1. Se validan todas las cifras con `Zod`.
  2. El corte pasa a estado `closed` (inmutable) con `closedAt`, `deviceLabel` y `integrityHash` (SHA-256 del contenido del corte).
  3. Se crea automáticamente el nuevo corte `draft` para ese local donde `nuevo.inicial[producto] = cerrado.final[producto]` y se hereda la misma `baseCaja` del corte anterior (editable si ese periodo cambia).
  4. Se guarda backup previo de la base de datos en Drive, se actualiza `db.json` en Drive y se sube el reporte `.xlsx` a la carpeta del local.
- **Corrección de un corte cerrado (Opción A):** Un corte `closed` y su archivo `.xlsx` original en Drive quedan **100% intocables** (sin recálculo en cascada). Si el dueño detecta un error pasado, registra un **ajuste compensatorio/nota vinculado en el corte `draft` actual** (ej. gasto omitido o diferencia de conteo), dejando traza explícita en la bitácora de auditoría (`auditLog`).

---

## 4. Diseño Visual Diferenciado (UX/UI)

### 4.1. Marca Provisional
- El logo de **Alkalá Xpress (ESTD. 2025)** se ubicará como recurso único centralizado (`src/assets/brand-logo.png`) consumido por un componente `<BrandLogo />` en el encabezado, login y portada de reportes, permitiendo sustituirlo en el futuro cambiando un solo archivo.

### 4.2. Diferenciación por Local (Identidad de Sede)
Al cambiar de sede en el selector superior, toda la barra de navegación, acentos, bordes activos e insignia de estado cambian de tema visual para evitar digitar datos en el local equivocado:
- **Alcalá:** Tema **Ámbar / Dorado oscuro** (`#D97706` / `#F59E0B`)
- **Muelle Turístico:** Tema **Azul Oceánico / Turquesa** (`#0284C7` / `#0EA5E9`)
- **Muelle Abajo:** Tema **Verde Esmeralda / Pizarra** (`#059669` / `#10B981`)

### 4.3. Diferenciación por Módulo (Distribución Distinta por Pantalla)
Cada una de las 4 secciones principales tiene una estructura visual distinta y responsiva (tabla en escritorio, tarjetas táctiles limpias en el Samsung S25):
1. **Inventario (Tabla de entrada rápida):** Vista tipo hoja de cálculo de alta densidad con navegación por teclado (`Enter`/`Tab`), buscador instantáneo por nombre, filtros por categoría y cálculo en vivo de *Vendidas* y *\$ Total*.
2. **Dañados y Gastos (Panel dual por tarjetas):** Pantalla dividida en dos columnas/bloques con contraste visual claro:
   - Izquierda (tono **Coral/Rojo suave**): Registro de *Productos Dañados* con selector de motivo rápido.
   - Derecha (tono **Pizarra/Azul**): Registro de *Gastos* diferenciando visualmente *Gasto de Turno* vs *Administrativo/Personal*.
3. **Cuadre y Utilidad (Balance Financiero en 2 columnas):** Diseño estilo recibo/resumen ejecutivo:
   - Columna 1: **Cuadre del Cantinero** (Base + Ventas vs Efectivo + Transferencias + Gastos de turno, con indicador grande verde/rojo/azul de Cuadrado / Faltante / Sobrante).
   - Columna 2: **Utilidad del Negocio** (Ingresos, Costo de venta, Utilidad bruta, Mermas, Gastos totales y Utilidad neta).
4. **Historial, Reportes y Auditoría (Línea de tiempo):** Lista cronológica de cierres con acceso directo a descargar el `.xlsx` desde Drive, restaurar respaldos y consultar la **Bitácora de Auditoría** (*quién cambió qué, cuándo y desde qué dispositivo*).

---

## 5. Arquitectura Técnica y Sincronización con Google Drive

### 5.1. Estructura de Carpetas en Google Drive (`scope: drive.file`)
La aplicación solo solicita el alcance `https://www.googleapis.com/auth/drive.file`, por lo que únicamente puede ver y modificar los archivos que ella misma crea:
```text
📁 Alkalá Xpress - Inventario/
├── 📁 _sistema/
│   ├── db.json                        (Estado actual: locales, catálogo, borradores, historial, auditLog)
│   └── 📁 backups/
│       └── db-YYYYMMDD-HHmmss.json    (Respaldo automático antes de sobrescribir; retención últimos 30)
├── 📁 Alcalá/
│   └── Cierre_Alcala_YYYY-MM-DD_HHmm.xlsx
├── 📁 Muelle Turístico/
│   └── Cierre_MuelleTuristico_YYYY-MM-DD_HHmm.xlsx
└── 📁 Muelle Abajo/
    └── Cierre_MuelleAbajo_YYYY-MM-DD_HHmm.xlsx
```

### 5.2. Modo Offline y Resolución de Conflictos
- **Caché local (`IndexedDB`):** Cada edición en borrador se guarda al instante en `IndexedDB` para que la app abra inmediatamente y nunca pierda datos si se va el internet en el muelle.
- **Indicador de estado:** Insignia permanente en el encabezado (`Sincronizado con Drive ✓` | `Guardando...` | `Pendiente por sincronizar (Offline)`).
- **Control de concurrencia optimista (`revision` / `etag`):** `db.json` incluye un número de versión `revision` incremental. Antes de subir cambios a Drive, se verifica la revisión remota para evitar que un dispositivo offline sobrescriba silenciosamente cambios más recientes hechos desde otro dispositivo; si hay conflicto, se muestra comparación clara al dueño para decidir qué versión conservar.

### 5.3. Web (Vercel) vs Escritorio (Electron `.exe`)
- **Web / PWA (`vite-plugin-pwa`):**
  - El frontend React se sirve desde Vercel con HTTPS obligatorio.
  - La autenticación OAuth 2.0 y las llamadas sensibles pasan por **Vercel Serverless Functions (`/api/auth/*`, `/api/drive/*`)** usando patrón BFF (*Backend-for-Frontend*): el `CLIENT_SECRET` y los tokens de Google viven en variables de entorno y en cookies `HttpOnly`, `Secure`, `SameSite=Strict` cifradas/firmadas, **nunca** en `localStorage` ni en el bundle del navegador.
- **Escritorio Windows (`.exe` con Electron):**
  - El proceso `main` de Electron inicia el flujo OAuth loopback local (`PKCE`) y delega el intercambio de código y renovación de tokens al **Vercel BFF** (`/api/auth/desktop-exchange`, `/api/auth/refresh`), de modo que el `CLIENT_SECRET` **nunca** se empaqueta dentro del `.exe`. Los tokens resultantes se almacenan cifrados en Windows con `electron.safeStorage` (DPAPI).
  - La ventana `BrowserWindow` se configura con `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, y un `preload.ts` mínimo que expone únicamente canales IPC validados con `Zod`.

---

## 6. Seguridad desde el Diseño

### 6.1. Tríada CIA
- **Confidencialidad:** Lista blanca estricta (`ALLOWED_OWNER_EMAILS`) en backend/main; sesiones con cookies `HttpOnly` (Web) o `safeStorage` (Electron); alcance mínimo `drive.file`.
- **Integridad:** Validación de esquemas con `Zod` en cliente y servidor/IPC; hash SHA-256 por cierre; inmutabilidad de cortes cerrados; sanitización anti-*Excel Formula Injection* (prefijar `'` a cadenas que inicien con `=`, `+`, `-`, `@`, `\t`, `\r` antes de escribir celdas `.xlsx`); backups versionados antes de cada escritura en Drive.
- **Disponibilidad:** Caché offline en `IndexedDB` + *rate limiting* por IP y usuario (`HTTP 429`) en las rutas API (usando cookies firmadas de bloqueo tras 5 intentos fallidos + límites de Edge/Vercel y soporte opcional de Upstash Redis gratuito vía variable de entorno sin requerir base de datos externa obligatoria).

### 6.2. Modelado de Amenazas STRIDE
| Amenaza | Componente | Probabilidad / Impacto | Mitigación |
| :--- | :--- | :--- | :--- |
| **S - Suplantación** | Login / Sesión | Media / Alta | OAuth 2.0 con Google + verificación estricta de email en `ALLOWED_OWNER_EMAILS` + cookies `HttpOnly; Secure; SameSite=Strict` + bloqueo tras 5 intentos fallidos (`429`) + botón de cierre/revocación de sesión. |
| **T - Manipulación** | API / IPC / Excel | Media / Alta | Validación `Zod` en todas las rutas API y canales IPC; sanitización de celdas `.xlsx` contra fórmulas maliciosas; `integrityHash` SHA-256 en cierres y bitácora de auditoría. |
| **R - Repudio** | Cambios en precios/cierres | Baja / Media | `auditLog` inmutable que registra fecha/hora UTC, acción, entidad, valor anterior/nuevo y dispositivo. |
| **I - Divulgación** | Secretos / Errores / Drive | Media / Alta | Cero secretos en frontend/Git (`.env` en `.gitignore`); mensajes de error genéricos al usuario (sin *stack traces*); scope `drive.file` aislado; cabeceras `CSP`, `HSTS`, `X-Frame-Options: DENY`. |
| **D - Denegación de servicio** | Endpoints Vercel `/api/*` | Media / Baja | Rate limiting doble por IP y por usuario; límites de tamaño de payload (JSON máx. 2 MB). |
| **E - Elevación de privilegios** | Rutas API / Electron IPC | Baja / Alta | *Deny-by-default* en cada endpoint `/api/*` (middleware de sesión obligatorio en todas las rutas excepto `/api/auth/login`, `/api/auth/callback` y `/api/health`); `sandbox: true` y `contextIsolation: true` en Electron. |

### 6.3. Clasificación de Datos
- **Públicos:** Nombre comercial (*Alkalá Xpress*), logo provisional, nombres de sedes.
- **Internos:** Catálogo de nombres de productos, categorías, estado de sincronización.
- **Sensibles (Protegidos):** Precios, costos, ventas, efectivo, transferencias, gastos, utilidades, bitácora de auditoría, correo del dueño. (Solo accesibles tras sesión autenticada y almacenados únicamente en el Drive del dueño + caché cifrada/aislada de su dispositivo).
- **Prohibidos de guardar:** Contraseñas en texto plano, `CLIENT_SECRET` en código/frontend, tokens OAuth en `localStorage` o en logs.

### 6.4. Dependencias Verificadas (Anti-Slopsquatting)
Únicamente se instalarán paquetes oficiales verificados en el registro público de `npm`:
- **UI & Core:** `react`, `react-dom`, `typescript`, `vite`, `tailwindcss`, `lucide-react` (iconos)
- **Validación y Seguridad:** `zod` (validación de esquemas), `jose` (firma/cifrado de cookies de sesión JWE/JWS)
- **Offline & Excel:** `idb` (wrapper liviano oficial para `IndexedDB`), `exceljs` (generación segura de `.xlsx` con formato)
- **PWA & Desktop:** `vite-plugin-pwa`, `electron`, `electron-builder`
- **Testing:** `vitest`, `@testing-library/react`, `@testing-library/jest-dom`

Antes de finalizar, se ejecutará `npm audit` y auditoría de rutas/IPC para garantizar 0 vulnerabilidades críticas o altas.

---

## 7. Lo que queda a criterio del constructor (Implementación)
- Paleta exacta de grises/fondos neutros y tipografía (ej. `Inter` / `Plus Jakarta Sans` + fuente tabular `tabular-nums` para cifras monetarias).
- Estructura interna de carpetas (`src/domain/`, `src/services/`, `src/components/`, `electron/`, `api/`).
- Detalles de micro-interacciones, atajos de teclado en la tabla de inventario y paginación del historial.
- Creación de `CLAUDE.md` / `GEMINI.md` con reglas permanentes de seguridad y `.gitignore` desde el primer commit.
