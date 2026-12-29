import { useState, type FormEvent } from 'react';
import { AlertTriangle, Receipt, Trash2, Plus } from 'lucide-react';
import type {
  DamageReason,
  DamagedItem,
  ExpenseItem,
  InventoryCut,
  PaymentAccount,
  Product,
  ThirdParty,
} from '../domain/types';
import { formatCOP } from '../theme/locations';

interface DamagedExpensesViewProps {
  cut: InventoryCut;
  products: Product[];
  accounts?: PaymentAccount[];
  thirdParties?: ThirdParty[];
  onAddDamaged: (item: DamagedItem) => void;
  onRemoveDamaged: (id: string) => void;
  onAddExpense: (item: ExpenseItem) => void;
  onRemoveExpense: (id: string) => void;
}

const DAMAGE_REASONS: Array<{ id: DamageReason; label: string }> = [
  { id: 'explotada_frio', label: 'Explotada por frío' },
  { id: 'pico_partido', label: 'Pico partido al destapar' },
  { id: 'sin_gas', label: 'Soda sin gas / defectuosa' },
  { id: 'vencido', label: 'Fecha vencida' },
  { id: 'otro', label: 'Otro daño' },
];

const DEFAULT_ACCOUNTS: PaymentAccount[] = [
  { id: 'acc-caja', nombre: 'Caja', tipo: 'caja', activo: true },
  { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco', activo: true },
  { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco', activo: true },
];

const SUGGESTED_EXPENSE_CONCEPTS = [
  'Empleados',
  'Limpieza',
  'Pérdidas',
  'Mantenimiento',
  'Aseo',
  'Electricidad',
  'Agua',
  'Impuestos',
];

export function DamagedExpensesView({
  cut,
  products,
  accounts,
  thirdParties = [],
  onAddDamaged,
  onRemoveDamaged,
  onAddExpense,
  onRemoveExpense,
}: DamagedExpensesViewProps) {
  const activeAccounts = (accounts && accounts.length > 0 ? accounts : DEFAULT_ACCOUNTS).filter(
    (a) => a.activo
  );

  const [dmgProductId, setDmgProductId] = useState(products[0]?.id ?? '');
  const [dmgQty, setDmgQty] = useState('1');
  const [dmgReason, setDmgReason] = useState<DamageReason>('explotada_frio');
  const [dmgNote, setDmgNote] = useState('');

  const [expConcept, setExpConcept] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expAccountId, setExpAccountId] = useState(activeAccounts[0]?.id ?? 'acc-caja');
  const [expPayeeSelect, setExpPayeeSelect] = useState('');
  const [expPayeeCustom, setExpPayeeCustom] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const productsById = Object.fromEntries(products.map((p) => [p.id, p]));

  const handleAddDamaged = (e: FormEvent) => {
    e.preventDefault();
    const qty = Math.floor(Number(dmgQty));
    const targetProductId = dmgProductId || products[0]?.id;
    if (!targetProductId || !Number.isFinite(qty) || qty < 1) return;

    onAddDamaged({
      id: `dmg-${Date.now()}`,
      productId: targetProductId,
      cantidad: qty,
      motivo: dmgReason,
      nota: dmgNote.trim() || undefined,
    });
    setDmgQty('1');
    setDmgNote('');
  };

  const handleAddExpense = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmount);
    if (!expConcept.trim() || !Number.isFinite(amount) || amount < 0) return;

    const selectedAcc =
      activeAccounts.find((a) => a.id === expAccountId) ?? activeAccounts[0];
    const resolvedPayee = (
      thirdParties.length > 0 && expPayeeSelect && expPayeeSelect !== '__OTRO__'
        ? expPayeeSelect
        : expPayeeCustom
    ).trim();

    onAddExpense({
      id: `exp-${Date.now()}`,
      concepto: expConcept.trim(),
      monto: amount,
      tipo: selectedAcc?.tipo === 'caja' ? 'turno' : 'administrativo',
      cuentaNombre: selectedAcc?.nombre ?? 'Caja',
      pagadoA: resolvedPayee || undefined,
      observaciones: expNotes.trim() || undefined,
    });
    setExpConcept('');
    setExpAmount('');
    setExpPayeeSelect('');
    setExpPayeeCustom('');
    setExpNotes('');
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Bloque Izquierdo: Productos Dañados */}
      <div className="bg-rose-950/25 border border-rose-900/60 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-rose-300">
          <AlertTriangle className="w-5 h-5" />
          <div>
            <h2 className="font-bold text-base">Productos Dañados (Mermas)</h2>
            <p className="text-xs text-rose-300/80">
              Se descuentan del inventario sin cobrárselos al cantinero.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddDamaged} className="space-y-3 bg-zinc-900 p-4 rounded-xl border border-rose-900/50">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              aria-label="Producto dañado"
              value={dmgProductId || products[0]?.id || ''}
              onChange={(e) => setDmgProductId(e.target.value)}
              className="sm:col-span-2 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100 px-3 py-2 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
            <input
              aria-label="Cantidad dañada"
              type="number"
              min={1}
              value={dmgQty}
              onChange={(e) => setDmgQty(e.target.value)}
              className="rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100 px-3 py-2 text-sm tabular-nums"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              aria-label="Motivo daño"
              value={dmgReason}
              onChange={(e) => setDmgReason(e.target.value as DamageReason)}
              className="rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100 px-3 py-2 text-sm"
            >
              {DAMAGE_REASONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={dmgNote}
              onChange={(e) => setDmgNote(e.target.value)}
              placeholder="Nota opcional (ej. nevera atrás)"
              className="rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Registrar Merma
          </button>
        </form>

        <div className="space-y-2">
          {cut.mermas.map((m) => (
            <div
              key={m.id}
              className="bg-zinc-900 border border-rose-900/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-sm"
            >
              <div>
                <span className="font-semibold text-zinc-100">
                  {m.cantidad}× {productsById[m.productId]?.nombre ?? m.productId}
                </span>
                <span className="ml-2 text-xs text-rose-300 bg-rose-950 px-2 py-0.5 rounded">
                  {m.motivo}
                </span>
                {m.nota && (
                  <p className="text-xs text-zinc-400 mt-0.5">{m.nota}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemoveDamaged(m.id)}
                className="p-1.5 text-zinc-500 hover:text-rose-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Bloque Derecho: Gastos */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-amber-400">
          <Receipt className="w-5 h-5" />
          <div>
            <h2 className="font-bold text-base">Gastos del Negocio</h2>
            <p className="text-xs text-zinc-400">
              Selecciona el concepto y la cuenta de donde sale el dinero (Caja, Nequi, Bancolombia).
            </p>
          </div>
        </div>

        <form onSubmit={handleAddExpense} className="space-y-3 bg-zinc-950 p-4 rounded-xl border border-zinc-800">
          <div className="flex flex-wrap gap-1">
            {SUGGESTED_EXPENSE_CONCEPTS.map((concept) => (
              <button
                key={concept}
                type="button"
                onClick={() => setExpConcept(concept)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                  expConcept === concept
                    ? 'bg-amber-500 text-zinc-950 font-bold'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {concept}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={expConcept}
            onChange={(e) => setExpConcept(e.target.value)}
            placeholder="Concepto del gasto (ej. Hielo, Pago turno)"
            className="w-full rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              aria-label="Monto gasto"
              type="number"
              min={0}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Monto ($)"
              className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm tabular-nums"
              required
            />
            <select
              aria-label="Cuenta de pago"
              value={expAccountId}
              onChange={(e) => setExpAccountId(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 px-3 py-2 text-sm"
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  Sale de: {acc.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {thirdParties.length > 0 ? (
              <select
                aria-label="Pagado a"
                value={expPayeeSelect}
                onChange={(e) => setExpPayeeSelect(e.target.value)}
                className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 px-3 py-2 text-sm"
              >
                <option value="">Pagado a (opcional)...</option>
                {thirdParties.map((tp) => (
                  <option key={tp.id} value={tp.nombre}>
                    {tp.nombre} ({tp.tipo})
                  </option>
                ))}
                <option value="__OTRO__">Otro (escribir nombre)</option>
              </select>
            ) : (
              <input
                type="text"
                value={expPayeeCustom}
                onChange={(e) => setExpPayeeCustom(e.target.value)}
                placeholder="Pagado a (persona o proveedor)"
                className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm"
              />
            )}
            <input
              type="text"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              placeholder="Observaciones o anotaciones"
              className="rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm"
            />
          </div>
          {thirdParties.length > 0 && expPayeeSelect === '__OTRO__' && (
            <input
              type="text"
              value={expPayeeCustom}
              onChange={(e) => setExpPayeeCustom(e.target.value)}
              placeholder="Nombre a quien se pagó"
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-500 px-3 py-2 text-sm"
            />
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
          >
            <Plus className="w-4 h-4" />
            Registrar Gasto
          </button>
        </form>

        <div className="space-y-2">
          {cut.gastos.map((g) => (
            <div
              key={g.id}
              className="bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-sm"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-zinc-100">{g.concepto}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-amber-300">
                    {g.cuentaNombre ?? (g.tipo === 'turno' ? 'Caja' : g.tipo)}
                  </span>
                </div>
                {(g.pagadoA || g.observaciones) && (
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {g.pagadoA ? `Pagado a: ${g.pagadoA}` : ''}
                    {g.pagadoA && g.observaciones ? ' · ' : ''}
                    {g.observaciones ? g.observaciones : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold tabular-nums text-amber-300">
                  {formatCOP(g.monto)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveExpense(g.id)}
                  className="p-1.5 text-zinc-500 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
