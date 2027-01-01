import { describe, expect, it } from 'vitest';
import { startOfDay } from '../../src/sim/clock.ts';
import { CONFIG } from '../../src/sim/index.ts';
import { byPressureAt, firstDayWith, pressureAt } from '../../src/sim/pressure.ts';

const range = (length: number) => Array.from({ length }, (_, i) => i);
const { days } = CONFIG.run;
const DAWNS = range(days).map((i) => startOfDay(i + 1));

describe('the pressure on everyone', () => {
  it('rises from 0 on the first day to 1 on the last', () => {
    expect(pressureAt(0)).toBe(0);
    expect(pressureAt(startOfDay(2) - 1)).toBe(0);
    expect(pressureAt(startOfDay(days))).toBe(1);
    expect(pressureAt(startOfDay(days + 1) - 1)).toBe(1);
  });

  it('never falls', () => {
    const hourly = range(days * CONFIG.time.hoursPerDay).map((hour) => pressureAt(hour * CONFIG.time.ticksPerHour));
    expect(hourly).toEqual(hourly.toSorted((a, b) => a - b));
  });

  it('moves one entry a day through a table with one for each day', () => {
    const table = range(days);
    expect(DAWNS.map((dawn) => byPressureAt(dawn, table))).toEqual(table);
  });

  it('reaches each level on the first day that has it', () => {
    expect(DAWNS.map((dawn) => firstDayWith(pressureAt(dawn)))).toEqual(range(days).map((i) => i + 1));
    expect(firstDayWith(0.01)).toBe(2);
  });
});
