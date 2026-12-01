/**
 * Remove ANSI escape codes from terminal output.
 *
 * Implemented as a hand-written scanner rather than one large regular expression,
 * so run time is linear in the input length even for hostile input.
 */

const ESC = 0x1b;
const CSI8 = 0x9b;
const BEL = 0x07;
const BACKSLASH = 0x5c;

interface ScanState {
  /** Set once an OSC scan found no terminator; later OSC scans cannot succeed either. */
  oscDead: boolean;
}

// Parameter bytes 0x30-0x3F, intermediate bytes 0x20-0x2F, final byte 0x40-0x7E.
function csiEnd(s: string, start: number): number {
  const n = s.length;
  let j = start;
  while (j < n && s.charCodeAt(j) >= 0x30 && s.charCodeAt(j) <= 0x3f) j++;
  while (j < n && s.charCodeAt(j) >= 0x20 && s.charCodeAt(j) <= 0x2f) j++;
  if (j < n && s.charCodeAt(j) >= 0x40 && s.charCodeAt(j) <= 0x7e) return j + 1;
  return -1;
}

// Returns the index just past the escape sequence starting at `i`, or -1 if none.
function sequenceEnd(s: string, i: number, state: ScanState): number {
  const n = s.length;
  if (s.charCodeAt(i) === CSI8) return csiEnd(s, i + 1);
  if (i + 1 >= n) return -1;
  const next = s.charCodeAt(i + 1);
  if (next === 0x5b) return csiEnd(s, i + 2);
  if (next === 0x5d) {
    if (state.oscDead) return -1;
    for (let j = i + 2; j < n; j++) {
      const c = s.charCodeAt(j);
      if (c === BEL) return j + 1;
      if (c === ESC && s.charCodeAt(j + 1) === BACKSLASH) return j + 2;
    }
    state.oscDead = true;
    return -1;
  }
  let j = i + 1;
  while (j < n && s.charCodeAt(j) >= 0x20 && s.charCodeAt(j) <= 0x2f) j++;
  if (j < n && s.charCodeAt(j) >= 0x30 && s.charCodeAt(j) <= 0x7e) return j + 1;
  return -1;
}

function assertString(fn: string, text: unknown): asserts text is string {
  if (typeof text !== 'string') {
    throw new TypeError(`${fn}: expected a string, got ${text === null ? 'null' : typeof text}`);
  }
}

/**
 * Remove ANSI/VT escape sequences from `text`.
 *
 * Removes CSI sequences (including private modes such as `ESC[?25l` and the 8-bit
 * `\u009b` form), OSC sequences ended by BEL or `ESC \` (OSC 8 hyperlinks keep their
 * visible text) and simple two-character escapes such as `ESC c`. Incomplete or
 * malformed sequences are left untouched. All other text is preserved.
 *
 * @throws {TypeError} If `text` is not a string.
 */
export function stripAnsi(text: string): string {
  assertString('stripAnsi', text);
  const state: ScanState = { oscDead: false };
  const n = text.length;
  let out = '';
  let copied = 0;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c !== ESC && c !== CSI8) {
      i++;
      continue;
    }
    const end = sequenceEnd(text, i, state);
    if (end < 0) {
      i++;
      continue;
    }
    out += text.slice(copied, i);
    copied = end;
    i = end;
  }
  return copied === 0 ? text : out + text.slice(copied);
}

/**
 * Return `true` if `text` contains at least one ANSI escape sequence that
 * {@link stripAnsi} would remove.
 *
 * @throws {TypeError} If `text` is not a string.
 */
export function hasAnsi(text: string): boolean {
  assertString('hasAnsi', text);
  return stripAnsi(text) !== text;
}
