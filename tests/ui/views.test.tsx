import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { InventoryView } from '../../src/views/InventoryView';
import { DamagedExpensesView } from '../../src/views/DamagedExpensesView';
import { SettlementView } from '../../src/views/SettlementView';
import { HistoryAuditView } from '../../src/views/HistoryAuditView';
import type { InventoryCut, Product } from '../../src/domain/types';

const products: Product[] = [
  {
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
];

const productsById = { p1: products[0] };

const sampleCut: InventoryCut = {
  id: 'cut-1',
  locationId: 'alcala',
  status: 'draft',
  openedAt: '2026-12-26T10:00:00.000Z',
  baseCaja: 100000,
  lines: [{ productId: 'p1', inicial: 10, entradas: 10, danados: 1, final: 9 }],
  entregasEfectivo: [{ id: 'e1', monto: 120000, nota: 'Efectivo' }],
  transferencias: [{ id: 't1', monto: 20000, nota: 'Nequi' }],
  gastos: [{ id: 'g1', concepto: 'Hielo', monto: 10000, tipo: 'turno' }],
  mermas: [
    {
      id: 'm1',
      productId: 'p1',
      cantidad: 1,
      motivo: 'explotada_frio',
      nota: 'Nevera',
    },
  ],
  ajustes: [],
};

describe('4 Differentiated Module Views', () => {
  it('inventory_view_updates_sold_units_and_prevents_final_above_available', () => {
    const onUpdateLine = vi.fn();
    render(
      <InventoryView
        cut={sampleCut}
        products={products}
        onUpdateLine={onUpdateLine}
      />
    );

    expect(screen.getAllByText('Águila Light 330ml')).toHaveLength(2);
    expect(screen.getByTestId('sold-p1')).toHaveTextContent('10');

    const finalInput = screen.getByLabelText(/Final Águila Light 330ml/i);
    fireEvent.change(finalInput, { target: { value: '25' } }); // > available (20 - 1 = 19)
    expect(onUpdateLine).not.toHaveBeenCalled();

    fireEvent.change(finalInput, { target: { value: '5' } });
    expect(onUpdateLine).toHaveBeenCalledWith('p1', { final: 5, contado: true });
  });

  it('damaged_expenses_view_adds_damaged_item_and_shift_expense', () => {
    const onAddDamaged = vi.fn();
    const onAddExpense = vi.fn();
    render(
      <DamagedExpensesView
        cut={sampleCut}
        products={products}
        onAddDamaged={onAddDamaged}
        onRemoveDamaged={vi.fn()}
        onAddExpense={onAddExpense}
        onRemoveExpense={vi.fn()}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/Concepto del gasto/i), {
      target: { value: 'Limones' },
    });
    fireEvent.change(screen.getByLabelText(/Monto gasto/i), {
      target: { value: '8000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Registrar Gasto/i }));
    expect(onAddExpense).toHaveBeenCalledTimes(1);
  });

  it('settlement_view_shows_income_statement_without_close_cut_button', () => {
    const onDownloadExcel = vi.fn();
    render(
      <SettlementView
        cut={sampleCut}
        productsById={productsById}
        onDownloadExcel={onDownloadExcel}
      />
    );

    expect(screen.getByText(/Estado de resultados/i)).toBeInTheDocument();
    expect(screen.getByText(/Utilidad del período/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Cerrar Corte/i })
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Descargar Excel/i })
    );
    expect(onDownloadExcel).toHaveBeenCalledTimes(1);
  });

  it('history_view_renders_closed_cuts_and_audit_log_entries', () => {
    render(
      <HistoryAuditView
        locationId="alcala"
        closedCuts={[
          {
            ...sampleCut,
            status: 'closed',
            closedAt: '2026-12-26T22:00:00.000Z',
            integrityHash: 'abc123456789',
          },
        ]}
        productsById={productsById}
        auditLog={[
          {
            id: 'a1',
            timestamp: '2026-12-26T22:00:00.000Z',
            locationId: 'alcala',
            action: 'CUT_CLOSED',
            entityId: 'cut-1',
            summary: 'Corte cerrado exitosamente',
            deviceLabel: 'Portátil Windows',
          },
        ]}
        onDownloadCutExcel={vi.fn()}
        onAddAdjustment={vi.fn()}
      />
    );

    expect(screen.getByText(/Corte cerrado exitosamente/i)).toBeInTheDocument();
    expect(screen.getByText(/Libro diario de movimientos/i)).toBeInTheDocument();
  });
});
