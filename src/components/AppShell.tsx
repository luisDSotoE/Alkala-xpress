import type { ReactNode } from 'react';
import {
  ClipboardList,
  AlertTriangle,
  Calculator,
  History,
  Package,
  LogOut,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  MapPin,
  Settings,
  ArrowLeftRight,
} from 'lucide-react';
import type { LocationId, UserRole } from '../domain/types';
import { LOCATION_ORDER, LOCATION_THEMES } from '../theme/locations';
import { BrandLogo } from './BrandLogo';

export type ModuleTab =
  | 'inventario'
  | 'danados_gastos'
  | 'cuadre'
  | 'movimientos'
  | 'historial'
  | 'admin';
export type SyncStatus = 'synced' | 'saving' | 'pending_offline';

interface AppShellProps {
  activeLocation: LocationId;
  onLocationChange: (loc: LocationId) => void;
  activeTab: ModuleTab;
  onTabChange: (tab: ModuleTab) => void;
  syncStatus: SyncStatus;
  userEmail: string;
  userRole?: UserRole;
  allowedLocation?: LocationId | 'all';
  onOpenCatalog: () => void;
  onSyncNow?: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const TABS: Array<{
  id: ModuleTab;
  label: string;
  mobileLabel: string;
  icon: typeof ClipboardList;
}> = [
  { id: 'inventario', label: '1. Inventario', mobileLabel: 'Inventario', icon: ClipboardList },
  { id: 'danados_gastos', label: '2. Dañados y Gastos', mobileLabel: 'Gastos', icon: AlertTriangle },
  { id: 'cuadre', label: '3. Estado de resultados', mobileLabel: 'Resultados', icon: Calculator },
  { id: 'movimientos', label: '4. Compras y Traslados', mobileLabel: 'Compras', icon: ArrowLeftRight },
  { id: 'historial', label: '5. Historial y Auditoría', mobileLabel: 'Historial', icon: History },
  { id: 'admin', label: '6. Administración', mobileLabel: 'Admin', icon: Settings },
];

export function AppShell({
  activeLocation,
  onLocationChange,
  activeTab,
  onTabChange,
  syncStatus,
  userEmail,
  userRole = 'admin',
  allowedLocation = 'all',
  onOpenCatalog,
  onSyncNow,
  onLogout,
  children,
}: AppShellProps) {
  const theme = LOCATION_THEMES[activeLocation];
  const visibleLocations =
    allowedLocation === 'all' ? LOCATION_ORDER : [allowedLocation];

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100">
      <header
        data-testid="location-banner"
        className={`bg-black ${theme.bannerBorder} text-white shadow-lg transition-colors`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo size="sm" />
              <div className="min-w-0">
                <span className="font-bold text-base sm:text-lg leading-tight text-amber-400 block truncate">
                  Alkalá Xpress
                </span>
                <p className="text-[11px] text-zinc-400 truncate">{userEmail}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {syncStatus === 'synced' && (
                <span className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 border border-zinc-800 text-emerald-400 px-2 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sincronizado en la Nube ✓</span>
                  <span className="sm:hidden">Nube ✓</span>
                </span>
              )}
              {syncStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-[11px] bg-zinc-900 border border-zinc-800 text-amber-300 px-2 py-1 rounded-full">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span className="hidden sm:inline">Guardando...</span>
                </span>
              )}
              {syncStatus === 'pending_offline' && (
                <button
                  type="button"
                  onClick={onSyncNow}
                  className="inline-flex items-center gap-1 text-[11px] bg-amber-950/70 border border-amber-700 text-amber-300 hover:bg-amber-900/70 px-2 py-1 rounded-full"
                >
                  <CloudOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Pendiente por sincronizar</span>
                  <span className="sm:hidden">Offline</span>
                </button>
              )}

              {userRole === 'admin' && (
                <button
                  type="button"
                  onClick={onOpenCatalog}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-amber-300 px-2.5 sm:px-3 py-1.5 rounded-lg transition"
                >
                  <Package className="w-3.5 h-3.5" />
                  Catálogo
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                title="Cerrar sesión"
                className="inline-flex items-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 px-2.5 py-1.5 rounded-lg transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          </div>

          {/* Selector de los 3 locales (ancho completo en móvil) */}
          <div className="grid grid-cols-3 sm:flex sm:w-fit items-center gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
            {visibleLocations.map((locId) => {
              const loc = LOCATION_THEMES[locId];
              const isActive = locId === activeLocation;
              return (
                <button
                  key={locId}
                  type="button"
                  onClick={() => onLocationChange(locId)}
                  className={`px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-bold text-center transition ${
                    isActive
                      ? loc.pillActive
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  <span className="sm:hidden">{loc.shortName}</span>
                  <span className="hidden sm:inline">{loc.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pestañas en escritorio */}
        <nav className="hidden md:block bg-zinc-900/80 border-t border-zinc-800">
          <div className="max-w-7xl mx-auto px-6 flex gap-1 py-1.5">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition ${
                    isActive
                      ? theme.pillActive
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Banner identificador prominente del local activo */}
      <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4">
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${theme.heroGradient}`}
        >
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${theme.accentBg} ${theme.accentText}`}>
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                Local Activo · {theme.subtitle}
              </p>
              <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${theme.accentText}`}>
                {theme.name}
              </h1>
            </div>
          </div>
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full ${theme.accentBg} ${theme.accentText} border ${theme.accentBorder}`}
          >
            Inventario Independiente
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4 pb-24 md:pb-8">
        {children}
      </main>

      {/* Barra inferior fija para móvil */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur border-t border-zinc-800 px-1 py-1.5 grid grid-cols-6 gap-0.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[11px] font-semibold transition ${
                isActive ? theme.pillActive : 'text-zinc-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full">{tab.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
