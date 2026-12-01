// Spec: specs/glob-match.md. Same vectors as packages/py/glob-match/tests/test_glob_match.py.
import { describe, expect, it } from 'vitest';
import { type GlobOptions, compileGlob, globMatch } from '../src/index';

const vectors: Array<[string, string, GlobOptions | undefined, boolean]> = [
  ['*.js', 'a.js', undefined, true],
  ['*.js', 'a/b.js', undefined, false],
  ['**/*.js', 'a/b/c.js', undefined, true],
  ['**/*.js', 'c.js', undefined, true],
  ['a/**/b', 'a/b', undefined, true],
  ['a/**/b', 'a/x/y/b', undefined, true],
  ['a/**/b', 'a/xb', undefined, false],
  ['a/**', 'a/x/y', undefined, true],
  ['a/**', 'a', undefined, false],
  ['a**', 'abc', undefined, true],
  ['a**', 'a/c', undefined, false],
  ['**', 'a/b', undefined, true],
  ['?.txt', 'a.txt', undefined, true],
  ['?.txt', 'ab.txt', undefined, false],
  ['?', '😀', undefined, true],
  ['[abc].md', 'b.md', undefined, true],
  ['[!abc].md', 'b.md', undefined, false],
  ['[a-c]', 'd', undefined, false],
  ['[]a]', ']', undefined, true],
  ['[a-', '[a-', undefined, true],
  ['{a,b}.js', 'b.js', undefined, true],
  ['{a,b}.js', 'c.js', undefined, false],
  ['x{,y}', 'x', undefined, true],
  ['{a,{b,c}}d', 'cd', undefined, true],
  ['{a}', '{a}', undefined, true],
  ['{a}', 'a', undefined, false],
  ['{a,b', '{a,b', undefined, true],
  ['*.js', '.a.js', undefined, false],
  ['*.js', '.a.js', { dot: true }, true],
  ['.*', '.a', undefined, true],
  ['**/x', '.a/x', undefined, false],
  ['**/x', '.a/x', { dot: true }, true],
  ['.a/*', '.a/x', undefined, true],
  ['\\*.js', '*.js', undefined, true],
  ['\\*.js', 'a.js', undefined, false],
  ['a/*.txt', 'a\\b.txt', { windowsPaths: true }, true],
  ['a/*.txt', 'a\\b.txt', undefined, false],
  ['*.JS', 'a.js', { nocase: true }, true],
  ['a/*', 'a/', undefined, true],
  ['', '', undefined, true],
  ['', 'a', undefined, false],
  ['a?c', 'abc', undefined, true],
  ['a?c', 'a/c', undefined, false],
  ['a?c', 'a😀c', undefined, true],
  ['?', '😀😀', undefined, false],
  ['?', 'é', undefined, false],
  ['😀', '😀', undefined, true],
  ['[!a]', '/', undefined, false],
  ['[^a]', 'b', undefined, true],
  ['[^a]', 'a', undefined, false],
  ['[a-c]', 'b', undefined, true],
  ['[a\\]]', ']', undefined, true],
  ['[a\\-c]', 'b', undefined, false],
  ['[a\\-c]', '-', undefined, true],
  ['[-a]', '-', undefined, true],
  ['[a-]', '-', undefined, true],
  ['[!]]', ']', undefined, false],
  ['[!]]', 'x', undefined, true],
  ['[]]', ']', undefined, true],
  ['[', '[', undefined, true],
  ['[abc', '[abc', undefined, true],
  ['[a-c-e]', 'd', undefined, false],
  ['[a-c-e]', '-', undefined, true],
  ['[a-c-e]', 'e', undefined, true],
  ['[[:alpha:]]', 'a]', undefined, true],
  ['[[:alpha:]]', 'a', undefined, false],
  ['[\\\\]', '\\', undefined, true],
  ['[😀-😂]', '😁', undefined, true],
  ['[a-😀]', 'z', undefined, true],
  ['[a-z]', '/', undefined, false],
  ['[a/b]', '/', undefined, false],
  ['[/]', '/', undefined, false],
  ['*', '', undefined, true],
  ['*', '.', undefined, false],
  ['*', '.', { dot: true }, true],
  ['a*', 'a', undefined, true],
  ['*', '/', undefined, false],
  ['*', 'a/b', undefined, false],
  ['*/', '/', undefined, true],
  ['a/*/b', 'a//b', undefined, true],
  ['**', '', undefined, true],
  ['**', '.a', undefined, false],
  ['**', '.a', { dot: true }, true],
  ['**', 'a/.b/c', undefined, false],
  ['**', 'a/.b/c', { dot: true }, true],
  ['**/', 'a/b/', undefined, true],
  ['**/', '', undefined, true],
  ['**/', 'a/b', undefined, false],
  ['**/x', 'a/b/x', undefined, true],
  ['**/x', 'x', undefined, true],
  ['**/x', 'ax', undefined, false],
  ['**/x', '/x', undefined, true],
  ['a/**/b', 'a//b', undefined, true],
  ['a/**', 'a/', undefined, true],
  ['a/**', 'ab', undefined, false],
  ['a/**/', 'a/', undefined, true],
  ['a/**/', 'a/b/', undefined, true],
  ['a/**/', 'a/b', undefined, false],
  ['{**/a,b}', 'x/a', undefined, true],
  ['{**/a,b}', 'x/y/a', undefined, false],
  ['a/{**,b}', 'a/x', undefined, true],
  ['a/{**,b}', 'a/x/y', undefined, false],
  ['{a/**,b}', 'a/x/y', undefined, true],
  ['{a/**,b}', 'b', undefined, true],
  ['{a/**,b}', 'a', undefined, false],
  ['{a/**,b}/c', 'b/c', undefined, true],
  ['{a/**,b}/c', 'a/x/c', undefined, true],
  ['{a/**/,b}c', 'a/x/y/c', undefined, true],
  ['{a/**/,b}c', 'bc', undefined, true],
  ['***', 'ab', undefined, true],
  ['***', 'a/b', undefined, false],
  ['a/***/b', 'a/x/b', undefined, true],
  ['a/***/b', 'a/x/y/b', undefined, false],
  ['**a', 'xa', undefined, true],
  ['**a', 'x/a', undefined, false],
  ['a/**b', 'a/xb', undefined, true],
  ['a/**b', 'a/x/b', undefined, false],
  ['**,a', 'x,a', undefined, true],
  ['**,a', 'x/,a', undefined, false],
  ['**\\*', 'ab*', undefined, true],
  ['**\\*', 'a/b*', undefined, false],
  ['a/\\**', 'a/*x/y', undefined, false],
  ['a/\\**', 'a/*x', undefined, true],
  ['**/*', 'a/b', undefined, true],
  ['**/*', 'a/.b', undefined, false],
  ['**/*', 'a/.b', { dot: true }, true],
  ['**/.git', 'a/.git', undefined, true],
  ['**/.git/**', '.git/x', undefined, true],
  ['a/**/b', 'a/.x/b', undefined, false],
  ['a/**/b', 'a/.x/b', { dot: true }, true],
  ['{a,b}', 'a', undefined, true],
  ['{a,b}c', 'bc', undefined, true],
  ['{a,b}{c,d}', 'bd', undefined, true],
  ['{a,b}{c,d}', 'ab', undefined, false],
  ['{a,{b,c}}', 'c', undefined, true],
  ['{a,{b,c}}', 'd', undefined, false],
  ['{,a}', '', undefined, true],
  ['{,a}', 'a', undefined, true],
  ['{a,}', '', undefined, true],
  ['{,}', '', undefined, true],
  ['{,}', 'a', undefined, false],
  ['{a/b,c}', 'a/b', undefined, true],
  ['{a,b/c}d', 'b/cd', undefined, true],
  ['{a\\,b}', '{a,b}', undefined, true],
  ['{a\\,b}', 'a,b', undefined, false],
  ['a,b', 'a,b', undefined, true],
  ['a}', 'a}', undefined, true],
  ['}', '}', undefined, true],
  ['{', '{', undefined, true],
  ['{}', '{}', undefined, true],
  ['{{a,b}', '{a', undefined, true],
  ['{{a,b}', '{b', undefined, true],
  ['{a,b}}', 'a}', undefined, true],
  ['{a,{b}', '{a,{b}', undefined, true],
  ['{[a,b]}', '{,}', undefined, true],
  ['{[a,b}]', '{a}]', undefined, false],
  ['{[a,b}],c}', 'a', undefined, true],
  ['{[a,b}],c}', 'c', undefined, true],
  ['{[a,b}],c}', 'a}', undefined, false],
  ['{[a,b}],c}', '}', undefined, true],
  ['{1..3}', '{1..3}', undefined, true],
  ['{1..3}', '2', undefined, false],
  ['{a{b,c}}', '{ab}', undefined, true],
  ['{a{b,c}}', 'ab', undefined, false],
  ['{*.js,*.ts}', 'a.ts', undefined, true],
  ['{*.js,*.ts}', 'a.css', undefined, false],
  ['{.a,b}', '.a', undefined, true],
  ['{*,b}', '.a', undefined, false],
  ['\\\\', '\\', undefined, true],
  ['\\\\', '\\\\', undefined, false],
  ['\\?', '?', undefined, true],
  ['\\?', 'a', undefined, false],
  ['\\[a]', '[a]', undefined, true],
  ['\\[a]', 'a', undefined, false],
  ['\\{a,b\\}', '{a,b}', undefined, true],
  ['\\\\*', '\\xyz', undefined, true],
  ['a\\/b', 'a/b', undefined, true],
  ['\\a', 'a', undefined, true],
  ['\\😀', '😀', undefined, true],
  ['*.JS', 'a.js', undefined, false],
  ['*.js', 'A.JS', { nocase: true }, true],
  ['[a-c]', 'B', { nocase: true }, true],
  ['[A-C]', 'b', { nocase: true }, true],
  ['[!a]', 'A', { nocase: true }, false],
  ['[!a]', 'B', { nocase: true }, true],
  ['[Z-a]', '[', undefined, true],
  ['[Z-a]', '_', undefined, true],
  ['[Z-a]', 'b', undefined, false],
  ['[Z-a]', 'z', undefined, false],
  ['[Z-a]', 'z', { nocase: true }, true],
  ['é', 'É', { nocase: true }, false],
  ['k', 'K', { nocase: true }, false],
  ['s', 'ſ', { nocase: true }, false],
  ['A', 'a', { nocase: true }, true],
  ['[a-c]', 'D', { nocase: true }, false],
  ['.*', '..', undefined, true],
  ['*', '..', undefined, false],
  ['*', '.a', undefined, false],
  ['*', '.a', { dot: true }, true],
  ['.*', '.', { dot: true }, true],
  ['*/x', '.a/x', undefined, false],
  ['*/x', '.a/x', { dot: true }, true],
  ['a/*', 'a/.b', undefined, false],
  ['a/*', 'a/.b', { dot: true }, true],
  ['a/?b', 'a/.b', undefined, false],
  ['[.]a', '.a', undefined, false],
  ['[.]a', '.a', { dot: true }, true],
  ['[!a]x', '.x', undefined, false],
  ['a*', 'a.b', undefined, true],
  ['a/*.js', 'a/.js', undefined, false],
  ['a/*.js', 'a/.js', { dot: true }, true],
  ['a/.*', 'a/.js', undefined, true],
  ['*.', 'a.', undefined, true],
  ['*.', '.', undefined, false],
  ['a.*', 'a.', undefined, true],
  ['a\\\\*', 'a\\b', undefined, true],
  ['a\\\\*', 'a\\b', { windowsPaths: true }, false],
  ['a/*', 'a\\b', { windowsPaths: true }, true],
  ['a/*', 'a\\b', undefined, false],
  ['a/**', 'a\\b\\c', { windowsPaths: true }, true],
  ['**/x', 'a\\.b\\x', { windowsPaths: true }, false],
  ['**/x', 'a\\.b\\x', { dot: true, windowsPaths: true }, true],
  ['a/b', 'a//b', undefined, false],
  ['a/b', './a/b', undefined, false],
  ['a/b', 'a/b/', undefined, false],
  ['a/b/', 'a/b/', undefined, true],
  ['a//b', 'a//b', undefined, true],
  ['a/b', ' a/b', undefined, false],
  ['a?b', 'a\u0000b', undefined, true],
  ['*', '\u0000', undefined, true],
  ['a\u0000b', 'a\u0000b', undefined, true],
  ['\u0000', '', undefined, false],
  ['é*', 'éa', undefined, true],
  ['日本?', '日本語', undefined, true],
  ['?', '\ud800', undefined, true],
  ['\ud800', '\ud800', undefined, true],
  ['?', '\ud800\ud800', undefined, false],
  ['*', '\udc00x', undefined, true],
  ['*a*a*a*b', 'aaaaaaaa', undefined, false],
  ['*a*a*a*b', 'aaaaaaaab', undefined, true],
  ['{a,b}{a,b}{a,b}', 'aba', undefined, true],
  ['{a,b}{a,b}{a,b}', 'ab', undefined, false],
  ['{[a,b}', '[a', undefined, true],
  ['{[a,b}', 'b', undefined, true],
  ['{[a,b}', 'a', undefined, false],
  ['?*?', 'a', undefined, false],
  ['?*?', 'ab', undefined, true],
  ['**/**/x', 'a/b/x', undefined, true],
  ['**/**/x', 'x', undefined, true],
];

const syntaxErrors: Array<[string, string, number]> = [
  ['a\\', 'trailing backslash', 1],
  ['\\', 'trailing backslash', 0],
  ['[z-a]', 'descending range', 1],
  ['a[c-a]b', 'descending range', 2],
  ['[\\]-\\[]', 'descending range', 1],
  ['{a,[z-a]}', 'descending range', 4],
  ['{a,b\\', 'trailing backslash', 4],
  ['[a\\', 'trailing backslash', 2],
  ['[a-\\', 'trailing backslash', 3],
  ['[\\', 'trailing backslash', 1],
];

function nested(depth: number): string {
  return `${'{a,'.repeat(depth)}a${'}'.repeat(depth)}`;
}

describe('globMatch vectors', () => {
  it.each(vectors)('%j vs %j %j -> %s', (pattern, path, options, expected) => {
    expect(globMatch(pattern, path, options)).toBe(expected);
  });

  it.each(vectors)('compileGlob %j vs %j %j -> %s', (pattern, path, options, expected) => {
    expect(compileGlob(pattern, options)(path)).toBe(expected);
  });
});

describe('README examples', () => {
  it('matches the documented results', () => {
    expect(globMatch('**/*.{js,ts}', 'src/lib/a.ts')).toBe(true);
    expect(globMatch('*.js', '.hidden.js')).toBe(false);
    expect(globMatch('*.js', '.hidden.js', { dot: true })).toBe(true);
    expect(globMatch('src/*.txt', 'src\\a.txt', { windowsPaths: true })).toBe(true);
    expect(globMatch('*.JS', 'app.js', { nocase: true })).toBe(true);
    expect(globMatch('src/**', 'src/a/b.txt')).toBe(true);
    expect(globMatch('src/**', 'src')).toBe(false);
    expect(globMatch('file-[0-9].txt', 'file-7.txt')).toBe(true);
    expect(globMatch('\\*.js', '*.js')).toBe(true);
    const isTest = compileGlob('**/*.test.[jt]s');
    expect(isTest('a/b.test.ts')).toBe(true);
    expect(isTest('a/b.test.css')).toBe(false);
    expect(isTest('b.test.js')).toBe(true);
    expect(() => globMatch('[z-a]', 'm')).toThrow(SyntaxError);
  });
});

describe('errors', () => {
  it.each(syntaxErrors)('SyntaxError for %j', (pattern, reason, index) => {
    const message = `globMatch: ${reason} at index ${index} in "${pattern}"`;
    expect(() => globMatch(pattern, 'x')).toThrow(SyntaxError);
    expect(() => globMatch(pattern, 'x')).toThrow(message);
    expect(() => compileGlob(pattern)).toThrow(SyntaxError);
    expect(() => compileGlob(pattern)).toThrow(`compileGlob: ${reason} at index ${index}`);
  });

  it('does not raise for an unterminated set that only looks descending', () => {
    expect(globMatch('[z-a', '[z-a')).toBe(true);
  });

  it('limits the pattern to 1024 code points', () => {
    expect(globMatch('a'.repeat(1024), 'a'.repeat(1024))).toBe(true);
    const message = `globMatch: pattern longer than 1024 code points at index 1024 in "${'a'.repeat(1025)}"`;
    expect(() => globMatch('a'.repeat(1025), '')).toThrow(RangeError);
    expect(() => globMatch('a'.repeat(1025), '')).toThrow(message);
    expect(() => compileGlob('a'.repeat(1025))).toThrow(RangeError);
  });

  it('counts astral characters as one code point toward the pattern limit', () => {
    expect(globMatch('😀'.repeat(1024), '😀'.repeat(1024))).toBe(true);
    expect(() => globMatch('😀'.repeat(1025), '')).toThrow(RangeError);
  });

  it('limits brace nesting to 16', () => {
    expect(globMatch(nested(16), 'a')).toBe(true);
    expect(() => globMatch(nested(17), 'a')).toThrow(RangeError);
    expect(() => globMatch(nested(17), 'a')).toThrow(
      `globMatch: brace nesting deeper than 16 at index 48 in "${nested(17)}"`,
    );
    expect(() => compileGlob(nested(17))).toThrow(RangeError);
  });

  it('counts error indexes in code points', () => {
    expect(() => globMatch('😀[z-a]', 'x')).toThrow('descending range at index 2 in');
  });

  it('rejects non-string patterns and paths', () => {
    const bad: unknown[] = [undefined, null, 1, 1n, true, {}, [], Symbol('x'), () => 'a'];
    for (const value of bad) {
      expect(() => globMatch(value as string, 'a')).toThrow(TypeError);
      expect(() => globMatch('a', value as string)).toThrow(TypeError);
      expect(() => compileGlob(value as string)).toThrow(TypeError);
      expect(() => compileGlob('a')(value as string)).toThrow(TypeError);
    }
    expect(() => globMatch(null as unknown as string, 'a')).toThrow(
      'globMatch: pattern must be a string, got null',
    );
    expect(() => compileGlob('a')(1 as unknown as string)).toThrow(
      'compileGlob: path must be a string, got number',
    );
  });

  it('rejects invalid options', () => {
    const badOptions: unknown[] = [null, 'dot', 1, true, [], [true], () => true];
    for (const value of badOptions) {
      expect(() => globMatch('a', 'a', value as GlobOptions)).toThrow(TypeError);
      expect(() => compileGlob('a', value as GlobOptions)).toThrow(TypeError);
    }
    expect(() => globMatch('a', 'a', null as unknown as GlobOptions)).toThrow(
      'globMatch: options must be an object, got null',
    );
    expect(() => globMatch('a', 'a', [] as unknown as GlobOptions)).toThrow('got array');
    for (const key of ['dot', 'nocase', 'windowsPaths']) {
      for (const value of [1, 0, 'true', null, {}, []]) {
        const options = { [key]: value } as unknown as GlobOptions;
        expect(() => globMatch('a', 'a', options)).toThrow(TypeError);
        expect(() => compileGlob('a', options)).toThrow(`option "${key}" must be a boolean`);
      }
    }
  });

  it('treats undefined options as not provided and ignores unknown keys', () => {
    expect(globMatch('*', '.a', {})).toBe(false);
    expect(globMatch('*', '.a', { dot: undefined })).toBe(false);
    expect(globMatch('*', '.a', { dot: true, nocase: undefined, windowsPaths: undefined })).toBe(
      true,
    );
    expect(globMatch('*', '.a', { other: true } as unknown as GlobOptions)).toBe(false);
  });
});

describe('compileGlob', () => {
  it('returns a reusable matcher with no state between calls', () => {
    const m = compileGlob('{a,b}*/c');
    for (let i = 0; i < 3; i++) {
      expect(m('ax/c')).toBe(true);
      expect(m('x/c')).toBe(false);
      expect(m('bb/c')).toBe(true);
      expect(m('')).toBe(false);
    }
  });

  it('is not affected by later changes to the options object', () => {
    const options: GlobOptions = { dot: false };
    const m = compileGlob('*', options);
    options.dot = true;
    expect(m('.a')).toBe(false);
  });

  it('validates the pattern once, at compile time', () => {
    expect(() => compileGlob('[z-a]')).toThrow(SyntaxError);
  });
});

describe('dialect details', () => {
  it('keeps a negated set from matching a separator', () => {
    expect(globMatch('a[!b]c', 'a/c')).toBe(false);
    expect(globMatch('a[!b]c', 'axc')).toBe(true);
  });

  it('applies nocase to set members and ranges but never rewrites the pattern', () => {
    expect(globMatch('[Z-a]', 'z', { nocase: true })).toBe(true);
    expect(globMatch('[Z-a]', '~', { nocase: true })).toBe(false);
    expect(globMatch('[a-c]', 'B', { nocase: true })).toBe(true);
    expect(globMatch('[a-c]', 'D', { nocase: true })).toBe(false);
  });

  it('does not fold non-ASCII letters under nocase', () => {
    expect(globMatch('K', 'k', { nocase: true })).toBe(false);
    expect(globMatch('k', 'K', { nocase: true })).toBe(false);
    expect(globMatch('ß', 'SS', { nocase: true })).toBe(false);
  });

  it('converts backslashes in the path only, and only with windowsPaths', () => {
    expect(globMatch('a\\\\b', 'a\\b')).toBe(true);
    expect(globMatch('a\\\\b', 'a\\b', { windowsPaths: true })).toBe(false);
    expect(globMatch('a/b/c', 'a\\b\\c', { windowsPaths: true })).toBe(true);
    expect(globMatch('a/b/c', 'a\\b\\c')).toBe(false);
  });

  it('treats lone surrogates as one code point each', () => {
    expect(globMatch('?', '\ud800')).toBe(true);
    expect(globMatch('?', '😀')).toBe(true);
    expect(globMatch('??', '😀')).toBe(false);
    expect(globMatch('?', '\ude00\ud83d')).toBe(false);
  });

  it('handles deep globstar combinations', () => {
    expect(globMatch('**/**/x', 'x')).toBe(true);
    expect(globMatch('a/**/**', 'a/b/c')).toBe(true);
    expect(globMatch('{a,b}/**/{c,d}', 'b/x/y/d')).toBe(true);
    expect(globMatch('{a,b}/**/{c,d}', 'b/c')).toBe(true);
    expect(globMatch('{a,b}/**/{c,d}', 'b/x/e')).toBe(false);
  });
});
