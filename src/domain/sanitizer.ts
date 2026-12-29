/**
 * Trims surrounding whitespace and strips ASCII control characters
 * while preserving readable Spanish text.
 */
export function sanitizeText(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

const EXCEL_FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

/**
 * Neutralizes Excel Formula Injection (CSV/XLSX) by prefixing a single quote
 * when a string starts with formula trigger characters.
 */
export function sanitizeExcelCell(value: string | number): string | number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const cleaned = sanitizeText(value);
  if (EXCEL_FORMULA_TRIGGERS.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}
