import type { LocationId } from '../domain/types';

export interface LocationTheme {
  id: LocationId;
  name: string;
  shortName: string;
  subtitle: string;
  bannerBg: string;
  bannerBorder: string;
  heroGradient: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  pillActive: string;
  ringFocus: string;
}

export const LOCATION_THEMES: Record<LocationId, LocationTheme> = {
  alcala: {
    id: 'alcala',
    name: 'Alkalá',
    shortName: 'Alkalá',
    subtitle: 'Sede Principal',
    bannerBg: 'bg-amber-500',
    bannerBorder: 'border-b-4 border-amber-500',
    heroGradient: 'bg-gradient-to-r from-amber-950/70 via-zinc-900 to-zinc-950 border-amber-500/40',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-300',
    accentBorder: 'border-amber-500',
    pillActive: 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/30',
    ringFocus: 'focus:ring-amber-500 focus:border-amber-500',
  },
  muelle_turistico: {
    id: 'muelle_turistico',
    name: 'Muelle Turístico',
    shortName: 'M. Turístico',
    subtitle: 'Punto Turístico',
    bannerBg: 'bg-sky-400',
    bannerBorder: 'border-b-4 border-sky-400',
    heroGradient: 'bg-gradient-to-r from-sky-950/70 via-zinc-900 to-zinc-950 border-sky-400/40',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-400',
    pillActive: 'bg-sky-400 text-zinc-950 shadow-sm shadow-sky-400/30',
    ringFocus: 'focus:ring-sky-400 focus:border-sky-400',
  },
  muelle_abajo: {
    id: 'muelle_abajo',
    name: 'Muelle Abajo',
    shortName: 'M. Abajo',
    subtitle: 'Punto Muelle Abajo',
    bannerBg: 'bg-emerald-400',
    bannerBorder: 'border-b-4 border-emerald-400',
    heroGradient: 'bg-gradient-to-r from-emerald-950/70 via-zinc-900 to-zinc-950 border-emerald-400/40',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-300',
    accentBorder: 'border-emerald-400',
    pillActive: 'bg-emerald-400 text-zinc-950 shadow-sm shadow-emerald-400/30',
    ringFocus: 'focus:ring-emerald-400 focus:border-emerald-400',
  },
};

export const LOCATION_ORDER: LocationId[] = [
  'alcala',
  'muelle_turistico',
  'muelle_abajo',
];

export function formatCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
}
