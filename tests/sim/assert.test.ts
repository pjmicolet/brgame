import { describe, expect, it } from 'vitest';
import { assert, required } from '../../src/sim/assert.ts';

describe('assert', () => {
  it('lets what holds pass', () => {
    expect(() => assert(true, 'broken')).not.toThrow();
  });

  it('stops with the message otherwise', () => {
    expect(() => assert(false, 'broken')).toThrow(new Error('broken'));
  });
});

describe('required', () => {
  it.each([0, '', false])('returns %j, which is not missing', (value) => {
    expect(required(value, 'missing')).toBe(value);
  });

  it.each([null, undefined])('stops with the message for %s', (value) => {
    expect(() => required(value, 'missing')).toThrow(new Error('missing'));
  });
});
