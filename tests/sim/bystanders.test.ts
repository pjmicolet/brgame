import { describe, expect, it } from 'vitest';
import { CONFIG, step, type Contestant, type ContestantId, type DraftState, type GameState, type Site } from '../../src/sim/index.ts';
import { findBodies } from '../../src/sim/bystanders.ts';
import { startFight } from '../../src/sim/fight.ts';
import { areCompanions, separate, unite } from '../../src/sim/groups.ts';
import { fromHardening } from '../../src/sim/hardening.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { placeOfSite } from '../../src/sim/places.ts';
import { witnessKilling } from '../../src/sim/revenge/witnessing.ts';
import { tellWitnesses } from '../../src/sim/melee.ts';
import { kill as endLife } from '../../src/sim/run.ts';
import { noticeLosses, sleepThrough } from '../../src/sim/suspicion.ts';
import { accept, deepFreeze } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, type Changes, type Npc } from './people.ts';

/** In every scene, 2 attacks 3 while 1 is about. */

const { kinds, bodySeenSteps, hardening: { sinksInHours } } = CONFIG.experiences;
const SEEN = kinds['watched-attack'].hardening ?? 0;
const SUFFERED = kinds.attacked.hardening ?? 0;
const LOSS = kinds['killed-companion'].hardening ?? 0;
const BUILDING: Site = { id: 0, kind: 'lot', position: HERE, items: [] };
const INDOORS: Changes = { location: { place: placeOfSite(BUILDING), room: 0 } };

const mindOf = (state: GameState, id: ContestantId = 1) => (state.contestants[id] as Npc).mind;
const hardenedBy = (state: GameState, id?: ContestantId) =>
  mindOf(state, id).experiences.filter(({ hardening }) => hardening > 0).map(({ kind }) => kind);
/** Once all of it has sunk in. */
const hardness = (state: GameState, id?: ContestantId) => fromHardening(mindOf(state, id), state.time + sinksInHours * HOUR).points;

function about(me: Changes = {}, isAware = true): DraftState {
  const draft = scene([person(1, me), person(2), person(3), person(4, { position: { x: 5, y: 5 } })]);
  draft.sites = [BUILDING];
  if (isAware) draft.meetings = [{ between: [1, 3], aware: [1], hasLooked: true }];
  return draft;
}

function attack(draft: DraftState): DraftState {
  startFight(draft, 2, 3, false);
  return draft;
}

/** As every kind of killing goes: those with the victim are told first. */
function kill(draft: DraftState): DraftState {
  witnessKilling(draft, 3, 2, tellWitnesses(draft, 3, 2, 'killed-companion'));
  die(draft, 'killed');
  return draft;
}

function die(draft: DraftState, cause: 'killed' | 'hunger'): void {
  endLife(draft, 3, cause, cause === 'killed' ? { by: 2, weapon: null } : undefined);
}

const away = (steps: number): Changes => ({ position: { x: HERE.x + steps, y: HERE.y } });
const OUT_OF_SIGHT = away(CONFIG.social.sight + 1);

describe('watching violence', () => {
  it('hardens a bystander who sees an attack', () => {
    expect(hardenedBy(attack(about()))).toEqual(['watched-attack']);
  });

  it('hardens a bystander who sees a killing', () => {
    expect(hardenedBy(kill(about()))).toEqual(['watched-killing']);
  });

  it('counts about a third as much as suffering it', () => {
    expect(hardness(attack(about()))).toBe(SEEN);
    expect(SEEN / SUFFERED).toBeCloseTo(1 / 3, 1);
  });

  it('sinks in like what they suffer', () => {
    const draft = attack(about());
    expect(fromHardening(mindOf(draft), draft.time).points).toBe(0);
    expect(fromHardening(mindOf(draft), draft.time + (sinksInHours / 2) * HOUR).points).toBe(SEEN / 2);
  });

  it('counts one fight once, even if it ends in a killing', () => {
    expect(hardness(kill(attack(attack(about()))))).toBe(SEEN);
  });

  it('counts another fight later on as well', () => {
    const draft = attack(about());
    draft.time += HOUR;
    expect(hardness(attack(draft))).toBe(2 * SEEN);
  });

  it.each<[string, DraftState]>([
    ['is asleep', about(ASLEEP)],
    ['is in another place', about(INDOORS)],
    ['has not noticed them', about({}, false)],
    ['is out of sight', about(OUT_OF_SIGHT)],
  ])('does nothing to someone who %s', (_, draft) => {
    expect(hardness(kill(attack(draft)))).toBe(0);
  });

  it('does not count for those who take part', () => {
    const draft = kill(attack(about()));
    expect(hardenedBy(draft, 2)).toEqual([]);
    expect(hardenedBy(draft, 3)).toEqual(['attacked']);
  });

  it('counts for a companion of the attacker who stands by, noticed or not', () => {
    const draft = about({}, false);
    unite(draft, [1, 2]);
    witnessKilling(draft, 3, 2, []);
    expect(hardenedBy(draft)).toEqual(['watched-killing']);
  });

  it('changes neither feelings, nor hope, nor chance', () => {
    const before = about();
    const rng = { ...before.rng };
    const after = attack(before);
    expect(after.rng).toEqual(rng);
    expect(memoriesOf(mindOf(after))).toEqual([]);
  });
});

describe('losing a companion to violence', () => {
  const together = (me: Changes = {}) => {
    const draft = about(me);
    unite(draft, [1, 3]);
    return draft;
  };

  it('counts in full, and not as watching too', () => {
    expect(hardness(kill(together()))).toBe(LOSS);
  });

  it('counts in full after they watched the attack', () => {
    const draft = together();
    const watched = { kind: 'watched-attack', who: 2, to: 3, how: 'saw', time: draft.time, hardening: SEEN } as const;
    draft.contestants[1] = person(1, { mind: { experiences: [watched] } });
    expect(hardness(kill(draft))).toBe(LOSS);
  });

  it('does not count again as finding the body', () => {
    const draft = kill(together());
    draft.time += HOUR;
    findBodies(draft, 1);
    expect(hardness(draft)).toBe(LOSS);
  });

  function comeBy(draft: DraftState): void {
    draft.time += HOUR;
    draft.contestants[1] = { ...(draft.contestants[1] as Npc), position: HERE };
    findBodies(draft, 1);
  }

  /** 3 is killed while 1 sleeps, who then wakes up. */
  function wakeAfter(draft: DraftState): DraftState {
    sleepThrough(draft, 3);
    kill(draft);
    draft.contestants[1] = { ...(draft.contestants[1] as Npc), activity: null };
    noticeLosses(draft, 1);
    return draft;
  }

  it('counts in full, once, for a companion who comes upon the body later', () => {
    const draft = kill(together(OUT_OF_SIGHT));
    expect(areCompanions(draft, 1, 3)).toBe(false);
    expect(hardness(draft)).toBe(0);
    comeBy(draft);
    comeBy(draft);
    expect(hardenedBy(draft)).toEqual(['found-companion-killed']);
    expect(hardness(draft)).toBe(LOSS);
  });

  it('counts once they walk up to the body, if they slept too far away to find it on waking', () => {
    const draft = wakeAfter(together({ ...ASLEEP, ...away(CONFIG.betrayal.bodyNearSteps + 1) }));
    expect(hardness(draft)).toBe(0);
    comeBy(draft);
    comeBy(draft);
    expect(hardness(draft)).toBe(LOSS);
  });

  it('does not count again after they found the body on waking', () => {
    const draft = wakeAfter(together(ASLEEP));
    expect(hardness(draft)).toBe(LOSS);
    comeBy(draft);
    expect(hardness(draft)).toBe(LOSS);
  });

  it('does not count again after a witness told them on waking', () => {
    const draft = together({ ...ASLEEP, ...away(CONFIG.betrayal.bodyNearSteps + 1) });
    draft.contestants[4] = person(4);
    unite(draft, [1, 3, 4]);
    wakeAfter(draft);
    expect(hardenedBy(draft)).toEqual(['killed-companion']);
    comeBy(draft);
    expect(hardness(draft)).toBe(LOSS);
  });

  it('counts like any other body for someone who had left the group before', () => {
    const draft = together(OUT_OF_SIGHT);
    separate(draft, 1);
    kill(draft);
    comeBy(draft);
    expect(hardness(draft)).toBe(SEEN);
  });
});

describe('finding a body', () => {
  /** Killed while nobody saw it, after which 1 comes by. */
  function comeBy(me: Changes = {}): DraftState {
    const draft = kill(about({}, false));
    draft.contestants[1] = person(1, me);
    findBodies(draft, 1);
    return draft;
  }

  it('hardens someone as much as watching', () => {
    const draft = comeBy();
    expect(hardenedBy(draft)).toEqual(['found-body']);
    expect(hardness(draft)).toBe(SEEN);
  });

  it('counts once for each body', () => {
    const draft = comeBy();
    draft.time += HOUR;
    findBodies(draft, 1);
    expect(hardness(draft)).toBe(SEEN);
  });

  it('takes coming within a few steps', () => {
    expect(hardness(comeBy(away(bodySeenSteps)))).toBe(SEEN);
    expect(hardness(comeBy(away(bodySeenSteps + 1)))).toBe(0);
  });

  it('takes being in the same place', () => {
    expect(hardness(comeBy(INDOORS))).toBe(0);
  });

  it('is nothing if they died of hunger', () => {
    const draft = about({}, false);
    die(draft, 'hunger');
    findBodies(draft, 1);
    expect(hardness(draft)).toBe(0);
  });

  it('is nothing new to whoever killed them or watched it', () => {
    const draft = kill(about());
    draft.time += HOUR;
    findBodies(draft, 1);
    findBodies(draft, 2);
    expect(hardenedBy(draft)).toEqual(['watched-killing']);
    expect(hardenedBy(draft, 2)).toEqual([]);
  });

  it('happens as someone walks up to it', () => {
    const draft = kill(about({}, false));
    draft.contestants[0] = { ...(draft.contestants[0] as Contestant), position: { x: 80, y: 80 } };
    const walk = { action: { type: 'move', direction: 'west' }, startedAt: draft.time, endsAt: draft.time + 60 } as const;
    draft.contestants[1] = person(1, { ...away(bodySeenSteps + 1), activity: walk });
    draft.contestants[2] = person(2, { position: { x: 5, y: 60 } });
    const after = accept(step(deepFreeze(draft), { type: 'rest' }));
    expect(hardenedBy(after)).toContain('found-body');
  });
});

it('leaves those who met no violence as they were', () => {
  expect(hardness(kill(attack(about())), 4)).toBe(0);
});
