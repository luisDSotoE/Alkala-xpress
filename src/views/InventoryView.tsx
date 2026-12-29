import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Search, Plus, User, FileSpreadsheet, Download, PlusCircle } from 'lucide-react';
import { calculateCutSummary, calculateLineMetrics } from '../domain/accounting';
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
  onUpdateEncargado?: (name: string) => void;
  onCloseInventory?: (
    closedDate: string,
    accountName: string,
    pagosCierre?: { cuentaNombre: string; monto: number }[]
  ) => void;
  onDownloadCutExcel?: (cut: InventoryCut) => void;
  onAddAdjustment?: (
    closedCutId: string,
    descripcion: string,
    montoDelta: number
  ) => void;
}

const CATEGORY_ORDER: Record<ProductCategory, number> = {
  cervezas: 1,
  refajos: 2,
  gaseosas_aguas: 3,
  mecatos: 4,
  licores: 5,
};

const DEFAULT_ACCOUNTS: PaymentAccount[] = [
  { id: 'acc-caja', nombre: 'Caja', tipo: 'caja', activo: true },
  { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco', activo: true },
  { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco', activo: true },
];

export function InventoryView({
  cut,
  products,
  accounts,
  periodNumber = 1,
  closedCuts = [],
  onUpdateLine,
  onUpdateEncargado,
  onCloseInventory,
  onDownloadCutExcel,
  onAddAdjustment,
}: InventoryViewProps) {
  const activeAccounts = (
    accounts && accounts.length > 0 ? accounts : DEFAULT_ACCOUNTS
  ).filter((a) => a.activo);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    ProductCategory | 'todas'
  >('todas');
  const [lineError, setLineError] = useState<string | null>(null);
  const [addingEntryId, setAddingEntryId] = useState<string | null>(null);
  const [entryAddVal, setEntryAddVal] = useState('');
  const [closeDate, setCloseDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [closeAccount, setCloseAccount] = useState(
    activeAccounts[0]?.nombre ?? 'Caja'
  );
  const [hybridSplits, setHybridSplits] = useState<Record<string, string>>({});
  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [adjDesc, setAdjDesc] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const desktopFinalRefs = useRef<Array<HTMLInputElement | null>>([]);

  const theme = LOCATION_THEMES[cut.locationId];
  const productsById = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products]
  );

  // Solo suma productos que ya tengan Cantidad final contada
  const totalPeriodo = useMemo(() => {
    let total = 0;
    for (const line of cut.lines) {
      if (line.contado === false) continue;
      const prod = productsById[line.productId];
      if (!prod) continue;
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
        if (!prod) return false;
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

    const available =
      line.inicial +
      line.entradas +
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

  const commitQuickEntryAdd = (line: CutLineItem) => {
    const delta = Math.floor(Number(entryAddVal));
    if (Number.isFinite(delta) && delta > 0) {
      onUpdateLine(line.productId, { entradas: line.entradas + delta });
    }
    setAddingEntryId(null);
    setEntryAddVal('');
  };

  const hybridAssignedTotal = useMemo(
    () =>
      activeAccounts.reduce(
        (sum, acc) => sum + Math.max(0, Number(hybridSplits[acc.nombre]) || 0),
        0
      ),
    [activeAccounts, hybridSplits]
  );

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
    const missingCount = cut.lines.filter((l) => l.contado === false).length;
    if (missingCount > 0) {
      setLineError(
        `Falta ingresar la Cantidad final de ${missingCount} producto(s) antes de cerrar el inventario.`
      );
      return;
    }

    if (closeAccount === '__HIBRIDO__') {
      const pagos = activeAccounts
        .map((acc) => ({
          cuentaNombre: acc.nombre,
          monto: Math.max(0, Number(hybridSplits[acc.nombre]) || 0),
        }))
        .filter((p) => p.monto > 0);
      if (totalPeriodo > 0 && hybridAssignedTotal !== totalPeriodo) {
        setLineError(
          `En pago híbrido, la suma asignada (${formatCOP(
            hybridAssignedTotal
          )}) debe ser igual al Total del período (${formatCOP(totalPeriodo)}).`
        );
        return;
      }
      const summaryLabel =
        pagos.length > 0
          ? `Híbrido (${pagos.map((p) => `${p.cuentaNombre}: ${formatCOP(p.monto)}`).join(' · ')})`
          : 'Híbrido';
      onCloseInventory?.(closeDate, summaryLabel, pagos);
      setHybridSplits({});
      return;
    }

    onCloseInventory?.(closeDate, closeAccount);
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

      {/* Encabezado igual a la imagen 3 */}
      <div className="px-1">
        <h2 className="text-lg font-bold text-amber-400">Realizar inventario</h2>
        <p className="text-xs text-zinc-400">
          {theme.name} · Inventario N° {periodNumber} · Inicio:{' '}
          {cut.openedAt.slice(0, 10)}
        </p>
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

                  <div className="grid grid-cols-5 gap-1.5 text-center text-[11px] bg-zinc-950 border border-zinc-800 rounded-xl p-2 tabular-nums">
                    <div>
                      <span className="text-zinc-500 block">Inicial</span>
                      <strong className="text-zinc-200">{line.inicial}</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500 block">Compras</span>
                      <div className="inline-flex items-center gap-1">
                        <strong className="text-emerald-300">{line.entradas}</strong>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingEntryId(line.productId);
                            setEntryAddVal('');
                          }}
                          className="p-0.5 rounded bg-emerald-950 text-emerald-300"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <span className="text-zinc-500 block">Recib.</span>
                      <strong className="text-sky-300">{line.recibido ?? 0}</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500 block">Env.</span>
                      <strong className="text-zinc-300">{line.enviado ?? 0}</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500 block">Dañ.</span>
                      <strong className="text-rose-400">{line.danados}</strong>
                    </div>
                  </div>

                  {addingEntryId === line.productId && (
                    <div className="flex gap-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        autoFocus
                        value={entryAddVal}
                        onChange={(e) => setEntryAddVal(e.target.value)}
                        placeholder="Sumar compras/entradas"
                        className="flex-1 rounded-lg bg-zinc-950 border border-emerald-500 px-3 py-1.5 text-sm text-white"
                      />
                      <button
                        type="button"
                        onClick={() => commitQuickEntryAdd(line)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-bold"
                      >
                        Sumar
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-xs font-bold ${theme.accentText}`}>
                      Cantidad final:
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

          {/* Vista Escritorio idéntica a la imagen 3 */}
          <div className="hidden md:block bg-zinc-900 rounded-2xl border border-zinc-800 shadow-sm overflow-x-auto p-2">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-zinc-800 text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-3 py-3 text-right font-medium">Inicial</th>
                  <th className="px-3 py-3 text-right font-medium">Compras</th>
                  <th className="px-3 py-3 text-right font-medium">Recibido</th>
                  <th className="px-3 py-3 text-right font-medium">Enviado</th>
                  <th className="px-3 py-3 text-right font-medium">Dañados</th>
                  <th className="px-3 py-3 text-right font-medium">Valor</th>
                  <th className="px-3 py-3 text-center font-medium">
                    Cantidad final
                  </th>
                  <th className="px-3 py-3 text-right font-medium">Vendidas</th>
                  <th className="px-4 py-3 text-right font-medium">
                    Total ventas
                  </th>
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
                      <td className="px-3 py-3 text-right text-zinc-200">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span>{line.entradas}</span>
                          <button
                            type="button"
                            title="Sumar compra/entrada rápida"
                            onClick={() => {
                              setAddingEntryId(line.productId);
                              setEntryAddVal('');
                            }}
                            className="p-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-emerald-400"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        {addingEntryId === line.productId && (
                          <div className="mt-1 flex justify-end gap-1">
                            <input
                              type="number"
                              autoFocus
                              value={entryAddVal}
                              onChange={(e) => setEntryAddVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitQuickEntryAdd(line);
                                }
                              }}
                              placeholder="+Cant"
                              className="w-16 text-right rounded bg-black border border-emerald-500 text-white text-xs px-1.5 py-0.5"
                            />
                            <button
                              type="button"
                              onClick={() => commitQuickEntryAdd(line)}
                              className="px-2 rounded bg-emerald-500 text-black text-xs font-bold"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-zinc-300">
                        {line.recibido ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right text-zinc-300">
                        {line.enviado ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right text-rose-400">
                        {line.danados}
                      </td>
                      <td className="px-3 py-3 text-right text-zinc-200">
                        {formatCOP(price)}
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
                      <td className="px-4 py-3 text-right font-bold text-amber-400">
                        {isCounted ? formatCOP(metrics.ventaTotal) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="px-4 py-3 border-t border-zinc-800 text-base font-extrabold text-amber-400 tabular-nums">
              Total del período: {formatCOP(totalPeriodo)}
            </div>
          </div>

          {/* Barra inferior: Fecha final | Cuenta (o Híbrido) | Cerrar inventario */}
          {onCloseInventory && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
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
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Cuenta</label>
                  <select
                    value={closeAccount}
                    onChange={(e) => setCloseAccount(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  >
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.nombre}>
                        {acc.nombre}
                      </option>
                    ))}
                    <option value="__HIBRIDO__">Híbrido (varias cuentas)</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold transition"
                >
                  Cerrar inventario
                </button>
              </div>

              {closeAccount === '__HIBRIDO__' && (
                <div className="bg-zinc-950 border border-amber-500/40 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-300">
                      Distribución Híbrida (ingresa el valor recibido en cada cuenta)
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        hybridAssignedTotal === totalPeriodo
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      Asignado: {formatCOP(hybridAssignedTotal)} / Total:{' '}
                      {formatCOP(totalPeriodo)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {activeAccounts.map((acc) => (
                      <div key={acc.id}>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          {acc.nombre}
                        </label>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={hybridSplits[acc.nombre] ?? ''}
                          onChange={(e) =>
                            setHybridSplits((prev) => ({
                              ...prev,
                              [acc.nombre]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-sm text-white tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
