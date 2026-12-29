import type { Product, ProductCategory } from './types';

interface SeedItem {
  nombre: string;
  categoria: ProductCategory;
  precio: number;
}

const SEED_ITEMS: SeedItem[] = [
  // Cervezas (agrupadas por marca/presentación)
  { nombre: 'Costeñita', categoria: 'cervezas', precio: 3000 },
  { nombre: 'Pokerita', categoria: 'cervezas', precio: 3000 },
  { nombre: 'Poker Lata', categoria: 'cervezas', precio: 4000 },
  { nombre: 'Aguilita', categoria: 'cervezas', precio: 3000 },
  { nombre: 'Águila Light', categoria: 'cervezas', precio: 3500 },
  { nombre: 'Águila Light x30', categoria: 'cervezas', precio: 3500 },
  { nombre: 'Águila Light Lata', categoria: 'cervezas', precio: 4000 },
  { nombre: 'Costeña Bacana Vidrio', categoria: 'cervezas', precio: 3500 },
  { nombre: 'Costeña Bacana Lata Gruesa', categoria: 'cervezas', precio: 4000 },
  { nombre: 'Bacanita', categoria: 'cervezas', precio: 3500 },
  { nombre: 'Club Colombia Vidrio', categoria: 'cervezas', precio: 5000 },
  { nombre: 'Club Colombia Latica', categoria: 'cervezas', precio: 5000 },
  { nombre: 'Coronita', categoria: 'cervezas', precio: 4500 },
  { nombre: 'Stella Botella', categoria: 'cervezas', precio: 7000 },
  { nombre: 'Stella Lata', categoria: 'cervezas', precio: 7000 },
  { nombre: 'Budweiser', categoria: 'cervezas', precio: 4000 },
  { nombre: "Redd's", categoria: 'cervezas', precio: 5000 },
  { nombre: 'Heineken', categoria: 'cervezas', precio: 4000 },
  { nombre: 'Smirnoff Vidrio', categoria: 'cervezas', precio: 12000 },
  { nombre: 'Smirnoff Lata', categoria: 'cervezas', precio: 10000 },
  { nombre: 'Michelob', categoria: 'cervezas', precio: 6000 },
  // Refajos
  { nombre: 'Tolu y Pola', categoria: 'refajos', precio: 4000 },
  // Gaseosas y Aguas / Hidratantes
  { nombre: 'Gaseosa', categoria: 'gaseosas_aguas', precio: 4000 },
  { nombre: 'Gaseosa Litro', categoria: 'gaseosas_aguas', precio: 6000 },
  { nombre: 'Pony Malta Vidrio', categoria: 'gaseosas_aguas', precio: 3000 },
  { nombre: 'Pony Malta Litro', categoria: 'gaseosas_aguas', precio: 7000 },
  { nombre: 'Hit Pote', categoria: 'gaseosas_aguas', precio: 4000 },
  { nombre: 'Hit 2k', categoria: 'gaseosas_aguas', precio: 2000 },
  { nombre: 'Néctar Pulpa', categoria: 'gaseosas_aguas', precio: 4000 },
  { nombre: 'Saviloe', categoria: 'gaseosas_aguas', precio: 4000 },
  { nombre: 'Gatorade', categoria: 'gaseosas_aguas', precio: 6000 },
  { nombre: 'Gatorlite', categoria: 'gaseosas_aguas', precio: 6000 },
  { nombre: 'Electrolit', categoria: 'gaseosas_aguas', precio: 10000 },
  { nombre: 'Quate', categoria: 'gaseosas_aguas', precio: 6000 },
  { nombre: 'Like', categoria: 'gaseosas_aguas', precio: 6000 },
  { nombre: 'Speed', categoria: 'gaseosas_aguas', precio: 7000 },
  { nombre: 'Agua', categoria: 'gaseosas_aguas', precio: 2000 },
  { nombre: 'Agua Postobón 2k', categoria: 'gaseosas_aguas', precio: 2000 },
  { nombre: 'Agua Pura 3k', categoria: 'gaseosas_aguas', precio: 3000 },
  { nombre: 'Agua con Gas 3k', categoria: 'gaseosas_aguas', precio: 3000 },
  // Mecatos
  { nombre: 'Papa', categoria: 'mecatos', precio: 3000 },
  { nombre: 'Detodito 4k', categoria: 'mecatos', precio: 4000 },
  { nombre: 'Detodito 10k', categoria: 'mecatos', precio: 10000 },
  { nombre: 'Doritos', categoria: 'mecatos', precio: 3000 },
  { nombre: 'Maní 2k', categoria: 'mecatos', precio: 2000 },
  // Licores
  { nombre: 'Licor (Botella / Trago)', categoria: 'licores', precio: 0 },
];

export function buildDefaultCatalog(): Product[] {
  return SEED_ITEMS.map((item, idx) => ({
    id: `seed-${idx + 1}`,
    nombre: item.nombre,
    categoria: item.categoria,
    costoCompra: 0,
    preciosPorLocal: {
      alcala: item.precio,
      muelle_turistico: item.precio,
      muelle_abajo: item.precio,
    },
    activo: true,
    orden: idx + 1,
  }));
}
