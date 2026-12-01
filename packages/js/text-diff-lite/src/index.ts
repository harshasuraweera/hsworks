/**
 * Line, word and character diffs using the Myers O(ND) algorithm, plus a
 * unified-diff formatter.
 */

/** Kind of a diff part. */
export type DiffType = 'equal' | 'insert' | 'delete';

/** One merged run of a diff. */
export interface DiffPart {
  type: DiffType;
  value: string;
}

/** Options for {@link diffLines} and {@link diffWords}. */
export interface DiffOptions {
  /** Compare case-insensitively (default `false`). */
  ignoreCase?: boolean;
  /** Compare with whitespace collapsed (default `false`). */
  ignoreWhitespace?: boolean;
}

/** Options for {@link formatUnified}. */
export interface UnifiedOptions extends DiffOptions {
  /** Lines of context around each change (default `3`). */
  context?: number;
  /** Name for the `---` header. Headers are printed when either name is given. */
  fromFile?: string;
  /** Name for the `+++` header. */
  toFile?: string;
}

const WS_CHARS = '\\t-\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RUN = new RegExp(`[${WS_CHARS}]+`, 'g');
const TOKEN_RE = new RegExp(`[${WS_CHARS}]+|[^${WS_CHARS}]+`, 'g');
const WS_START = new RegExp(`^[${WS_CHARS}]`);

const EQ = 0;
const INS = 1;
const DEL = 2;
const NAMES: DiffType[] = ['equal', 'insert', 'delete'];

interface Op {
  t: number;
  v: string;
}

/** Indexed read that the loop bounds already guarantee is in range. */
function g<T>(arr: ArrayLike<T>, i: number): T {
  return arr[i] as T;
}

function requireString(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string, got ${value === null ? 'null' : typeof value}`);
  }
}

function readFlag(options: object, key: 'ignoreCase' | 'ignoreWhitespace'): boolean {
  const value = (options as Record<string, unknown>)[key];
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new TypeError(`options.${key} must be a boolean`);
  return value;
}

function readOptions(options: unknown): { ic: boolean; iw: boolean } {
  if (options === undefined) return { ic: false, iw: false };
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('options must be an object');
  }
  return { ic: readFlag(options, 'ignoreCase'), iw: readFlag(options, 'ignoreWhitespace') };
}

function collapse(s: string): string {
  let r = s.replace(WS_RUN, ' ');
  if (r.startsWith(' ')) r = r.slice(1);
  if (r.endsWith(' ')) r = r.slice(0, -1);
  return r;
}

function splitLines(s: string): string[] {
  const out: string[] = [];
  let start = 0;
  while (start < s.length) {
    const i = s.indexOf('\n', start);
    if (i === -1) {
      out.push(s.slice(start));
      break;
    }
    out.push(s.slice(start, i + 1));
    start = i + 1;
  }
  return out;
}

/**
 * Linear-space Myers (divide and conquer on the middle snake) on key arrays.
 * Returns op codes in order. Time O((N+M)D), memory O(N+M).
 */
function linearMyers(a: string[], b: string[]): number[] {
  const codes: number[] = [];
  const off = a.length + b.length + 2;
  const vf = new Int32Array(2 * off + 4);
  const vb = new Int32Array(2 * off + 4);

  function midSnake(aLo: number, n: number, bLo: number, m: number): number[] {
    const delta = n - m;
    const odd = (delta & 1) !== 0;
    vf[off + 1] = 0;
    vb[off + 1] = 0;
    for (let d = 0; ; d++) {
      for (let k = -d; k <= d; k += 2) {
        let x =
          k === -d || (k !== d && g(vf, off + k - 1) < g(vf, off + k + 1))
            ? g(vf, off + k + 1)
            : g(vf, off + k - 1) + 1;
        let y = x - k;
        const xs = x;
        const ys = y;
        while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
          x++;
          y++;
        }
        vf[off + k] = x;
        if (
          odd &&
          k >= delta - (d - 1) &&
          k <= delta + (d - 1) &&
          x + g(vb, off + delta - k) >= n
        ) {
          return [xs, ys, x, y];
        }
      }
      for (let k = -d; k <= d; k += 2) {
        let x =
          k === -d || (k !== d && g(vb, off + k - 1) < g(vb, off + k + 1))
            ? g(vb, off + k + 1)
            : g(vb, off + k - 1) + 1;
        let y = x - k;
        const xs = x;
        const ys = y;
        while (x < n && y < m && a[aLo + n - 1 - x] === b[bLo + m - 1 - y]) {
          x++;
          y++;
        }
        vb[off + k] = x;
        if (!odd && k >= delta - d && k <= delta + d && x + g(vf, off + delta - k) >= n) {
          return [n - x, m - y, n - xs, m - ys];
        }
      }
    }
  }

  function solve(aStart: number, aEnd: number, bStart: number, bEnd: number): void {
    let aLo = aStart;
    let aHi = aEnd;
    let bLo = bStart;
    let bHi = bEnd;
    while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) {
      codes.push(EQ);
      aLo++;
      bLo++;
    }
    let suffix = 0;
    while (aLo < aHi && bLo < bHi && a[aHi - 1] === b[bHi - 1]) {
      suffix++;
      aHi--;
      bHi--;
    }
    const n = aHi - aLo;
    const m = bHi - bLo;
    if (n === 0) {
      for (let i = 0; i < m; i++) codes.push(INS);
    } else if (m === 0) {
      for (let i = 0; i < n; i++) codes.push(DEL);
    } else {
      const [xs, ys, xe, ye] = midSnake(aLo, n, bLo, m) as [number, number, number, number];
      solve(aLo, aLo + xs, bLo, bLo + ys);
      for (let i = xe - xs; i > 0; i--) codes.push(EQ);
      solve(aLo + xe, aHi, bLo + ye, bHi);
    }
    for (let i = 0; i < suffix; i++) codes.push(EQ);
  }

  solve(0, a.length, 0, b.length);
  return codes;
}

/**
 * Myers shortest edit script on key arrays. Tokens that occur on only one side
 * can never match, so they are removed first and re-inserted afterwards; this
 * keeps completely different inputs linear.
 */
function myers(a: string[], b: string[]): number[] {
  const inA = new Set(a);
  const inB = new Set(b);
  const keptA: number[] = [];
  const keptB: number[] = [];
  a.forEach((t, i) => {
    if (inB.has(t)) keptA.push(i);
  });
  b.forEach((t, i) => {
    if (inA.has(t)) keptB.push(i);
  });
  const inner = linearMyers(
    keptA.map((i) => a[i] as string),
    keptB.map((i) => b[i] as string),
  );
  const codes: number[] = [];
  let pa = 0;
  let pb = 0;
  let ia = 0;
  let ib = 0;
  for (const c of inner) {
    if (c !== INS) {
      for (const target = g(keptA, ia++); pa < target; pa++) codes.push(DEL);
    }
    if (c !== DEL) {
      for (const target = g(keptB, ib++); pb < target; pb++) codes.push(INS);
    }
    codes.push(c);
    if (c !== INS) pa++;
    if (c !== DEL) pb++;
  }
  while (pa < a.length) {
    codes.push(DEL);
    pa++;
  }
  while (pb < b.length) {
    codes.push(INS);
    pb++;
  }
  return codes;
}

/** Diff token arrays; equal ops carry the text of `b`; deletes before inserts. */
function diffOps(at: string[], bt: string[], ak: string[], bk: string[]): Op[] {
  const codes = myers(ak, bk);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  let p = 0;
  while (p < codes.length) {
    if (codes[p] === EQ) {
      ops.push({ t: EQ, v: g(bt, j) });
      i++;
      j++;
      p++;
      continue;
    }
    const dels: Op[] = [];
    const inss: Op[] = [];
    while (p < codes.length && codes[p] !== EQ) {
      if (codes[p] === DEL) dels.push({ t: DEL, v: g(at, i++) });
      else inss.push({ t: INS, v: g(bt, j++) });
      p++;
    }
    for (const o of dels) ops.push(o);
    for (const o of inss) ops.push(o);
  }
  return ops;
}

function merge(ops: Op[]): DiffPart[] {
  const parts: DiffPart[] = [];
  const buf: string[][] = [];
  let lastT = -1;
  for (const o of ops) {
    if (o.t === lastT) g(buf, buf.length - 1).push(o.v);
    else {
      parts.push({ type: g(NAMES, o.t), value: '' });
      buf.push([o.v]);
      lastT = o.t;
    }
  }
  parts.forEach((p, i) => {
    p.value = g(buf, i).join('');
  });
  return parts;
}

function keyer(ic: boolean, iw: boolean, tokenWs: boolean): (t: string) => string {
  return (t) => {
    let k = t;
    if (ic) k = k.toLowerCase();
    if (iw) {
      if (!tokenWs) k = collapse(k);
      else if (WS_START.test(t)) k = ' ';
    }
    return k;
  };
}

function lineOps(a: string, b: string, options: unknown): Op[] {
  requireString(a, 'a');
  requireString(b, 'b');
  const { ic, iw } = readOptions(options);
  const key = keyer(ic, iw, false);
  const at = splitLines(a);
  const bt = splitLines(b);
  return diffOps(at, bt, at.map(key), bt.map(key));
}

/**
 * Diff two strings line by line. Lines keep their line endings (`\n` or
 * `\r\n`); a missing final newline makes the last line distinct.
 * With `ignoreWhitespace`, runs of whitespace are collapsed and trimmed before
 * comparing. Equal parts carry the text of `b`, so reconstructing `a` from
 * equal and delete parts is exact only when no ignore option is set.
 * Worst case time is O((N+M)D) where D is the edit distance.
 *
 * @param a Old text.
 * @param b New text.
 * @param options `ignoreCase`, `ignoreWhitespace`.
 * @returns Merged parts; within a change, deletes come before inserts.
 * @throws {TypeError} If `a` or `b` is not a string, or an option has the wrong type.
 */
export function diffLines(a: string, b: string, options?: DiffOptions): DiffPart[] {
  return merge(lineOps(a, b, options));
}

/**
 * Diff two strings word by word. Tokens are runs of non-whitespace and runs
 * of whitespace. With `ignoreWhitespace`, all whitespace runs compare equal.
 * Equal parts carry the text of `b`.
 *
 * @param a Old text.
 * @param b New text.
 * @param options `ignoreCase`, `ignoreWhitespace`.
 * @returns Merged parts; within a change, deletes come before inserts.
 * @throws {TypeError} If `a` or `b` is not a string, or an option has the wrong type.
 */
export function diffWords(a: string, b: string, options?: DiffOptions): DiffPart[] {
  requireString(a, 'a');
  requireString(b, 'b');
  const { ic, iw } = readOptions(options);
  const key = keyer(ic, iw, true);
  const at = a.match(TOKEN_RE) ?? [];
  const bt = b.match(TOKEN_RE) ?? [];
  return merge(diffOps(at, bt, at.map(key), bt.map(key)));
}

/**
 * Diff two strings by Unicode code point (surrogate pairs are never split).
 *
 * @param a Old text.
 * @param b New text.
 * @returns Merged parts; within a change, deletes come before inserts.
 * @throws {TypeError} If `a` or `b` is not a string.
 */
export function diffChars(a: string, b: string): DiffPart[] {
  requireString(a, 'a');
  requireString(b, 'b');
  const at = Array.from(a);
  const bt = Array.from(b);
  return merge(diffOps(at, bt, at, bt));
}

function hunkRange(start: number, count: number): string {
  const s = count === 0 ? start : start + 1;
  return count === 1 ? `${s}` : `${s},${count}`;
}

/**
 * Format a line diff as a unified diff (GNU style). Returns `''` when the
 * inputs are equal. A range of one line is written `-l`, not `-l,1`, as GNU
 * diff does. Lines without a final newline are followed by
 * `\ No newline at end of file`.
 *
 * @param a Old text.
 * @param b New text.
 * @param options `context` (default 3), `fromFile`, `toFile`, `ignoreCase`, `ignoreWhitespace`.
 * @returns The unified diff text.
 * @throws {TypeError} If an input or option has the wrong type.
 * @throws {RangeError} If `context` is not a non-negative safe integer.
 */
export function formatUnified(a: string, b: string, options?: UnifiedOptions): string {
  let context = 3;
  let fromFile: string | undefined;
  let toFile: string | undefined;
  if (options !== undefined) {
    if (typeof options !== 'object' || options === null) {
      throw new TypeError('options must be an object');
    }
    if (options.context !== undefined) {
      if (typeof options.context !== 'number')
        throw new TypeError('options.context must be a number');
      if (!Number.isSafeInteger(options.context) || options.context < 0) {
        throw new RangeError('options.context must be a non-negative safe integer');
      }
      context = options.context;
    }
    fromFile = options.fromFile;
    toFile = options.toFile;
    if (fromFile !== undefined) requireString(fromFile, 'options.fromFile');
    if (toFile !== undefined) requireString(toFile, 'options.toFile');
  }
  const ops = lineOps(a, b, options);
  const aLine: number[] = [];
  const bLine: number[] = [];
  let ai = 0;
  let bi = 0;
  const changed: number[] = [];
  ops.forEach((o, idx) => {
    aLine.push(ai);
    bLine.push(bi);
    if (o.t !== INS) ai++;
    if (o.t !== DEL) bi++;
    if (o.t !== EQ) changed.push(idx);
  });
  if (changed.length === 0) return '';
  const ranges: Array<[number, number]> = [];
  for (const c of changed) {
    const s = Math.max(0, c - context);
    const e = Math.min(ops.length, c + context + 1);
    const last = ranges[ranges.length - 1];
    if (last !== undefined && s <= last[1]) last[1] = e;
    else ranges.push([s, e]);
  }
  const out: string[] = [];
  if (fromFile !== undefined || toFile !== undefined) {
    out.push(`--- ${fromFile ?? 'a'}\n+++ ${toFile ?? 'b'}\n`);
  }
  for (const [s, e] of ranges) {
    let ac = 0;
    let bc = 0;
    const body: string[] = [];
    for (let i = s; i < e; i++) {
      const o = g(ops, i);
      if (o.t !== INS) ac++;
      if (o.t !== DEL) bc++;
      body.push((o.t === EQ ? ' ' : o.t === INS ? '+' : '-') + o.v);
      if (!o.v.endsWith('\n')) body.push('\n\\ No newline at end of file\n');
    }
    out.push(`@@ -${hunkRange(g(aLine, s), ac)} +${hunkRange(g(bLine, s), bc)} @@\n`);
    for (const line of body) out.push(line);
  }
  return out.join('');
}
