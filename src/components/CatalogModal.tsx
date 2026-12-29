import { useState, type FormEvent } from 'react';
import { X, Plus, Check, Power, ArrowUp, ArrowDown, Edit2, Trash2, Save } from 'lucide-react';
import type { LocationId, Product, ProductCategory } from '../domain/types';
import { ProductSchema } from '../domain/schemas';
import { formatCOP, LOCATION_THEMES } from '../theme/locations';

interface CatalogModalProps {
  isOpen: boolean;
  products: Product[];
  activeLocation?: LocationId;
  onClose: () => void;
  onSaveProduct: (product: Product, isNew: boolean, initialQty?: number) => void;
  onDeleteProduct?: (productId: string) => void;
  onReorderProducts?: (reordered: Product[]) => void;
}

export const CATEGORIES: Array<{ id: ProductCategory; label: string }> = [
  { id: 'cervezas', label: 'Cervezas' },
  { id: 'refajos', label: 'Refajos' },
  { id: 'gaseosas_aguas', label: 'Gaseosas y Aguas' },
  { id: 'mecatos', label: 'Mecatos' },
  { id: 'licores', label: 'Licores' },
];

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  cervezas: 'Cervezas',
  refajos: 'Refajos',
  gaseosas_aguas: 'Gaseosas y Aguas',
  mecatos: 'Mecatos',
  licores: 'Licores',
};

export function CatalogModal({
  isOpen,
  products,
  activeLocation = 'alcala',
  onClose,
  onSaveProduct,
  onDeleteProduct,
  onReorderProducts,
}: CatalogModalProps) {
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('cervezas');
  const [costoCompra, setCostoCompra] = useState('');
  const [precioAlkala, setPrecioAlkala] = useState('');
  const [precioTuristico, setPrecioTuristico] = useState('');
  const [precioAbajo, setPrecioAbajo] = useState('');
  const [cantidadInicial, setCantidadInicial] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const sortedProducts = [...products].sort(
    (a, b) => (a.orden ?? 9999) - (b.orden ?? 9999)
  );

  const resetForm = () => {
    setEditingProduct(null);
    setNombre('');
    setCategoria('cervezas');
    setCostoCompra('');
    setPrecioAlkala('');
    setPrecioTuristico('');
    setPrecioAbajo('');
    setCantidadInicial('');
    setError(null);
  };

  const startEdit = (p: Product) => {
    setEditingProduct(p);
    setNombre(p.nombre);
    setCategoria(p.categoria);
    setCostoCompra(String(p.costoCompra));
    setPrecioAlkala(String(p.preciosPorLocal.alcala));
    setPrecioTuristico(String(p.preciosPorLocal.muelle_turistico));
    setPrecioAbajo(String(p.preciosPorLocal.muelle_abajo));
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const pAlkala = Number(precioAlkala || 0);
    const nextOrder =
      products.reduce((max, p) => Math.max(max, p.orden ?? 0), 0) + 1;

    const candidate: Product = {
      id:
        editingProduct?.id ??
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `prod-${crypto.randomUUID().slice(0, 8)}`
          : `prod-${Date.now()}`),
      nombre,
      categoria,
      costoCompra: Number(costoCompra || 0),
      preciosPorLocal: {
        alcala: pAlkala,
        muelle_turistico: Number(precioTuristico || pAlkala),
        muelle_abajo: Number(precioAbajo || pAlkala),
      },
      activo: editingProduct ? editingProduct.activo : true,
      orden: editingProduct?.orden ?? nextOrder,
    };

    const parsed = ProductSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
      return;
    }

    onSaveProduct(
      parsed.data,
      !editingProduct,
      !editingProduct ? Math.max(0, Math.floor(Number(cantidadInicial || 0))) : undefined
    );
    resetForm();
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sortedProducts.length) return;
    const copy = [...sortedProducts];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reindexed = copy.map((p, idx) => ({ ...p, orden: idx + 1 }));
    if (onReorderProducts) {
      onReorderProducts(reindexed);
    } else {
      reindexed.forEach((p) => onSaveProduct(p, false));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-slate-900">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Catálogo de Productos (Crear, Editar, Eliminar)
            </h2>
            <p className="text-xs text-slate-500">
              Agrupa presentaciones seguidas usando las flechas ↑ ↓. Los cambios aplican al corte abierto.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          <form
            onSubmit={handleSubmit}
            className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre y presentación del producto
                </label>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Águila Light 330ml"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoría
                </label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value as ProductCategory)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label
                  htmlFor="cat-costo"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Costo unitario
                </label>
                <input
                  id="cat-costo"
                  type="number"
                  min={0}
                  value={costoCompra}
                  onChange={(e) => setCostoCompra(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="cat-alcala"
                  className="block text-xs font-medium text-amber-700 mb-1"
                >
                  Precio Alkalá
                </label>
                <input
                  id="cat-alcala"
                  type="number"
                  min={0}
                  value={precioAlkala}
                  onChange={(e) => setPrecioAlkala(e.target.value)}
                  className="w-full rounded-lg border border-amber-300 px-3 py-2 text-sm tabular-nums"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="cat-turistico"
                  className="block text-xs font-medium text-sky-700 mb-1"
                >
                  Precio M. Turístico
                </label>
                <input
                  id="cat-turistico"
                  type="number"
                  min={0}
                  value={precioTuristico}
                  onChange={(e) => setPrecioTuristico(e.target.value)}
                  placeholder="Igual a Alkalá"
                  className="w-full rounded-lg border border-sky-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="cat-abajo"
                  className="block text-xs font-medium text-emerald-700 mb-1"
                >
                  Precio M. Abajo
                </label>
                <input
                  id="cat-abajo"
                  type="number"
                  min={0}
                  value={precioAbajo}
                  onChange={(e) => setPrecioAbajo(e.target.value)}
                  placeholder="Igual a Alkalá"
                  className="w-full rounded-lg border border-emerald-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              {!editingProduct && (
                <div>
                  <label
                    htmlFor="cat-inicial"
                    className="block text-xs font-medium text-slate-700 mb-1 truncate"
                  >
                    Inicial en {LOCATION_THEMES[activeLocation].shortName}
                  </label>
                  <input
                    id="cat-inicial"
                    type="number"
                    min={0}
                    value={cantidadInicial}
                    onChange={(e) => setCantidadInicial(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}
            </div>

            {error && <p className="text-xs text-rose-600">{error}</p>}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                {editingProduct ? (
                  <>
                    <Save className="w-4 h-4" /> Guardar Cambios
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" /> Agregar Producto
                  </>
                )}
              </button>
              {editingProduct && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-800">
              Productos registrados ({sortedProducts.length})
            </h3>
            {sortedProducts.length === 0 ? (
              <p className="text-sm text-slate-500">
                Aún no hay productos. Agrega el primero arriba.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                {sortedProducts.map((p, idx) => (
                  <div
                    key={p.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          title="Subir"
                          className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-25"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === sortedProducts.length - 1}
                          title="Bajar"
                          className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-25"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div>
                        <span
                          className={`font-semibold ${
                            p.activo
                              ? 'text-slate-900'
                              : 'text-slate-400 line-through'
                          }`}
                        >
                          {p.nombre}
                        </span>
                        <span className="ml-2 text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {CATEGORY_LABEL[p.categoria]}
                        </span>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Costo: {formatCOP(p.costoCompra)} · Alkalá:{' '}
                          {formatCOP(p.preciosPorLocal.alcala)} · Turístico:{' '}
                          {formatCOP(p.preciosPorLocal.muelle_turistico)} · Abajo:{' '}
                          {formatCOP(p.preciosPorLocal.muelle_abajo)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        title="Editar producto"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onSaveProduct({ ...p, activo: !p.activo }, false)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                          p.activo
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {p.activo ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Activo
                          </>
                        ) : (
                          <>
                            <Power className="w-3.5 h-3.5" /> Inactivo
                          </>
                        )}
                      </button>

                      {onDeleteProduct && (
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(p.id)}
                          title="Eliminar producto"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
