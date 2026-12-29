import { useMemo, useState, type FormEvent } from 'react';
import {
  Package,
  Search,
  Plus,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Check,
  Download,
} from 'lucide-react';
import { isProductActiveInLocation } from '../domain/cutLifecycle';
import { ProductSchema } from '../domain/schemas';
import type {
  AppDatabase,
  LocationId,
  Product,
  ProductCategory,
} from '../domain/types';
import { CATEGORIES, CATEGORY_LABEL } from '../components/CatalogModal';
import { formatCOP, LOCATION_ORDER, LOCATION_THEMES } from '../theme/locations';

interface ProductsViewProps {
  db: AppDatabase;
  onSaveProduct: (product: Product, isNew: boolean) => void;
  onDeleteProduct: (productId: string) => void;
  onReorderProducts: (reordered: Product[]) => void;
  onUpdateInitialStock: (
    locationId: LocationId,
    productId: string,
    inicial: number
  ) => void;
  onDownloadCatalogExcel?: () => void;
}

export function ProductsView({
  db,
  onSaveProduct,
  onDeleteProduct,
  onReorderProducts,
  onUpdateInitialStock,
  onDownloadCatalogExcel,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    ProductCategory | 'todas'
  >('todas');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('cervezas');
  const [costoCompra, setCostoCompra] = useState('');
  const [precioAlkala, setPrecioAlkala] = useState('');
  const [precioTuristico, setPrecioTuristico] = useState('');
  const [precioAbajo, setPrecioAbajo] = useState('');
  const [sedesForm, setSedesForm] = useState<Record<LocationId, boolean>>({
    alcala: true,
    muelle_turistico: true,
    muelle_abajo: true,
  });
  const [error, setError] = useState<string | null>(null);

  const sortedProducts = useMemo(
    () => [...db.products].sort((a, b) => (a.orden ?? 9999) - (b.orden ?? 9999)),
    [db.products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedProducts.filter((p) => {
      if (categoryFilter !== 'todas' && p.categoria !== categoryFilter) {
        return false;
      }
      if (q && !p.nombre.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sortedProducts, search, categoryFilter]);

  const getDraftInitial = (locId: LocationId, productId: string): number => {
    const draft = db.drafts[locId];
    const line = draft?.lines.find((l) => l.productId === productId);
    return line?.inicial ?? 0;
  };

  const resetForm = () => {
    setEditingProduct(null);
    setNombre('');
    setCategoria('cervezas');
    setCostoCompra('');
    setPrecioAlkala('');
    setPrecioTuristico('');
    setPrecioAbajo('');
    setSedesForm({
      alcala: true,
      muelle_turistico: true,
      muelle_abajo: true,
    });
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
    setSedesForm({
      alcala: isProductActiveInLocation(p, 'alcala'),
      muelle_turistico: isProductActiveInLocation(p, 'muelle_turistico'),
      muelle_abajo: isProductActiveInLocation(p, 'muelle_abajo'),
    });
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const pAlkala = Number(precioAlkala || 0);
    const nextOrder =
      db.products.reduce((max, p) => Math.max(max, p.orden ?? 0), 0) + 1;

    const anySedeActive =
      sedesForm.alcala || sedesForm.muelle_turistico || sedesForm.muelle_abajo;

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
      activo: anySedeActive,
      sedesActivas: { ...sedesForm },
      orden: editingProduct?.orden ?? nextOrder,
    };

    const parsed = ProductSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
      return;
    }

    onSaveProduct(parsed.data, !editingProduct);
    resetForm();
  };

  const handleToggleSede = (product: Product, locId: LocationId) => {
    const current: Record<LocationId, boolean> = {
      alcala: isProductActiveInLocation(product, 'alcala'),
      muelle_turistico: isProductActiveInLocation(product, 'muelle_turistico'),
      muelle_abajo: isProductActiveInLocation(product, 'muelle_abajo'),
    };
    const nextSedes = { ...current, [locId]: !current[locId] };
    const anyActive =
      nextSedes.alcala || nextSedes.muelle_turistico || nextSedes.muelle_abajo;
    onSaveProduct(
      {
        ...product,
        activo: anyActive,
        sedesActivas: nextSedes,
      },
      false
    );
  };

  const handleMove = (productId: string, direction: -1 | 1) => {
    const index = sortedProducts.findIndex((p) => p.id === productId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sortedProducts.length) return;
    const copy = [...sortedProducts];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reindexed = copy.map((p, idx) => ({ ...p, orden: idx + 1 }));
    onReorderProducts(reindexed);
  };

  return (
    <section className="space-y-5">
      {/* Formulario de creación / edición rápida */}
      <form
        onSubmit={handleSubmit}
        className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-amber-400 flex items-center gap-2">
              <Package className="w-5 h-5" />
              {editingProduct
                ? `Editando: ${editingProduct.nombre}`
                : 'Productos y Sedes'}
            </h2>
            <p className="text-xs text-zinc-400">
              Selecciona en qué sedes aparece cada producto y ajusta su cantidad
              inicial en cada local.
            </p>
          </div>
          {editingProduct && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              Cancelar edición
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs text-zinc-400 mb-1">
              Nombre y presentación del producto
            </label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Águila Light 330ml"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Categoría</label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as ProductCategory)}
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Costo unitario
            </label>
            <input
              type="number"
              min={0}
              value={costoCompra}
              onChange={(e) => setCostoCompra(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-amber-400 mb-1">
              Precio Alkalá
            </label>
            <input
              type="number"
              min={0}
              value={precioAlkala}
              onChange={(e) => setPrecioAlkala(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl bg-zinc-950 border border-amber-500/50 px-3 py-2 text-sm text-white tabular-nums"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-sky-400 mb-1">
              Precio M. Turístico
            </label>
            <input
              type="number"
              min={0}
              value={precioTuristico}
              onChange={(e) => setPrecioTuristico(e.target.value)}
              placeholder="Igual a Alkalá"
              className="w-full rounded-xl bg-zinc-950 border border-sky-400/50 px-3 py-2 text-sm text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-emerald-400 mb-1">
              Precio M. Abajo
            </label>
            <input
              type="number"
              min={0}
              value={precioAbajo}
              onChange={(e) => setPrecioAbajo(e.target.value)}
              placeholder="Igual a Alkalá"
              className="w-full rounded-xl bg-zinc-950 border border-emerald-400/50 px-3 py-2 text-sm text-white tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-zinc-400 font-semibold">
              Visible en sedes:
            </span>
            {LOCATION_ORDER.map((locId) => {
              const loc = LOCATION_THEMES[locId];
              return (
                <label
                  key={locId}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={sedesForm[locId]}
                    onChange={(e) =>
                      setSedesForm((prev) => ({
                        ...prev,
                        [locId]: e.target.checked,
                      }))
                    }
                    className="rounded border-zinc-600 bg-zinc-950"
                  />
                  <span className={loc.accentText}>{loc.name}</span>
                </label>
              );
            })}
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
          >
            {editingProduct ? (
              <>
                <Save className="w-4 h-4" />
                Guardar Cambios
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                Agregar Producto
              </>
            )}
          </button>
        </div>

        {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}
      </form>

      {/* Filtro y buscador */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto en la base de datos..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder-zinc-500 text-sm"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-zinc-400">
              Mostrando {filteredProducts.length} de {db.products.length} productos
            </span>
            {onDownloadCatalogExcel && (
              <button
                type="button"
                onClick={onDownloadCatalogExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-amber-300 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar Lista (.xlsx)
              </button>
            )}
          </div>
        </div>

        <div className="flex overflow-x-auto gap-1.5 pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              categoryFilter === 'todas'
                ? 'bg-amber-500 text-zinc-950'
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
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla / Tarjetas de todos los productos con sedes e inicial por sede */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-zinc-950 border-b border-zinc-800 text-zinc-400 text-xs">
            <tr>
              <th className="px-3 py-3 font-medium">Orden</th>
              <th className="px-3 py-3 font-medium">Producto</th>
              {LOCATION_ORDER.map((locId) => {
                const loc = LOCATION_THEMES[locId];
                return (
                  <th key={locId} className="px-3 py-3 font-medium text-center">
                    <span className={loc.accentText}>{loc.name}</span>
                    <span className="block text-[10px] text-zinc-500 font-normal">
                      Visible · Inicial
                    </span>
                  </th>
                );
              })}
              <th className="px-3 py-3 font-medium text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {filteredProducts.map((p) => {
              const globalIdx = sortedProducts.findIndex((sp) => sp.id === p.id);
              return (
                <tr key={p.id} className="hover:bg-zinc-800/30">
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-0.5 w-fit">
                      <button
                        type="button"
                        onClick={() => handleMove(p.id, -1)}
                        disabled={globalIdx === 0}
                        title="Subir"
                        className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(p.id, 1)}
                        disabled={globalIdx === sortedProducts.length - 1}
                        title="Bajar"
                        className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>

                  <td className="px-3 py-3">
                    <div className="font-bold text-white">{p.nombre}</div>
                    <div className="text-xs text-zinc-400 tabular-nums">
                      {CATEGORY_LABEL[p.categoria]} · Costo:{' '}
                      {formatCOP(p.costoCompra)} · Precios:{' '}
                      {formatCOP(p.preciosPorLocal.alcala)} /{' '}
                      {formatCOP(p.preciosPorLocal.muelle_turistico)} /{' '}
                      {formatCOP(p.preciosPorLocal.muelle_abajo)}
                    </div>
                  </td>

                  {LOCATION_ORDER.map((locId) => {
                    const active = isProductActiveInLocation(p, locId);
                    const loc = LOCATION_THEMES[locId];
                    const initVal = getDraftInitial(locId, p.id);
                    return (
                      <td key={locId} className="px-3 py-3 text-center">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`${p.nombre} visible en ${loc.name}`}
                            aria-pressed={active}
                            onClick={() => handleToggleSede(p, locId)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition ${
                              active
                                ? `${loc.accentBg} ${loc.accentText} ${loc.accentBorder}`
                                : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            {active ? 'Sí' : 'No'}
                          </button>

                          <input
                            type="number"
                            min={0}
                            aria-label={`Inicial ${p.nombre} en ${loc.name}`}
                            value={initVal}
                            disabled={!active}
                            onChange={(e) => {
                              const parsed = Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0)
                              );
                              onUpdateInitialStock(locId, p.id, parsed);
                            }}
                            className="w-16 text-center rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-xs text-white tabular-nums disabled:opacity-40"
                          />
                        </div>
                      </td>
                    );
                  })}

                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        title="Editar"
                        className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProduct(p.id)}
                        title="Eliminar"
                        className="p-1.5 rounded-lg hover:bg-rose-950 text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
