import { describe, expect, it } from 'vitest';
import { clockAt } from '../../src/sim/index.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;

describe('clock', () => {
  it('starts at dawn on day 1', () => {
    expect(clockAt(0)).toEqual({ day: 1, hour: 6, minute: 0, second: 0, isNight: false });
  });

  it('shows minutes and seconds', () => {
    expect(clockAt(450)).toMatchObject({ hour: 6, minute: 7, second: 30 });
  });

  it('passes midnight without starting a new day', () => {
    expect(clockAt(18 * HOUR - 1)).toMatchObject({ day: 1, hour: 23, minute: 59, second: 59 });
    expect(clockAt(18 * HOUR)).toMatchObject({ day: 1, hour: 0, minute: 0, second: 0 });
  });

  it('starts a new day exactly at dawn', () => {
    expect(clockAt(DAY - 1)).toMatchObject({ day: 1, hour: 5, minute: 59, second: 59 });
    expect(clockAt(DAY)).toMatchObject({ day: 2, hour: 6, minute: 0, second: 0 });
    expect(clockAt(7 * DAY - 1).day).toBe(7);
    expect(clockAt(7 * DAY).day).toBe(8);
  });

  it('is night from dusk until dawn', () => {
    expect(clockAt(14 * HOUR - 1).isNight).toBe(false);
    expect(clockAt(14 * HOUR).isNight).toBe(true);
    expect(clockAt(DAY - 1).isNight).toBe(true);
    expect(clockAt(DAY).isNight).toBe(false);
  });
});
