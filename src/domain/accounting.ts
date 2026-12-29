import type { CutLineItem, InventoryCut, Product } from './types';

export interface LineMetrics {
  disponible: number;
  vendidas: number;
  ventaTotal: number;
  costoTotal: number;
  perdidaMerma: number;
}

export interface CutSummary {
  totalUnidadesVendidas: number;
  totalUnidadesDanadas: number;
  totalVentas: number;
  totalCostoVenta: number;
  totalPerdidaMermas: number;
  totalEfectivo: number;
  totalTransferencias: number;
  totalGastosTurno: number;
  totalGastosAdminPersonal: number;
  totalAjustes: number;
  totalAResponder: number;
  totalSoportado: number;
  diferenciaCaja: number;
  utilidadBruta: number;
  utilidadNeta: number;
}

/**
 * Computes unit sales, revenue, COGS and spoilage loss for a single product line.
 * Damaged units are deducted from available stock before subtracting final count
 * so the bartender is never charged for damaged items.
 */
export function calculateLineMetrics(
  line: CutLineItem,
  costoCompra: number,
  precioVenta: number
): LineMetrics {
  const disponible =
    line.inicial + line.entradas + (line.recibido ?? 0) - (line.enviado ?? 0);
  const vendidas = Math.max(0, disponible - line.danados - line.final);
  return {
    disponible,
    vendidas,
    ventaTotal: vendidas * precioVenta,
    costoTotal: vendidas * costoCompra,
    perdidaMerma: line.danados * costoCompra,
  };
}

/**
 * Computes bartender cash settlement and owner net profit for a cut.
 * Only 'turno' expenses offset what the bartender must deliver;
 * 'administrativo' and 'personal' expenses reduce owner net profit only.
 */
export function calculateCutSummary(
  cut: InventoryCut,
  productsById: Record<string, Product>
): CutSummary {
  let totalUnidadesVendidas = 0;
  let totalUnidadesDanadas = 0;
  let totalVentas = 0;
  let totalCostoVenta = 0;
  let totalPerdidaMermas = 0;

  for (const line of cut.lines) {
    if (line.contado === false) continue;
    const snap = cut.priceSnapshot?.[line.productId];
    const prod = productsById[line.productId];
    const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
    const precio = snap
      ? snap.precioVenta
      : (prod?.preciosPorLocal[cut.locationId] ?? 0);

    const m = calculateLineMetrics(line, costo, precio);
    totalUnidadesVendidas += m.vendidas;
    totalUnidadesDanadas += line.danados;
    totalVentas += m.ventaTotal;
    totalCostoVenta += m.costoTotal;
    totalPerdidaMermas += m.perdidaMerma;
  }

  const totalEfectivo = cut.entregasEfectivo.reduce((acc, e) => acc + e.monto, 0);
  const totalTransferencias = cut.transferencias.reduce((acc, t) => acc + t.monto, 0);

  let totalGastosTurno = 0;
  let totalGastosAdminPersonal = 0;
  for (const g of cut.gastos) {
    if (g.tipo === 'turno') {
      totalGastosTurno += g.monto;
    } else {
      totalGastosAdminPersonal += g.monto;
    }
  }

  const totalAjustes = cut.ajustes.reduce((acc, a) => acc + a.montoDelta, 0);
  const totalAResponder = totalVentas + cut.baseCaja;
  const totalSoportado = totalEfectivo + totalTransferencias + totalGastosTurno;
  const diferenciaCaja = totalSoportado - totalAResponder;

  const utilidadBruta = totalVentas - totalCostoVenta;
  const utilidadNeta =
    utilidadBruta -
    totalGastosTurno -
    totalGastosAdminPersonal -
    totalPerdidaMermas +
    totalAjustes;

  return {
    totalUnidadesVendidas,
    totalUnidadesDanadas,
    totalVentas,
    totalCostoVenta,
    totalPerdidaMermas,
    totalEfectivo,
    totalTransferencias,
    totalGastosTurno,
    totalGastosAdminPersonal,
    totalAjustes,
    totalAResponder,
    totalSoportado,
    diferenciaCaja,
    utilidadBruta,
    utilidadNeta,
  };
}
