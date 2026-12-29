import { InventoryCutSchema } from './schemas';
import type {
  AppDatabase,
  AuditLogEntry,
  CutLineItem,
  InventoryCut,
  LocationId,
  Product,
  ProductPriceSnapshot,
} from './types';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function computeSha256Hex(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createAuditEntry(
  params: Omit<AuditLogEntry, 'id' | 'timestamp'> & { timestamp?: string }
): AuditLogEntry {
  return {
    id: makeId('audit'),
    timestamp: params.timestamp ?? new Date().toISOString(),
    locationId: params.locationId,
    action: params.action,
    entityId: params.entityId,
    summary: params.summary,
    deviceLabel: params.deviceLabel,
  };
}

export function isProductActiveInLocation(
  product: Product,
  locationId: LocationId
): boolean {
  if (!product.activo) return false;
  if (!product.sedesActivas) return true;
  return product.sedesActivas[locationId] !== false;
}

/**
 * Creates a fresh draft cut for a location using active catalog products.
 */
export function createEmptyDraft(
  locationId: LocationId,
  products: Product[],
  baseCaja = 0,
  openedAt = new Date().toISOString()
): InventoryCut {
  return {
    id: makeId('cut'),
    locationId,
    status: 'draft',
    openedAt,
    baseCaja,
    lines: products
      .filter((p) => isProductActiveInLocation(p, locationId))
      .map((p) => ({
        productId: p.id,
        inicial: 0,
        entradas: 0,
        danados: 0,
        final: 0,
        contado: false,
      })),
    entregasEfectivo: [],
    transferencias: [],
    gastos: [],
    mermas: [],
    ajustes: [],
  };
}

/**
 * Closes the active draft cut for `locationId`:
 * 1. Validates all figures with Zod.
 * 2. Snapshots unit costs and prices, seals with SHA-256 integrityHash.
 * 3. Creates the next draft carrying over `inicial = cerrado.final` and `baseCaja`.
 * 4. Appends an immutable entry to `auditLog`.
 */
export async function closeCutAndCarryOver(
  db: AppDatabase,
  locationId: LocationId,
  deviceLabel: string,
  nowIso = new Date().toISOString()
): Promise<AppDatabase> {
  const draft = db.drafts[locationId];
  if (!draft) {
    throw new Error(`No hay un corte abierto para el local ${locationId}.`);
  }

  const parsed = InventoryCutSchema.parse(draft);
  const productsById = Object.fromEntries(db.products.map((p) => [p.id, p]));

  const priceSnapshot: Record<string, ProductPriceSnapshot> = {};
  for (const line of parsed.lines) {
    const prod = productsById[line.productId];
    if (prod) {
      priceSnapshot[line.productId] = {
        costoCompra: prod.costoCompra,
        precioVenta: prod.preciosPorLocal[locationId],
      };
    }
  }

  const closedBase: InventoryCut = {
    ...parsed,
    status: 'closed',
    closedAt: nowIso,
    deviceLabel,
    priceSnapshot,
  };
  const integrityHash = await computeSha256Hex(JSON.stringify(closedBase));
  const closedCut: InventoryCut = {
    ...closedBase,
    integrityHash,
  };

  const finalByProduct = new Map<string, number>(
    closedCut.lines.map((l) => [l.productId, l.final])
  );

  const nextLines: CutLineItem[] = db.products
    .filter((p) => isProductActiveInLocation(p, locationId) || (finalByProduct.get(p.id) ?? 0) > 0)
    .map((p) => {
      const carried = finalByProduct.get(p.id) ?? 0;
      return {
        productId: p.id,
        inicial: carried,
        entradas: 0,
        danados: 0,
        final: carried,
        contado: false,
      };
    });

  const nextDraft: InventoryCut = {
    id: makeId('cut'),
    locationId,
    status: 'draft',
    openedAt: nowIso,
    baseCaja: closedCut.baseCaja,
    lines: nextLines,
    entregasEfectivo: [],
    transferencias: [],
    gastos: [],
    mermas: [],
    ajustes: [],
  };

  const audit = createAuditEntry({
    timestamp: nowIso,
    locationId,
    action: 'CUT_CLOSED',
    entityId: closedCut.id,
    summary: `Corte cerrado (${closedCut.lines.length} productos). Hash ${integrityHash.slice(0, 12)}…`,
    deviceLabel,
  });

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: nowIso,
    drafts: {
      ...db.drafts,
      [locationId]: nextDraft,
    },
    closedCuts: [closedCut, ...db.closedCuts],
    auditLog: [audit, ...db.auditLog],
  };
}

/**
 * Applies catalog additions/edits immediately to any open draft.
 * New active products are added to open drafts with inicial = 0.
 * Deactivated products remain in an open draft only if they already have stock or activity.
 */
export function applyCatalogChangeToDrafts(
  db: AppDatabase,
  product: Product,
  isNew: boolean,
  deviceLabel = 'Sistema',
  nowIso = new Date().toISOString(),
  initialStock?: { locationId: LocationId; qty: number }
): AppDatabase {
  const nextProducts = isNew
    ? [...db.products, product]
    : db.products.map((p) => (p.id === product.id ? product : p));

  const nextDrafts = { ...db.drafts };
  const locations: LocationId[] = ['alcala', 'muelle_turistico', 'muelle_abajo'];

  for (const loc of locations) {
    const draft = nextDrafts[loc];
    if (!draft) continue;

    const existsInDraft = draft.lines.some((l) => l.productId === product.id);
    const activeInLoc = isProductActiveInLocation(product, loc);
    if (!existsInDraft && activeInLoc) {
      const initQty =
        isNew && initialStock && initialStock.locationId === loc
          ? Math.max(0, Math.floor(initialStock.qty))
          : 0;
      nextDrafts[loc] = {
        ...draft,
        lines: [
          ...draft.lines,
          {
            productId: product.id,
            inicial: initQty,
            entradas: 0,
            danados: 0,
            final: 0,
            contado: false,
          },
        ],
      };
    } else if (existsInDraft && !activeInLoc) {
      nextDrafts[loc] = {
        ...draft,
        lines: draft.lines.filter(
          (l) =>
            l.productId !== product.id ||
            l.inicial > 0 ||
            l.entradas > 0 ||
            l.danados > 0
        ),
      };
    }
  }

  const audit = createAuditEntry({
    timestamp: nowIso,
    action: isNew ? 'CATALOG_CREATED' : 'CATALOG_UPDATED',
    entityId: product.id,
    summary: `${isNew ? 'Producto creado' : 'Producto actualizado'}: ${product.nombre}`,
    deviceLabel,
  });

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: nowIso,
    products: nextProducts,
    drafts: nextDrafts,
    auditLog: [audit, ...db.auditLog],
  };
}

/**
 * Registers an adjustment linked to an immutable closed cut inside the active draft
 * without mutating past closed cuts or their Excel reports.
 */
export function addAdjustmentToDraft(
  db: AppDatabase,
  locationId: LocationId,
  closedCutId: string,
  descripcion: string,
  montoDelta: number,
  deviceLabel: string,
  nowIso = new Date().toISOString()
): AppDatabase {
  const draft = db.drafts[locationId];
  if (!draft) {
    throw new Error(`No hay corte abierto en ${locationId} para registrar el ajuste.`);
  }

  const adjustment = {
    id: makeId('adj'),
    closedCutId,
    descripcion,
    montoDelta,
    createdAt: nowIso,
    deviceLabel,
  };

  const audit = createAuditEntry({
    timestamp: nowIso,
    locationId,
    action: 'ADJUSTMENT_ADDED',
    entityId: closedCutId,
    summary: `Ajuste (${montoDelta >= 0 ? '+' : ''}${montoDelta}) sobre corte ${closedCutId}: ${descripcion}`,
    deviceLabel,
  });

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: nowIso,
    drafts: {
      ...db.drafts,
      [locationId]: {
        ...draft,
        ajustes: [...draft.ajustes, adjustment],
      },
    },
    auditLog: [audit, ...db.auditLog],
  };
}

/**
 * Updates the initial stock (`inicial`) of a product in a specific location's open draft.
 */
export function updateDraftProductInitial(
  db: AppDatabase,
  locationId: LocationId,
  productId: string,
  inicial: number
): AppDatabase {
  const draft = db.drafts[locationId];
  if (!draft) return db;
  const safeQty = Math.max(0, Math.floor(Number.isFinite(inicial) ? inicial : 0));
  const exists = draft.lines.some((l) => l.productId === productId);
  const nextLines = exists
    ? draft.lines.map((l) =>
        l.productId === productId ? { ...l, inicial: safeQty } : l
      )
    : [
        ...draft.lines,
        {
          productId,
          inicial: safeQty,
          entradas: 0,
          danados: 0,
          final: 0,
          contado: false,
        },
      ];

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: new Date().toISOString(),
    drafts: {
      ...db.drafts,
      [locationId]: {
        ...draft,
        lines: nextLines,
      },
    },
  };
}
