import { calculateCutSummary, calculateLineMetrics } from './accounting';
import type { AppDatabase, LocationId } from './types';

export interface PeriodStatement {
  cutsCount: number;
  totalVentas: number;
  totalCostoVenta: number;
  totalPerdidaMermas: number;
  totalGastosTurno: number;
  totalGastosAdminPersonal: number;
  utilidadBruta: number;
  utilidadNeta: number;
  salesByProduct: Array<{ name: string; units: number; amount: number }>;
  expensesByConcept: Array<{ concept: string; amount: number }>;
}

/**
 * Computes consolidated or per-location P&L (RF-10) and chart aggregations (RF-12)
 * across closed cuts within an optional [fromDate, toDate] (YYYY-MM-DD) range.
 */
export function buildPeriodStatement(
  db: AppDatabase,
  params: {
    locationFilter: LocationId | 'all';
    fromDate?: string;
    toDate?: string;
    includeActiveDrafts?: boolean;
  }
): PeriodStatement {
  const productsById = Object.fromEntries(db.products.map((p) => [p.id, p]));
  const cuts = [...db.closedCuts];

  if (params.includeActiveDrafts) {
    const locs: LocationId[] = ['alcala', 'muelle_turistico', 'muelle_abajo'];
    for (const loc of locs) {
      const draft = db.drafts[loc];
      if (draft) cuts.push(draft);
    }
  }

  const filtered = cuts.filter((cut) => {
    if (params.locationFilter !== 'all' && cut.locationId !== params.locationFilter) {
      return false;
    }
    const refDate = (cut.closedAt ?? cut.openedAt).slice(0, 10);
    if (params.fromDate && refDate < params.fromDate) return false;
    if (params.toDate && refDate > params.toDate) return false;
    return true;
  });

  let totalVentas = 0;
  let totalCostoVenta = 0;
  let totalPerdidaMermas = 0;
  let totalGastosTurno = 0;
  let totalGastosAdminPersonal = 0;
  let utilidadBruta = 0;
  let utilidadNeta = 0;

  const prodMap = new Map<string, { name: string; units: number; amount: number }>();
  const expMap = new Map<string, number>();

  for (const cut of filtered) {
    const sum = calculateCutSummary(cut, productsById);
    totalVentas += sum.totalVentas;
    totalCostoVenta += sum.totalCostoVenta;
    totalPerdidaMermas += sum.totalPerdidaMermas;
    totalGastosTurno += sum.totalGastosTurno;
    totalGastosAdminPersonal += sum.totalGastosAdminPersonal;
    utilidadBruta += sum.utilidadBruta;
    utilidadNeta += sum.utilidadNeta;

    for (const line of cut.lines) {
      if (line.contado === false) continue;
      const prod = productsById[line.productId];
      const snap = cut.priceSnapshot?.[line.productId];
      const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
      const precio = snap
        ? snap.precioVenta
        : (prod?.preciosPorLocal[cut.locationId] ?? 0);
      const m = calculateLineMetrics(line, costo, precio);
      if (m.vendidas > 0) {
        const prev = prodMap.get(line.productId) ?? {
          name: prod?.nombre ?? line.productId,
          units: 0,
          amount: 0,
        };
        prodMap.set(line.productId, {
          name: prev.name,
          units: prev.units + m.vendidas,
          amount: prev.amount + m.ventaTotal,
        });
      }
    }

    for (const g of cut.gastos) {
      const key = g.concepto.trim() || 'Otro';
      expMap.set(key, (expMap.get(key) ?? 0) + g.monto);
    }
  }

  const salesByProduct = Array.from(prodMap.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  const expensesByConcept = Array.from(expMap.entries())
    .map(([concept, amount]) => ({ concept, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  return {
    cutsCount: filtered.length,
    totalVentas,
    totalCostoVenta,
    totalPerdidaMermas,
    totalGastosTurno,
    totalGastosAdminPersonal,
    utilidadBruta,
    utilidadNeta,
    salesByProduct,
    expensesByConcept,
  };
}
