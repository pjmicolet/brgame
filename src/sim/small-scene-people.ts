import { createCast, type Person } from './cast.ts';
import { createCharacters, drawGoal, drawTraits, fromPast, type Character } from './character.ts';
import { clockAt } from './clock.ts';
import { CONFIG } from './config.ts';
import type { Npc } from './factors.ts';
import { createItem, drawWeighted } from './items.ts';
import { makeKiller } from './killers.ts';
import { FAMILY_NAMES } from './names.ts';
import { createContestant, PLAYER_ID } from './new-run.ts';
import { createMind } from './npc.ts';
import { createPasts, drawJobThatGives, isJobModifier } from './pasts.ts';
import { shuffle, type Rng } from './rng.ts';
import { sceneRng } from './small-scene-rng.ts';
import type { Aim, Contestant, ContestantId, Goal, Past, PersonInScene, Position, SmallScene, Ticks } from './types.ts';

/** The player and the people of a small scene. What the scene says of them goes before what is drawn. */

const NOT_PLACED: Position = { x: 0, y: 0 };

/** In the order of their ids, with the player first. None of them has a place yet. */
export function createSceneCast(seed: number, { player: you, people }: SmallScene, time: Ticks): Contestant[] {
  const player = createContestant(PLAYER_ID, NOT_PLACED);
  const families = [...FAMILY_NAMES];
  shuffle(sceneRng(seed, 'families'), families);
  const rngs = people.map((_, i) => sceneRng(seed, 'people', i + 1));
  const persons = people.map((one, i) => createPerson(rngs[i] as Rng, one, families[i % families.length] as string));
  const characters = people.map((one, i) => createCharacter(rngs[i] as Rng, one, people));

  // The player's goes unused, but ids have to be the places in these lists.
  const unused = createCharacters(sceneRng(seed, 'people', PLAYER_ID), [player]);
  const pasts = createPasts(sceneRng(seed, 'pasts'), [player, ...persons], [...unused, ...characters]);
  const others = people.map((one, i) => {
    const rng = rngs[i] as Rng;
    const person = persons[i] as Person;
    const past = { ...(pasts[i + 1] as Past), job: drawJobThatGives(rng, person, one.modifiers?.find(isJobModifier)) };
    const mind = createMind(characters[i] as Character, past, time);
    return createNpc(rng, i + 1, one, {
      ...createContestant(i + 1, NOT_PLACED),
      ...person,
      health: person.maxHealth,
      // Nobody comes out of a base here, and there is no news from before.
      mind: { ...mind, hasScattered: true, newsDay: clockAt(time).day },
    });
  });
  return [{ ...player, items: itemsOf(PLAYER_ID, you) }, ...others];
}

const itemsOf = (id: ContestantId, one: Pick<PersonInScene, 'items'> = {}) => (one.items ?? []).map((type) => createItem(type, id));

function createPerson(rng: Rng, { name, sex }: PersonInScene, drawnFamily: string): Person {
  // By themselves, so that they have no ties.
  const [drawn] = createCast(rng, 1, PLAYER_ID) as [Person];
  const [given = '', ...family] = name.trim().split(/\s+/);
  return { ...drawn, name: { given, family: family.join(' ') || drawnFamily }, sex: sex ?? drawn.sex };
}

/** Without the first modifier that comes from a job, as their past brings that. */
function createCharacter(rng: Rng, one: PersonInScene, people: readonly PersonInScene[]): Character {
  const { base = 'ordinary', traits, modifiers = [], feels = {} } = one;
  const idOf = (name: string): ContestantId => (name === 'player' ? PLAYER_ID : people.findIndex((other) => other.name === name) + 1);
  const job = modifiers.find(isJobModifier);
  return {
    base,
    traits: { ...drawTraits(rng, base), ...traits },
    modifiers: modifiers.filter((kind) => kind !== job).map((kind) => fromPast(kind, isJobModifier(kind) ? 'job' : 'belief')),
    value: drawWeighted(rng, CONFIG.character.values),
    goal: createGoal(rng, one, idOf),
    feelings: Object.entries(feels).map(([name, felt]) => ({ toward: idOf(name), affection: 0, trust: 0, fear: 0, ...felt })),
  };
}

function createGoal(rng: Rng, { base = 'ordinary', goal, target, strength }: PersonInScene, idOf: (name: string) => ContestantId): Goal | null {
  const drawn = drawGoal(rng, base, []);
  if (!drawn) return null;
  const aim: Aim = goal ? { kind: goal, target: target === undefined ? null : idOf(target), why: 'itself' } : drawn;
  return { ...aim, strength: strength ?? drawn.strength };
}

function createNpc(rng: Rng, id: ContestantId, one: PersonInScene, npc: Npc): Contestant {
  const equipped = { ...npc, items: itemsOf(id, one) };
  if (one.base !== 'killer') return equipped;
  const killer = makeKiller(equipped, rng) as Npc;
  const { traits } = npc.mind;
  return { ...killer, items: one.items ? equipped.items : killer.items, mind: { ...killer.mind, traits } };
}
