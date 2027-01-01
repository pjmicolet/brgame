import { appearanceOf } from './appearance.ts';
import { drawTraits } from './character.ts';
import { CONFIG } from './config.ts';
import { isAsleep, type Npc } from './factors.ts';
import { companionsInSight } from './groups.ts';
import { hoursToTicks } from './clock.ts';
import { createItem, drawWeighted } from './items.ts';
import { because, judge, type Verdict } from './judge.ts';
import { refusesToKill } from './qualities.ts';
import { between, createRng, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type { Contestant, GameState, KnownKiller } from './types.ts';
import { advantageOver, isAtBase, refusal, situation } from './violence.ts';
import { knownEnding } from './warnings.ts';

/** The one to three people who seek others out to kill them: who they are, whom they go for, and what the player knows. */

const RULES = CONFIG.killers;

const hasKin = ({ ties }: Contestant): boolean => ties.some(({ kind }) => kind === 'partner' || kind === 'family');

/** Draws from a stream of its own, so everyone else starts as they would have without killers. */
export function appointKillers(seed: number, contestants: readonly Contestant[]): readonly Contestant[] {
  if (!RULES.isOn) return contestants;
  const rng = createRng(seed, RNG_STREAM.killers);
  const candidates = contestants.filter((one): one is Npc => one.mind !== null && !refusesToKill(one.mind) && !hasKin(one));
  shuffle(rng, candidates);
  // Anyone else only if the ordinary run out, so that the other bases keep their numbers.
  const isOrdinary = ({ mind }: Npc) => mind.base === 'ordinary';
  const inOrder = [...candidates.filter(isOrdinary), ...candidates.filter((one) => !isOrdinary(one))].map(({ id }) => id);
  const chosen = new Set(inOrder.slice(0, drawWeighted(rng, RULES.number)));
  return contestants.map((one) => (chosen.has(one.id) ? makeKiller(one as Npc, rng) : one));
}

/** Draws their traits, weapon and strength. */
export function makeKiller(one: Npc, rng: Rng): Contestant {
  const { stats, mind, items, id } = one;
  const maxHealth = between(rng, RULES.maxHealth.min, RULES.maxHealth.max);
  return {
    ...one,
    isKiller: true,
    health: maxHealth,
    maxHealth,
    stats: { ...stats, fighting: RULES.fighting },
    items: [...items.filter(({ kind }) => kind === 'food'), createItem(drawWeighted(rng, RULES.weapons), id)],
    mind: {
      ...mind,
      base: 'killer',
      traits: drawTraits(rng, 'killer'),
      value: 'own-life',
      goal: { kind: 'survive', target: null },
      prowl: { heading: null, cameBy: null, lead: null, areas: [], spots: [] },
    },
  };
}

/** Whether a killer kills this person. Anyone will do whom they can expect to beat. */
export function weighKilling(state: GameState, me: Npc, other: Contestant): Verdict {
  const isTooSoon = state.time < hoursToTicks(RULES.cautiousHours);
  if (isTooSoon || isAtBase(state, other.position)) return refusal(because('outmatched', other.id));
  if (weighBreakingOff(me, other).isYes) return refusal(because('badly-hurt', other.id));
  const edge = advantageOver(me, other);
  const awake = companionsInSight(state, other.id).filter((one) => !isAsleep(one));
  return judge([
    situation(-RULES.leastEdge, 'no-harm-in-it', other.id),
    situation(edge, edge > 0 ? 'easy-target' : 'outmatched', other.id),
    ...(isAsleep(other) ? [situation(RULES.asleep, 'asleep', other.id)] : []),
    ...awake.map((one) => situation(-RULES.perCompanion, 'outmatched', one.id)),
  ]);
}

/** Whether a killer has had enough of a fight. */
export function weighBreakingOff({ health, maxHealth }: Npc, other: Contestant): Verdict {
  const score = RULES.breakOffPercent - (100 * health) / maxHealth;
  return { score, isYes: score > 0, reasons: [because('badly-hurt', other.id)] };
}

/** Whether someone keeps out of the way of this person because of who the killers are. */
export const isDangerous = (state: GameState, me: Contestant, other: Contestant): boolean =>
  me.isKiller ? !weighKilling(state, me as Npc, other).isYes : other.isKiller === true;

/** What the player knows of the killers. Everyone was shown them before the first one left the base. */
export const knownKillers = (state: GameState): KnownKiller[] =>
  state.contestants
    .filter(({ isKiller }) => isKiller)
    .map((one) => ({
      id: one.id,
      name: one.name,
      ...appearanceOf(one),
      isKnownDead: knownEnding(state, one.id, true) !== null,
    }));
