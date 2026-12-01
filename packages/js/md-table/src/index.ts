/**
 * Generate aligned Markdown tables from rows of data.
 */

/** Column alignment. */
export type Align = 'none' | 'left' | 'right' | 'center';

/** A table cell value. Other values (floats, objects) throw a `TypeError`. */
export type Cell = string | number | bigint | boolean | null | undefined;

/** Options for {@link mdTable}. */
export interface MdTableOptions {
  /** Alignment per column. Missing entries mean `'none'`. */
  align?: readonly Align[];
}

// Normative width tables: flat [lo, hi, lo, hi, ...], sorted and disjoint.
const ZERO: readonly number[] = [
  0x300, 0x36f, 0x483, 0x489, 0x591, 0x5bd, 0x5bf, 0x5bf, 0x5c1, 0x5c2, 0x5c4, 0x5c5, 0x5c7, 0x5c7,
  0x610, 0x61a, 0x64b, 0x65f, 0x670, 0x670, 0x6d6, 0x6dc, 0x6df, 0x6e4, 0x6e7, 0x6e8, 0x6ea, 0x6ed,
  0xe31, 0xe31, 0xe34, 0xe3a, 0xe47, 0xe4e, 0x1ab0, 0x1aff, 0x1dc0, 0x1dff, 0x200b, 0x200f, 0x2028,
  0x202e, 0x2060, 0x2064, 0x20d0, 0x20ff, 0x302a, 0x302d, 0x3099, 0x309a, 0xfe00, 0xfe0f, 0xfe20,
  0xfe2f, 0xfeff, 0xfeff, 0xe0100, 0xe01ef,
];

const WIDE: readonly number[] = [
  0x1100, 0x115f, 0x231a, 0x231b, 0x2329, 0x232a, 0x23e9, 0x23ec, 0x23f0, 0x23f0, 0x23f3, 0x23f3,
  0x25fd, 0x25fe, 0x2614, 0x2615, 0x2648, 0x2653, 0x267f, 0x267f, 0x2693, 0x2693, 0x26a1, 0x26a1,
  0x26aa, 0x26ab, 0x26bd, 0x26be, 0x26c4, 0x26c5, 0x26ce, 0x26ce, 0x26d4, 0x26d4, 0x26ea, 0x26ea,
  0x26f2, 0x26f3, 0x26f5, 0x26f5, 0x26fa, 0x26fa, 0x26fd, 0x26fd, 0x2705, 0x2705, 0x270a, 0x270b,
  0x2728, 0x2728, 0x274c, 0x274c, 0x274e, 0x274e, 0x2753, 0x2755, 0x2757, 0x2757, 0x2795, 0x2797,
  0x27b0, 0x27b0, 0x27bf, 0x27bf, 0x2b1b, 0x2b1c, 0x2b50, 0x2b50, 0x2b55, 0x2b55, 0x2e80, 0x303e,
  0x3041, 0x33ff, 0x3400, 0x4dbf, 0x4e00, 0xa4cf, 0xa960, 0xa97f, 0xac00, 0xd7a3, 0xf900, 0xfaff,
  0xfe10, 0xfe19, 0xfe30, 0xfe6f, 0xff01, 0xff60, 0xffe0, 0xffe6, 0x1f300, 0x1f64f, 0x1f680,
  0x1f6ff, 0x1f900, 0x1f9ff, 0x20000, 0x2fffd, 0x30000, 0x3fffd,
];

function inRanges(table: readonly number[], cp: number): boolean {
  let lo = 0;
  let hi = table.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < (table[mid * 2] as number)) {
      hi = mid - 1;
    } else if (cp > (table[mid * 2 + 1] as number)) {
      lo = mid + 1;
    } else {
      return true;
    }
  }
  return false;
}

/**
 * Terminal display width of a string, from fixed range tables (no Unicode
 * database is consulted). Combining marks and zero-width characters count 0,
 * East Asian wide characters and common emoji count 2, everything else 1.
 * The sum is taken per code point; lone surrogates count 1.
 *
 * @param text The raw text, with no cleanup or escaping applied.
 * @returns The display width.
 * @throws {TypeError} If `text` is not a string.
 */
export function displayWidth(text: string): number {
  if (typeof text !== 'string') {
    throw new TypeError('displayWidth: text must be a string');
  }
  let width = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (cp < 0x300) {
      width += 1;
    } else if (inRanges(ZERO, cp)) {
      // zero width
    } else if (inRanges(WIDE, cp)) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

const ALIGNS: readonly string[] = ['none', 'left', 'right', 'center'];

function trimSpaces(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && s.charCodeAt(start) === 32) start++;
  while (end > start && s.charCodeAt(end - 1) === 32) end--;
  return start === 0 && end === s.length ? s : s.slice(start, end);
}

function clean(raw: string): string {
  let s = raw.replace(/\r\n|\n|\r/g, '<br>').replace(/\t/g, ' ');
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are removed on purpose
  s = s.replace(/[\u0000-\u001f\u007f]/g, '');
  s = trimSpaces(s);
  return s.replace(/\\(?=\|)|\|/g, (m) => (m === '|' ? '\\|' : '\\\\'));
}

function cellText(value: unknown, where: string): string {
  switch (typeof value) {
    case 'string':
      return value;
    case 'boolean':
      return value ? 'true' : 'false';
    case 'bigint':
      return value.toString();
    case 'number':
      if (!Number.isInteger(value)) {
        throw new TypeError(
          `mdTable: ${where} is a non-integer number; convert it to a string first`,
        );
      }
      if (!Number.isSafeInteger(value)) {
        throw new RangeError(
          `mdTable: ${where} is an integer outside the safe range; use a bigint or a string`,
        );
      }
      return String(value);
    default:
      if (value === null || value === undefined) return '';
      throw new TypeError(
        `mdTable: ${where} must be a string, integer, boolean, null or undefined`,
      );
  }
}

function pad(text: string, w: number, width: number, align: string): string {
  const p = w - width;
  if (align === 'right') return ' '.repeat(p) + text;
  if (align === 'center') {
    const l = Math.floor(p / 2);
    return ' '.repeat(l) + text + ' '.repeat(p - l);
  }
  return text + ' '.repeat(p);
}

function separator(w: number, align: string): string {
  if (align === 'left') return `:${'-'.repeat(w - 1)}`;
  if (align === 'right') return `${'-'.repeat(w - 1)}:`;
  if (align === 'center') return `:${'-'.repeat(w - 2)}:`;
  return '-'.repeat(w);
}

/**
 * Render rows as a GitHub-flavoured Markdown table with padded columns.
 * Pipes, backslashes before pipes and line breaks are escaped so a cell can
 * never break the table. Line breaks become `<br>`.
 *
 * @param header Column titles (strings). At least one column is required.
 * @param rows Body rows. Shorter rows are padded with empty cells.
 * @param options Optional `align` array, one entry per column.
 * @returns The table, lines joined with `\n`, no trailing newline.
 * @throws {TypeError} If `header` is not an array of strings, `rows` is not an
 * array of arrays, a cell is a float or other unsupported value, or `align` is
 * not an array of strings.
 * @throws {RangeError} If `header` is empty, a row or `align` is longer than
 * the header, an alignment name is unknown, or a number cell is an integer
 * outside the safe range.
 */
export function mdTable(
  header: readonly string[],
  rows: readonly (readonly Cell[])[],
  options?: MdTableOptions,
): string {
  if (!Array.isArray(header)) throw new TypeError('mdTable: header must be an array of strings');
  if (!Array.isArray(rows)) throw new TypeError('mdTable: rows must be an array of arrays');
  if (options !== undefined && (typeof options !== 'object' || options === null)) {
    throw new TypeError('mdTable: options must be an object');
  }
  const n = header.length;
  if (n === 0) throw new RangeError('mdTable: header must have at least one column');
  const alignOpt: unknown = options?.align;
  if (alignOpt !== undefined && !Array.isArray(alignOpt)) {
    throw new TypeError('mdTable: align must be an array');
  }
  const aligns: string[] = [];
  if (alignOpt !== undefined) {
    const list = alignOpt as unknown[];
    if (list.length > n) {
      throw new RangeError(
        `mdTable: align has ${list.length} entries but the header has ${n} columns`,
      );
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (typeof a !== 'string') throw new TypeError(`mdTable: align entry ${i} must be a string`);
      if (!ALIGNS.includes(a))
        throw new RangeError(`mdTable: unknown alignment "${a}" at column ${i}`);
      aligns.push(a);
    }
  }
  while (aligns.length < n) aligns.push('none');

  const widths: number[] = new Array<number>(n).fill(3);
  const grid: string[][] = [];
  const gridW: number[][] = [];
  const addRow = (cells: string[]): void => {
    const ws: number[] = new Array<number>(n);
    for (let c = 0; c < n; c++) {
      const w = displayWidth(cells[c] as string);
      ws[c] = w;
      if (w > (widths[c] as number)) widths[c] = w;
    }
    grid.push(cells);
    gridW.push(ws);
  };

  const head: string[] = new Array<string>(n);
  for (let c = 0; c < n; c++) {
    const h: unknown = header[c];
    if (typeof h !== 'string') throw new TypeError(`mdTable: header cell ${c} must be a string`);
    head[c] = clean(h);
  }
  addRow(head);

  for (let r = 0; r < rows.length; r++) {
    const row: unknown = rows[r];
    if (!Array.isArray(row)) throw new TypeError(`mdTable: row ${r} must be an array`);
    if (row.length > n) {
      throw new RangeError(`mdTable: row ${r} has ${row.length} cells but the header has ${n}`);
    }
    const cells: string[] = new Array<string>(n);
    for (let c = 0; c < n; c++) {
      cells[c] = c < row.length ? clean(cellText(row[c], `cell at row ${r}, column ${c}`)) : '';
    }
    addRow(cells);
  }

  const lines: string[] = [];
  for (let r = 0; r < grid.length; r++) {
    const cells = grid[r] as string[];
    const ws = gridW[r] as number[];
    const out: string[] = new Array<string>(n);
    for (let c = 0; c < n; c++) {
      out[c] = pad(cells[c] as string, widths[c] as number, ws[c] as number, aligns[c] as string);
    }
    lines.push(`| ${out.join(' | ')} |`);
    if (r === 0) {
      const sep: string[] = new Array<string>(n);
      for (let c = 0; c < n; c++) sep[c] = separator(widths[c] as number, aligns[c] as string);
      lines.push(`| ${sep.join(' | ')} |`);
    }
  }
  return lines.join('\n');
}
