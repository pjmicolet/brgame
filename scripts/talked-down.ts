/**
 * How often the player talks someone out of their revenge, by what it is about and how well they go
 * about it: `node scripts/talked-down.ts --runs 20 --seed 0 --hours 10`. Everyone in each run who would want
 * revenge at all is tried, face to face with the player and so many hours after it was done.
 */
import { parseArgs } from 'node:util';
import { newTalk } from '../src/sim/conversation.ts';
import { npcOf, type Npc } from '../src/sim/factors.ts';
import { undergo } from '../src/sim/lives.ts';
import { CONFIG, conversationView, createGame, step, type ContestantId, type DraftState, type GameState, type Wrong } from '../src/sim/index.ts';
import { refusesToKill } from '../src/sim/qualities.ts';
import { weighRevenge } from '../src/sim/revenge/taking-up.ts';
import { wantsWords } from '../src/sim/revenge/words.ts';
import { impress } from '../src/sim/social/impressions.ts';
import { copyState } from '../src/sim/step.ts';
import { createItem } from '../src/sim/items.ts';
import { goalOf } from '../src/sim/staging/basics.ts';

const HOUR = CONFIG.time.ticksPerHour;
const { values } = parseArgs({ options: { runs: { type: 'string', default: '20' }, seed: { type: 'string', default: '0' }, hours: { type: 'string', default: '10' } } });
const [runs, first, hours] = [Number(values.runs), Number(values.seed), Number(values.hours)];

/** At each point, the first of these that is on offer. */
const WAYS = {
  good: ['they-began', 'victim-began', 'own-up', 'offer-hunter-food', 'sorry-after-all', 'give-my-word', 'both-worn-out', 'let-it-end'],
  'good, with a weapon': ['they-began', 'victim-began', 'own-up', 'offer-hunter-weapon', 'give-my-word', 'both-worn-out', 'let-it-end'],
  middling: ['say-sorry', 'what-do-you-want', 'let-it-end'],
  bad: ['only-one-lives', 'nothing-to-say', 'no-regrets', 'let-it-end'],
} as const;

const WRONGS: Readonly<Record<string, Pick<Wrong, 'kind' | 'harm' | 'wasAttacked'>>> = {
  'stolen food': { kind: 'stole-food', harm: 0, wasAttacked: false },
  'hurt by the player, who began': { kind: 'hurt', harm: 45, wasAttacked: true },
  'hurt in a fight of their own making': { kind: 'hurt', harm: 45, wasAttacked: false },
  'killed companion': { kind: 'killed-companion', harm: 0, wasAttacked: false },
  'killed family': { kind: 'killed-kin', harm: 0, wasAttacked: false },
};

const games = new Map<number, GameState>();
function gameOf(seed: number): GameState {
  const game = games.get(seed) ?? createGame(seed);
  games.set(seed, game);
  return game;
}

function stage(seed: number, id: ContestantId, about: (typeof WRONGS)[string]): DraftState | null {
  const draft = copyState(gameOf(seed));
  draft.time = (20 + hours) * HOUR;
  const { playerId } = draft;
  const victim = about.kind.startsWith('killed') ? ((id + 1) % draft.contestants.length || 1) : null;
  if (victim === id || (victim !== null && !draft.contestants[victim]?.mind)) return null;
  const { position } = draft.contestants[playerId] as Npc;
  const wrong: Wrong = { ...about, victim, time: 20 * HOUR, position, toldBy: null };
  const now = draft.time;
  draft.time = wrong.time;
  impress(draft, id, playerId);
  if (victim !== null) {
    impress(draft, id, victim);
    draft.contestants = draft.contestants.map((one) => one.id !== id ? one : { ...one, ties: about.kind === 'killed-kin' ? [{ kind: 'family', with: victim }] : one.ties });
  }
  undergo(draft, id, about.kind === 'stole-food' ? 'stole-food' : about.kind === 'hurt' ? 'attacked' : 'killed-companion', playerId);
  draft.time = now;
  const me = npcOf(draft, id) as Npc;
  if (!weighRevenge(me, playerId, wrong, wrong.time).isYes) return null;
  const revenge = {
    wrong, since: wrong.time, stage: 'hunting', armUntil: null, setOutAt: draft.time - (hours * HOUR) / 2, heading: null, cameBy: null, newsAt: now,
    lead: null, areas: [], spots: [], foundAt: now, isConfronting: true,
  } as const;
  draft.contestants[id] = { ...me, position, departsAt: 0, activity: null, health: Math.ceil(me.maxHealth * 0.75), nourishedUntil: now + 20 * HOUR, mind: { ...me.mind, goal: goalOf('kill', playerId), revenge } };
  draft.contestants[playerId] = { ...(draft.contestants[playerId] as Npc), departsAt: 0, activity: null, nourishedUntil: now + 20 * HOUR, items: [createItem('bread'), createItem('knife')] };
  if (!wantsWords(draft, id)) return draft;
  draft.encounter = { other: id, stage: 'talk', isWatched: false, cameToTalk: true, asked: [], fight: null, talk: newTalk('hunter') };
  return draft;
}

function talk(start: GameState, way: readonly string[]): string {
  let state = start;
  for (;;) {
    const lines = conversationView(state)?.lines ?? [];
    const line = way.find((id) => lines.some((one) => one.id === id)) ?? lines.at(-1)?.id;
    if (line === undefined) throw new Error('Nothing to say');
    const result = step(state, { type: 'say', line });
    if (!result.ok) throw new Error(result.reason);
    ({ state } = result);
    const over = result.events.find((event) => event.type === 'talk-over');
    if (over) return over.outcome;
  }
}

for (const [name, about] of Object.entries(WRONGS)) {
  const count = { all: 0, peaceful: 0, words: 0 };
  const ended = new Map<string, number>();
  for (let seed = first; seed < first + runs; seed++) {
    for (let id = 1; id < CONFIG.cast.size; id++) {
      const state = stage(seed, id, about);
      if (!state) continue;
      const npc = npcOf(state, id);
      const isPeaceful = npc !== null && refusesToKill(npc.mind);
      if (isPeaceful) count.peaceful++;
      else count.all++;
      if (!state.encounter) continue;
      if (!isPeaceful) count.words++;
      for (const [way, lines] of Object.entries(WAYS)) {
        const key = `${isPeaceful} ${way} ${talk(state, lines)}`;
        ended.set(key, (ended.get(key) ?? 0) + 1);
      }
    }
  }
  const share = (part: number, whole: number) => `${whole === 0 ? 0 : Math.round((100 * part) / whole)}%`;
  console.log(`\n${name}: ${count.all} who would kill, of whom ${share(count.words, count.all)} hear the player out, and ${count.peaceful} who would not`);
  for (const way of Object.keys(WAYS)) {
    const of = (isPeaceful: boolean, whole: number) =>
      ['peace', 'attacks', 'leaves'].map((outcome) => `${outcome} ${share(ended.get(`${isPeaceful} ${way} ${outcome}`) ?? 0, whole)}`).join(', ');
    console.log(`  ${way.padEnd(20)} would kill: ${of(false, count.words).padEnd(40)} would not: ${of(true, count.peaceful)}`);
  }
}
