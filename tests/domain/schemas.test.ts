import { describe, expect, it } from 'vitest';
import {
  CutLineItemSchema,
  ProductSchema,
  AppDatabaseSchema,
} from '../../src/domain/schemas';
import { sanitizeExcelCell, sanitizeText } from '../../src/domain/sanitizer';

describe('Domain sanitizer', () => {
  it('sanitizeExcelCell_prefixes_formula_triggers', () => {
    expect(sanitizeExcelCell('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeExcelCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeExcelCell('-1+1')).toBe("'-1+1");
    expect(sanitizeExcelCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeExcelCell('\t=1+1')).toBe("'=1+1");
    expect(sanitizeExcelCell('\r=1+1')).toBe("'=1+1");
    expect(sanitizeExcelCell('Águila Light 330ml')).toBe('Águila Light 330ml');
    expect(sanitizeExcelCell(4500)).toBe(4500);
  });

  it('sanitizeText trims whitespace and strips control characters', () => {
    expect(sanitizeText('  Cerveza\u0000 Poker  ')).toBe('Cerveza Poker');
  });
});

describe('Domain Zod schemas', () => {
  it('rejects_negative_quantities_or_prices', () => {
    const badProduct = ProductSchema.safeParse({
      id: 'prod-1',
      nombre: 'Poker 330ml',
      categoria: 'cervezas',
      costoCompra: -100,
      preciosPorLocal: {
        alcala: 5000,
        muelle_turistico: 6000,
        muelle_abajo: 5000,
      },
      activo: true,
    });
    expect(badProduct.success).toBe(false);
  });

  it('rejects_damaged_exceeding_available_stock', () => {
    const result = CutLineItemSchema.safeParse({
      productId: 'prod-1',
      inicial: 10,
      entradas: 5,
      danados: 16,
      final: 0,
    });
    expect(result.success).toBe(false);
  });

  it('rejects_final_exceeding_available_minus_damaged', () => {
    const result = CutLineItemSchema.safeParse({
      productId: 'prod-1',
      inicial: 10,
      entradas: 5,
      danados: 3,
      final: 13,
    });
    expect(result.success).toBe(false);
  });

  it('accepts valid cut line item and valid AppDatabase', () => {
    const lineResult = CutLineItemSchema.safeParse({
      productId: 'prod-1',
      inicial: 10,
      entradas: 5,
      danados: 2,
      final: 8,
    });
    expect(lineResult.success).toBe(true);

    const dbResult = AppDatabaseSchema.safeParse({
      version: 1,
      revision: 1,
      updatedAt: '2026-12-26T15:00:00.000Z',
      products: [],
      drafts: {
        alcala: null,
        muelle_turistico: null,
        muelle_abajo: null,
      },
      closedCuts: [],
      auditLog: [],
    });
    expect(dbResult.success).toBe(true);
  });
});
