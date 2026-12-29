import { describe, expect, it } from 'vitest';
import { average, measure, parseLog, toLog, type Row } from '../../scripts/usage-log.ts';

const agent = { type: 'sim-coder', task: 'Split a file' };
const usage = { input_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200, output_tokens: 20 };
const entry = (minute: number, message: object) => JSON.stringify({ timestamp: `2026-12-29T16:0${minute}:00.000Z`, message });
const call = { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'sed -n 1,5p a.ts' } };
const result = { type: 'tool_result', tool_use_id: 't1', content: 'x'.repeat(360) };
const transcript = [
  JSON.stringify({ timestamp: '2026-12-29T09:00:00.000Z', message: { content: 'Copied from the session' } }),
  entry(0, { id: 'm1', model: 'claude-x', usage: { ...usage, output_tokens: 1 }, content: [] }),
  entry(1, { id: 'm1', model: 'claude-x', usage, content: [call] }),
  entry(2, { content: [result] }),
  entry(3, { id: 'm2', model: 'claude-x', usage, content: [] }),
  '{"half":',
].join('\n');
const row = measure('a1', agent, transcript) as Row;

describe('the usage log', () => {
  it('counts a message once, with its last figures', () => {
    expect(row).toMatchObject({ steps: 2, peak: 1210, resent: 2000, fresh: 420, written: 40 });
  });

  it('starts at the first reply of the model', () => {
    expect(row).toMatchObject({ start: '2026-12-29T16:00:00.000Z', minutes: 3 });
  });

  it('weighs the kinds of tokens', () => {
    expect(row.cost).toBe(2 * (10 + 100 + 250 + 100));
  });

  it('estimates what was read from files', () => {
    expect(row.filesRead).toBe(100);
  });

  it('leaves out transcripts without a call to the model', () => {
    expect(measure('a2', agent, entry(0, { content: 'hello' }))).toBeNull();
  });

  it('reads back what it wrote, also with a tab in the task', () => {
    expect(parseLog(toLog([{ ...row, task: 'a\tb' }]))).toEqual([{ ...row, task: 'a b' }]);
  });

  it('refuses a log with other columns', () => {
    expect(() => parseLog('id\tstart\n')).toThrow('columns');
  });

  it('averages per kind of agent and model', () => {
    const averages = average([row, { ...row, cost: 3080 }, { ...row, type: 'main' }]);
    expect(averages['sim-coder, x']).toMatchObject({ count: 2, cost: 2 });
    expect(averages['main, x']).toMatchObject({ count: 1 });
  });
});
