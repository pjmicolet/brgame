import { CONFIG, type Contestant, type ContestantId, type Experience, type Feeling, type GameState, type Mind, type Name, type Ticks } from '../src/sim/index.ts';
import { required } from '../src/sim/assert.ts';
import { effectOf, memoriesAbout, memoriesOf } from '../src/sim/memories.ts';
import { feelingToward, firstFeeling } from '../src/sim/feelings.ts';
import { companionsOf } from '../src/sim/groups.ts';
import { fromHardening, hardeningFrom } from '../src/sim/hardening.ts';
import type { Factor } from '../src/sim/judge.ts';
import { hopeFactors, weighHope } from '../src/sim/lives.ts';

/** Why someone is as they are, as plain data: what each part of their life adds, and the totals that the game uses. */

/** Affection or trust, either way, or fear, from which a feeling is listed. */
const STRONG_FROM = 40;

/** What became of an experience in their memory. `count`: how often the memory that it carries counts. */
export type Recollection =
  | { type: 'carries'; count: number; hope: number; feeling: Feeling }
  | { type: 'merged'; into: number }
  | { type: 'forgotten' }
  | { type: 'unfelt' };

export interface ExplainedFeeling {
  toward: ContestantId;
  first: Feeling;
  memories: Feeling;
  /** What keeping within the limits of a feeling changes. */
  limit: Feeling;
  total: Feeling;
}

type Person = Contestant & { mind: Mind };
export type Explanation = ReturnType<typeof explain>;

type Found = { ok: true; person: Person } | { ok: false; error: string };

/** By id, or by any part of their name. */
export function findPerson(state: GameState, asked: string): Found {
  const { contestants } = state;
  const wanted = asked.toLowerCase();
  const fitting = contestants.filter(({ id, name }) =>
    /^\d+$/.test(asked) ? id === Number(asked) : fullName(name).toLowerCase().includes(wanted),
  );
  const [one, ...others] = fitting;
  if (!one || others.length > 0) {
    const list = (one ? fitting : contestants).map(({ id }) => nameOf(state, id)).join(', ');
    return { ok: false, error: `${JSON.stringify(asked)} fits ${one ? 'several people' : 'nobody'}. Choose from: ${list}` };
  }
  const { mind } = one;
  if (!mind) return { ok: false, error: `${nameOf(state, one.id)} has no mind in the game, so there is nothing to explain.` };
  return { ok: true, person: { ...one, mind } };
}

/** As of their death for the dead. */
export function explain(state: GameState, me: Person) {
  const { mind } = me;
  const now = me.death?.time ?? state.time;
  const companions = companionsAsOf(state, me.id);
  const isAlone = companions.length === 0;
  const factors = hopeFactors(me, isAlone, now);
  return {
    me,
    now,
    companions,
    history: mind.experiences.map((experience, i) => ({
      ...experience,
      hardeningNow: hardeningFrom(experience, now),
      recollection: recollect(mind, i, factors, now),
    })),
    hardening: { now: fromHardening(mind, now).points, later: fromHardening(mind, Number.POSITIVE_INFINITY).points },
    hope: {
      total: weighHope(me, isAlone, now).score,
      others: factors.filter(({ reason }) => reason.type !== 'memory'),
    },
    feelings: state.contestants
      .filter(({ id }) => id !== me.id)
      .map(({ id }) => explainFeeling(mind, id, now))
      .filter(({ toward, total }) => toward === state.playerId || strength(total) >= STRONG_FROM)
      .sort((a, b) => Number(b.toward === state.playerId) - Number(a.toward === state.playerId) || strength(b.total) - strength(a.total)),
  };
}

/** Whoever dies in a group leaves it, unless everyone dies at the end. */
function companionsAsOf(state: GameState, id: ContestantId): readonly ContestantId[] {
  const died = state.history.find(({ who, type }) => who === id && type === 'died');
  return died?.with ?? companionsOf(state, id).map((companion) => companion.id);
}

function recollect({ experiences }: Mind, index: number, hope: readonly Factor[], now: Ticks): Recollection {
  const { kind, who } = experiences[index] as Experience;
  if (!('halfLifeHours' in CONFIG.experiences.kinds[kind])) return { type: 'unfelt' };
  const isSame = (other: { kind: Experience['kind']; who: Experience['who'] }) => other.kind === kind && other.who === who;
  for (let end = index + 1; end <= experiences.length; end++) {
    const remembered = memoriesOf({ experiences: experiences.slice(0, end) });
    if (!remembered.some(isSame)) return { type: 'forgotten' };
  }
  const last = experiences.findLastIndex(isSame);
  if (last !== index) return { type: 'merged', into: last };
  const memory = required(memoriesOf({ experiences }).find(isSame), 'The memory is still there');
  const isAbout = ({ reason }: Factor) => reason.type === 'memory' && reason.memory === kind && reason.of === who;
  const { points } = required(hope.find(isAbout), 'Every memory counts for hope');
  return { type: 'carries', count: memory.count, hope: points, feeling: effectOf(memory, now) };
}

function explainFeeling(mind: Mind, toward: ContestantId, now: Ticks): ExplainedFeeling {
  const first = firstFeeling(mind, toward);
  const memories = memoriesAbout(mind, toward)
    .map((memory) => effectOf(memory, now))
    .reduce((sum, effect) => combine(sum, effect, (a, b) => a + b), { affection: 0, trust: 0, fear: 0 });
  const total = feelingToward(mind, toward, now);
  const sum = combine(first, memories, (a, b) => a + b);
  return { toward, first, memories, limit: combine(total, sum, (a, b) => a - b), total };
}

const combine = (a: Feeling, b: Feeling, by: (a: number, b: number) => number): Feeling => ({
  affection: by(a.affection, b.affection),
  trust: by(a.trust, b.trust),
  fear: by(a.fear, b.fear),
});

const strength = ({ affection, trust, fear }: Feeling): number => Math.max(Math.abs(affection), Math.abs(trust), fear);

export function nameOf({ contestants, playerId }: GameState, id: ContestantId): string {
  const { name } = contestants[id] as Contestant;
  return `${fullName(name)} #${id}${id === playerId ? ' (player)' : ''}`;
}

const fullName = ({ given, family }: Name): string => `${given} ${family}`;
