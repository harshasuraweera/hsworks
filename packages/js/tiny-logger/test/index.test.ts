// Spec: createLogger(options?: LoggerOptions): Logger
// Same vectors as packages/py/tiny-logger/tests/test_tiny_logger.py.
import { describe, expect, it, vi } from 'vitest';
import { type Level, createLogger } from '../src/index';

const CLOCK_MS = 1_700_000_000_000;

function makeDeep9(): Record<string, unknown> {
  let obj: Record<string, unknown> = {};
  for (let i = 0; i < 8; i++) {
    obj = { a: obj };
  }
  return obj;
}

describe('tiny-logger shared vectors', () => {
  it('vector 1: default info("hello")', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('hello');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"hello"}',
    ]);
  });

  it('vector 2: name app, base fields {a:1}, info("hi",{b:"x"})', () => {
    const lines: string[] = [];
    const log = createLogger({
      name: 'app',
      fields: { a: 1 },
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.info('hi', { b: 'x' });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","a":1,"b":"x"}',
    ]);
  });

  it('vector 3: default level drops debug("x")', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.debug('x');
    expect(lines).toEqual([]);
  });

  it('vector 4: level trace emits trace("t")', () => {
    const lines: string[] = [];
    const log = createLogger({
      level: 'trace',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.trace('t');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"trace","msg":"t"}',
    ]);
  });

  it('vector 5: level silent drops fatal("x")', () => {
    const lines: string[] = [];
    const log = createLogger({
      level: 'silent',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.fatal('x');
    expect(lines).toEqual([]);
  });

  it('vector 6: clock 1700000000123 produces .123Z', () => {
    const lines: string[] = [];
    const log = createLogger({
      clock: () => 1_700_000_000_123,
      write: (l) => lines.push(l),
    });
    log.info('m');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.123Z","level":"info","msg":"m"}',
    ]);
  });

  it('vector 7: escapes quotes and newline', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('a"b\n');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"a\\"b\\n"}',
    ]);
  });

  it('vector 8: writes non-ASCII and astral characters raw', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('é😀');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"é😀"}',
    ]);
  });

  it('vector 9: encodes Error as {name, message} without stack', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('e', { err: new Error('boom') });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"e","err":{"name":"Error","message":"boom"}}',
    ]);
  });

  it('vector 10: redacts top-level password and preserves null', () => {
    const lines: string[] = [];
    const log = createLogger({
      redact: ['password'],
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.info('m', { password: 'x', n: null });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","password":"[REDACTED]","n":null}',
    ]);
  });

  it('vector 11: child overrides parent value in place and appends new keys', () => {
    const lines: string[] = [];
    const root = createLogger({
      fields: { a: 1 },
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    root.child({ a: 2, c: 3 }).info('m');
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","a":2,"c":3}',
    ]);
  });

  it('vector 12: drops reserved keys from fields', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('m', { msg: 'x', time: 1, level: 'fatal', name: 'bad', k: true });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","k":true}',
    ]);
  });

  it('vector 13: encodes floats, integral floats, arrays, and objects', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('m', { n: 1.5, i: 2.0, l: [1, 'a'], o: { p: false } });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","n":1.5,"i":2,"l":[1,"a"],"o":{"p":false}}',
    ]);
  });

  it('vector 14: replaces nesting deeper than 8 levels with [MaxDepth]', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('m', { d: makeDeep9() });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","d":{"a":{"a":{"a":{"a":{"a":{"a":{"a":{"a":"[MaxDepth]"}}}}}}}}}',
    ]);
  });

  it('vector 15: pretty format with name and fields', () => {
    const lines: string[] = [];
    const log = createLogger({
      format: 'pretty',
      name: 'app',
      fields: { a: 1 },
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.warn('hi', { b: 'x' });
    expect(lines).toEqual(['22:13:20.000 WARN  [app] hi a=1 b="x"']);
  });

  it('vector 16: pretty format without name', () => {
    const lines: string[] = [];
    const log = createLogger({
      format: 'pretty',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.error('boom', { code: 5 });
    expect(lines).toEqual(['22:13:20.000 ERROR boom code=5']);
  });

  it('vector 17: pretty format trims trailing spaces on empty msg', () => {
    const lines: string[] = [];
    const log = createLogger({
      format: 'pretty',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.info('');
    expect(lines).toEqual(['22:13:20.000 INFO']);
  });

  it('vector 18: clock returning -1 throws RangeError', () => {
    const log = createLogger({ clock: () => -1, write: () => {} });
    expect(() => log.info('m')).toThrow(RangeError);
  });
});

describe('README examples and core behaviour', () => {
  it('runs README examples', () => {
    const lines: string[] = [];
    const log = createLogger({
      name: 'app',
      fields: { v: 1 },
      clock: () => 1700000000000,
      write: (l) => lines.push(l),
    });
    log.info('hi', { user: 'ann' });
    expect(lines[0]).toBe(
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","v":1,"user":"ann"}',
    );

    log.child({ req: 7 }).warn('slow');
    expect(lines[1]).toBe(
      '{"time":"2023-11-14T22:13:20.000Z","level":"warn","name":"app","msg":"slow","v":1,"req":7}',
    );

    const prettyLines: string[] = [];
    createLogger({
      format: 'pretty',
      clock: () => 1700000000000,
      write: (l) => prettyLines.push(l),
    }).error('boom', { code: 5 });
    expect(prettyLines[0]).toBe('22:13:20.000 ERROR boom code=5');
  });

  it('checks all 6 levels and isLevelEnabled', () => {
    const levels: Level[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];
    const lines: string[] = [];
    const log = createLogger({
      level: 'warn',
      format: 'pretty',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });

    expect(levels.map((l) => log.isLevelEnabled(l))).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
    ]);

    log.trace('1');
    log.debug('2');
    log.info('3');
    log.warn('4');
    log.error('5');
    log.fatal('6');

    expect(lines).toEqual([
      '22:13:20.000 WARN  4',
      '22:13:20.000 ERROR 5',
      '22:13:20.000 FATAL 6',
    ]);
  });

  it('uses default write to process.stdout.write with trailing newline', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    try {
      const log = createLogger({ clock: () => CLOCK_MS });
      log.info('stdout');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith(
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"stdout"}\n',
      );
    } finally {
      spy.mockRestore();
    }
  });

  it('uses default clock Date.now', () => {
    const spy = vi.spyOn(Date, 'now').mockReturnValue(CLOCK_MS);
    try {
      const lines: string[] = [];
      const log = createLogger({ write: (l) => lines.push(l) });
      log.info('now');
      expect(lines).toEqual([
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"now"}',
      ]);
    } finally {
      spy.mockRestore();
    }
  });
});
