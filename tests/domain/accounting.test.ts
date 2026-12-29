import { describe, expect, it } from 'vitest';
import {
  calculateLineMetrics,
  calculateCutSummary,
} from '../../src/domain/accounting';
import type { InventoryCut, Product } from '../../src/domain/types';

const sampleProducts: Record<string, Product> = {
  p1: {
    id: 'p1',
    nombre: 'Águila Light 330ml',
    categoria: 'cervezas',
    costoCompra: 2500,
    preciosPorLocal: {
      alcala: 5000,
      muelle_turistico: 6000,
      muelle_abajo: 5000,
    },
    activo: true,
  },
  p2: {
    id: 'p2',
    nombre: 'Soda Bretaña',
    categoria: 'gaseosas_aguas',
    costoCompra: 1500,
    preciosPorLocal: {
      alcala: 3500,
      muelle_turistico: 4000,
      muelle_abajo: 3500,
    },
    activo: true,
  },
};

describe('Accounting engine', () => {
  it('calculates_sold_units_excluding_damaged_from_bartender_charge', () => {
    // inicial 10 + entradas 20 - danados 2 = 28 disponibles para venta; final 8 => 20 vendidas
    const metrics = calculateLineMetrics(
      { productId: 'p1', inicial: 10, entradas: 20, danados: 2, final: 8 },
      2500,
      5000
    );
    expect(metrics.disponible).toBe(30);
    expect(metrics.vendidas).toBe(20);
    expect(metrics.ventaTotal).toBe(100000);
    expect(metrics.costoTotal).toBe(50000);
    expect(metrics.perdidaMerma).toBe(5000);
  });

  it('distinguishes_shift_expenses_from_admin_personal_expenses_in_settlement', () => {
    const cut: InventoryCut = {
      id: 'cut-1',
      locationId: 'alcala',
      status: 'draft',
      openedAt: '2026-12-26T10:00:00.000Z',
      baseCaja: 100000,
      lines: [
        { productId: 'p1', inicial: 10, entradas: 10, danados: 1, final: 9 }, // 10 vendidas * 5000 = 50000; merma 2500; costo 25000
      ],
      entregasEfectivo: [{ id: 'e1', monto: 90000, nota: 'Efectivo caja' }],
      transferencias: [{ id: 't1', monto: 40000, nota: 'Nequi' }],
      gastos: [
        { id: 'g1', concepto: 'Hielo turno', monto: 20000, tipo: 'turno' },
        { id: 'g2', concepto: 'Arriendo local', monto: 30000, tipo: 'administrativo' },
        { id: 'g3', concepto: 'Pago mesero extra', monto: 10000, tipo: 'personal' },
      ],
      mermas: [
        {
          id: 'm1',
          productId: 'p1',
          cantidad: 1,
          motivo: 'explotada_frio',
          nota: 'Nevera atrás',
        },
      ],
      ajustes: [],
    };

    const summary = calculateCutSummary(cut, sampleProducts);

    // Total a responder cantinero: ventas 50000 + base 100000 = 150000
    expect(summary.totalVentas).toBe(50000);
    expect(summary.totalAResponder).toBe(150000);

    // Total soportado cantinero: efectivo 90000 + transferencias 40000 + gastos turno 20000 = 150000
    // (Gastos administrativo y personal NO descuentan al cantinero)
    expect(summary.totalGastosTurno).toBe(20000);
    expect(summary.totalGastosAdminPersonal).toBe(40000);
    expect(summary.totalSoportado).toBe(150000);
    expect(summary.diferenciaCaja).toBe(0);

    // Utilidad bruta = 50000 - 25000 = 25000
    // Utilidad neta = 25000 - 20000 (turno) - 40000 (admin+personal) - 2500 (merma) = -37500
    expect(summary.utilidadBruta).toBe(25000);
    expect(summary.totalPerdidaMermas).toBe(2500);
    expect(summary.utilidadNeta).toBe(-37500);
  });

  it('calculates_cuadre_saldo_with_entradas2_base_efectivo_agua_transferencias_danos_fiao', () => {
    // Matches Image 1: inicial 400 + entradas 250 + entradas2 300 = 950; final 300 => 650 vendidas * 3500 = 2,275,000
    const poker: Record<string, Product> = {
      poker: {
        id: 'poker',
        nombre: 'POKER',
        categoria: 'cervezas',
        costoCompra: 2000,
        preciosPorLocal: {
          alcala: 3500,
          muelle_turistico: 3500,
          muelle_abajo: 3500,
        },
        activo: true,
      },
    };
    const cut: InventoryCut = {
      id: 'cut-poker',
      locationId: 'alcala',
      status: 'draft',
      openedAt: '2026-12-29T08:00:00.000Z',
      baseCaja: 255800,
      aguaLicor: 90000,
      fiao: 0,
      danosMonto: 0,
      lines: [
        {
          productId: 'poker',
          inicial: 400,
          entradas: 250,
          entradas2: 300,
          danados: 0,
          final: 300,
        },
      ],
      entregasEfectivo: [{ id: 'e1', monto: 120000 }],
      transferencias: [{ id: 't1', monto: 100000 }],
      gastos: [],
      mermas: [],
      ajustes: [],
    };

    const summary = calculateCutSummary(cut, poker);
    expect(summary.totalUnidadesVendidas).toBe(650);
    expect(summary.totalVentas).toBe(2275000);
    expect(summary.saldoPendiente).toBe(2220800);
  });
});
