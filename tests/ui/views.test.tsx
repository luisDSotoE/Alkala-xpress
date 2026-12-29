import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { InventoryView } from '../../src/views/InventoryView';
import { ProductsView } from '../../src/views/ProductsView';
import { DamagedExpensesView } from '../../src/views/DamagedExpensesView';
import { SettlementView } from '../../src/views/SettlementView';
import { HistoryAuditView } from '../../src/views/HistoryAuditView';
import { createInitialDatabase } from '../../src/services/localStore';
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
    const onUpdateCutFields = vi.fn();
    render(
      <InventoryView
        cut={sampleCut}
        products={products}
        onUpdateLine={onUpdateLine}
        onUpdateCutFields={onUpdateCutFields}
      />
    );

    expect(screen.getAllByText('Águila Light 330ml')).toHaveLength(2);
    expect(screen.getByTestId('sold-p1')).toHaveTextContent('10');

    const finalInput = screen.getByLabelText(/Final Águila Light 330ml/i);
    fireEvent.change(finalInput, { target: { value: '25' } }); // > available (20 - 1 = 19)
    expect(onUpdateLine).not.toHaveBeenCalled();

    fireEvent.change(finalInput, { target: { value: '5' } });
    expect(onUpdateLine).toHaveBeenCalledWith('p1', { final: 5, contado: true });

    const entInput = screen.getByLabelText(/^Entrada 1 · 26\/12 Águila Light 330ml$/i);
    fireEvent.change(entInput, { target: { value: '12' } });
    expect(onUpdateLine).toHaveBeenCalledWith('p1', { entradas: 12 });

    fireEvent.click(
      screen.getByRole('button', { name: /^Agregar entrada Águila Light 330ml$/i })
    );
    expect(onUpdateLine).toHaveBeenCalledWith('p1', {
      entryMeta: [
        { id: 'e1', date: '2026-12-26' },
        expect.objectContaining({ date: expect.any(String) }),
      ],
    });
  });

  it('prevents_adding_empty_consecutive_entry_when_current_is_zero', () => {
    const onUpdateLine = vi.fn();
    render(
      <InventoryView
        cut={{
          ...sampleCut,
          lines: [{ ...sampleCut.lines[0], entradas: 0 }],
        }}
        products={products}
        onUpdateLine={onUpdateLine}
      />
    );

    fireEvent.click(
      screen.getByRole('button', { name: /^Agregar entrada Águila Light 330ml$/i })
    );
    expect(onUpdateLine).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Ingresa una cantidad mayor a 0 en la entrada actual/i)
    ).toBeInTheDocument();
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

  it('products_view_toggles_sede_visibility_and_edits_initial_stock', () => {
    const db = createInitialDatabase();
    db.products = products;
    const onSaveProduct = vi.fn();
    const onUpdateInitialStock = vi.fn();

    render(
      <ProductsView
        db={db}
        onSaveProduct={onSaveProduct}
        onDeleteProduct={vi.fn()}
        onReorderProducts={vi.fn()}
        onUpdateInitialStock={onUpdateInitialStock}
      />
    );

    const toggleBtn = screen.getByRole('button', {
      name: /Águila Light 330ml visible en Muelle Turístico/i,
    });
    fireEvent.click(toggleBtn);
    expect(onSaveProduct).toHaveBeenCalledTimes(1);
    expect(onSaveProduct.mock.calls[0][0].sedesActivas).toEqual({
      alcala: true,
      muelle_turistico: false,
      muelle_abajo: true,
    });

    const initInput = screen.getByLabelText(
      /Inicial Águila Light 330ml en Alkalá/i
    );
    fireEvent.change(initInput, { target: { value: '24' } });
    expect(onUpdateInitialStock).toHaveBeenCalledWith('alcala', 'p1', 24);

    fireEvent.click(
      screen.getByRole('button', { name: /^Editar Águila Light 330ml$/i })
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Editar nombre/i), {
      target: { value: 'Águila Light Botella' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
    expect(onSaveProduct).toHaveBeenCalledTimes(2);
    expect(onSaveProduct.mock.calls[1][0].nombre).toBe('Águila Light Botella');
    expect(onSaveProduct.mock.calls[1][1]).toBe(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('inventory_view_closes_using_cuadre_efectivo_and_transferencias_without_payment_mode_dropdown', () => {
    const onCloseInventory = vi.fn();
    render(
      <InventoryView
        cut={{
          ...sampleCut,
          lines: [{ ...sampleCut.lines[0], contado: true }],
          entregasEfectivo: [{ id: 'e1', monto: 30000 }],
          transferencias: [{ id: 't1', monto: 20000 }],
        }}
        products={products}
        onUpdateLine={vi.fn()}
        onCloseInventory={onCloseInventory}
      />
    );

    expect(screen.queryByLabelText(/Modo de pago/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar inventario/i }));

    expect(onCloseInventory).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('Efectivo'),
      [
        { cuentaNombre: 'Efectivo', monto: 30000 },
        { cuentaNombre: 'Transferencia', monto: 20000 },
      ]
    );
  });
});
