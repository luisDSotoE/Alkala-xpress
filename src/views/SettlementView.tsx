import { useState } from 'react';
import { Download } from 'lucide-react';
import { buildPeriodStatement } from '../domain/reports';
import type {
  AppDatabase,
  InventoryCut,
  LocationId,
  Product,
} from '../domain/types';
import { formatCOP, LOCATION_THEMES } from '../theme/locations';

interface SettlementViewProps {
  cut: InventoryCut;
  db?: AppDatabase;
  productsById: Record<string, Product>;
  onUpdateBaseCaja?: (amount: number) => void;
  onSetTotalCash?: (amount: number) => void;
  onSetTotalTransfers?: (amount: number) => void;
  onCloseCut?: () => void;
  onDownloadExcel: () => void;
}

export function SettlementView({
  cut,
  db,
  productsById,
  onDownloadExcel,
}: SettlementViewProps) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reportLoc, setReportLoc] = useState<LocationId | 'all'>(cut.locationId);

  const theme = LOCATION_THEMES[cut.locationId];

  const fallbackDb: AppDatabase = db ?? {
    version: 1,
    revision: 1,
    updatedAt: cut.openedAt,
    products: Object.values(productsById),
    drafts: {
      alcala: cut.locationId === 'alcala' ? cut : null,
      muelle_turistico: cut.locationId === 'muelle_turistico' ? cut : null,
      muelle_abajo: cut.locationId === 'muelle_abajo' ? cut : null,
    },
    closedCuts: [],
    auditLog: [],
  };

  const periodReport = buildPeriodStatement(fallbackDb, {
    locationFilter: reportLoc,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    includeActiveDrafts: true,
  });

  const hasProductsWithoutCost = fallbackDb.products.some(
    (p) => p.activo && p.costoCompra === 0
  );

  return (
    <section className="space-y-5">
      <div className="bg-zinc-900 border border-zinc-800 text-white rounded-2xl shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-amber-400">
              Estado de resultados
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {theme.name}
              {hasProductsWithoutCost
                ? ' · Hay productos sin costo: la utilidad puede verse más alta de lo real.'
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadExcel}
            className="py-2 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-4 h-4" />
            Descargar Excel (.xlsx)
          </button>
        </div>

        {/* Barra de filtros idéntica a la imagen */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Desde</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Hasta</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Ver</label>
            <select
              value={reportLoc}
              onChange={(e) => setReportLoc(e.target.value as LocationId | 'all')}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-sm text-white"
            >
              <option value="all">Todos los locales (Consolidado)</option>
              <option value="alcala">Alkalá</option>
              <option value="muelle_turistico">Muelle Turístico</option>
              <option value="muelle_abajo">Muelle Abajo</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold transition"
          >
            Filtrar / Limpiar
          </button>
        </div>

        {/* Tabla Cuenta | Valor */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-800 text-xs text-zinc-400">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Cuenta</th>
                <th className="px-4 py-3 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80 tabular-nums">
              <tr>
                <td className="px-4 py-3 font-bold text-white">
                  Ingresos por ventas
                </td>
                <td className="px-4 py-3 text-right font-bold text-white">
                  {formatCOP(periodReport.totalVentas)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-zinc-300">(−) Costo de ventas</td>
                <td className="px-4 py-3 text-right text-zinc-200">
                  {formatCOP(periodReport.totalCostoVenta)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-bold text-white">Utilidad bruta</td>
                <td className="px-4 py-3 text-right font-bold text-white">
                  {formatCOP(periodReport.utilidadBruta)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-zinc-300">(−) Total gastos</td>
                <td className="px-4 py-3 text-right text-zinc-200">
                  {formatCOP(
                    periodReport.totalGastosTurno +
                      periodReport.totalGastosAdminPersonal +
                      periodReport.totalPerdidaMermas
                  )}
                </td>
              </tr>
              <tr className="bg-zinc-900/50">
                <td className="px-4 py-3 font-bold text-white">
                  Utilidad del período
                </td>
                <td
                  className={`px-4 py-3 text-right font-extrabold ${
                    periodReport.utilidadNeta >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {formatCOP(periodReport.utilidadNeta)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
