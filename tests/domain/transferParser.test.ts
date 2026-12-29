import { describe, expect, it } from 'vitest';
import { parseBatchTransfers } from '../../src/domain/transferParser';

describe('parseBatchTransfers', () => {
  it('parses single and multiple k-shorthand or full amounts', () => {
    expect(parseBatchTransfers('12k 7k 15k - 24.5k, 50400')).toEqual([
      12000, 7000, 15000, 24500, 50400,
    ]);
    expect(parseBatchTransfers('24,5k')).toEqual([24500]);
    expect(parseBatchTransfers('0 -500 abc')).toEqual([]);
  });
});
