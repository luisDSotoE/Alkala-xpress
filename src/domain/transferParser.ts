/**
 * Parses fast batch transfer entries like "12k 7k 15k 24.5k 50400"
 * separated by spaces, commas, or hyphens into numeric amounts.
 */
export function parseBatchTransfers(rawInput: string): number[] {
  const tokens = rawInput
    .trim()
    .replace(/(\d),(\d+k)/gi, '$1.$2')
    .split(/[\s,;]+|(?<=\d|k)\s*-\s*(?=\d)/i)
    .map((t) => t.trim())
    .filter(Boolean);

  const amounts: number[] = [];
  for (const token of tokens) {
    const cleaned = token.replace(/\$/g, '').toLowerCase();
    const isK = cleaned.endsWith('k');
    const numericPart = (isK ? cleaned.slice(0, -1) : cleaned).replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(numericPart)) {
      continue;
    }
    const base = Number(numericPart);
    if (!Number.isFinite(base) || base <= 0) {
      continue;
    }
    amounts.push(isK ? Math.round(base * 1000) : Math.round(base));
  }
  return amounts;
}
