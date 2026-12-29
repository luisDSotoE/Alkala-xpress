import { describe, expect, it } from 'vitest';
import { buildPeriodStatement } from '../../src/domain/reports';
import { createInitialDatabase } from '../../src/services/localStore';

describe('Period Statement & Statistics (RF-10 & RF-12)', () => {
  it('filters by date range and aggregates sales by product and expenses by concept', () => {
    let db = createInitialDatabase('2026-12-01T10:00:00.000Z');
    db = {
      ...db,
      products: [
        {
          id: 'p1',
          nombre: 'Costeñita',
          categoria: 'cervezas',
          costoCompra: 1800,
          preciosPorLocal: {
            alcala: 3000,
            muelle_turistico: 3500,
            muelle_abajo: 3000,
          },
          activo: true,
        },
      ],
      closedCuts: [
        {
          id: 'c1',
          locationId: 'alcala',
          status: 'closed',
          openedAt: '2026-12-05T10:00:00.000Z',
          closedAt: '2026-12-05T22:00:00.000Z',
          baseCaja: 100000,
          lines: [
            { productId: 'p1', inicial: 20, entradas: 0, danados: 0, final: 10 },
          ],
          entregasEfectivo: [],
          transferencias: [],
          gastos: [{ id: 'g1', concepto: 'Aseo', monto: 5000, tipo: 'turno' }],
          mermas: [],
          ajustes: [],
        },
        {
          id: 'c2',
          locationId: 'muelle_turistico',
          status: 'closed',
          openedAt: '2026-12-20T10:00:00.000Z',
          closedAt: '2026-12-20T22:00:00.000Z',
          baseCaja: 100000,
          lines: [
            { productId: 'p1', inicial: 10, entradas: 0, danados: 0, final: 5 },
          ],
          entregasEfectivo: [],
          transferencias: [],
          gastos: [{ id: 'g2', concepto: 'Empleados', monto: 12000, tipo: 'turno' }],
          mermas: [],
          ajustes: [],
        },
      ],
    };

    const decAll = buildPeriodStatement(db, {
      locationFilter: 'all',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });

    expect(decAll.cutsCount).toBe(2);
    expect(decAll.totalVentas).toBe(30000 + 17500);
    expect(decAll.salesByProduct[0]).toEqual({
      name: 'Costeñita',
      units: 15,
      amount: 47500,
    });
    expect(decAll.expensesByConcept[0]).toEqual({
      concept: 'Empleados',
      amount: 12000,
    });

    const onlyEarly = buildPeriodStatement(db, {
      locationFilter: 'all',
      fromDate: '2026-12-01',
      toDate: '2026-12-10',
    });
    expect(onlyEarly.cutsCount).toBe(1);
    expect(onlyEarly.totalVentas).toBe(30000);
  });
});
