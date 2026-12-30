import { describe, expect, it } from 'vitest';
import { beyond, count, lowered, total, type Finding } from '../../scripts/lint-baseline.ts';

const finding = (filename: string, code: string, line = 1): Finding => ({ filename, code, message: '', labels: [{ span: { line } }] });
const known = { 'a.ts': { cycle: 2 }, 'b.ts': { ternary: 1 } };

describe('the lint baseline', () => {
  it('counts each rule in each file', () => {
    expect(count([finding('a.ts', 'cycle'), finding('a.ts', 'cycle', 2), finding('b.ts', 'ternary')])).toEqual(known);
  });

  it('allows as many as before', () => {
    expect(beyond(known, [finding('a.ts', 'cycle'), finding('a.ts', 'cycle', 9)])).toEqual([]);
  });

  it('reports a rule that a file breaks more often', () => {
    const findings = [finding('b.ts', 'ternary'), finding('b.ts', 'ternary', 5)];
    expect(beyond(known, findings)).toEqual(findings);
  });

  it('reports a new rule and a new file', () => {
    const findings = [finding('a.ts', 'ternary'), finding('c.ts', 'cycle')];
    expect(beyond(known, findings)).toEqual(findings);
  });

  it('takes out what is fixed, and never allows more', () => {
    expect(lowered(known, { 'a.ts': { cycle: 1, ternary: 4 }, 'c.ts': { cycle: 1 } })).toEqual({ 'a.ts': { cycle: 1 } });
  });

  it('adds up every rule and file', () => {
    expect(total(known)).toBe(3);
  });
});
