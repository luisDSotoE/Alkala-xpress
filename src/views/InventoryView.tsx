import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Search, User, FileSpreadsheet, Download, PlusCircle, Plus, X } from 'lucide-react';
import { calculateCutSummary, calculateLineMetrics } from '../domain/accounting';
import { isProductActiveInLocation } from '../domain/cutLifecycle';
import type {
  CutLineItem,
  InventoryCut,
  PaymentAccount,
  Product,
  ProductCategory,
} from '../domain/types';
import { CATEGORIES, CATEGORY_LABEL } from '../components/CatalogModal';
import { formatCOP, LOCATION_THEMES } from '../theme/locations';

interface InventoryViewProps {
  cut: InventoryCut;
  products: Product[];
  accounts?: PaymentAccount[];
  periodNumber?: number;
  closedCuts?: InventoryCut[];
  onUpdateLine: (productId: string, patch: Partial<CutLineItem>) => void;
  onUpdateCutFields?: (patch: Partial<InventoryCut>) => void;
  onUpdateEncargado?: (name: string) => void;
  onCloseInventory?: (
    closedDate: string,
    accountName: string,
    pagosCierre?: { cuentaNombre: string; monto: number }[]
  ) => void;
  onDownloadCutExcel?: (cut: InventoryCut) => void;
  onDownloadCutPdf?: (cut: InventoryCut) => void;
  onAddAdjustment?: (
    closedCutId: string,
    descripcion: string,
    montoDelta: number
  ) => void;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return isoDate;
}

const CATEGORY_ORDER: Record<ProductCategory, number> = {
  cervezas: 1,
  refajos: 2,
  gaseosas_aguas: 3,
  mecatos: 4,
  licores: 5,
};

export function InventoryView({
  cut,
  products,
  periodNumber = 1,
  closedCuts = [],
  onUpdateLine,
  onUpdateCutFields,
  onUpdateEncargado,
  onCloseInventory,
  onDownloadCutExcel,
  onDownloadCutPdf,
  onAddAdjustment,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    ProductCategory | 'todas'
  >('todas');
  const [lineError, setLineError] = useState<string | null>(null);
  const [closeDate, setCloseDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [adjDesc, setAdjDesc] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const desktopFinalRefs = useRef<Array<HTMLInputElement | null>>([]);

  const theme = LOCATION_THEMES[cut.locationId];
  const productsById = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products]
  );

  // Solo suma productos que ya tengan Cantidad final contada y estén activos en esta sede
  const totalPeriodo = useMemo(() => {
    let total = 0;
    for (const line of cut.lines) {
      if (line.contado === false) continue;
      const prod = productsById[line.productId];
      if (!prod || !isProductActiveInLocation(prod, cut.locationId)) continue;
      const m = calculateLineMetrics(
        line,
        prod.costoCompra,
        prod.preciosPorLocal[cut.locationId]
      );
      total += m.ventaTotal;
    }
    return total;
  }, [cut.lines, cut.locationId, productsById]);

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cut.lines
      .filter((line) => {
        const prod = productsById[line.productId];
        if (!prod || !isProductActiveInLocation(prod, cut.locationId)) return false;
        if (categoryFilter !== 'todas' && prod.categoria !== categoryFilter)
          return false;
        if (q && !prod.nombre.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const pa = productsById[a.productId];
        const pb = productsById[b.productId];
        if (!pa || !pb) return 0;
        const ordA = pa.orden ?? 9999;
        const ordB = pb.orden ?? 9999;
        if (ordA !== ordB) return ordA - ordB;
        return CATEGORY_ORDER[pa.categoria] - CATEGORY_ORDER[pb.categoria];
      });
  }, [cut.lines, productsById, search, categoryFilter]);

  const handleFinalChange = (line: CutLineItem, rawValue: string) => {
    setLineError(null);
    if (rawValue === '') {
      onUpdateLine(line.productId, { final: 0, contado: false });
      return;
    }
    const parsed = Math.floor(Number(rawValue));
    if (!Number.isFinite(parsed) || parsed < 0) return;

    const extraSum = Object.values(line.extraEntries ?? {}).reduce(
      (s, v) => s + v,
      0
    );
    const available =
      line.inicial +
      line.entradas +
      (line.entradas2 ?? 0) +
      (line.entradas3 ?? 0) +
      (line.entradas4 ?? 0) +
      (line.entradas5 ?? 0) +
      (line.entradas6 ?? 0) +
      extraSum +
      (line.recibido ?? 0) -
      (line.enviado ?? 0);
    if (parsed > available - line.danados) {
      setLineError(
        `La cantidad final (${parsed}) no puede superar el disponible (${available - line.danados}).`
      );
      return;
    }
    onUpdateLine(line.productId, { final: parsed, contado: true });
  };

  const getLineEntries = (line: CutLineItem): Array<{ id: string; date: string }> => {
    if (line.entryMeta && line.entryMeta.length > 0) {
      return line.entryMeta;
    }
    return [{ id: 'e1', date: cut.openedAt.slice(0, 10) }];
  };

  const getEntryValue = (line: CutLineItem, colId: string): number => {
    if (colId === 'e1') return line.entradas;
    return line.extraEntries?.[colId] ?? 0;
  };

  const handleEntryColumnChange = (
    line: CutLineItem,
    colId: string,
    rawValue: string
  ) => {
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.floor(Number(rawValue) || 0));
    if (colId === 'e1') {
      onUpdateLine(line.productId, { entradas: parsed });
      return;
    }
    onUpdateLine(line.productId, {
      extraEntries: {
        ...(line.extraEntries ?? {}),
        [colId]: parsed,
      },
    });
  };

  const handleAddLineEntry = (line: CutLineItem) => {
    const current = getLineEntries(line);
    const lastCol = current[current.length - 1];
    const lastVal = lastCol ? getEntryValue(line, lastCol.id) : 0;
    if (lastVal <= 0) {
      setLineError(
        'Ingresa una cantidad mayor a 0 en la entrada actual antes de agregar el siguiente consecutivo.'
      );
      return;
    }
    setLineError(null);
    const today = new Date().toISOString().slice(0, 10);
    const nextEntry = {
      id: `e${current.length + 1}-${Date.now().toString(36)}`,
      date: today,
    };
    onUpdateLine(line.productId, {
      entryMeta: [...current, nextEntry],
    });
  };

  const handleRemoveLineEntry = (line: CutLineItem, colId: string) => {
    const current = getLineEntries(line);
    const nextMeta = current.filter((c) => c.id !== colId);
    const nextExtra = { ...(line.extraEntries ?? {}) };
    delete nextExtra[colId];
    onUpdateLine(line.productId, {
      entryMeta: nextMeta,
      extraEntries: nextExtra,
    });
  };

  const handleEnterNext = (e: KeyboardEvent<HTMLInputElement>, idx: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextInput = desktopFinalRefs.current[idx + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
      }
    }
  };

  const cuadreBase = cut.baseCaja ?? 0;
  const cuadreEfectivo = cut.entregasEfectivo.reduce((s, e) => s + e.monto, 0);
  const cuadreAguaLicor = cut.aguaLicor ?? 0;
  const cuadreTransferencias = cut.transferencias.reduce((s, t) => s + t.monto, 0);
  const cuadreDanos = cut.danosMonto ?? 0;
  const cuadreFiao = cut.fiao ?? 0;
  const cuadreSaldoFinal =
    totalPeriodo +
    cuadreBase -
    cuadreEfectivo -
    cuadreAguaLicor -
    cuadreTransferencias -
    cuadreDanos -
    cuadreFiao;

  const locationClosedCuts = useMemo(
    () => closedCuts.filter((c) => c.locationId === cut.locationId),
    [closedCuts, cut.locationId]
  );

  const handleSubmitAdj = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCutId || !adjDesc.trim() || !onAddAdjustment) return;
    const delta = Number(adjDelta);
    if (!Number.isFinite(delta)) return;
    onAddAdjustment(selectedCutId, adjDesc.trim(), delta);
    setSelectedCutId(null);
    setAdjDesc('');
    setAdjDelta('');
  };

  const handleAttemptClose = () => {
    setLineError(null);
    const activeLines = cut.lines.filter((l) => {
      const prod = productsById[l.productId];
      return prod && isProductActiveInLocation(prod, cut.locationId);
    });
    const missingCount = activeLines.filter((l) => l.contado === false).length;
    if (missingCount > 0) {
      setLineError(
        `Falta ingresar la Cantidad final de ${missingCount} producto(s) antes de cerrar el inventario.`
      );
      return;
    }

    const pagos = [
      { cuentaNombre: 'Efectivo', monto: cuadreEfectivo },
      { cuentaNombre: 'Transferencia', monto: cuadreTransferencias },
    ].filter((p) => p.monto > 0);
    const summaryLabel =
      pagos.length > 0
        ? pagos.map((p) => `${p.cuentaNombre}: ${formatCOP(p.monto)}`).join(' · ')
        : 'Efectivo';
    onCloseInventory?.(closeDate, summaryLabel, pagos.length > 0 ? pagos : undefined);
  };

  return (
    <section className="space-y-4">
      <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-3.5 sm:p-4 flex flex-col gap-3 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto por nombre..."
              className={`w-full pl-9 pr-3 py-2.5 sm:py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder-zinc-500 text-sm ${theme.ringFocus}`}
            />
          </div>

          {onUpdateEncargado && (
            <div className="relative sm:w-64">
              <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cut.encargado ?? ''}
                onChange={(e) => onUpdateEncargado(e.target.value)}
                placeholder="Encargado / Cantinero"
                className={`w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder-zinc-500 text-sm ${theme.ringFocus}`}
              />
            </div>
          )}
        </div>

        <div className="flex overflow-x-auto gap-1.5 pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              categoryFilter === 'todas'
                ? theme.pillActive
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            Todas
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                categoryFilter === cat.id
                  ? theme.pillActive
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Encabezado */}
      <div className="px-1 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-amber-400">Realizar inventario</h2>
          <p className="text-xs text-zinc-400">
            {theme.name} · Inventario N° {periodNumber} · Inicio:{' '}
            {cut.openedAt.slice(0, 10)}
          </p>
        </div>
        {(onDownloadCutExcel || onDownloadCutPdf) && (
          <div className="flex flex-wrap items-center gap-2">
            {onDownloadCutExcel && (
              <button
                type="button"
                onClick={() => onDownloadCutExcel(cut)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-amber-300 transition"
              >
                <Download className="w-4 h-4" />
                Descargar Excel actual
              </button>
            )}
            {onDownloadCutPdf && (
              <button
                type="button"
                onClick={() => onDownloadCutPdf(cut)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-rose-300 transition"
              >
                <Download className="w-4 h-4" />
                Descargar PDF actual
              </button>
            )}
          </div>
        )}
      </div>

      {lineError && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-700 px-4 py-2.5 text-sm text-rose-200 font-medium">
          {lineError}
        </div>
      )}

      {filteredLines.length === 0 ? (
        <div className="bg-zinc-900 rounded-2xl border border-dashed border-zinc-700 p-8 text-center text-zinc-400 text-sm">
          No hay productos en este corte. Abre el botón{' '}
          <strong className="text-amber-400">Catálogo</strong> arriba para
          agregar bebidas por nombre.
        </div>
      ) : (
        <>
          {/* Vista Móvil */}
          <div className="md:hidden space-y-3">
            {filteredLines.map((line) => {
              const prod = productsById[line.productId];
              if (!prod) return null;
              const price = prod.preciosPorLocal[cut.locationId];
              const isCounted = line.contado !== false;
              const metrics = calculateLineMetrics(line, prod.costoCompra, price);

              return (
                <div
                  key={`m-${line.productId}`}
                  className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-base">
                        {prod.nombre}
                      </h3>
                      <p className="text-xs text-zinc-400 tabular-nums">
                        {CATEGORY_LABEL[prod.categoria]} · Valor: {formatCOP(price)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-zinc-400 block">
                        Vendidas:{' '}
                        <strong className="text-white">
                          {isCounted ? metrics.vendidas : '—'}
                        </strong>
                      </span>
                      <span className="text-sm font-extrabold tabular-nums text-amber-400">
                        {isCounted ? formatCOP(metrics.ventaTotal) : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-start gap-2 text-center text-[11px] bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 tabular-nums">
                    <div className="px-1.5">
                      <span className="text-zinc-500 block">Inicial</span>
                      <strong className="text-zinc-200 text-xs">{line.inicial}</strong>
                    </div>
                    {getLineEntries(line).map((col, colIdx) => {
                      const label = `Entrada ${colIdx + 1} · ${formatShortDate(col.date)}`;
                      return (
                        <div key={col.id} className="flex flex-col items-center gap-1">
                          <span className="text-zinc-400 whitespace-nowrap">
                            {label}
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label={`Móvil ${label} ${prod.nombre}`}
                            value={getEntryValue(line, col.id)}
                            onChange={(e) =>
                              handleEntryColumnChange(line, col.id, e.target.value)
                            }
                            className="w-16 text-center rounded bg-zinc-900 border border-zinc-700 text-emerald-300 font-bold py-0.5"
                          />
                          {colIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveLineEntry(line, col.id)}
                              title="Quitar esta entrada"
                              className="inline-flex items-center gap-0.5 text-[10px] text-rose-400 hover:text-rose-300"
                            >
                              <X className="w-2.5 h-2.5" />
                              Quitar
                            </button>
                          )}
                        </div>
                      );
                    })}
                    <div className="pt-4">
                      <button
                        type="button"
                        onClick={() => handleAddLineEntry(line)}
                        aria-label={`Móvil agregar entrada ${prod.nombre}`}
                        title="Agregar entrada a este producto"
                        className="inline-flex items-center justify-center w-8 h-7 rounded-lg border border-amber-500/60 bg-zinc-900 hover:bg-zinc-800 text-amber-400 font-bold"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="ml-auto px-1.5">
                      <span className="text-zinc-500 block">Can Total</span>
                      <strong className="text-white text-xs">{metrics.disponible}</strong>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-xs font-bold ${theme.accentText}`}>
                      Inv Final:
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={isCounted ? line.final : ''}
                      onChange={(e) => handleFinalChange(line, e.target.value)}
                      className={`w-32 text-center rounded-xl bg-zinc-950 text-white border-2 ${theme.accentBorder} py-1.5 text-base font-bold tabular-nums`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Vista Escritorio */}
          <div className="hidden md:block bg-zinc-900 rounded-2xl border border-zinc-800 shadow-sm overflow-x-auto p-2">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-zinc-800 text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-3 py-3 text-right font-medium">Inicial</th>
                  <th className="px-3 py-3 text-left font-medium">Entradas</th>
                  <th className="px-3 py-3 text-right font-medium">Can Total</th>
                  <th className="px-3 py-3 text-center font-medium">Inv Final</th>
                  <th className="px-3 py-3 text-right font-medium">Total (Vend.)</th>
                  <th className="px-3 py-3 text-right font-medium">Precio</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 tabular-nums">
                {filteredLines.map((line, idx) => {
                  const prod = productsById[line.productId];
                  if (!prod) return null;
                  const price = prod.preciosPorLocal[cut.locationId];
                  const isCounted = line.contado !== false;
                  const metrics = calculateLineMetrics(
                    line,
                    prod.costoCompra,
                    price
                  );

                  return (
                    <tr key={line.productId} className="hover:bg-zinc-800/30">
                      <td className="px-4 py-3 font-medium text-zinc-100">
                        {prod.nombre}
                      </td>
                      <td className="px-3 py-3 text-right text-zinc-200">
                        {line.inicial}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-start gap-2">
                          {getLineEntries(line).map((col, colIdx) => {
                            const label = `Entrada ${colIdx + 1} · ${formatShortDate(col.date)}`;
                            return (
                              <div key={col.id} className="flex flex-col items-center">
                                <span className="text-[10px] text-zinc-400 whitespace-nowrap mb-0.5">
                                  #{colIdx + 1} · {formatShortDate(col.date)}
                                </span>
                                <input
                                  aria-label={`${label} ${prod.nombre}`}
                                  type="number"
                                  min={0}
                                  value={getEntryValue(line, col.id)}
                                  onChange={(e) =>
                                    handleEntryColumnChange(
                                      line,
                                      col.id,
                                      e.target.value
                                    )
                                  }
                                  className="w-20 text-center rounded-lg bg-zinc-950 text-emerald-300 border border-zinc-700 px-2 py-1 font-semibold"
                                />
                                {colIdx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLineEntry(line, col.id)}
                                    title="Quitar esta entrada"
                                    className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-rose-400 hover:text-rose-300"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                    Quitar
                                  </button>
                                )}
                              </div>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => handleAddLineEntry(line)}
                            aria-label={`Agregar entrada ${prod.nombre}`}
                            title="Agregar entrada a este producto"
                            className="mt-4 p-1.5 rounded-lg border border-amber-500/60 bg-zinc-900 hover:bg-zinc-800 text-amber-400 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td
                        data-testid={`cantotal-${line.productId}`}
                        className="px-3 py-3 text-right font-semibold text-white"
                      >
                        {metrics.disponible}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input
                          ref={(el) => {
                            desktopFinalRefs.current[idx] = el;
                          }}
                          aria-label={`Final ${prod.nombre}`}
                          type="number"
                          min={0}
                          value={isCounted ? line.final : ''}
                          onChange={(e) =>
                            handleFinalChange(line, e.target.value)
                          }
                          onKeyDown={(e) => handleEnterNext(e, idx)}
                          className={`w-24 text-center rounded-lg bg-zinc-950 text-white border ${theme.accentBorder} px-2 py-1.5 font-semibold`}
                        />
                      </td>
                      <td
                        data-testid={`sold-${line.productId}`}
                        className="px-3 py-3 text-right font-semibold text-zinc-200"
                      >
                        {isCounted ? metrics.vendidas : '—'}
                      </td>
                      <td className="px-3 py-3 text-right text-zinc-200">
                        {formatCOP(price)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-400">
                        {isCounted ? formatCOP(metrics.ventaTotal) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="px-4 py-3 border-t border-zinc-800 flex items-center justify-between text-base font-extrabold text-amber-400 tabular-nums">
              <span>VENTA FINAL</span>
              <span>{formatCOP(totalPeriodo)}</span>
            </div>
          </div>

          {/* Cuadre de Caja (igual al Excel y audio) */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-amber-400 uppercase tracking-wider">
              Cuadre de Caja
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-400">VENTA FINAL</span>
                <strong className="text-amber-400 tabular-nums">
                  {formatCOP(totalPeriodo)}
                </strong>
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-base" className="text-xs font-bold text-emerald-400">
                  (+) BASE
                </label>
                <input
                  id="cuadre-base"
                  type="number"
                  min={0}
                  value={cuadreBase}
                  onChange={(e) =>
                    onUpdateCutFields?.({
                      baseCaja: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-efectivo" className="text-xs font-bold text-zinc-300">
                  (-) EFECTIVO
                </label>
                <input
                  id="cuadre-efectivo"
                  type="number"
                  min={0}
                  value={cuadreEfectivo}
                  onChange={(e) => {
                    const monto = Math.max(0, Number(e.target.value) || 0);
                    onUpdateCutFields?.({
                      entregasEfectivo:
                        monto > 0 ? [{ id: 'cash-total', monto }] : [],
                    });
                  }}
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-agua" className="text-xs font-bold text-zinc-300">
                  (-) AGUA DEL LICOR
                </label>
                <input
                  id="cuadre-agua"
                  type="number"
                  min={0}
                  value={cuadreAguaLicor}
                  onChange={(e) =>
                    onUpdateCutFields?.({
                      aguaLicor: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-transferencias" className="text-xs font-bold text-sky-400">
                  (-) TRANSFERENCIAS
                </label>
                <input
                  id="cuadre-transferencias"
                  type="number"
                  min={0}
                  value={cuadreTransferencias}
                  onChange={(e) => {
                    const monto = Math.max(0, Number(e.target.value) || 0);
                    onUpdateCutFields?.({
                      transferencias:
                        monto > 0 ? [{ id: 'trf-total', monto }] : [],
                    });
                  }}
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-danos" className="text-xs font-bold text-rose-400">
                  (-) DAÑOS
                </label>
                <input
                  id="cuadre-danos"
                  type="number"
                  min={0}
                  value={cuadreDanos}
                  onChange={(e) =>
                    onUpdateCutFields?.({
                      danosMonto: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                <label htmlFor="cuadre-fiao" className="text-xs font-bold text-amber-300">
                  (-) FIAO
                </label>
                <input
                  id="cuadre-fiao"
                  type="number"
                  min={0}
                  value={cuadreFiao}
                  onChange={(e) =>
                    onUpdateCutFields?.({
                      fiao: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-28 text-right rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-sm text-white tabular-nums"
                />
              </div>

              <div
                className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between ${
                  cuadreSaldoFinal === 0
                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                    : 'bg-amber-950/40 border-amber-600/60 text-amber-300'
                }`}
              >
                <span className="text-xs font-extrabold uppercase">Saldo Final</span>
                <strong data-testid="cuadre-saldo-final" className="text-base font-extrabold tabular-nums">
                  {formatCOP(cuadreSaldoFinal)}
                </strong>
              </div>
            </div>
          </div>

          {/* Barra inferior: Fecha final | Cerrar inventario */}
          {onCloseInventory && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Fecha final
                  </label>
                  <input
                    type="date"
                    value={closeDate}
                    onChange={(e) => setCloseDate(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold transition"
                >
                  Cerrar inventario
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Libro diario de inventarios cerrados al final de la vista */}
      <div className="pt-4 border-t border-zinc-800 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-amber-400 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5" />
            Libro diario ({locationClosedCuts.length})
          </h3>
          <p className="text-xs text-zinc-400">
            Historial consecutivo de inventarios cerrados en {theme.name}
          </p>
        </div>

        {locationClosedCuts.length === 0 ? (
          <div className="bg-zinc-900 rounded-2xl border border-dashed border-zinc-700 p-6 text-center text-xs text-zinc-400">
            Aún no hay inventarios cerrados para este local.
          </div>
        ) : (
          <div className="space-y-4">
            {locationClosedCuts.map((c, idx) => {
              const summary = calculateCutSummary(c, productsById);
              const consecutiveNumber = locationClosedCuts.length - idx;
              const startStr = c.openedAt.slice(0, 10);
              const endStr = (c.closedAt ?? c.openedAt).slice(0, 10);

              return (
                <div
                  key={c.id}
                  className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-amber-400 text-sm">
                        Inventario N° {consecutiveNumber} · {startStr} a {endStr}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Dispositivo: {c.deviceLabel ?? 'Local'}
                        {c.encargado ? ` · Encargado: ${c.encargado}` : ''}
                        {c.cuentaCierre ? ` · Cuenta: ${c.cuentaCierre}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {onAddAdjustment && (
                        <button
                          type="button"
                          onClick={() => setSelectedCutId(c.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-semibold text-zinc-200"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          Ajuste
                        </button>
                      )}
                      {onDownloadCutExcel && (
                        <button
                          type="button"
                          onClick={() => onDownloadCutExcel(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar Excel
                        </button>
                      )}
                      {onDownloadCutPdf && (
                        <button
                          type="button"
                          onClick={() => onDownloadCutPdf(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-zinc-950 text-xs font-bold"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar PDF
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-left tabular-nums">
                      <thead className="border-b border-zinc-800 text-zinc-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Producto</th>
                          <th className="px-2 py-2 text-right font-medium">Inicial</th>
                          <th className="px-2 py-2 text-right font-medium">Compras</th>
                          <th className="px-2 py-2 text-right font-medium">Recibido</th>
                          <th className="px-2 py-2 text-right font-medium">Enviado</th>
                          <th className="px-2 py-2 text-right font-medium">Final</th>
                          <th className="px-2 py-2 text-right font-medium">Vendidas</th>
                          <th className="px-3 py-2 text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {c.lines.map((line) => {
                          const snap = c.priceSnapshot?.[line.productId];
                          const prod = productsById[line.productId];
                          const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
                          const precio = snap
                            ? snap.precioVenta
                            : (prod?.preciosPorLocal[c.locationId] ?? 0);
                          const m = calculateLineMetrics(line, costo, precio);
                          return (
                            <tr key={line.productId}>
                              <td className="px-3 py-2 font-medium text-zinc-100">
                                {prod?.nombre ?? line.productId}
                              </td>
                              <td className="px-2 py-2 text-right text-zinc-300">
                                {line.inicial}
                              </td>
                              <td className="px-2 py-2 text-right text-zinc-300">
                                {line.entradas}
                              </td>
                              <td className="px-2 py-2 text-right text-zinc-300">
                                {line.recibido ?? 0}
                              </td>
                              <td className="px-2 py-2 text-right text-zinc-300">
                                {line.enviado ?? 0}
                              </td>
                              <td className="px-2 py-2 text-right text-zinc-300">
                                {line.final}
                              </td>
                              <td className="px-2 py-2 text-right font-semibold text-white">
                                {m.vendidas}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-amber-300">
                                {formatCOP(m.ventaTotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="border-t border-zinc-800 bg-zinc-900/50">
                        <tr>
                          <td colSpan={7} className="px-3 py-2 font-bold text-white">
                            Total
                          </td>
                          <td className="px-3 py-2 text-right font-extrabold text-amber-400">
                            {formatCOP(summary.totalVentas)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {selectedCutId === c.id && onAddAdjustment && (
                    <form
                      onSubmit={handleSubmitAdj}
                      className="bg-amber-950/30 border border-amber-700/60 rounded-xl p-3 space-y-2"
                    >
                      <p className="text-xs font-semibold text-amber-300">
                        Registrar ajuste en el corte abierto actual (este cierre
                        permanece inmutable):
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={adjDesc}
                          onChange={(e) => setAdjDesc(e.target.value)}
                          placeholder="Descripción del ajuste"
                          className="flex-1 rounded-lg border border-amber-700 px-3 py-1.5 text-xs bg-zinc-950 text-white"
                          required
                        />
                        <input
                          type="number"
                          value={adjDelta}
                          onChange={(e) => setAdjDelta(e.target.value)}
                          placeholder="Monto (+/-)"
                          className="w-32 rounded-lg border border-amber-700 px-3 py-1.5 text-xs bg-zinc-950 text-white tabular-nums"
                          required
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold"
                        >
                          Guardar Ajuste
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
