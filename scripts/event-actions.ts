import type { Action } from '../src/sim/index.ts';

/** What the part after the colon stands for, for each action. Null if it stands alone, or takes more than fits there. */
const DETAIL = {
  move: 'direction',
  enter: null,
  inspect: 'thing',
  'search-around': null,
  go: 'room',
  'open-door': null,
  step: 'way',
  turn: 'facing',
  leave: null,
  scan: null,
  rest: null,
  eat: null,
  'use-medicine': 'medicine',
  'load-gun': 'gun',
  sleep: 'hours',
  'talk-to': 'companion',
  'wake-companions': null,
  'leave-asleep': null,
  'attack-companion': 'companion',
  'open-collar': 'wearer',
  'watch-soldiers': null,
  'attack-soldier': 'soldier',
  'leave-by-boat': 'with',
  'drop-goal': 'goalId',
  say: 'line',
  watch: null,
  hide: null,
  'slip-away': 'room',
  'sneak-past': null,
  approach: null,
  flee: 'room',
  chase: null,
  'let-go': null,
  talk: null,
  attack: 'target',
  protect: 'companion',
  'hold-back': null,
  'use-weapon': 'weapon',
  'accept-truce': null,
  take: 'item',
  'ask-name': null,
  'ask-seen': null,
  'give-food': 'target',
  'ask-food': null,
  'demand-food': null,
  'demand-weapon': null,
  'fire-round': null,
  'back-down': null,
  'hand-over': null,
  'have-nothing': null,
  refuse: null,
  'call-bluff': null,
  analyse: null,
  'walk-away': null,
} as const satisfies Record<Action['type'], string | null>;

/**
 * Read actions such as `rest*3 move:north say:ask-now {"type":"open-door","room":4,"way":"pry","tool":"axe"}`, and
 * `open-collar:0=1234` for the collar of contestant 0. See `aim` for `open-collar:0=code`. `leave-by-boat:1,2` takes these two along.
 */
export const readActions = (text: string): Action[] => text.split(/\s+/).filter(Boolean).flatMap(readAction);

function readAction(word: string): Action[] {
  if (word.startsWith('{')) return [JSON.parse(word) as Action];
  const [, type = '', detail, times = '1'] = /^([a-z-]+)(?::([^*]+))?(?:\*(\d+))?$/.exec(word) ?? [];
  if (!isActionType(type)) throw new Error(`No action "${word}". There are: ${Object.keys(DETAIL).join(', ')}`);
  const field = DETAIL[type];
  if (detail !== undefined && field === null) throw new Error(`"${type}" takes nothing after a colon. Write it as JSON without spaces.`);
  const action = { type, ...readDetails(type, detail) } as Action;
  return Array.from({ length: Number(times) }, () => action);
}

const isActionType = (type: string): type is Action['type'] => Object.hasOwn(DETAIL, type);

function readDetails(type: Action['type'], detail: string | undefined): Record<string, unknown> {
  if (type === 'open-collar') return readCode(detail);
  if (type === 'leave-by-boat') return { with: detail?.split(',').map(Number) ?? [] };
  const field = DETAIL[type];
  return field === null || detail === undefined ? {} : { [field]: readDetail(detail) };
}

function readCode(detail = ''): { wearer: number; code: string } {
  const [, wearer, code] = /^(\d+)=(\w+)$/.exec(detail) ?? [];
  if (!wearer || !code) throw new Error('Write a try at a collar as open-collar:0=1234');
  return { wearer: Number(wearer), code };
}

/** `null` is for bare hands. */
function readDetail(detail: string): string | number | null {
  if (detail === 'null') return null;
  return /^\d+$/.test(detail) ? Number(detail) : detail;
}

/** The other way round, for showing what is possible. */
export function writeAction(action: Action): string {
  if (action.type === 'open-collar') return `open-collar:${action.wearer}=${action.code}`;
  if (action.type === 'leave-by-boat') return action.with.length > 0 ? `${action.type}:${action.with.join(',')}` : action.type;
  const { type, ...details } = action;
  const field = DETAIL[type];
  const entries = Object.entries(details);
  const [name, value] = entries[0] ?? [];
  if (entries.length === 0) return type;
  return entries.length === 1 && name === field ? `${type}:${value}` : JSON.stringify(action);
}
