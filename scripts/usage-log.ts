/** The figures behind `npm run usage`. One row per transcript of Claude Code. */
export interface Row {
  id: string;
  start: string;
  type: string;
  model: string;
  task: string;
  minutes: number;
  /** Requests to the model. Each sends the whole context again. */
  steps: number;
  /** The largest context that was sent. */
  peak: number;
  resent: number;
  fresh: number;
  written: number;
  /** Estimated from the length of what file reading returned. */
  filesRead: number;
  /** In input tokens of the same model, so don't compare it between models. */
  cost: number;
}

const COLUMNS = ['id', 'start', 'type', 'model', 'task', 'minutes', 'steps', 'peak', 'resent', 'fresh', 'written', 'filesRead', 'cost'] as const satisfies readonly (keyof Row)[];
const TEXTS: readonly string[] = ['id', 'start', 'type', 'model', 'task'];
const CHARACTERS_PER_TOKEN = 3.6;
const WEIGHTS = { resent: 0.1, cachedFor5Minutes: 1.25, cachedForAnHour: 2, written: 5 };
const READS_FILES = /\b(cat|sed -n|head|tail|awk)\b/;

interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_1h_input_tokens?: number };
}

interface Block {
  type: string;
  id?: string;
  name?: string;
  input?: { command?: string };
  tool_use_id?: string;
  content?: string | { text?: string }[];
}

interface Entry {
  timestamp?: string;
  message?: { id?: string; model?: string; usage?: Usage; content?: string | Block[] };
}

/** Null if the model was never called. */
export function measure(id: string, { type, task }: Pick<Row, 'type' | 'task'>, transcript: string): Row | null {
  const entries = transcript.split('\n').flatMap(parseEntry);
  // A message is logged once per block, each time with the usage so far.
  const usages = new Map<string, Usage>();
  const times: string[] = [];
  let model = '';
  for (const { message, timestamp } of entries) {
    if (!message?.id || !message.usage || message.model === '<synthetic>') continue;
    usages.set(message.id, message.usage);
    model = message.model ?? model;
    // Other entries can be older than the agent: context copied from the session.
    if (timestamp) times.push(timestamp);
  }
  times.sort();
  const [start] = times;
  if (usages.size === 0 || start === undefined) return null;
  const row: Row = { id, start, type, model, task, minutes: 0, steps: usages.size, peak: 0, resent: 0, fresh: 0, written: 0, filesRead: filesReadIn(entries), cost: 0 };
  row.minutes = Math.round((Date.parse(times.at(-1) ?? start) - Date.parse(start)) / 60_000);
  for (const usage of usages.values()) addUsage(row, usage);
  row.cost = Math.round(row.cost);
  return row;
}

function parseEntry(line: string): Entry[] {
  try {
    return [JSON.parse(line) as Entry];
  } catch {
    // Empty, or still being written.
    return [];
  }
}

function addUsage(row: Row, usage: Usage): void {
  const { input_tokens: input = 0, output_tokens: written = 0, cache_read_input_tokens: resent = 0, cache_creation_input_tokens: cached = 0 } = usage;
  row.peak = Math.max(row.peak, input + resent + cached);
  row.resent += resent;
  row.fresh += input + cached;
  row.written += written;
  row.cost += costOf(usage);
}

function costOf(usage: Usage): number {
  const { input_tokens: input = 0, output_tokens: written = 0, cache_read_input_tokens: resent = 0, cache_creation_input_tokens: cached = 0 } = usage;
  const forAnHour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return (
    input +
    resent * WEIGHTS.resent +
    (cached - forAnHour) * WEIGHTS.cachedFor5Minutes +
    forAnHour * WEIGHTS.cachedForAnHour +
    written * WEIGHTS.written
  );
}

/** One request to the model. */
export interface Step {
  id: string;
  time: number;
  cost: number;
}

export function stepsOf(transcript: string): Step[] {
  const steps = new Map<string, Step>();
  for (const { message, timestamp } of transcript.split('\n').flatMap(parseEntry)) {
    if (!message?.id || !message.usage || message.model === '<synthetic>' || !timestamp) continue;
    const time = steps.get(message.id)?.time ?? Date.parse(timestamp);
    steps.set(message.id, { id: message.id, time, cost: costOf(message.usage) });
  }
  return [...steps.values()];
}

const WINDOW = 5 * 60 * 60_000;

/** The 5-hour window that is open at `now`: it starts with the first request after the one before has ended. Null if none is open. */
export function windowAt(now: number, steps: readonly Step[]): { end: number; used: number } | null {
  // A resumed session repeats the messages of the old one.
  const unique = new Map(steps.map((step) => [step.id, step]));
  let end = -Infinity;
  let used = 0;
  for (const { time, cost } of [...unique.values()].sort((a, b) => a.time - b.time)) {
    if (time > now) break;
    if (time >= end) {
      end = time + WINDOW;
      used = 0;
    }
    used += cost;
  }
  return now < end ? { end, used } : null;
}

function filesReadIn(entries: readonly Entry[]): number {
  const readers = new Set<string>();
  let characters = 0;
  for (const { message } of entries) {
    if (!Array.isArray(message?.content)) continue;
    for (const block of message.content) {
      const isReader = block.name === 'Read' || (block.name === 'Bash' && READS_FILES.test(block.input?.command ?? ''));
      if (block.type === 'tool_use' && block.id && isReader) readers.add(block.id);
      if (block.type === 'tool_result' && readers.has(block.tool_use_id ?? '')) characters += lengthOf(block.content);
    }
  }
  return Math.round(characters / CHARACTERS_PER_TOKEN);
}

function lengthOf(content: Block['content']): number {
  if (typeof content === 'string') return content.length;
  return (content ?? []).reduce((sum, { text = '' }) => sum + text.length, 0);
}

export function toLog(rows: readonly Row[]): string {
  const lines = rows.map((row) => COLUMNS.map((column) => String(row[column]).replace(/\s+/g, ' ')).join('\t'));
  return `${[COLUMNS.join('\t'), ...lines].join('\n')}\n`;
}

export function parseLog(text: string): Row[] {
  const [header = '', ...lines] = text.trimEnd().split('\n');
  if (header !== COLUMNS.join('\t')) throw new Error('The columns of the usage log have changed. Convert the old log first.');
  return lines.map((line) => {
    const cells = line.split('\t');
    return Object.fromEntries(COLUMNS.map((column, i) => [column, TEXTS.includes(column) ? cells[i] : Number(cells[i])])) as unknown as Row;
  });
}

/** Per kind of agent and model. Tokens in thousands. */
export function average(rows: readonly Row[]): Record<string, Record<string, number>> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const name = `${row.type}, ${row.model.replace('claude-', '')}`;
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return Object.fromEntries([...groups].map(([name, group]) => {
    const mean = (column: 'steps' | 'peak' | 'filesRead' | 'written' | 'cost') => group.reduce((sum, row) => sum + row[column], 0) / group.length;
    const inThousands = (column: Parameters<typeof mean>[0]) => Math.round(mean(column) / 1000);
    return [name, {
      count: group.length,
      steps: Math.round(mean('steps')),
      peak: inThousands('peak'),
      filesRead: inThousands('filesRead'),
      written: inThousands('written'),
      cost: inThousands('cost'),
    }];
  }));
}
