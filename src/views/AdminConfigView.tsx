import { useState, type FormEvent } from 'react';
import {
  UserPlus,
  KeyRound,
  ArrowLeftRight,
  ShoppingCart,
  Users,
  Download,
  BarChart3,
  Landmark,
  Edit2,
} from 'lucide-react';
import { calculateCutSummary } from '../domain/accounting';
import { buildPeriodStatement } from '../domain/reports';
import type {
  AppDatabase,
  LocationId,
  PaymentAccount,
  ThirdParty,
  UserProfile,
  UserRole,
} from '../domain/types';
import { formatCOP, LOCATION_ORDER, LOCATION_THEMES } from '../theme/locations';

type AdminSubTab = 'resumen' | 'movimientos' | 'terceros' | 'usuarios';

interface AdminConfigViewProps {
  db: AppDatabase;
  currentUserRole: UserRole;
  activeLocation: LocationId;
  onCreateUser: (params: {
    email: string;
    password: string;
    nombre: string;
    role: UserRole;
    locationId: LocationId | 'all';
  }) => Promise<void>;
  onToggleUserActive: (userId: string) => void;
  onChangePassword: (newPassword: string) => Promise<void>;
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
  onAddThirdParty: (item: ThirdParty) => void;
  onSaveAccount?: (account: PaymentAccount, isNew: boolean) => void;
  onDeleteAccount?: (accountId: string) => void;
  onDownloadFullBackup: () => void;
}

export function AdminConfigView({
  db,
  currentUserRole,
  activeLocation,
  onCreateUser,
  onToggleUserActive,
  onChangePassword,
  onRegisterPurchase,
  onTransferStock,
  onAddThirdParty,
  onSaveAccount,
  onDeleteAccount,
  onDownloadFullBackup,
}: AdminConfigViewProps) {
  const activeAccounts = (db.accounts && db.accounts.length > 0
    ? db.accounts
    : [
        { id: 'acc-caja', nombre: 'Caja', tipo: 'caja' as const, activo: true },
        { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco' as const, activo: true },
        { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco' as const, activo: true },
      ]
  );

  const [subTab, setSubTab] = useState<AdminSubTab>(
    currentUserRole === 'admin' ? 'resumen' : 'terceros'
  );

  const [accEditing, setAccEditing] = useState<PaymentAccount | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'caja' | 'banco'>('banco');
  const [accInitialBalance, setAccInitialBalance] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('cajero');
  const [newLoc, setNewLoc] = useState<LocationId | 'all'>(activeLocation);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [pwd1, setPwd1] = useState('');
  const [pwd2, setPwd2] = useState('');

  const [purProdId, setPurProdId] = useState(db.products[0]?.id ?? '');
  const [purSupplier, setPurSupplier] = useState('');
  const [purQty, setPurQty] = useState('');
  const [purCost, setPurCost] = useState('');
  const [purAccount, setPurAccount] = useState(
    activeAccounts.find((a) => a.activo)?.nombre ?? 'Caja'
  );

  const [trfFrom, setTrfFrom] = useState<LocationId>('alcala');
  const [trfTo, setTrfTo] = useState<LocationId>('muelle_turistico');
  const [trfProdId, setTrfProdId] = useState(db.products[0]?.id ?? '');
  const [trfQty, setTrfQty] = useState('');

  const [tpName, setTpName] = useState('');
  const [tpType, setTpType] = useState<'proveedor' | 'cliente' | 'empleado'>('proveedor');
  const [tpDoc, setTpDoc] = useState('');
  const [tpPhone, setTpPhone] = useState('');

  const [reportLoc, setReportLoc] = useState<LocationId | 'all'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeDrafts, setIncludeDrafts] = useState(true);

  const productsById = Object.fromEntries(db.products.map((p) => [p.id, p]));
  const periodReport = buildPeriodStatement(db, {
    locationFilter: currentUserRole === 'admin' ? reportLoc : activeLocation,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    includeActiveDrafts: includeDrafts,
  });
  const maxProdSales = Math.max(1, ...periodReport.salesByProduct.map((p) => p.amount));
  const maxExpAmt = Math.max(1, ...periodReport.expensesByConcept.map((e) => e.amount));

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await onCreateUser({
        email: newEmail.trim(),
        password: newPass,
        nombre: newName.trim(),
        role: newRole,
        locationId: newRole === 'admin' ? 'all' : newLoc,
      });
      setMsg(`Usuario ${newEmail.trim()} creado exitosamente.`);
      setNewEmail('');
      setNewPass('');
      setNewName('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudo crear el usuario.');
    }
  };

  const handleChangePwd = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (pwd1.length < 8 || pwd1 !== pwd2) {
      setErr('Las contraseñas deben coincidir y tener mínimo 8 caracteres.');
      return;
    }
    try {
      await onChangePassword(pwd1);
      setMsg('Tu contraseña se actualizó correctamente.');
      setPwd1('');
      setPwd2('');
    } catch {
      setErr('Para cambiar la clave, cierra sesión, vuelve a entrar e inténtalo de nuevo.');
    }
  };

  const handlePurchase = (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const targetProd = purProdId || db.products[0]?.id;
    if (!targetProd) return;
    try {
      onRegisterPurchase({
        locationId: activeLocation,
        productId: targetProd,
        supplierName: purSupplier.trim() || 'Proveedor General',
        cantidad: Math.floor(Number(purQty)),
        costoUnitario: Number(purCost),
        cuentaPago: purAccount.trim() || 'Caja',
      });
      setMsg('Compra registrada y costo promedio actualizado.');
      setPurQty('');
      setPurCost('');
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
      setErr(error instanceof Error ? error.message : 'Error al enviar mercancía.');
    }
  };

  const handleAddTp = (e: FormEvent) => {
    e.preventDefault();
    if (!tpName.trim()) return;
    onAddThirdParty({
      id: `tp-${Date.now()}`,
      nombre: tpName.trim(),
      tipo: tpType,
      documento: tpDoc.trim() || undefined,
      telefono: tpPhone.trim() || undefined,
    });
    setTpName('');
    setTpDoc('');
    setTpPhone('');
  };

  const subTabs: Array<{ id: AdminSubTab; label: string; adminOnly?: boolean }> = [
    { id: 'resumen', label: 'Resumen y Gráficas', adminOnly: true },
    { id: 'terceros', label: 'Proveedores y Personal' },
    { id: 'usuarios', label: 'Cuentas, Usuarios y Clave' },
  ];

  return (
    <section className="space-y-5">
      {/* Sub-navegación ordenada */}
      <div className="flex flex-wrap gap-2 bg-zinc-900 border border-zinc-800 p-1.5 rounded-2xl w-fit">
        {subTabs
          .filter((t) => !t.adminOnly || currentUserRole === 'admin')
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                subTab === t.id
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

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

      {/* TAB 1: Resumen y Gráficas */}
      {subTab === 'resumen' && currentUserRole === 'admin' && (
        <div className="space-y-5">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-amber-400 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5" />
                  Resumen General de los 3 Locales
                </h2>
                <p className="text-xs text-zinc-400">
                  Estado en vivo de lo que lleva vendido y gastado cada punto hoy.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onDownloadFullBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  Descargar Copia (.json)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {LOCATION_ORDER.map((locId) => {
                const locTheme = LOCATION_THEMES[locId];
                const draft = db.drafts[locId];
                const sum = draft ? calculateCutSummary(draft, productsById) : null;
                return (
                  <div
                    key={locId}
                    className={`rounded-xl border p-4 bg-zinc-950 ${locTheme.accentBorder}`}
                  >
                    <div className={`text-sm font-bold ${locTheme.accentText}`}>
                      {locTheme.name}
                    </div>
                    <div className="mt-2 space-y-1 text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Ventas actuales:</span>
                        <strong className="text-white">
                          {formatCOP(sum?.totalVentas ?? 0)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Gastos de caja:</span>
                        <strong className="text-rose-300">
                          {formatCOP(sum?.totalGastosTurno ?? 0)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Ganancia neta:</span>
                        <strong className="text-emerald-400">
                          {formatCOP(sum?.utilidadNeta ?? 0)}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-amber-400" />
                  Estadísticas por Fechas
                </h2>
                <p className="text-xs text-zinc-400">
                  Productos más vendidos y gastos por concepto.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={reportLoc}
                  onChange={(e) => setReportLoc(e.target.value as LocationId | 'all')}
                  className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                >
                  <option value="all">Todos los locales</option>
                  <option value="alcala">Alkalá</option>
                  <option value="muelle_turistico">Muelle Turístico</option>
                  <option value="muelle_abajo">Muelle Abajo</option>
                </select>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                />
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                />
                <label className="inline-flex items-center gap-1.5 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={includeDrafts}
                    onChange={(e) => setIncludeDrafts(e.target.checked)}
                  />
                  Cortes abiertos
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Productos Más Vendidos
                </h3>
                {periodReport.salesByProduct.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aún no hay ventas en este periodo.</p>
                ) : (
                  periodReport.salesByProduct.map((item) => (
                    <div key={item.name} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-zinc-200 truncate">{item.name} ({item.units} u.)</span>
                        <strong className="text-amber-300 tabular-nums">{formatCOP(item.amount)}</strong>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full"
                          style={{ width: `${Math.round((item.amount / maxProdSales) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400">
                  Resumen de Gastos por Concepto
                </h3>
                {periodReport.expensesByConcept.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aún no hay gastos en este periodo.</p>
                ) : (
                  periodReport.expensesByConcept.map((item) => (
                    <div key={item.concept} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-zinc-200 truncate">{item.concept}</span>
                        <strong className="text-rose-300 tabular-nums">{formatCOP(item.amount)}</strong>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full"
                          style={{ width: `${Math.round((item.amount / maxExpAmt) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Compras y Traslados */}
      {subTab === 'movimientos' && (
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
                  <label className="block text-xs text-zinc-400 mb-1">Cantidad comprada</label>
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
                  <label className="block text-xs text-zinc-400 mb-1">Costo por unidad ($)</label>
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
                  <input
                    type="text"
                    value={purSupplier}
                    onChange={(e) => setPurSupplier(e.target.value)}
                    placeholder="Ej. Bavaria"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">¿De qué cuenta sale el pago?</label>
                  <select
                    value={purAccount}
                    onChange={(e) => setPurAccount(e.target.value)}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  >
                    {activeAccounts
                      .filter((a) => a.activo)
                      .map((acc) => (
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
      )}

      {/* TAB 3: Proveedores y Personal */}
      {subTab === 'terceros' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-400" />
              Directorio de Proveedores, Empleados y Clientes
            </h2>
            <p className="text-xs text-zinc-400">
              Guarda los contactos frecuentes del negocio en un solo lugar.
            </p>
          </div>
          <form onSubmit={handleAddTp} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">Nombre completo o empresa</label>
              <input
                type="text"
                value={tpName}
                onChange={(e) => setTpName(e.target.value)}
                placeholder="Ej. Bavaria S.A."
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">NIT o Cédula</label>
              <input
                type="text"
                value={tpDoc}
                onChange={(e) => setTpDoc(e.target.value)}
                placeholder="Ej. 860005224-1"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Tipo</label>
              <select
                value={tpType}
                onChange={(e) =>
                  setTpType(e.target.value as 'proveedor' | 'cliente' | 'empleado')
                }
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
              >
                <option value="proveedor">Proveedor</option>
                <option value="empleado">Empleado / Cantinero</option>
                <option value="cliente">Cliente</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tpPhone}
                onChange={(e) => setTpPhone(e.target.value)}
                placeholder="Celular"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold shrink-0"
              >
                Guardar
              </button>
            </div>
          </form>
          {(db.thirdParties ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-800">
              {(db.thirdParties ?? []).map((tp) => (
                <span
                  key={tp.id}
                  className="text-xs px-3 py-1.5 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200"
                >
                  <strong>{tp.nombre}</strong> · {tp.tipo}
                  {tp.documento ? ` · NIT/CC: ${tp.documento}` : ''}
                  {tp.telefono ? ` · Tel: ${tp.telefono}` : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Cuentas, Usuarios y Contraseña */}
      {subTab === 'usuarios' && (
        <div className="space-y-6">
          {currentUserRole === 'admin' && onSaveAccount && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-amber-400" />
                  Cuentas y Bancos (Caja, Nequi, Bancolombia)
                </h2>
                <p className="text-xs text-zinc-400">
                  Crea o edita las cuentas de donde sale el dinero para gastos y compras.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!accName.trim()) return;
                  const payload: PaymentAccount = {
                    id: accEditing?.id ?? `acc-${Date.now()}`,
                    nombre: accName.trim(),
                    tipo: accType,
                    activo: accEditing ? accEditing.activo : true,
                    saldoInicial: Math.max(0, Number(accInitialBalance) || 0),
                  };
                  onSaveAccount(payload, !accEditing);
                  setAccEditing(null);
                  setAccName('');
                  setAccType('banco');
                  setAccInitialBalance('');
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-5">
                  <label className="block text-xs text-zinc-400 mb-1">Nombre de la cuenta</label>
                  <input
                    type="text"
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    placeholder="Ej. Nequi, Bancolombia, Daviplata, Caja"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs text-zinc-400 mb-1">Tipo</label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as 'caja' | 'banco')}
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  >
                    <option value="caja">Caja (Efectivo)</option>
                    <option value="banco">Banco / Billetera</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Saldo inicial</label>
                  <input
                    type="number"
                    min={0}
                    value={accInitialBalance}
                    onChange={(e) => setAccInitialBalance(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2 flex gap-2">
                  <button
                    type="submit"
                    className="w-full px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
                  >
                    {accEditing ? 'Guardar' : 'Agregar Cuenta'}
                  </button>
                  {accEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccEditing(null);
                        setAccName('');
                        setAccInitialBalance('');
                      }}
                      className="px-3 py-2 rounded-xl border border-zinc-700 text-xs text-zinc-300"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left tabular-nums">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Cuenta</th>
                      <th className="px-3 py-2.5 font-medium">Tipo</th>
                      <th className="px-3 py-2.5 font-medium">Saldo inicial</th>
                      <th className="px-3 py-2.5 text-right font-medium">Saldo actual</th>
                      <th className="px-4 py-2.5 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {activeAccounts.map((acc) => {
                      const saldoInicial = acc.saldoInicial ?? 0;
                      const ingresosCierres = db.closedCuts.reduce((sum, c) => {
                        if (c.pagosCierre && c.pagosCierre.length > 0) {
                          const match = c.pagosCierre
                            .filter((p) => p.cuentaNombre === acc.nombre)
                            .reduce((s, p) => s + p.monto, 0);
                          return sum + match;
                        }
                        if (c.cuentaCierre === acc.nombre) {
                          return sum + calculateCutSummary(c, productsById).totalVentas;
                        }
                        return sum;
                      }, 0);
                      const egresosCompras = (db.purchases ?? [])
                        .filter((p) => p.cuentaPago === acc.nombre)
                        .reduce((sum, p) => sum + p.cantidad * p.costoUnitario, 0);
                      const allCuts = [
                        ...db.closedCuts,
                        ...Object.values(db.drafts).filter((d): d is NonNullable<typeof d> => d !== null),
                      ];
                      const egresosGastos = allCuts
                        .flatMap((c) => c.gastos)
                        .filter((g) => (g.cuentaNombre ?? 'Caja') === acc.nombre)
                        .reduce((sum, g) => sum + g.monto, 0);
                      const saldoActual =
                        saldoInicial + ingresosCierres - egresosCompras - egresosGastos;

                      return (
                        <tr key={acc.id} className="hover:bg-zinc-900/50">
                          <td className="px-4 py-2.5">
                            <span
                              className={`font-semibold ${
                                acc.activo ? 'text-white' : 'text-zinc-500 line-through'
                              }`}
                            >
                              {acc.nombre}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-zinc-400 capitalize">
                            {acc.tipo === 'caja' ? 'Caja' : 'Banco'}
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              min={0}
                              aria-label={`Saldo inicial ${acc.nombre}`}
                              value={saldoInicial}
                              onChange={(e) => {
                                const nextVal = Math.max(0, Number(e.target.value) || 0);
                                onSaveAccount({ ...acc, saldoInicial: nextVal }, false);
                              }}
                              className="w-28 rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-xs text-white tabular-nums"
                            />
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-bold ${
                              saldoActual >= 0 ? 'text-white' : 'text-rose-400'
                            }`}
                          >
                            {formatCOP(saldoActual)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setAccEditing(acc);
                                  setAccName(acc.nombre);
                                  setAccType(acc.tipo);
                                  setAccInitialBalance(String(saldoInicial));
                                }}
                                title="Editar cuenta"
                                className="text-amber-400 hover:text-amber-300"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveAccount({ ...acc, activo: !acc.activo }, false)
                                }
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                  acc.activo
                                    ? 'bg-emerald-950 text-emerald-300'
                                    : 'bg-rose-950 text-rose-300'
                                }`}
                              >
                                {acc.activo ? 'Activa' : 'Inactiva'}
                              </button>
                              {onDeleteAccount && activeAccounts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteAccount(acc.id)}
                                  className="text-rose-400 hover:text-rose-300 font-semibold"
                                >
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-400" />
                Cambiar Mi Contraseña
              </h2>
              <p className="text-xs text-zinc-400">
                Actualiza la clave con la que entras al sistema.
              </p>
            </div>
            <form onSubmit={handleChangePwd} className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Nueva contraseña</label>
                <input
                  type="password"
                  minLength={8}
                  value={pwd1}
                  onChange={(e) => setPwd1(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Confirmar contraseña</label>
                <input
                  type="password"
                  minLength={8}
                  value={pwd2}
                  onChange={(e) => setPwd2(e.target.value)}
                  placeholder="Repite la nueva contraseña"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
              >
                Actualizar Contraseña
              </button>
            </form>
          </div>

          {currentUserRole === 'admin' && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-amber-400" />
                  Crear Nuevo Usuario
                </h2>
                <p className="text-xs text-zinc-400">
                  Dale acceso a un cajero, bartender o administrador para su local.
                </p>
              </div>
              <form onSubmit={handleCreateUser} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Nombre completo</label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ej. Juan Sebastián"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Correo de acceso</label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="correo@ejemplo.com"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Contraseña</label>
                    <input
                      type="password"
                      minLength={8}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="Mín. 8 caracteres"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Cargo / Rol</label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                    >
                      <option value="cajero">Cajero</option>
                      <option value="bartender">Bartender</option>
                      <option value="mesero">Mesero</option>
                      <option value="bodega">Bodega</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Establecimiento</label>
                    <select
                      value={newRole === 'admin' ? 'all' : newLoc}
                      disabled={newRole === 'admin'}
                      onChange={(e) => setNewLoc(e.target.value as LocationId)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white disabled:opacity-50"
                    >
                      <option value="alcala">Alkalá</option>
                      <option value="muelle_turistico">Muelle Turístico</option>
                      <option value="muelle_abajo">Muelle Abajo</option>
                      <option value="all">Todos</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
                >
                  Crear Usuario
                </button>
              </form>

              {(db.users ?? []).length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-zinc-800">
                  {(db.users as UserProfile[]).map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between text-xs bg-zinc-950 border border-zinc-800 px-3 py-2 rounded-lg"
                    >
                      <div>
                        <strong className="text-white">{u.nombre}</strong> ({u.email}) —{' '}
                        <span className="text-amber-300 uppercase">{u.role}</span> ·{' '}
                        {u.locationId}
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleUserActive(u.id)}
                        className={`px-2 py-0.5 rounded font-semibold ${
                          u.activo
                            ? 'bg-emerald-950 text-emerald-300'
                            : 'bg-rose-950 text-rose-300'
                        }`}
                      >
                        {u.activo ? 'Activo' : 'Inactivo'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      )}
    </section>
  );
}
