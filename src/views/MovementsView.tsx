import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeftRight, ShoppingCart, ListOrdered } from 'lucide-react';
import type {
  AppDatabase,
  LocationId,
  PaymentAccount,
} from '../domain/types';
import { formatCOP, LOCATION_THEMES } from '../theme/locations';

interface MovementsViewProps {
  db: AppDatabase;
  activeLocation: LocationId;
  onRegisterPurchase: (params: {
    locationId: LocationId;
    productId: string;
    supplierName: string;
    cantidad: number;
    costoUnitario: number;
    cuentaPago: string;
  }) => void;
  onTransferStock: (params: {
    fromLocation: LocationId;
    toLocation: LocationId;
    productId: string;
    cantidad: number;
  }) => void;
}

const DEFAULT_ACCOUNTS: PaymentAccount[] = [
  { id: 'acc-caja', nombre: 'Caja', tipo: 'caja', activo: true },
  { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco', activo: true },
  { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco', activo: true },
];

export function MovementsView({
  db,
  activeLocation,
  onRegisterPurchase,
  onTransferStock,
}: MovementsViewProps) {
  const activeAccounts = (
    db.accounts && db.accounts.length > 0 ? db.accounts : DEFAULT_ACCOUNTS
  ).filter((a) => a.activo);

  const suppliers = useMemo(
    () => (db.thirdParties ?? []).filter((t) => t.tipo === 'proveedor'),
    [db.thirdParties]
  );

  const [purProdId, setPurProdId] = useState(db.products[0]?.id ?? '');
  const [purSupplier, setPurSupplier] = useState(suppliers[0]?.nombre ?? '');
  const [purCustomSupplier, setPurCustomSupplier] = useState('');
  const [purQty, setPurQty] = useState('');
  const [purCost, setPurCost] = useState('');
  const [purAccount, setPurAccount] = useState(
    activeAccounts[0]?.nombre ?? 'Caja'
  );

  const [trfFrom, setTrfFrom] = useState<LocationId>('alcala');
  const [trfTo, setTrfTo] = useState<LocationId>('muelle_turistico');
  const [trfProdId, setTrfProdId] = useState(db.products[0]?.id ?? '');
  const [trfQty, setTrfQty] = useState('');

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const productsById = useMemo(
    () => Object.fromEntries(db.products.map((p) => [p.id, p])),
    [db.products]
  );

  // Lista unificada en orden cronológico con número consecutivo (#1, #2, ...)
  const chronologicalList = useMemo(() => {
    const purchases = (db.purchases ?? []).map((p) => ({
      id: p.id,
      kind: 'compra' as const,
      createdAt: p.createdAt,
      productName: productsById[p.productId]?.nombre ?? p.productId,
      cantidad: p.cantidad,
      detail: `${LOCATION_THEMES[p.locationId].name} · Prov: ${p.supplierName} · ${formatCOP(
        p.costoUnitario
      )} c/u (${p.cuentaPago})`,
      totalMoney: p.cantidad * p.costoUnitario,
    }));

    const transfers = (db.transfers ?? []).map((t) => ({
      id: t.id,
      kind: 'traslado' as const,
      createdAt: t.createdAt,
      productName: productsById[t.productId]?.nombre ?? t.productId,
      cantidad: t.cantidad,
      detail: `${LOCATION_THEMES[t.fromLocation].name} → ${
        LOCATION_THEMES[t.toLocation].name
      } · Por: ${t.createdBy}`,
      totalMoney: null as number | null,
    }));

    const asc = [...purchases, ...transfers].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
    return asc.map((item, idx) => ({
      ...item,
      consecutive: idx + 1,
    }));
  }, [db.purchases, db.transfers, productsById]);

  const handlePurchase = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const targetProd = purProdId || db.products[0]?.id;
    if (!targetProd) return;
    try {
      const resolvedSupplier =
        purSupplier === '__otro__'
          ? purCustomSupplier.trim() || 'Proveedor General'
          : purSupplier || suppliers[0]?.nombre || 'Proveedor General';
      onRegisterPurchase({
        locationId: activeLocation,
        productId: targetProd,
        supplierName: resolvedSupplier,
        cantidad: Math.floor(Number(purQty)),
        costoUnitario: Number(purCost),
        cuentaPago: purAccount || 'Caja',
      });
      setMsg('Compra registrada y costo promedio actualizado.');
      setPurQty('');
      setPurCost('');
      setPurCustomSupplier('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Error registrando compra.');
    }
  };

  const handleTransfer = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const targetProd = trfProdId || db.products[0]?.id;
    if (!targetProd) return;
    try {
      onTransferStock({
        fromLocation: trfFrom,
        toLocation: trfTo,
        productId: targetProd,
        cantidad: Math.floor(Number(trfQty)),
      });
      setMsg('Mercancía enviada correctamente entre locales.');
      setTrfQty('');
    } catch (error) {
      setErr(
        error instanceof Error ? error.message : 'Error al enviar mercancía.'
      );
    }
  };

  return (
    <section className="space-y-6">
      {msg && (
        <div className="rounded-xl bg-emerald-950/70 border border-emerald-700 px-4 py-2.5 text-sm text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-700 px-4 py-2.5 text-sm text-rose-200">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-400" />
              Registrar Compra de Mercancía
            </h2>
            <p className="text-xs text-zinc-400">
              Suma unidades al inventario del local activo y actualiza el costo promedio.
            </p>
          </div>
          <form onSubmit={handlePurchase} className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Producto</label>
              <select
                value={purProdId || db.products[0]?.id || ''}
                onChange={(e) => setPurProdId(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
              >
                {db.products.length === 0 ? (
                  <option value="">Primero agrega productos en Catálogo</option>
                ) : (
                  db.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} (Costo: {formatCOP(p.costoCompra)})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Cantidad comprada
                </label>
                <input
                  type="number"
                  min={1}
                  value={purQty}
                  onChange={(e) => setPurQty(e.target.value)}
                  placeholder="Ej. 24"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Costo por unidad ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={purCost}
                  onChange={(e) => setPurCost(e.target.value)}
                  placeholder="Ej. 2200"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white tabular-nums"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Proveedor</label>
                <select
                  value={purSupplier || (suppliers[0]?.nombre ?? '__otro__')}
                  onChange={(e) => setPurSupplier(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.nombre}>
                      {s.nombre}
                      {s.documento ? ` (${s.documento})` : ''}
                    </option>
                  ))}
                  <option value="__otro__">Otro (escribir nombre)...</option>
                </select>
                {(purSupplier === '__otro__' || suppliers.length === 0) && (
                  <input
                    type="text"
                    value={purCustomSupplier}
                    onChange={(e) => setPurCustomSupplier(e.target.value)}
                    placeholder="Nombre del proveedor"
                    className="mt-2 w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  ¿De qué cuenta sale el pago?
                </label>
                <select
                  value={purAccount}
                  onChange={(e) => setPurAccount(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.nombre}>
                      {acc.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={db.products.length === 0}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-bold disabled:opacity-50"
            >
              Guardar Compra
            </button>
          </form>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-sky-400" />
              Enviar Mercancía a Otro Local
            </h2>
            <p className="text-xs text-zinc-400">
              Descuenta del local que envía y suma automáticamente al local que recibe.
            </p>
          </div>
          <form onSubmit={handleTransfer} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Sale de</label>
                <select
                  value={trfFrom}
                  onChange={(e) => setTrfFrom(e.target.value as LocationId)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                >
                  <option value="alcala">Alkalá</option>
                  <option value="muelle_turistico">Muelle Turístico</option>
                  <option value="muelle_abajo">Muelle Abajo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Llega a</label>
                <select
                  value={trfTo}
                  onChange={(e) => setTrfTo(e.target.value as LocationId)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                >
                  <option value="alcala">Alkalá</option>
                  <option value="muelle_turistico">Muelle Turístico</option>
                  <option value="muelle_abajo">Muelle Abajo</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Producto</label>
                <select
                  value={trfProdId || db.products[0]?.id || ''}
                  onChange={(e) => setTrfProdId(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                >
                  {db.products.length === 0 ? (
                    <option value="">Sin productos</option>
                  ) : (
                    db.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Cantidad</label>
                <input
                  type="number"
                  min={1}
                  value={trfQty}
                  onChange={(e) => setTrfQty(e.target.value)}
                  placeholder="Ej. 12"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white tabular-nums"
                  required
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={db.products.length === 0}
              className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-sm font-bold disabled:opacity-50"
            >
              Enviar Mercancía
            </button>
          </form>
        </div>
      </div>

      {/* Lista consecutiva en orden cronológico */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-amber-400 flex items-center gap-2">
            <ListOrdered className="w-5 h-5" />
            Registro Consecutivo de Compras y Traslados ({chronologicalList.length})
          </h2>
          <span className="text-xs text-zinc-400">Orden cronológico</span>
        </div>

        {chronologicalList.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Aún no hay compras ni traslados registrados.
          </p>
        ) : (
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-zinc-800 text-xs text-zinc-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">N°</th>
                  <th className="px-3 py-2.5 font-medium">Fecha y Hora</th>
                  <th className="px-3 py-2.5 font-medium">Tipo</th>
                  <th className="px-3 py-2.5 font-medium">Producto</th>
                  <th className="px-3 py-2.5 text-right font-medium">Cant.</th>
                  <th className="px-4 py-2.5 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 tabular-nums">
                {chronologicalList.map((row) => (
                  <tr key={row.id} className="hover:bg-zinc-900/50">
                    <td className="px-4 py-2.5 font-bold text-amber-400">
                      #{String(row.consecutive).padStart(3, '0')}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-zinc-400 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString('es-CO', {
                        timeZone: 'America/Bogota',
                      })}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          row.kind === 'compra'
                            ? 'bg-emerald-950 text-emerald-300'
                            : 'bg-sky-950 text-sky-300'
                        }`}
                      >
                        {row.kind === 'compra' ? 'Compra' : 'Traslado'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-white">
                      {row.productName}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-zinc-100">
                      {row.cantidad}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-zinc-300">
                      {row.detail}
                      {row.totalMoney !== null && (
                        <span className="ml-2 font-bold text-emerald-400">
                          · Total: {formatCOP(row.totalMoney)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
