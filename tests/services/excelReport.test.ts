import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  buildCutFilename,
  buildCutWorkbookBuffer,
  buildProductsCatalogWorkbookBuffer,
} from '../../src/services/excelReport';
import {
  buildCutPdfBuffer,
  buildCutPdfFilename,
  buildProductsCatalogPdfBuffer,
} from '../../src/services/pdfReport';
import { calculateCutSummary } from '../../src/domain/accounting';
import { createInitialDatabase } from '../../src/services/localStore';
import type { InventoryCut, Product } from '../../src/domain/types';

describe('Excel report generator', () => {
  it('builds standardized filename per location and timestamp', () => {
    expect(buildCutFilename('alcala', '2026-12-26T21:05:00.000Z')).toMatch(
      /^Cierre_Alkala_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx$/
    );
    expect(
      buildCutFilename('muelle_turistico', '2026-12-26T21:05:00.000Z')
    ).toMatch(/^Cierre_MuelleTuristico_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx$/);
    expect(
      buildCutFilename('muelle_abajo', '2026-12-26T21:05:00.000Z')
    ).toMatch(/^Cierre_MuelleAbajo_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx$/);
  });

  it('generates_valid_xlsx_with_4_sheets_and_sanitizes_formula_injection', async () => {
    const products: Record<string, Product> = {
      p1: {
        id: 'p1',
        nombre: '=1+1',
        categoria: 'cervezas',
        costoCompra: 2500,
        preciosPorLocal: {
          alcala: 5000,
          muelle_turistico: 6000,
          muelle_abajo: 5000,
        },
        activo: true,
      },
    };

    const cut: InventoryCut = {
      id: 'cut-100',
      locationId: 'alcala',
      status: 'closed',
      openedAt: '2026-12-26T10:00:00.000Z',
      closedAt: '2026-12-26T22:00:00.000Z',
      deviceLabel: 'Portátil Windows',
      integrityHash: 'abc123',
      baseCaja: 100000,
      lines: [
        { productId: 'p1', inicial: 10, entradas: 10, danados: 1, final: 9 },
      ],
      entregasEfectivo: [{ id: 'e1', monto: 120000, nota: 'Caja' }],
      transferencias: [{ id: 't1', monto: 20000, nota: 'Nequi' }],
      gastos: [{ id: 'g1', concepto: '+Hielo', monto: 10000, tipo: 'turno' }],
      mermas: [
        {
          id: 'm1',
          productId: 'p1',
          cantidad: 1,
          motivo: 'explotada_frio',
          nota: '@nevera',
        },
      ],
      ajustes: [],
    };

    const summary = calculateCutSummary(cut, products);
    const buffer = await buildCutWorkbookBuffer(cut, summary, products);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer.buffer as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Resumen',
      'Inventario',
      'Dañados y Gastos',
      'Auditoría y Ajustes',
    ]);

    const invSheet = wb.getWorksheet('Inventario')!;
    // Row 1 is title, Row 2 is headers, Row 3 is first product
    expect(invSheet.getRow(3).getCell(1).value).toBe("'=1+1");
    expect(invSheet.getRow(3).getCell(6).value).toBe(10); // vendidas
    expect(invSheet.getRow(3).getCell(8).value).toBe(50000); // venta total

    const dgSheet = wb.getWorksheet('Dañados y Gastos')!;
    const cellValues: unknown[] = [];
    dgSheet.eachRow((row) => {
      row.eachCell((cell) => cellValues.push(cell.value));
    });
    expect(cellValues).toContain("'+Hielo");
    expect(cellValues).toContain("'@nevera");
  });

  it('generates_products_catalog_xlsx_with_all_products', async () => {
    const db = createInitialDatabase();
    db.products = [
      {
        id: 'p1',
        nombre: 'POKER',
        categoria: 'cervezas',
        costoCompra: 2000,
        preciosPorLocal: {
          alcala: 3500,
          muelle_turistico: 4000,
          muelle_abajo: 3500,
        },
        activo: true,
        sedesActivas: {
          alcala: true,
          muelle_turistico: false,
          muelle_abajo: true,
        },
      },
    ];
    const buffer = await buildProductsCatalogWorkbookBuffer(db);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer.buffer as ArrayBuffer);
    const ws = wb.getWorksheet('Productos')!;
    expect(ws.getRow(3).getCell(1).value).toBe('POKER');
    expect(ws.getRow(3).getCell(5).value).toBe('Sí');
    expect(ws.getRow(3).getCell(8).value).toBe('No');
  });

  it('generates_valid_pdf_reports_for_cut_and_catalog', () => {
    const db = createInitialDatabase();
    db.products = [
      {
        id: 'p1',
        nombre: 'POKER',
        categoria: 'cervezas',
        costoCompra: 2000,
        preciosPorLocal: {
          alcala: 3500,
          muelle_turistico: 4000,
          muelle_abajo: 3500,
        },
        activo: true,
      },
    ];
    const cut = db.drafts.alcala!;
    const summary = calculateCutSummary(cut, { p1: db.products[0] });
    expect(buildCutPdfFilename('alcala', '2026-12-26T21:05:00.000Z')).toMatch(
      /^Cierre_Alkala_\d{4}-\d{2}-\d{2}_\d{4}\.pdf$/
    );

    const cutPdf = buildCutPdfBuffer(cut, summary, { p1: db.products[0] });
    expect(cutPdf.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(cutPdf.slice(0, 5))).toBe('%PDF-');

    const catPdf = buildProductsCatalogPdfBuffer(db);
    expect(catPdf.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(catPdf.slice(0, 5))).toBe('%PDF-');
  });
});
