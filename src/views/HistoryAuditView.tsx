import { useMemo, useState } from 'react';
import { Shield } from 'lucide-react';
import { calculateLineMetrics } from '../domain/accounting';
import type {
  AppDatabase,
  AuditLogEntry,
  InventoryCut,
  LocationId,
  Product,
} from '../domain/types';
import { formatCOP, LOCATION_THEMES } from '../theme/locations';

interface HistoryAuditViewProps {
  db?: AppDatabase;
  locationId?: LocationId;
  closedCuts: InventoryCut[];
  productsById: Record<string, Product>;
  auditLog: AuditLogEntry[];
  onDownloadCutExcel?: (cut: InventoryCut) => void;
  onAddAdjustment?: (
    closedCutId: string,
    descripcion: string,
    montoDelta: number
  ) => void;
}

type MovementKind = 'COMPRA' | 'VENTA' | 'GASTO' | 'TRASLADO';

interface LedgerRow {
  id: string;
  timestamp: string;
  kind: MovementKind;
  concept: string;
  subDetail?: string;
  cantidad: number | null;
  valorUnitario: number | null;
  valorTotal: number;
  medioPago: string;
  ingresos: number;
  salidas: number;
}

export function HistoryAuditView({
  db,
  closedCuts,
  productsById,
  auditLog,
}: HistoryAuditViewProps) {
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MovementKind>('all');

  const accounts = db?.accounts ?? [
    { id: 'acc-caja', nombre: 'Caja', tipo: 'caja' as const, activo: true, saldoInicial: 0 },
    { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
    { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
  ];

  const initialBalance = useMemo(() => {
    if (accountFilter === 'all') {
      return accounts.reduce((s, a) => s + (a.saldoInicial ?? 0), 0);
    }
    const found = accounts.find((a) => a.nombre === accountFilter);
    return found?.saldoInicial ?? 0;
  }, [accounts, accountFilter]);

  const { rowsWithBalance, totalIngresos, totalSalidas, currentBalance } = useMemo(() => {
    const raw: LedgerRow[] = [];

    // 1. Compras
    for (const p of db?.purchases ?? []) {
      const prod = productsById[p.productId];
      const total = p.cantidad * p.costoUnitario;
      raw.push({
        id: `pur-${p.id}`,
        timestamp: p.createdAt,
        kind: 'COMPRA',
        concept: prod?.nombre ?? p.productId,
        subDetail: `${LOCATION_THEMES[p.locationId].name} · Prov: ${p.supplierName}`,
        cantidad: p.cantidad,
        valorUnitario: p.costoUnitario,
        valorTotal: total,
        medioPago: p.cuentaPago,
        ingresos: 0,
        salidas: total,
      });
    }

    // 2. Ventas (por producto vendido o distribuido si fue Híbrido)
    for (const cut of closedCuts) {
      const cutTime = cut.closedAt ?? cut.openedAt;
      if (cut.pagosCierre && cut.pagosCierre.length > 0) {
        for (const p of cut.pagosCierre) {
          if (p.monto <= 0) continue;
          raw.push({
            id: `sale-${cut.id}-${p.cuentaNombre}`,
            timestamp: cutTime,
            kind: 'VENTA',
            concept: `Venta Inventario (${LOCATION_THEMES[cut.locationId].name})`,
            subDetail: 'Pago híbrido en cierre',
            cantidad: null,
            valorUnitario: null,
            valorTotal: p.monto,
            medioPago: p.cuentaNombre,
            ingresos: p.monto,
            salidas: 0,
          });
        }
        continue;
      }

      const medio = cut.cuentaCierre ?? 'Caja';
      for (const line of cut.lines) {
        const snap = cut.priceSnapshot?.[line.productId];
        const prod = productsById[line.productId];
        const costo = snap ? snap.costoCompra : (prod?.costoCompra ?? 0);
        const precio = snap ? snap.precioVenta : (prod?.preciosPorLocal[cut.locationId] ?? 0);
        const m = calculateLineMetrics(line, costo, precio);
        if (m.vendidas > 0) {
          raw.push({
            id: `sale-${cut.id}-${line.productId}`,
            timestamp: cutTime,
            kind: 'VENTA',
            concept: prod?.nombre ?? line.productId,
            subDetail: LOCATION_THEMES[cut.locationId].name,
            cantidad: m.vendidas,
            valorUnitario: precio,
            valorTotal: m.ventaTotal,
            medioPago: medio,
            ingresos: m.ventaTotal,
            salidas: 0,
          });
        }
      }
    }

    // 3. Gastos (de cierres y borradores activos)
    const allCuts = [
      ...closedCuts,
      ...(db ? Object.values(db.drafts).filter((d): d is InventoryCut => d !== null) : []),
    ];
    for (const cut of allCuts) {
      for (const g of cut.gastos) {
        const tipoLabel = g.tipo === 'turno' ? 'Gasto de Turno' : 'Gasto Admin / Personal';
        const pagadoInfo = g.pagadoA ? ` · Pagado a: ${g.pagadoA}` : '';
        const obsInfo = g.observaciones ? ` · Obs: ${g.observaciones}` : '';
        raw.push({
          id: `exp-${cut.id}-${g.id}`,
          timestamp: cut.closedAt ?? cut.openedAt,
          kind: 'GASTO',
          concept: g.concepto,
          subDetail: `${LOCATION_THEMES[cut.locationId].name} · ${tipoLabel}${pagadoInfo}${obsInfo}`,
          cantidad: null,
          valorUnitario: null,
          valorTotal: g.monto,
          medioPago: g.cuentaNombre ?? 'Caja',
          ingresos: 0,
          salidas: g.monto,
        });
      }
    }

    // 4. Traslados entre locales
    for (const t of db?.transfers ?? []) {
      const prod = productsById[t.productId];
      raw.push({
        id: `trf-${t.id}`,
        timestamp: t.createdAt,
        kind: 'TRASLADO',
        concept: prod?.nombre ?? t.productId,
        subDetail: `${LOCATION_THEMES[t.fromLocation].name} → ${LOCATION_THEMES[t.toLocation].name}`,
        cantidad: t.cantidad,
        valorUnitario: null,
        valorTotal: 0,
        medioPago: 'Traslado interno',
        ingresos: 0,
        salidas: 0,
      });
    }

    const filtered = raw
      .filter((r) =>
        accountFilter === 'all' ? true : r.medioPago === accountFilter
      )
      .filter((r) => (typeFilter === 'all' ? true : r.kind === typeFilter))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    let running = initialBalance;
    let sumIn = 0;
    let sumOut = 0;
    const withBal = filtered.map((r) => {
      running = running + r.ingresos - r.salidas;
      sumIn += r.ingresos;
      sumOut += r.salidas;
      return { ...r, saldoActual: running };
    });

    return {
      rowsWithBalance: withBal,
      totalIngresos: sumIn,
      totalSalidas: sumOut,
      currentBalance: running,
    };
  }, [db, closedCuts, productsById, accountFilter, typeFilter, initialBalance]);

  const kindBadgeClasses: Record<MovementKind, string> = {
    COMPRA: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    VENTA: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    GASTO: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    TRASLADO: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  };

  return (
    <section className="space-y-6">
      {/* Libro diario de movimientos a ancho completo */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-amber-400 flex items-center gap-2">
              <Shield className="w-5 h-5" />
              Libro diario de movimientos ({rowsWithBalance.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Compras, ventas, gastos y saldo acumulado por cuenta
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">Todas las cuentas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.nombre}>
                  {a.nombre}
                </option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | MovementKind)}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">Todos los movimientos</option>
              <option value="COMPRA">Compras</option>
              <option value="VENTA">Ventas</option>
              <option value="GASTO">Gastos</option>
              <option value="TRASLADO">Traslados</option>
            </select>
          </div>
        </div>

        {/* Resumen superior: Saldo Inicial | Ingresos | Salidas | Actual */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[11px] text-zinc-400 uppercase">Saldo Inicial</div>
            <div className="text-base font-bold text-white tabular-nums mt-0.5">
              {formatCOP(initialBalance)}
            </div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[11px] text-zinc-400 uppercase">Ingresos</div>
            <div className="text-base font-bold text-emerald-400 tabular-nums mt-0.5">
              {formatCOP(totalIngresos)}
            </div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="text-[11px] text-zinc-400 uppercase">Salidas</div>
            <div className="text-base font-bold text-rose-400 tabular-nums mt-0.5">
              {formatCOP(totalSalidas)}
            </div>
          </div>
          <div className="bg-zinc-900 border border-amber-500/40 rounded-xl p-3">
            <div className="text-[11px] text-amber-300 uppercase">Actual</div>
            <div className="text-base font-extrabold text-amber-400 tabular-nums mt-0.5">
              {formatCOP(currentBalance)}
            </div>
          </div>
        </div>

        <div className="bg-zinc-900 rounded-2xl border border-zinc-800 overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="bg-black text-zinc-400 uppercase border-b border-zinc-800">
              <tr>
                <th className="px-3 py-2.5">Movimiento</th>
                <th className="px-3 py-2.5">Producto / Concepto</th>
                <th className="px-2 py-2.5 text-right">Cant.</th>
                <th className="px-2 py-2.5 text-right">Valor Uni.</th>
                <th className="px-2 py-2.5 text-right">Valor Total</th>
                <th className="px-3 py-2.5">Medio de Pago</th>
                <th className="px-2 py-2.5 text-right text-emerald-400">Ingresos</th>
                <th className="px-2 py-2.5 text-right text-rose-400">Salidas</th>
                <th className="px-3 py-2.5 text-right text-amber-300">Actual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              <tr className="bg-zinc-950/60">
                <td colSpan={8} className="px-3 py-2 text-zinc-400 font-medium">
                  Saldo inicial ({accountFilter === 'all' ? 'Todas las cuentas' : accountFilter})
                </td>
                <td className="px-3 py-2 text-right font-bold text-white">
                  {formatCOP(initialBalance)}
                </td>
              </tr>
              {rowsWithBalance.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-zinc-400">
                    Sin movimientos de compras, ventas o gastos registrados todavía.
                  </td>
                </tr>
              ) : (
                rowsWithBalance.map((row) => (
                  <tr key={row.id} className="hover:bg-zinc-800/40">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold ${kindBadgeClasses[row.kind]}`}
                      >
                        {row.kind}
                      </span>
                      <div className="text-[10px] text-zinc-500 mt-0.5">
                        {new Date(row.timestamp).toLocaleDateString('es-CO', {
                          timeZone: 'America/Bogota',
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-zinc-100">{row.concept}</div>
                      {row.subDetail && (
                        <div className="text-[11px] text-zinc-400">{row.subDetail}</div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right text-zinc-200">
                      {row.cantidad !== null ? row.cantidad : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right text-zinc-300">
                      {row.valorUnitario !== null ? formatCOP(row.valorUnitario) : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-zinc-100">
                      {row.valorTotal > 0 ? formatCOP(row.valorTotal) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-300 whitespace-nowrap">
                      {row.medioPago}
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-emerald-400">
                      {row.ingresos > 0 ? formatCOP(row.ingresos) : ''}
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold text-rose-400">
                      {row.salidas > 0 ? formatCOP(row.salidas) : ''}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-amber-300">
                      {formatCOP(row.saldoActual)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bitácora compacta de auditoría */}
      {auditLog.length > 0 && (
        <div className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 space-y-2 max-h-52 overflow-y-auto">
          <h3 className="text-xs font-bold text-zinc-300 uppercase">
            Bitácora de Auditoría
          </h3>
          {auditLog.slice(0, 20).map((entry) => (
            <div
              key={entry.id}
              className="text-[11px] text-zinc-400 border-l-2 border-zinc-700 pl-2"
            >
              <span className="text-zinc-200 font-medium">{entry.summary}</span>
              <div>
                {new Date(entry.timestamp).toLocaleString('es-CO', {
                  timeZone: 'America/Bogota',
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
