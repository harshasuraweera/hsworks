/**
 * Match paths against glob patterns with a small, fully specified dialect.
 * Patterns compile to an NFA that is simulated in O(pattern x path) time, so
 * hostile patterns and paths cannot cause catastrophic backtracking.
 */

export interface GlobOptions {
  /** Let wildcards match a `.` at the start of a path segment. Default `false`. */
  dot?: boolean;
  /** Match ASCII letters case-insensitively. Default `false`. */
  nocase?: boolean;
  /** Treat `\` in the path as `/`. Default `false`. */
  windowsPaths?: boolean;
}

const MAX_PATTERN = 1024;
const MAX_DEPTH = 16;

const SLASH = 47;
const DOT = 46;
const BACKSLASH = 92;
const STAR = 42;
const QUESTION = 63;
const LBRACKET = 91;
const RBRACKET = 93;
const LBRACE = 123;
const RBRACE = 125;
const COMMA = 44;
const BANG = 33;
const CARET = 94;
const DASH = 45;

// NFA state types.
const T_MATCH = 0;
const T_CHAR = 1;
const T_ANY = 2;
const T_SET = 3;
const T_STAR = 4;
const T_SPLIT = 5;
const T_GS = 6; // globstar, at a segment start; the in-segment state is the next id
const T_GH = 7; // globstar, inside a segment; `a` = 1 when it may also exit here

interface SetDef {
  neg: boolean;
  singles: number[];
  ranges: number[]; // flat lo, hi pairs
}

type Node =
  | { k: 'lit'; c: number }
  | { k: 'any' }
  | { k: 'set'; s: SetDef }
  | { k: 'star' }
  | { k: 'gs' }
  | { k: 'ge' }
  | { k: 'alt'; alts: Node[][] };

interface Nfa {
  typ: number[];
  a: number[];
  b: number[];
  o1: number[];
  o2: number[];
  sets: SetDef[];
  start: number;
  match: number;
  clOpen: number[][];
  clBlocked: number[][];
}

function toCodePoints(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) out.push(ch.codePointAt(0) as number);
  return out;
}

function swapCase(c: number): number {
  if (c >= 65 && c <= 90) return c + 32;
  if (c >= 97 && c <= 122) return c - 32;
  return c;
}

function fail(
  Ctor: ErrorConstructor | RangeErrorConstructor | SyntaxErrorConstructor,
  fn: string,
  reason: string,
  index: number,
  pattern: string,
): never {
  throw new Ctor(`${fn}: ${reason} at index ${index} in "${pattern}"`);
}

class Parser {
  constructor(
    private readonly p: number[],
    private readonly fn: string,
    private readonly source: string,
  ) {}

  /** Parse a character set starting at `i`. Returns null when it has no closing `]`. */
  set(i: number, strict: boolean): { node: SetDef; end: number } | null {
    const p = this.p;
    const n = p.length;
    let j = i + 1;
    let neg = false;
    if (j < n && (p[j] === BANG || p[j] === CARET)) {
      neg = true;
      j++;
    }
    const singles: number[] = [];
    const ranges: number[] = [];
    let first = true;
    let bad = -1;
    for (;;) {
      if (j >= n) return null;
      if (p[j] === RBRACKET && !first) break;
      first = false;
      const start = j;
      let x = p[j] as number;
      if (x === BACKSLASH) {
        if (j + 1 >= n) return null;
        x = p[j + 1] as number;
        j += 2;
      } else {
        j++;
      }
      if (j + 1 < n && p[j] === DASH && p[j + 1] !== RBRACKET) {
        j++;
        let y = p[j] as number;
        if (y === BACKSLASH) {
          if (j + 1 >= n) return null;
          y = p[j + 1] as number;
          j += 2;
        } else {
          j++;
        }
        if (x > y) {
          if (bad < 0) bad = start;
        } else {
          ranges.push(x, y);
        }
      } else {
        singles.push(x);
      }
    }
    if (strict && bad >= 0) fail(SyntaxError, this.fn, 'descending range', bad, this.source);
    return { node: { neg, singles, ranges }, end: j };
  }

  /** Find the matching `}` and top-level commas of a brace group, or null if it is not an alternation. */
  brace(i: number): { close: number; commas: number[] } | null {
    const p = this.p;
    const n = p.length;
    const commas: number[] = [];
    let depth = 0;
    let j = i;
    while (j < n) {
      const c = p[j] as number;
      if (c === BACKSLASH) {
        j += 2;
        continue;
      }
      if (c === LBRACKET) {
        const s = this.set(j, false);
        j = s === null ? j + 1 : s.end + 1;
        continue;
      }
      if (c === LBRACE) {
        depth++;
      } else if (c === RBRACE) {
        depth--;
        if (depth === 0) return commas.length > 0 ? { close: j, commas } : null;
      } else if (c === COMMA && depth === 1) {
        commas.push(j);
      }
      j++;
    }
    return null;
  }

  seq(from: number, to: number, depth: number): Node[] {
    const p = this.p;
    const out: Node[] = [];
    let i = from;
    while (i < to) {
      const c = p[i] as number;
      if (c === BACKSLASH) {
        if (i + 1 >= p.length) fail(SyntaxError, this.fn, 'trailing backslash', i, this.source);
        out.push({ k: 'lit', c: p[i + 1] as number });
        i += 2;
      } else if (c === QUESTION) {
        out.push({ k: 'any' });
        i++;
      } else if (c === STAR) {
        let run = 1;
        while (i + run < to && p[i + run] === STAR) run++;
        const before = i === 0 || p[i - 1] === SLASH;
        if (run === 2 && before && (i + 2 === to || p[i + 2] === SLASH)) {
          if (i + 2 === to) {
            out.push({ k: 'ge' });
            i += 2;
          } else {
            out.push({ k: 'gs' });
            i += 3;
          }
        } else {
          out.push({ k: 'star' });
          i += run;
        }
      } else if (c === LBRACKET) {
        const s = this.set(i, true);
        if (s === null) {
          out.push({ k: 'lit', c });
          i++;
        } else {
          out.push({ k: 'set', s: s.node });
          i = s.end + 1;
        }
      } else if (c === LBRACE) {
        const b = this.brace(i);
        if (b === null) {
          out.push({ k: 'lit', c });
          i++;
        } else {
          if (depth + 1 > MAX_DEPTH) {
            fail(RangeError, this.fn, `brace nesting deeper than ${MAX_DEPTH}`, i, this.source);
          }
          const alts: Node[][] = [];
          let s = i + 1;
          for (const e of [...b.commas, b.close]) {
            alts.push(this.seq(s, e, depth + 1));
            s = e + 1;
          }
          out.push({ k: 'alt', alts });
          i = b.close + 1;
        }
      } else {
        out.push({ k: 'lit', c });
        i++;
      }
    }
    return out;
  }
}

function build(nodes: Node[], nocase: boolean): Nfa {
  const nfa: Nfa = {
    typ: [],
    a: [],
    b: [],
    o1: [],
    o2: [],
    sets: [],
    start: 0,
    match: 0,
    clOpen: [],
    clBlocked: [],
  };
  const add = (t: number, a: number, b: number, o1: number, o2: number): number => {
    nfa.typ.push(t);
    nfa.a.push(a);
    nfa.b.push(b);
    nfa.o1.push(o1);
    nfa.o2.push(o2);
    return nfa.typ.length - 1;
  };
  const seq = (items: Node[], next: number): number => {
    let entry = next;
    for (let k = items.length - 1; k >= 0; k--) entry = node(items[k] as Node, entry);
    return entry;
  };
  const node = (nd: Node, next: number): number => {
    switch (nd.k) {
      case 'lit': {
        const alt = nocase ? swapCase(nd.c) : nd.c;
        return add(T_CHAR, nd.c, alt, next, -1);
      }
      case 'any':
        return add(T_ANY, 0, 0, next, -1);
      case 'set':
        nfa.sets.push(nd.s);
        return add(T_SET, nfa.sets.length - 1, 0, next, -1);
      case 'star':
        return add(T_STAR, 0, 0, next, -1);
      case 'gs':
      case 'ge': {
        const g = add(T_GS, 0, 0, next, -1);
        add(T_GH, nd.k === 'ge' ? 1 : 0, 0, next, -1);
        return g;
      }
      case 'alt': {
        let entry = seq(nd.alts[nd.alts.length - 1] as Node[], next);
        for (let k = nd.alts.length - 2; k >= 0; k--) {
          entry = add(T_SPLIT, 0, 0, seq(nd.alts[k] as Node[], next), entry);
        }
        return entry;
      }
    }
  };
  nfa.match = add(T_MATCH, 0, 0, -1, -1);
  nfa.start = seq(nodes, nfa.match);
  for (let k = 0; k < nfa.typ.length; k++) {
    nfa.clOpen.push(closure(nfa, k, false));
    nfa.clBlocked.push(closure(nfa, k, true));
  }
  return nfa;
}

function setHas(s: SetDef, c: number): boolean {
  if (s.singles.includes(c)) return true;
  const r = s.ranges;
  for (let k = 0; k < r.length; k += 2) {
    if (c >= (r[k] as number) && c <= (r[k + 1] as number)) return true;
  }
  return false;
}

function setMatches(s: SetDef, c: number, nocase: boolean): boolean {
  let m = setHas(s, c);
  if (!m && nocase) {
    const w = swapCase(c);
    m = w !== c && setHas(s, w);
  }
  return m !== s.neg;
}

/** Consumer states reachable from `start` through epsilon moves. */
function closure(nfa: Nfa, start: number, blockEmpty: boolean): number[] {
  const { typ, a, o1, o2 } = nfa;
  const seen = new Set<number>();
  const out: number[] = [];
  const stack = [start];
  while (stack.length > 0) {
    const x = stack.pop() as number;
    if (seen.has(x)) continue;
    seen.add(x);
    const t = typ[x];
    if (t === T_SPLIT) {
      stack.push(o2[x] as number, o1[x] as number);
      continue;
    }
    out.push(x);
    if (t === T_STAR) {
      if (!blockEmpty) stack.push(o1[x] as number);
    } else if (t === T_GS || (t === T_GH && a[x] === 1)) {
      stack.push(o1[x] as number);
    }
  }
  return out;
}

function run(nfa: Nfa, path: number[], dot: boolean, nocase: boolean): boolean {
  const { typ, a, b, o1, sets } = nfa;
  const n = path.length;
  const mark = new Int32Array(typ.length);
  let gen = 1;

  let cur: number[] = [];
  for (const x of (!dot && n > 0 && path[0] === DOT ? nfa.clBlocked : nfa.clOpen)[
    nfa.start
  ] as number[]) {
    mark[x] = gen;
    cur.push(x);
  }
  for (let i = 0; i < n && cur.length > 0; i++) {
    const c = path[i] as number;
    const block = !dot && c === DOT && (i === 0 || path[i - 1] === SLASH);
    const table =
      !dot && c === SLASH && i + 1 < n && path[i + 1] === DOT ? nfa.clBlocked : nfa.clOpen;
    const wild = c !== SLASH && !block;
    gen++;
    const nxt: number[] = [];
    for (const s of cur) {
      let target = -1;
      switch (typ[s]) {
        case T_CHAR:
          if (c === a[s] || c === b[s]) target = o1[s] as number;
          break;
        case T_ANY:
          if (wild) target = o1[s] as number;
          break;
        case T_SET:
          if (wild && setMatches(sets[a[s] as number] as SetDef, c, nocase))
            target = o1[s] as number;
          break;
        case T_STAR:
          if (wild) target = s;
          break;
        case T_GS:
          if (c === SLASH) target = s;
          else if (wild) target = s + 1;
          break;
        case T_GH:
          target = c === SLASH ? s - 1 : s;
          break;
        default: // T_MATCH consumes nothing
      }
      if (target >= 0) {
        for (const x of table[target] as number[]) {
          if (mark[x] !== gen) {
            mark[x] = gen;
            nxt.push(x);
          }
        }
      }
    }
    cur = nxt;
  }
  return mark[nfa.match] === gen;
}

function describe(v: unknown): string {
  return v === null ? 'null' : typeof v;
}

function readOptions(options: unknown, fn: string): [boolean, boolean, boolean] {
  if (options === undefined) return [false, false, false];
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError(
      `${fn}: options must be an object, got ${Array.isArray(options) ? 'array' : describe(options)}`,
    );
  }
  const out: boolean[] = [];
  for (const key of ['dot', 'nocase', 'windowsPaths']) {
    // Own properties only: nothing inherited from a polluted prototype is honoured.
    const v = Object.prototype.hasOwnProperty.call(options, key)
      ? (options as Record<string, unknown>)[key]
      : undefined;
    if (v !== undefined && typeof v !== 'boolean') {
      throw new TypeError(`${fn}: option "${key}" must be a boolean, got ${describe(v)}`);
    }
    out.push(v === true);
  }
  return [out[0] === true, out[1] === true, out[2] === true];
}

function compile(
  pattern: unknown,
  options: unknown,
  fn: string,
): (path: string, name: string) => boolean {
  if (typeof pattern !== 'string') {
    throw new TypeError(`${fn}: pattern must be a string, got ${describe(pattern)}`);
  }
  const [dot, nocase, windowsPaths] = readOptions(options, fn);
  const cps = toCodePoints(pattern);
  if (cps.length > MAX_PATTERN) {
    fail(RangeError, fn, `pattern longer than ${MAX_PATTERN} code points`, MAX_PATTERN, pattern);
  }
  const nfa = build(new Parser(cps, fn, pattern).seq(0, cps.length, 0), nocase);
  return (path, name) => {
    if (typeof path !== 'string') {
      throw new TypeError(`${name}: path must be a string, got ${describe(path)}`);
    }
    return run(nfa, toCodePoints(windowsPaths ? path.replace(/\\/g, '/') : path), dot, nocase);
  };
}

/**
 * Test whether `path` matches the glob `pattern`.
 *
 * Supports `?`, `*`, `**` (as a whole segment), `[...]` sets and `{a,b}` alternation.
 * Matching never touches the filesystem and runs in O(pattern x path) time.
 *
 * @param pattern Glob pattern, at most 1024 code points.
 * @param path Path to test. `/` is the only separator; no normalisation is applied.
 * @param options `dot`, `nocase` (ASCII only) and `windowsPaths`.
 * @returns `true` when the whole path matches.
 * @throws {TypeError} If `pattern` or `path` is not a string, `options` is not an object, or an option is not a boolean.
 * @throws {RangeError} If the pattern is over 1024 code points or braces nest deeper than 16.
 * @throws {SyntaxError} If the pattern ends in a lone `\` or contains a descending range.
 */
export function globMatch(pattern: string, path: string, options?: GlobOptions): boolean {
  return compile(pattern, options, 'globMatch')(path, 'globMatch');
}

/**
 * Validate and compile `pattern` once, returning a reusable matcher.
 *
 * @param pattern Glob pattern, at most 1024 code points.
 * @param options `dot`, `nocase` (ASCII only) and `windowsPaths`.
 * @returns A function that tests a path against the pattern. It keeps no state between calls.
 * @throws {TypeError} If `pattern` is not a string, `options` is not an object, or an option is not a boolean. The returned function throws `TypeError` for a non-string path.
 * @throws {RangeError} If the pattern is over 1024 code points or braces nest deeper than 16.
 * @throws {SyntaxError} If the pattern ends in a lone `\` or contains a descending range.
 */
export function compileGlob(pattern: string, options?: GlobOptions): (path: string) => boolean {
  const matcher = compile(pattern, options, 'compileGlob');
  return (path: string): boolean => matcher(path, 'compileGlob');
}
