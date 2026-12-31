import type { Facts, Node, Tree, When } from './types.ts';

/** Finds mistakes in dialogue, for the tests. Each comes back as a sentence that says where it is. */

export const LIMITS = { says: 110, line: 60, exchanges: 5 } as const;

type Need = { readonly [K in keyof Facts]?: readonly Facts[K][] };
const SEEKER: readonly Need[] = [{ seeking: [true] }, { guarding: [true] }, { goal: ['protect'] }, { sought: ['seen', 'heard', 'with-you', 'killed'] }];
const TOLD_WHERE = ['seen', 'heard', 'met', 'glad', 'unwilling', 'killed-someone'] as const;
/** Lines that bring news to someone can only follow on a goal, and so can the answers to them. */
const ASKED: readonly Need[] = [
  { helping: ['open', 'dropped', 'over'] },
  { missing: ['looking', 'dead', 'found'] },
  { said: ['tell-killed', 'tell-dead', 'tell-with-me', 'tell-glad', 'tell-unwilling', 'tell-met', 'tell-alive', 'tell-killed-someone', 'tell-seen', 'tell-heard'] },
  { said: ['give-up-looking', 'gave-up-looking'] },
];
const WANTED: readonly Need[] = [{ wanted: ['maybe', 'known'] }, { found: ['wrong-person', 'glad', 'unwilling'] }];
const HUNTER: readonly Need[] = [{ warning: [true] }];
const PREY: readonly Need[] = [{ hunting: [true] }, { asking: [true] }, { prey: ['seen', 'heard', 'with-you', 'killed'] }];
const PREY_PLACE: readonly Need[] = [{ prey: ['seen', 'heard'] }];
const VICTIM: readonly Need[] = [{ wrong: ['killed-companion', 'killed-kin'] }, { blame: ['victim'] }];
const WRONG: readonly Need[] = [{ wrong: ['stole-food', 'hurt', 'killed-companion', 'killed-kin'] }, { blame: ['you', 'them', 'victim'] }, { harm: ['some', 'grave'] }];
const PERSON: readonly Need[] = [{ news: ['killer', 'attacker', 'person'] }];

/** What has to be certain before a gap can be filled: any one of these. */
const GAPS: Readonly<Record<string, readonly Need[]>> = {
  they: [],
  them: [],
  their: [],
  who: [],
  you: [],
  day: [],
  name: [{ name: ['told'] }],
  sought: SEEKER,
  soughtLooks: SEEKER,
  soughtHe: SEEKER,
  soughtHim: SEEKER,
  soughtName: SEEKER,
  lastArea: [{ soughtLast: ['known'] }],
  lastWhen: [{ soughtLast: ['known'] }],
  missing: ASKED,
  yourMissing: ASKED,
  missingName: ASKED,
  missingLooks: ASKED,
  missingHe: ASKED,
  missingHim: ASKED,
  missingArea: [{ word: TOLD_WHERE }],
  missingWhen: [{ word: TOLD_WHERE }],
  wantedName: [{ wanted: ['maybe', 'known'] }],
  seekerName: WANTED,
  seekerHe: WANTED,
  seekerHim: WANTED,
  seekerArea: WANTED,
  seekerWhen: WANTED,
  targetLooks: [{ searching: [true] }],
  targetHim: [{ searching: [true] }],
  seenArea: [{ sought: ['seen', 'heard'] }],
  seenWhen: [{ sought: ['seen', 'heard'] }],
  lost: [{ lost: [true] }],
  yourLost: [{ lost: [true] }],
  hunterLooks: HUNTER,
  hunterHe: HUNTER,
  hunterHim: HUNTER,
  hunterHis: HUNTER,
  hunterArea: HUNTER,
  hunterWhen: HUNTER,
  hunterName: [{ hunterNamed: [true] }],
  hunterState: [{ hunterHurt: [true] }],
  hunterWeapon: [{ hunterArmed: [true] }],
  preyLooks: PREY,
  preyHe: PREY,
  preyHim: PREY,
  preyArea: PREY_PLACE,
  preyWhen: PREY_PLACE,
  victim: VICTIM,
  victimName: VICTIM,
  victimHe: VICTIM,
  victimHim: VICTIM,
  wrongArea: WRONG,
  wrongWhen: WRONG,
  newsLooks: PERSON,
  newsHe: PERSON,
  newsWhen: PERSON,
  newsArea: [{ news: ['person', 'hidden-place', 'searched-building'] }],
};

const isMet = (need: Need, when: When = {}): boolean =>
  Object.entries(need).every(([key, allowed]) => {
    const wanted = when[key as keyof When];
    if (wanted === undefined) return false;
    return [wanted].flat().every((value) => (allowed as readonly unknown[]).includes(value));
  });

/** Problems with one text: gaps that may have nothing to fill them, or letters the game cannot draw. */
export function checkText(text: string, when: When | undefined, most: number): string[] {
  const problems: string[] = [];
  for (const [gap, name = ''] of text.matchAll(/\{(\w*)\}/g)) {
    const needs = GAPS[name.charAt(0).toLowerCase() + name.slice(1)];
    if (!needs) problems.push(`there is no gap called ${gap}`);
    else if (needs.length > 0 && !needs.some((need) => isMet(need, when))) {
      problems.push(`${gap} needs an "if" such as ${JSON.stringify(needs[0])}`);
    }
  }
  if (/[^A-Za-z0-9 .,?!'"{}-]/.test(text)) problems.push('it has letters or signs that are not in the font');
  if (text.replace(/\{\w*\}/g, '').length > most) problems.push(`it is longer than ${most} letters`);
  return problems.map((problem) => `${problem}: "${text}"`);
}

/** Everything wrong with a tree. */
export function checkTree(tree: Tree): string[] {
  const { nodes, start, leaves, attacks, detours = {} } = tree;
  const problems: string[] = [];
  const ids = new Set<string>();
  const exists = (id: string, where: string, end?: string) => {
    const node = nodes[id];
    if (!node) problems.push(`${where}: there is no node "${id}"`);
    else if (end !== undefined && !('end' in node && node.end === end)) {
      problems.push(`${where}: "${id}" has to be an ending with end: '${end}'`);
    }
  };
  exists(start, 'start');
  if (leaves !== undefined) exists(leaves, 'leaves', 'leaves');
  if (attacks !== undefined) exists(attacks, 'attacks', 'attacks');

  for (const [name, ways] of Object.entries(detours)) {
    exists(name, 'detours');
    for (const target of Object.values(ways)) exists(target, `detours, ${name}`);
  }

  for (const [name, node] of Object.entries(nodes)) {
    if (!node.says.some((says) => says.if === undefined)) problems.push(`${name}: nothing to say that always applies`);
    for (const { text, or = [], if: when } of node.says) {
      problems.push(...[text, ...or].flatMap((one) => checkText(one, when, LIMITS.says)).map((problem) => `${name}: ${problem}`));
    }
    if (!('lines' in node)) continue;
    if (!node.lines.some(({ if: when, to }) => when === undefined && (typeof to === 'string' || !('joins' in to)))) {
      problems.push(`${name}: a dead end, as no line always applies (one that asks them to join does not count)`);
    }
    for (const { id, text, if: when, to } of node.lines) {
      const where = `${name}, line "${id}"`;
      if (ids.has(id)) problems.push(`${where}: this id is used twice`);
      ids.add(id);
      problems.push(...checkText(text, when, LIMITS.line).map((problem) => `${where}: ${problem}`));
      if (typeof to === 'string') exists(to, where);
      else for (const [answer, target] of Object.entries(to)) exists(target, where, answer);
    }
  }
  return problems.length > 0 ? problems : checkPaths(tree);
}

const targetsOf = (node: Node): string[] =>
  'lines' in node ? node.lines.flatMap(({ to }) => (typeof to === 'string' ? [to] : Object.values(to))) : [];

/** Every path has to come to an end, soon enough, and every node has to be on one. */
function checkPaths({ nodes, start, leaves, attacks, detours = {} }: Tree): string[] {
  const problems = new Set<string>();
  const reached = new Set([leaves, attacks]);
  const walk = (name: string, path: readonly string[]) => {
    reached.add(name);
    if (path.includes(name)) problems.add(`goes round in circles: ${[...path, name].join(' > ')}`);
    else if (path.length > LIMITS.exchanges) problems.add(`more than ${LIMITS.exchanges} exchanges: ${[...path, name].join(' > ')}`);
    else {
      const targets = targetsOf(nodes[name] as Node).flatMap((target) => [target, ...Object.values(detours[target] ?? {})]);
      for (const target of new Set(targets)) walk(target, [...path, name]);
    }
  };
  walk(start, []);
  for (const name of Object.keys(nodes)) if (!reached.has(name)) problems.add(`${name}: nothing leads here`);
  return [...problems];
}
