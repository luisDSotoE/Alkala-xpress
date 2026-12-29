import { describe, expect, it } from 'vitest';
import {
  registerPurchaseWithWeightedAverage,
  transferStockBetweenLocations,
} from '../../src/domain/operations';
import { createInitialDatabase } from '../../src/services/localStore';

describe('Purchases (weighted average) & Stock Transfers', () => {
  it('computes weighted-average cost on purchase and adds to entradas', () => {
    let db = createInitialDatabase();
    db = {
      ...db,
      products: [
        {
          id: 'p1',
          nombre: 'Costeñita',
          categoria: 'cervezas',
          costoCompra: 2000,
          preciosPorLocal: {
            alcala: 3000,
            muelle_turistico: 3000,
            muelle_abajo: 3000,
          },
          activo: true,
        },
      ],
      drafts: {
        ...db.drafts,
        alcala: {
          ...db.drafts.alcala!,
          lines: [
            { productId: 'p1', inicial: 10, entradas: 0, danados: 0, final: 10 },
          ],
        },
      },
    };

    // 10 existing at $2000 + 10 new at $3000 => weighted avg $2500
    const next = registerPurchaseWithWeightedAverage(db, {
      locationId: 'alcala',
      productId: 'p1',
      supplierName: 'Bavaria',
      cantidad: 10,
      costoUnitario: 3000,
      cuentaPago: 'Caja',
      deviceLabel: 'Admin',
    });

    expect(next.products[0].costoCompra).toBe(2500);
    expect(next.drafts.alcala?.lines[0].entradas).toBe(10);
    expect(next.purchases).toHaveLength(1);
  });

  it('transfers stock between locations and rejects exceeding available', () => {
    let db = createInitialDatabase();
    db = {
      ...db,
      products: [
        {
          id: 'p1',
          nombre: 'Pokerita',
          categoria: 'cervezas',
          costoCompra: 2000,
          preciosPorLocal: {
            alcala: 3000,
            muelle_turistico: 3500,
            muelle_abajo: 3000,
          },
          activo: true,
        },
      ],
      drafts: {
        ...db.drafts,
        alcala: {
          ...db.drafts.alcala!,
          lines: [
            { productId: 'p1', inicial: 20, entradas: 0, danados: 0, final: 20 },
          ],
        },
      },
    };

    expect(() =>
      transferStockBetweenLocations(db, {
        fromLocation: 'alcala',
        toLocation: 'muelle_turistico',
        productId: 'p1',
        cantidad: 25,
        createdBy: 'Admin',
      })
    ).toThrow();

    const transferred = transferStockBetweenLocations(db, {
      fromLocation: 'alcala',
      toLocation: 'muelle_turistico',
      productId: 'p1',
      cantidad: 8,
      createdBy: 'Admin',
    });

    expect(transferred.drafts.alcala?.lines[0].enviado).toBe(8);
    expect(
      transferred.drafts.muelle_turistico?.lines.find(
        (l) => l.productId === 'p1'
      )?.recibido
    ).toBe(8);
  });
});
