import { describe, expect, it } from 'vitest';
import {
  closeCutAndCarryOver,
  applyCatalogChangeToDrafts,
  addAdjustmentToDraft,
} from '../../src/domain/cutLifecycle';
import type { AppDatabase, Product } from '../../src/domain/types';

function makeBaseDb(): AppDatabase {
  return {
    version: 1,
    revision: 1,
    updatedAt: '2026-12-26T10:00:00.000Z',
    products: [
      {
        id: 'p1',
        nombre: 'Poker 330ml',
        categoria: 'cervezas',
        costoCompra: 2400,
        preciosPorLocal: {
          alcala: 5000,
          muelle_turistico: 6000,
          muelle_abajo: 5000,
        },
        activo: true,
      },
    ],
    drafts: {
      alcala: {
        id: 'cut-open-1',
        locationId: 'alcala',
        status: 'draft',
        openedAt: '2026-12-26T10:00:00.000Z',
        baseCaja: 150000,
        lines: [
          { productId: 'p1', inicial: 20, entradas: 10, danados: 1, final: 12 },
        ],
        entregasEfectivo: [{ id: 'e1', monto: 200000 }],
        transferencias: [{ id: 't1', monto: 35000 }],
        gastos: [],
        mermas: [
          { id: 'm1', productId: 'p1', cantidad: 1, motivo: 'pico_partido' },
        ],
        ajustes: [],
      },
      muelle_turistico: null,
      muelle_abajo: null,
    },
    closedCuts: [],
    auditLog: [],
  };
}

describe('Cut lifecycle & catalog sync', () => {
  it('closeCutAndCarryOver_carries_final_stock_and_baseCaja_and_hashes_closed_cut', async () => {
    const db = makeBaseDb();
    const nextDb = await closeCutAndCarryOver(
      db,
      'alcala',
      'Portátil Windows',
      '2026-12-26T22:00:00.000Z'
    );

    expect(nextDb.closedCuts).toHaveLength(1);
    const closed = nextDb.closedCuts[0];
    expect(closed.status).toBe('closed');
    expect(closed.integrityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(closed.priceSnapshot?.p1).toEqual({ costoCompra: 2400, precioVenta: 5000 });

    const nextDraft = nextDb.drafts.alcala;
    expect(nextDraft).not.toBeNull();
    expect(nextDraft?.status).toBe('draft');
    expect(nextDraft?.baseCaja).toBe(150000);
    expect(nextDraft?.lines[0]).toEqual({
      productId: 'p1',
      inicial: 12,
      entradas: 0,
      danados: 0,
      final: 12,
      contado: false,
    });
    expect(nextDb.auditLog.length).toBeGreaterThanOrEqual(1);
  });

  it('applyCatalogChangeToDrafts_updates_open_draft_prices_immediately_and_adds_new_product_with_zero_initial', () => {
    const db = makeBaseDb();
    const newProduct: Product = {
      id: 'p2',
      nombre: 'Coronita 210ml',
      categoria: 'cervezas',
      costoCompra: 3000,
      preciosPorLocal: {
        alcala: 7000,
        muelle_turistico: 8000,
        muelle_abajo: 7000,
      },
      activo: true,
    };

    const updated = applyCatalogChangeToDrafts(db, newProduct, true);
    expect(updated.products).toHaveLength(2);
    expect(updated.drafts.alcala?.lines).toContainEqual({
      productId: 'p2',
      inicial: 0,
      entradas: 0,
      danados: 0,
      final: 0,
      contado: false,
    });
  });

  it('addAdjustmentToDraft_leaves_closed_cut_immutable_and_logs_audit', async () => {
    const db = makeBaseDb();
    const closedDb = await closeCutAndCarryOver(
      db,
      'alcala',
      'Portátil Windows',
      '2026-12-26T22:00:00.000Z'
    );
    const closedId = closedDb.closedCuts[0].id;
    const originalHash = closedDb.closedCuts[0].integrityHash;

    const adjustedDb = addAdjustmentToDraft(
      closedDb,
      'alcala',
      closedId,
      'Faltó anotar gasto de bolsa de hielo del cierre anterior',
      -10000,
      'Portátil Windows'
    );

    expect(adjustedDb.closedCuts[0].integrityHash).toBe(originalHash);
    expect(adjustedDb.drafts.alcala?.ajustes).toHaveLength(1);
    expect(adjustedDb.drafts.alcala?.ajustes[0].closedCutId).toBe(closedId);
    expect(adjustedDb.auditLog.some((a) => a.action === 'ADJUSTMENT_ADDED')).toBe(true);
  });
});
