import ExcelJS from 'exceljs';
import { calculateLineMetrics, type CutSummary } from '../domain/accounting';
import { isProductActiveInLocation } from '../domain/cutLifecycle';
import { sanitizeExcelCell } from '../domain/sanitizer';
import type { AppDatabase, InventoryCut, LocationId, Product } from '../domain/types';

const LOCATION_FILE_PREFIX: Record<LocationId, string> = {
  alcala: 'Alkala',
  muelle_turistico: 'MuelleTuristico',
  muelle_abajo: 'MuelleAbajo',
};

const LOCATION_DISPLAY_NAME: Record<LocationId, string> = {
  alcala: 'Alkalá',
  muelle_turistico: 'Muelle Turístico',
  muelle_abajo: 'Muelle Abajo',
};

export function buildCutFilename(
  locationId: LocationId,
  closedAtIso: string
): string {
  const date = new Date(closedAtIso);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  return `Cierre_${LOCATION_FILE_PREFIX[locationId]}_${yyyy}-${mm}-${dd}_${hh}${min}.xlsx`;
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
}

/**
 * Builds a sanitized 4-sheet Excel workbook for a cut.
 * Every text cell passes through sanitizeExcelCell to prevent Formula Injection.
 */
export async function buildCutWorkbookBuffer(
  cut: InventoryCut,
  summary: CutSummary,
  productsById: Record<string, Product>
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Alkalá Xpress';
  wb.created = new Date();

  // 1. Resumen
  const summarySheet = wb.addWorksheet('Resumen');
  summarySheet.columns = [
    { width: 34 },
    { width: 22 },
  ];
  summarySheet.addRow([
    sanitizeExcelCell(`Alkalá Xpress — Cierre ${LOCATION_DISPLAY_NAME[cut.locationId]}`),
    '',
  ]);
  summarySheet.getRow(1).font = { bold: true, size: 13 };

  const summaryRows: Array<[string, string | number]> = [
    ['Estado', cut.status === 'closed' ? 'Cerrado' : 'Borrador'],
    ['Encargado / Cantinero', cut.encargado ?? 'No especificado'],
    ['Apertura', cut.openedAt],
    ['Cierre', cut.closedAt ?? 'En curso'],
    ['Dispositivo', cut.deviceLabel ?? 'Local'],
    ['Hash Integridad', cut.integrityHash ?? 'Pendiente'],
    ['', ''],
    ['CUADRE CANTINERO', ''],
    ['Base de Caja', summary.totalAResponder - summary.totalVentas],
    ['Total Ventas', summary.totalVentas],
    ['Total a Responder', summary.totalAResponder],
    ['Efectivo Entregado', summary.totalEfectivo],
    ['Agua del Licor', summary.totalAguaLicor],
    ['Transferencias', summary.totalTransferencias],
    ['Daños (Descuento)', summary.totalDanosMonto],
    ['Fiao', summary.totalFiao],
    ['Gastos de Turno', summary.totalGastosTurno],
    ['Total Soportado', summary.totalSoportado],
    ['Saldo Pendiente', summary.saldoPendiente],
    ['Diferencia Caja', summary.diferenciaCaja],
    ['', ''],
    ['UTILIDAD DEL NEGOCIO', ''],
    ['Costo de Venta', summary.totalCostoVenta],
    ['Utilidad Bruta', summary.utilidadBruta],
    ['Pérdida por Mermas (Dañados)', summary.totalPerdidaMermas],
    ['Gastos Admin y Personal', summary.totalGastosAdminPersonal],
    ['Ajustes Vinculados', summary.totalAjustes],
    ['Utilidad Neta', summary.utilidadNeta],
  ];

  for (const [label, val] of summaryRows) {
    const row = summarySheet.addRow([
      sanitizeExcelCell(label),
      sanitizeExcelCell(val),
    ]);
    if (typeof val === 'number') {
      row.getCell(2).numFmt = '$#,##0';
    }
  }

  // 2. Inventario
  const invSheet = wb.addWorksheet('Inventario');
  invSheet.columns = [
    { width: 32 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
    { width: 18 },
  ];
  invSheet.addRow([
    sanitizeExcelCell(`Inventario — ${LOCATION_DISPLAY_NAME[cut.locationId]}`),
  ]);
  invSheet.getRow(1).font = { bold: true, size: 12 };

  const invHeader = invSheet.addRow([
    'Producto',
    'Inicial',
    'Entradas',
    'Dañados',
    'Final',
    'Vendidas',
    'Precio Venta',
    'Venta Total',
  ]);
  styleHeaderRow(invHeader);

  for (const line of cut.lines) {
    const snap = cut.priceSnapshot?.[line.productId];
    const prod = productsById[line.productId];
    const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
    const precio = snap
      ? snap.precioVenta
      : (prod?.preciosPorLocal[cut.locationId] ?? 0);
    const metrics = calculateLineMetrics(line, costo, precio);

    const row = invSheet.addRow([
      sanitizeExcelCell(prod?.nombre ?? line.productId),
      line.inicial,
      line.entradas,
      line.danados,
      line.final,
      metrics.vendidas,
      precio,
      metrics.ventaTotal,
    ]);
    row.getCell(7).numFmt = '$#,##0';
    row.getCell(8).numFmt = '$#,##0';
  }

  // 3. Dañados y Gastos
  const dgSheet = wb.addWorksheet('Dañados y Gastos');
  dgSheet.columns = [
    { width: 16 },
    { width: 30 },
    { width: 18 },
    { width: 16 },
    { width: 28 },
  ];
  const dgHeader = dgSheet.addRow([
    'Tipo',
    'Concepto / Producto',
    'Categoría / Motivo',
    'Cantidad / Monto',
    'Nota',
  ]);
  styleHeaderRow(dgHeader);

  for (const merma of cut.mermas) {
    const prodName = productsById[merma.productId]?.nombre ?? merma.productId;
    dgSheet.addRow([
      'Merma',
      sanitizeExcelCell(prodName),
      sanitizeExcelCell(merma.motivo),
      merma.cantidad,
      sanitizeExcelCell(merma.nota ?? ''),
    ]);
  }

  for (const gasto of cut.gastos) {
    const row = dgSheet.addRow([
      'Gasto',
      sanitizeExcelCell(gasto.concepto),
      sanitizeExcelCell(gasto.tipo),
      gasto.monto,
      '',
    ]);
    row.getCell(4).numFmt = '$#,##0';
  }

  // 4. Auditoría y Ajustes
  const auditSheet = wb.addWorksheet('Auditoría y Ajustes');
  auditSheet.columns = [
    { width: 24 },
    { width: 24 },
    { width: 36 },
    { width: 16 },
    { width: 20 },
  ];
  const auditHeader = auditSheet.addRow([
    'Fecha',
    'Corte Referencia',
    'Descripción',
    'Monto Delta',
    'Dispositivo',
  ]);
  styleHeaderRow(auditHeader);

  for (const adj of cut.ajustes) {
    const row = auditSheet.addRow([
      sanitizeExcelCell(adj.createdAt),
      sanitizeExcelCell(adj.closedCutId),
      sanitizeExcelCell(adj.descripcion),
      adj.montoDelta,
      sanitizeExcelCell(adj.deviceLabel),
    ]);
    row.getCell(4).numFmt = '$#,##0';
  }

  const rawBuffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(rawBuffer);
}

/**
 * Builds a sanitized Excel workbook with all products in the database,
 * their visibility per location, prices, and current initial stock.
 */
export async function buildProductsCatalogWorkbookBuffer(
  db: AppDatabase
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Alkalá Xpress';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Productos');
  sheet.columns = [
    { width: 32 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
  ];

  sheet.addRow([sanitizeExcelCell('Alkalá Xpress — Lista de Productos y Sedes')]);
  sheet.getRow(1).font = { bold: true, size: 12 };

  const header = sheet.addRow([
    'Producto',
    'Categoría',
    'Costo',
    'Precio Alkalá',
    'Alkalá',
    'Inicial Alkalá',
    'Precio Turístico',
    'M. Turístico',
    'Inicial Turístico',
    'Precio Abajo',
    'M. Abajo',
    'Inicial Abajo',
  ]);
  styleHeaderRow(header);

  const sorted = [...db.products].sort(
    (a, b) => (a.orden ?? 9999) - (b.orden ?? 9999)
  );
  const getInit = (loc: LocationId, prodId: string) =>
    db.drafts[loc]?.lines.find((l) => l.productId === prodId)?.inicial ?? 0;

  for (const p of sorted) {
    const row = sheet.addRow([
      sanitizeExcelCell(p.nombre),
      sanitizeExcelCell(p.categoria),
      p.costoCompra,
      p.preciosPorLocal.alcala,
      isProductActiveInLocation(p, 'alcala') ? 'Sí' : 'No',
      getInit('alcala', p.id),
      p.preciosPorLocal.muelle_turistico,
      isProductActiveInLocation(p, 'muelle_turistico') ? 'Sí' : 'No',
      getInit('muelle_turistico', p.id),
      p.preciosPorLocal.muelle_abajo,
      isProductActiveInLocation(p, 'muelle_abajo') ? 'Sí' : 'No',
      getInit('muelle_abajo', p.id),
    ]);
    row.getCell(3).numFmt = '$#,##0';
    row.getCell(4).numFmt = '$#,##0';
    row.getCell(7).numFmt = '$#,##0';
    row.getCell(10).numFmt = '$#,##0';
  }

  const out = await wb.xlsx.writeBuffer();
  return new Uint8Array(out);
}
