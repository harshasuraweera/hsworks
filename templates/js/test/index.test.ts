import { describe, expect, it } from 'vitest';
import { placeholder } from '../src/index';

describe('__NAME__', () => {
  it('works', () => {
    expect(placeholder()).toBe('__NAME__');
  });
});
