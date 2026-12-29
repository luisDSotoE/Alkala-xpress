import { createAuditEntry } from './cutLifecycle';
import type {
  AppDatabase,
  LocationId,
  PurchaseRecord,
  StockTransfer,
} from './types';

/**
 * Registers a merchandise purchase (RF-05), adds quantity to the location's
 * active draft `entradas`, and updates the product's weighted-average cost.
 */
export function registerPurchaseWithWeightedAverage(
  db: AppDatabase,
  params: {
    locationId: LocationId;
    productId: string;
    supplierName: string;
    cantidad: number;
    costoUnitario: number;
    cuentaPago: string;
    deviceLabel: string;
  },
  nowIso = new Date().toISOString()
): AppDatabase {
  const draft = db.drafts[params.locationId];
  if (!draft) {
    throw new Error(`No hay corte abierto en ${params.locationId}.`);
  }
  const product = db.products.find((p) => p.id === params.productId);
  if (!product) {
    throw new Error('Producto no encontrado.');
  }
  if (params.cantidad <= 0 || params.costoUnitario < 0) {
    throw new Error('Cantidad o costo de compra inválido.');
  }

  const currentLine = draft.lines.find((l) => l.productId === params.productId);
  const existingQty = currentLine
    ? Math.max(
        0,
        currentLine.inicial +
          currentLine.entradas +
          (currentLine.recibido ?? 0) -
          (currentLine.enviado ?? 0) -
          currentLine.danados
      )
    : 0;

  const newAvgCost =
    existingQty + params.cantidad > 0
      ? Math.round(
          (existingQty * product.costoCompra +
            params.cantidad * params.costoUnitario) /
            (existingQty + params.cantidad)
        )
      : params.costoUnitario;

  const purchase: PurchaseRecord = {
    id: `pur-${Date.now()}`,
    locationId: params.locationId,
    productId: params.productId,
    supplierName: params.supplierName,
    cantidad: params.cantidad,
    costoUnitario: params.costoUnitario,
    cuentaPago: params.cuentaPago,
    createdAt: nowIso,
  };

  const nextProducts = db.products.map((p) =>
    p.id === params.productId ? { ...p, costoCompra: newAvgCost } : p
  );

  const nextLines = draft.lines.map((l) =>
    l.productId === params.productId
      ? { ...l, entradas: l.entradas + params.cantidad }
      : l
  );

  const audit = createAuditEntry({
    timestamp: nowIso,
    locationId: params.locationId,
    action: 'CATALOG_UPDATED',
    entityId: params.productId,
    summary: `Compra +${params.cantidad} ${product.nombre} (${params.supplierName}). Nuevo costo prom: $${newAvgCost}`,
    deviceLabel: params.deviceLabel,
  });

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: nowIso,
    products: nextProducts,
    drafts: {
      ...db.drafts,
      [params.locationId]: { ...draft, lines: nextLines },
    },
    purchases: [purchase, ...(db.purchases ?? [])],
    auditLog: [audit, ...db.auditLog],
  };
}

/**
 * Transfers stock from `fromLocation` to `toLocation` (RF-06).
 * Validates that quantity does not exceed available stock in origin.
 */
export function transferStockBetweenLocations(
  db: AppDatabase,
  params: {
    fromLocation: LocationId;
    toLocation: LocationId;
    productId: string;
    cantidad: number;
    createdBy: string;
  },
  nowIso = new Date().toISOString()
): AppDatabase {
  if (params.fromLocation === params.toLocation) {
    throw new Error('El origen y el destino deben ser distintos.');
  }
  if (params.cantidad <= 0) {
    throw new Error('La cantidad a trasladar debe ser mayor a 0.');
  }

  const fromDraft = db.drafts[params.fromLocation];
  const toDraft = db.drafts[params.toLocation];
  if (!fromDraft || !toDraft) {
    throw new Error('Ambos establecimientos deben tener un corte abierto.');
  }

  const originLine = fromDraft.lines.find(
    (l) => l.productId === params.productId
  );
  if (!originLine) {
    throw new Error('El producto no existe en el establecimiento de origen.');
  }

  const availableOrigin =
    originLine.inicial +
    originLine.entradas +
    (originLine.recibido ?? 0) -
    (originLine.enviado ?? 0) -
    originLine.danados;

  if (params.cantidad > availableOrigin) {
    throw new Error(
      `Stock insuficiente en origen (disponible: ${availableOrigin}).`
    );
  }

  const transfer: StockTransfer = {
    id: `trf-${Date.now()}`,
    fromLocation: params.fromLocation,
    toLocation: params.toLocation,
    productId: params.productId,
    cantidad: params.cantidad,
    createdAt: nowIso,
    createdBy: params.createdBy,
  };

  const nextFromLines = fromDraft.lines.map((l) =>
    l.productId === params.productId
      ? {
          ...l,
          enviado: (l.enviado ?? 0) + params.cantidad,
          final: Math.min(l.final, Math.max(0, availableOrigin - params.cantidad)),
        }
      : l
  );

  const destHasLine = toDraft.lines.some((l) => l.productId === params.productId);
  const nextToLines = destHasLine
    ? toDraft.lines.map((l) =>
        l.productId === params.productId
          ? { ...l, recibido: (l.recibido ?? 0) + params.cantidad }
          : l
      )
    : [
        ...toDraft.lines,
        {
          productId: params.productId,
          inicial: 0,
          entradas: 0,
          recibido: params.cantidad,
          enviado: 0,
          danados: 0,
          final: 0,
        },
      ];

  const prodName =
    db.products.find((p) => p.id === params.productId)?.nombre ?? params.productId;

  const audit = createAuditEntry({
    timestamp: nowIso,
    locationId: params.fromLocation,
    action: 'CATALOG_UPDATED',
    entityId: transfer.id,
    summary: `Traslado ${params.cantidad}× ${prodName} (${params.fromLocation} → ${params.toLocation})`,
    deviceLabel: params.createdBy,
  });

  return {
    ...db,
    revision: db.revision + 1,
    updatedAt: nowIso,
    drafts: {
      ...db.drafts,
      [params.fromLocation]: { ...fromDraft, lines: nextFromLines },
      [params.toLocation]: { ...toDraft, lines: nextToLines },
    },
    transfers: [transfer, ...(db.transfers ?? [])],
    auditLog: [audit, ...db.auditLog],
  };
}
