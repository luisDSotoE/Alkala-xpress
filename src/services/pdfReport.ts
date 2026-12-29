import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { calculateLineMetrics, type CutSummary } from '../domain/accounting';
import { isProductActiveInLocation } from '../domain/cutLifecycle';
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

function formatCurrency(amount: number): string {
  return `$ ${Math.round(amount).toLocaleString('es-CO')}`;
}

export function buildCutPdfFilename(
  locationId: LocationId,
  closedAtIso: string
): string {
  const date = new Date(closedAtIso);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  return `Cierre_${LOCATION_FILE_PREFIX[locationId]}_${yyyy}-${mm}-${dd}_${hh}${min}.pdf`;
}

export function buildCutPdfBuffer(
  cut: InventoryCut,
  summary: CutSummary,
  productsById: Record<string, Product>
): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.text(`Alkalá Xpress — ${LOCATION_DISPLAY_NAME[cut.locationId]}`, 14, 16);

  doc.setFontSize(9);
  doc.text(
    `Estado: ${cut.status === 'closed' ? 'Cerrado' : 'En curso'} · Apertura: ${cut.openedAt.slice(0, 10)}${
      cut.closedAt ? ` · Cierre: ${cut.closedAt.slice(0, 10)}` : ''
    }`,
    14,
    22
  );
  doc.text(
    `Encargado: ${cut.encargado || 'No especificado'} · Dispositivo: ${cut.deviceLabel ?? 'Local'}`,
    14,
    27
  );

  const inventoryRows = cut.lines.map((line) => {
    const snap = cut.priceSnapshot?.[line.productId];
    const prod = productsById[line.productId];
    const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
    const precio = snap
      ? snap.precioVenta
      : (prod?.preciosPorLocal[cut.locationId] ?? 0);
    const metrics = calculateLineMetrics(line, costo, precio);
    const totalEntradas = metrics.disponible - line.inicial;
    return [
      prod?.nombre ?? line.productId,
      String(line.inicial),
      String(totalEntradas),
      String(line.danados),
      String(line.final),
      String(metrics.vendidas),
      formatCurrency(precio),
      formatCurrency(metrics.ventaTotal),
    ];
  });

  autoTable(doc, {
    startY: 32,
    head: [
      [
        'Producto',
        'Inicial',
        'Entradas',
        'Dañados',
        'Final',
        'Vendidas',
        'Precio',
        'Total',
      ],
    ],
    body: inventoryRows,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 100;

  autoTable(doc, {
    startY: lastY + 8,
    head: [['Cuadre de Caja', 'Valor']],
    body: [
      ['VENTA FINAL', formatCurrency(summary.totalVentas)],
      ['(+) BASE', formatCurrency(cut.baseCaja)],
      ['(-) EFECTIVO', formatCurrency(summary.totalEfectivo)],
      ['(-) AGUA DEL LICOR', formatCurrency(summary.totalAguaLicor)],
      ['(-) TRANSFERENCIAS', formatCurrency(summary.totalTransferencias)],
      ['(-) DAÑOS', formatCurrency(summary.totalDanosMonto)],
      ['(-) FIAO', formatCurrency(summary.totalFiao)],
      ['SALDO FINAL', formatCurrency(summary.saldoPendiente)],
    ],
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [245, 158, 11], textColor: [0, 0, 0] },
    columnStyles: { 1: { halign: 'right' } },
  });

  const out = doc.output('arraybuffer');
  return new Uint8Array(out);
}

export function buildProductsCatalogPdfBuffer(db: AppDatabase): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(14);
  doc.text('Alkalá Xpress — Lista de Productos y Sedes', 14, 15);

  const sorted = [...db.products].sort(
    (a, b) => (a.orden ?? 9999) - (b.orden ?? 9999)
  );
  const getInit = (loc: LocationId, prodId: string) =>
    db.drafts[loc]?.lines.find((l) => l.productId === prodId)?.inicial ?? 0;

  const rows = sorted.map((p) => [
    p.nombre,
    p.categoria,
    formatCurrency(p.costoCompra),
    `${formatCurrency(p.preciosPorLocal.alcala)} (${isProductActiveInLocation(p, 'alcala') ? 'Sí' : 'No'} · Ini: ${getInit('alcala', p.id)})`,
    `${formatCurrency(p.preciosPorLocal.muelle_turistico)} (${isProductActiveInLocation(p, 'muelle_turistico') ? 'Sí' : 'No'} · Ini: ${getInit('muelle_turistico', p.id)})`,
    `${formatCurrency(p.preciosPorLocal.muelle_abajo)} (${isProductActiveInLocation(p, 'muelle_abajo') ? 'Sí' : 'No'} · Ini: ${getInit('muelle_abajo', p.id)})`,
  ]);

  autoTable(doc, {
    startY: 22,
    head: [
      [
        'Producto',
        'Categoría',
        'Costo',
        'Alkalá',
        'Muelle Turístico',
        'Muelle Abajo',
      ],
    ],
    body: rows,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59] },
  });

  const out = doc.output('arraybuffer');
  return new Uint8Array(out);
}
