import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  encounterChoices,
  encounterView,
  fightChoices,
  step,
  type Contestant,
  type ContestantId,
  type DraftState,
  type EncounterAction,
  type Fight,
  type Fighter,
  type GameEvent,
  type GameState,
  type Melee,
  type ScenarioId,
  type SocialKind,
  type Value,
} from '../../src/sim/index.ts';
import { memoriesOf as memoriesIn } from '../../src/sim/memories.ts';
import { shareSpoils } from '../../src/sim/aftermath.ts';
import { fightBetween } from '../../src/sim/encounters.ts';
import { carryOn, concludeFight, fightItOut, startFight, takeFightTurn } from '../../src/sim/fight.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { createRng, nextInt } from '../../src/sim/rng.ts';
import { fighterIn, patchFighter } from '../../src/sim/sides.ts';
import { chooseSide, weighApproval } from '../../src/sim/siding.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept, deepFreeze, FOOD, lived, playerOf, roundTrip } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, STILL, typesOf, until, type Changes, type Npc } from './people.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const dice = (i: number) => createRng(i, 0);
const FAR = { position: { x: 100, y: 100 } };
const carrying = (...types: Parameters<typeof createItem>[0][]) => ({ items: types.map((type) => createItem(type)) });
const TRUTH = goalOf('leave', null, 'answers');
/** Attacks anyone, and does not let go. */
const KILLER: Changes = {
  traits: { empathy: 10, aggression: 100, determinism: 95, temptation: 80 },
  mind: { value: 'own-life', goal: goalOf('survive') },
  ...carrying('axe'),
};
const LOYAL: Changes = { traits: { aggression: 55, determinism: 90, temptation: 5 }, mind: { value: 'fairness', goal: TRUTH }, ...carrying('bat') };
const TIMID: Changes = { traits: { aggression: 20, determinism: 0 }, mind: { value: 'own-life', goal: goalOf('survive', null, 'home') }, ...carrying('bat') };
const PEACEFUL: Changes = { traits: { empathy: 75, temptation: 30 }, mind: { base: 'pacifist', goal: TRUTH }, ...carrying('bat') };

const fondOf = (changes: Changes, ...ids: ContestantId[]): Changes => ({
  ...changes,
  mind: { ...changes.mind, feelings: ids.map((toward) => ({ toward, affection: 50, trust: 50, fear: 0 })) },
});
/** Two groups in the same spot. Everyone else is far off. */
function groups(mine: Npc[], theirs: Npc[], player: Partial<Contestant> = FAR): DraftState {
  const all = [...mine, ...theirs];
  // Everyone has to be at their own index.
  const most = Math.max(...all.map(({ id }) => id));
  const people = range(most).map((i) => all.find(({ id }) => id === i + 1) ?? person(i + 1, { position: { x: 150, y: 10 + 10 * i } }));
  const draft = scene(people, player);
  if (mine.length > 1) unite(draft, mine.map(({ id }) => id));
  if (theirs.length > 1) unite(draft, theirs.map(({ id }) => id));
  return draft;
}
/** Person 1 has attacked person 2. */
function melee(...sides: Parameters<typeof groups>): { draft: DraftState; fight: Fight } {
  const draft = groups(...sides);
  return { draft, fight: startFight(draft, 1, 2, false) };
}
const peopleIn = (fight: Fight) => (fight.melee as Melee).people;
const fighter = (fight: Fight, id: ContestantId) => fighterIn(fight, id) as Fighter;
const memoriesOf = (state: GameState, id: ContestantId) => memoriesIn((state.contestants[id] as Npc).mind).map(({ kind, who }) => `${kind} ${who}`);
const historyOf = ({ history }: GameState, id: ContestantId) => history.filter(({ who }) => who === id).map(({ type }) => type);
const afterFirstBlood = (fight: Fight): Fight => ({ ...fight, melee: { ...(fight.melee as Melee), hasStruck: [true, false] } });

describe('who takes part in a fight', () => {
  it('is everyone in the two groups who is near enough, in turns, the one attacked first', () => {
    const out = (steps: number) => ({ position: { x: HERE.x + steps, y: HERE.y } });
    const { joinRange } = CONFIG.fighting;
    const { draft, fight } = melee([person(1), person(3), person(5, out(joinRange + 1))], [person(2), person(4, out(joinRange)), person(6, ASLEEP)]);
    expect(peopleIn(fight).map(({ id, side }) => [id, side])).toEqual([[2, 1], [1, 0], [4, 1], [3, 0], [6, 1]]);
    // The noise wakes whoever is near.
    expect(draft.contestants[6]?.activity).toBeNull();
  });

  it('stays the two of them if nobody else is near', () => {
    expect(melee([person(1)], [person(2)]).fight.melee).toBeUndefined();
    expect(melee([person(1), person(3, FAR)], [person(2)]).fight.melee).toBeUndefined();
    const { draft } = melee([person(1)], [person(2)]);
    // Someone near who has nothing to do with either.
    draft.contestants.push(person(3));
    expect(startFight(draft, 1, 2, false).melee).toBeUndefined();
  });

  it('leaves out people who are dealing with each other elsewhere', () => {
    const draft = groups([person(1)], [person(2)], {});
    draft.contestants.push(person(3));
    unite(draft, [0, 2]);
    draft.encounter = { other: 3, stage: 'spotted', isWatched: false, cameToTalk: false, asked: [], fight: null };
    expect(startFight(draft, 1, 2, false).melee).toBeUndefined();
  });

  it('weighs on whether to attack at all, on both sides', () => {
    const score = (mine: Npc[], theirs: Npc[]) => {
      const draft = groups([person(1, KILLER), ...mine], [person(2), ...theirs]);
      return weighAttacking(draft, draft.contestants[1] as Npc, draft.contestants[2] as Contestant).score;
    };
    const alone = score([], []);
    expect(score([person(3)], [])).toBeGreaterThan(alone);
    expect(score([], [person(4)])).toBeLessThan(alone);
    expect(score([person(3, FAR)], [])).toBe(alone);
  });
});

describe('what a companion does', () => {
  const choose = (who: Changes, { attacker = KILLER, victim = {}, foes = [], change = (fight) => fight }: {
    attacker?: Changes; victim?: Changes; foes?: Npc[]; change?: (fight: Fight, draft: DraftState) => Fight;
  } = {}) => {
    const { draft, fight } = melee([person(1, attacker), ...foes], [person(2, victim), person(3, fondOf(who, 2))]);
    const choice = chooseSide(draft, change(fight, draft), 3);
    expect(choice.reasons.length).toBeGreaterThan(0);
    return choice;
  };

  it('is to strike back, for someone loyal', () => {
    const choice = choose(LOYAL);
    expect(choice).toMatchObject({ does: 'strike', whom: 1 });
    expect(choice.reasons).toContainEqual({ type: 'trait', trait: 'determinism', isHigh: true });
  });

  it('is to run, for someone timid', () => {
    const choice = choose(TIMID);
    expect(choice.does).toBe('run');
    expect(choice.reasons).toContainEqual({ type: 'trait', trait: 'aggression', isHigh: false });
  });

  it('is never the first blow for someone who will not kill, who speaks up or shields them', () => {
    const before = choose(PEACEFUL);
    expect(['plead', 'protect']).toContain(before.does);
    expect(before.reasons).toContainEqual({ type: 'refuses-to-kill' });
    // Words are only tried once.
    const asked = choose(PEACEFUL, { victim: { health: 40 }, change: (fight) => patchFighter(fight, 3, { hasPleaded: true }) });
    expect(asked).toMatchObject({ does: 'protect', whom: 2 });
    // Someone hard enough hits back once the others have started.
    const hard: Changes = { ...PEACEFUL, traits: { empathy: 5, aggression: 75, determinism: 100, temptation: 0 } };
    const change = (fight: Fight) => patchFighter(fight, 3, { hasPleaded: true });
    expect(choose(hard, { change }).does).not.toBe('strike');
    expect(choose(hard, { change: (fight) => afterFirstBlood(change(fight)) }).does).toBe('strike');
  });

  it('is never to attack someone they care about, but can be to attack another', () => {
    for (const kind of ['partner', 'family', 'friend'] as const) {
      const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3, { ...LOYAL, ties: [{ kind, with: 1 }] })]);
      const choice = chooseSide(draft, afterFirstBlood(fight), 3);
      expect(choice.does).not.toBe('strike');
    }
    const { draft, fight } = melee([person(1, KILLER), person(4, KILLER)], [person(2), person(3, { ...LOYAL, ties: [{ kind: 'friend', with: 1 }] })]);
    expect(chooseSide(draft, fight, 3)).toMatchObject({ does: 'strike', whom: 4 });
    const alone = melee([person(1, KILLER)], [person(2), person(3, { ...LOYAL, ties: [{ kind: 'friend', with: 1 }], traits: { empathy: 0, aggression: 40, temptation: 30 }, stats: { conversation: 1, fighting: 5, survival: 5 } })]);
    const { does, reasons } = chooseSide(alone.draft, alone.fight, 3);
    expect([does, reasons]).toEqual(['hold-back', [{ type: 'situation', situation: 'cares-about', about: 1 }]]);
  });

  it('changes with wounds, losses and numbers', () => {
    const ordinary: Changes = { traits: { aggression: 45, temptation: 40 }, mind: { value: 'family', goal: TRUTH } };
    expect(choose(ordinary).does).toBe('strike');
    expect(choose({ ...ordinary, health: 12 }).does).toBe('run');
    const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3, { ...ordinary, traits: { aggression: 30, determinism: 40 } }), person(4)]);
    expect(chooseSide(draft, fight, 3).does).not.toBe('run');
    const down = [2, 4].reduce((now, id) => patchFighter(now, id, { out: { how: 'died', at: 3 } }), fight);
    const alone = chooseSide(draft, down, 3);
    expect(alone.does).toBe('run');
    expect(alone.reasons).toContainEqual(expect.objectContaining({ situation: 'companion-down' }));
  });

  it('is put on record with the reasons, once for as long as it stays the same', () => {
    const { draft, fight } = melee([person(1, { ...KILLER, health: 900, maxHealth: 900 })], [person(2, { health: 900, maxHealth: 900, mind: { value: 'family' } }), person(3, fondOf({ ...LOYAL, health: 900, maxHealth: 900 }, 2))]);
    concludeFight(draft, ...(Object.values(carryOn(draft, { fight, ending: null }, 2, [])) as [Fight, never]));
    const joined = draft.history.filter(({ type }) => type === 'joined-fight');
    expect(joined).toMatchObject([{ who: 3, with: [1] }]);
    expect(joined[0]?.reasons.length).toBeGreaterThan(0);
  });
});

describe('a companion who attacks someone', () => {
  const judged = (who: Changes, victim: Changes = {}) => {
    const { draft, fight } = melee([person(1, KILLER), person(3, who)], [person(2, victim)]);
    return { draft, fight, isAgainst: fighter(fight, 3).isAgainst, memories: memoriesOf(draft, 3) };
  };
  const remembers = (kind: SocialKind): Changes => ({ mind: { value: 'fairness', goal: TRUTH, experiences: [lived(kind, HOUR, 2)] } });

  it('needs a reason that the others accept, or loses trust', () => {
    const needless = judged(LOYAL);
    expect(needless).toMatchObject({ isAgainst: true });
    expect(needless.memories).toContain('needless-attack 1');
    expect(needless.draft.history).toContainEqual(expect.objectContaining({ who: 3, type: 'disapproved', with: [1, 2] }));
    expect(chooseSide(needless.draft, needless.fight, 3).does).not.toBe('strike');
    expect(judged(remembers('killed-companion'))).toMatchObject({ isAgainst: false });
    expect(judged(KILLER)).toMatchObject({ isAgainst: false });
    expect(judged(KILLER).memories).not.toContain('needless-attack 1');
  });

  it('loses more if it is someone they care about', () => {
    const dear = judged({ ...KILLER, ties: [{ kind: 'friend', with: 2 }] });
    expect(dear.memories).toContain('attacked-dear 1');
    expect(chooseSide(dear.draft, dear.fight, 3).does).not.toBe('strike');
    const { kinds } = CONFIG.experiences;
    expect(kinds['attacked-dear'].trust).toBeLessThan(kinds['needless-attack'].trust);
  });

  it('is judged in the same way when it is the player', () => {
    const draft = scene([person(1, STILL), person(2, fondOf(LOYAL, 0))], carrying('knife'));
    unite(draft, [0, 2]);
    draft.encounter = { other: 1, stage: 'face-off', isWatched: true, cameToTalk: false, asked: [], fight: null };
    const result = step(deepFreeze(draft) as GameState, { type: 'attack' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.events.slice(0, 2)).toMatchObject([
      { type: 'fight-started', by: 'you', between: [0, 1] },
      { type: 'deed', by: 2, otherId: 2, deed: 'objects', target: 0 },
    ]);
    expect(memoriesOf(result.state, 2)).toContain('needless-attack 0');
    expect(weighApproval(draft, person(2, KILLER), 0, 1).isYes).toBe(true);
  });

  it('is judged by those who refuse to kill without regard to their value', () => {
    const scoreOf = (value: Value) => {
      const judging = person(3, { mind: { base: 'pacifist', value } });
      return weighApproval(scene([person(1), person(2), judging]), judging, 1, 2).score;
    };
    expect(scoreOf('own-life')).toBe(scoreOf('fairness'));
  });
});

describe('a turn in a fight of several people', () => {
  const act = ({ draft, fight }: { draft: DraftState; fight: Fight }, by: ContestantId, move: Parameters<typeof takeFightTurn>[3]) => {
    const events: GameEvent[] = [];
    return { ...takeFightTurn(draft, fight, by, move, events), events };
  };

  it('can take a blow for a companion, most of the time', () => {
    const hits = range(400).map((i) => {
      const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3)]);
      draft.rng = dice(i);
      const guarded = patchFighter(fight, 3, { stance: 'protects', about: 2 });
      act({ draft, fight: guarded }, 1, { type: 'attack', target: 2 });
      return [2, 3].map((id) => (draft.contestants[id]?.health as number) < 100);
    });
    const [onWard, onGuard] = [0, 1].map((at) => hits.filter((hit) => hit[at]).length) as [number, number];
    expect(Math.abs((100 * onGuard) / (onGuard + onWard) - CONFIG.fighting.shieldPercent)).toBeLessThan(8);
  });

  it('that takes someone out does not end it while others are left on both sides', () => {
    const { draft, fight } = melee([person(1, KILLER)], [person(2, { health: 1 }), person(3)]);
    let turn = { fight, ending: null } as ReturnType<typeof takeFightTurn>;
    while (!fighter(turn.fight, 2).out) turn = act({ draft, fight: turn.fight }, 1, { type: 'attack', target: 2 });
    expect(turn.ending).toBeNull();
    expect(fighter(turn.fight, 2).out?.how).toBe('died');
    draft.contestants[3] = { ...(draft.contestants[3] as Contestant), health: 1 };
    while (!turn.ending) turn = act({ draft, fight: turn.fight }, 1, { type: 'attack', target: 3 });
    expect(turn.ending).toEqual({ end: 'death', by: 1 });
  });

  it('can be to run, which leaves the others to it', () => {
    const run = range(50).map((i) => {
      const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3)]);
      draft.rng = dice(i);
      return { draft, ...act({ draft, fight }, 2, { type: 'flee' }) };
    }).find(({ fight }) => fighter(fight, 2).out);
    expect(run?.ending).toBeNull();
    expect(run?.draft.contestants[2]?.activity?.action.type).toBe('flee');
    expect(run && peopleIn(run.fight).filter(({ out }) => out === null).map(({ id }) => id)).toEqual([1, 3]);
  });

  it('can end it for all with words from the one it began with', () => {
    const willing: Changes = { ...PEACEFUL, traits: { empathy: 100, aggression: 60, temptation: 70 }, health: 45 };
    const two = melee([person(1, willing), person(4, willing)], [person(2), person(3)]);
    expect(act(two, 2, { type: 'talk' }).ending).toEqual({ end: 'truce', by: 2 });
  });

  it('can be words that only some listen to', () => {
    const willing: Changes = { ...PEACEFUL, traits: { empathy: 100, aggression: 60, temptation: 70 }, health: 45 };
    const some = melee([person(1, KILLER), person(4, willing)], [person(2), person(3)]);
    const { fight, ending } = act(some, 2, { type: 'talk' });
    expect(ending).toBeNull();
    expect(fighter(fight, 4).stance).toBe('stopped');
    expect(fighter(fight, 1).stance).toBeNull();
    // They are left alone from then on, unless someone strikes them.
    const struck = act({ draft: some.draft, fight }, 3, { type: 'attack', target: 4 });
    expect(fighter(struck.fight, 4).stance).toBeNull();
  });

  it('cannot speak for companions who mean to go on', () => {
    const out = melee([person(1, { ...PEACEFUL, traits: { empathy: 100, aggression: 60, temptation: 70 }, health: 45 })], [person(2, KILLER), person(3)]);
    // Person 2 gets even with them, whatever a companion says.
    out.draft.contestants[2] = person(2, { ...KILLER, mind: { value: 'own-life', goal: goalOf('kill', 1) } });
    const { fight, ending } = act(out, 3, { type: 'talk' });
    expect(ending).toBeNull();
    expect(fighter(fight, 3).stance).toBe('stopped');
  });

  it('is over when nobody strikes any more', () => {
    let { draft, fight } = melee([person(1)], [person(2), person(3)]);
    let ending = null as ReturnType<typeof takeFightTurn>['ending'];
    for (const id of [2, 1, 3]) ({ fight, ending } = act({ draft, fight }, id, { type: 'hold-back' }));
    expect(ending?.end).toBe('broke-off');
  });
});

describe('looking back on a fight', () => {
  it('people remember who stood by them and who did not, and so do those who did or did not', () => {
    const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3), person(4)]);
    const over = [
      [2, { hasHelped: true, hasHadTurn: true }],
      [3, { hasHelped: true, hasHadTurn: true }],
      [4, { hasHelped: false, hasHadTurn: true, stance: 'holds-back' }],
      [1, { out: { how: 'fled', at: 4 } }],
    ] as const;
    const done = over.reduce((now, [id, changes]) => patchFighter(now, id, changes), fight);
    concludeFight(draft, done, { end: 'flight', by: 1 });
    expect(memoriesOf(draft, 2)).toEqual(expect.arrayContaining(['stood-up-for 3', 'left-alone 4']));
    expect(memoriesOf(draft, 3)).toEqual(expect.arrayContaining(['fought-beside 2', 'left-alone 4']));
    expect(memoriesOf(draft, 4)).toEqual(expect.arrayContaining(['left-them 2', 'left-them 3']));
    expect(historyOf(draft, 3)).toContain('stood-up-for');
    expect(historyOf(draft, 4)).toContain('left-alone');
    expect(draft.fights[0]).toMatchObject({ between: [1, 2], sides: [[1], [2, 3, 4]], dead: [], fled: [1] });
  });

  it('nobody is blamed who had no time to do anything', () => {
    const { draft, fight } = melee([person(1, KILLER)], [person(2), person(3)]);
    const done = [patchFighter(fight, 2, { hasHelped: true })].map((now) => patchFighter(now, 1, { out: { how: 'fled', at: 1 } }))[0] as Fight;
    concludeFight(draft, done, { end: 'flight', by: 1 });
    expect(memoriesOf(draft, 2)).not.toContain('left-alone 3');
  });

  it('shares what the dead carried among those who fought', () => {
    const { draft, fight } = melee([person(1, KILLER), person(3), person(5)], [person(2, carrying('bread', 'rope', 'bat'))]);
    draft.contestants[2] = { ...(draft.contestants[2] as Contestant), health: 0, death: { cause: 'killed', time: draft.time, by: 3, weapon: null } };
    const done = ([[2, { out: { how: 'died', at: 3 } }], [1, { hasHelped: true }], [3, { hasHelped: true }]] as const)
      .reduce((now, [id, changes]) => patchFighter(now, id, changes), fight);
    concludeFight(draft, done, { end: 'death', by: 3 });
    expect([1, 2, 3, 5].map((id) => draft.contestants[id]?.items.map(({ type }) => type))).toEqual([['axe', 'rope'], [], ['bread', 'bat'], []]);
  });

  it('companions of the player take one thing they can use, or mind it if nothing is left', () => {
    const share = (who: Changes, left: Contestant['items'], hasTaken: boolean) => {
      const draft = scene([person(1, { health: 0, items: left }), person(2, { items: [], ...who })]);
      const shares = shareSpoils(draft, { dead: [1], next: 1, hasTaken, companions: [], helpers: [2] });
      return { shares, memories: memoriesOf(draft, 2), left: draft.contestants[1]?.items.length };
    };
    const greedy: Changes = { traits: { empathy: 0, aggression: 40, temptation: 15 } };
    expect(share(greedy, [createItem('rope'), createItem('bat'), FOOD], true)).toMatchObject({ shares: [{ by: 2, took: { type: 'bat' } }], left: 2, memories: [] });
    expect(share(greedy, [createItem('rope')], true)).toMatchObject({ shares: [{ by: 2, took: null }], memories: ['left-with-nothing 0'] });
    expect(share(greedy, [createItem('rope')], false).shares).toEqual([]);
    expect(share({ traits: { empathy: 100, aggression: 60, temptation: 70 } }, [], true).shares).toEqual([]);
  });
});

describe('the player and a companion', () => {
  const beside = (steps: number, player: Partial<Contestant> = {}) => {
    const draft = scene([person(1, KILLER), person(2, { ...fondOf(LOYAL, 0), position: { x: HERE.x + steps, y: HERE.y } })], player);
    unite(draft, [0, 2]);
    return draft;
  };

  it('are in it together when the companion is attacked, if the player is near', () => {
    const draft = beside(1, ASLEEP);
    const events = fightBetween(draft, 1, 2, false);
    expect(typesOf(events).slice(0, 3)).toEqual(['interrupted', 'encounter', 'fight-started']);
    expect(events[2]).toMatchObject({ by: 'them', otherId: 1, between: [1, 2] });
    expect(draft.encounter).toMatchObject({ other: 1, stage: 'fight' });
    expect(draft.companionNews).toEqual([]);
    expect(encounterChoices(draft)).toContainEqual({ type: 'hold-back' });

    const far = beside(CONFIG.fighting.joinRange + 1);
    fightBetween(far, 1, 2, false);
    expect(far.encounter).toBeNull();
    expect(far.companionNews).toContainEqual(expect.objectContaining({ who: 2, what: 'fought' }));
    expect(far.fights).toHaveLength(1);
  });

  it('can be told apart in what the player sees, with every choice', () => {
    const state = createGame(3, { contestants: 12, scenario: 'fight-two-each' });
    const view = encounterView(state);
    const people = view?.fight?.people ?? [];
    expect(people.map(({ side, isYou, doing }) => [side, isYou, doing])).toEqual([
      ['yours', true, 'ready'], ['theirs', false, 'ready'], ['yours', false, 'ready'], ['theirs', false, 'ready'],
    ]);
    expect(people.every(({ condition, weapon }) => condition === 'unhurt' && weapon !== null)).toBe(true);
    const [, first, mate, second] = people.map(({ id }) => id);
    expect(view?.fight).toMatchObject({ round: 1, turn: 0, offeredBy: null });
    const choices = fightChoices(state);
    expect(choices.filter(({ type }) => type === 'attack')).toEqual([{ type: 'attack', target: first }, { type: 'attack', target: second }]);
    expect(choices).toContainEqual({ type: 'protect', companion: mate });
    expect(choices).toContainEqual({ type: 'hold-back' });
    expect(step(state, { type: 'attack', target: mate as number })).toMatchObject({ reason: 'not-a-choice' });
    expect(step(state, { type: 'protect', companion: first as number })).toMatchObject({ reason: 'not-a-choice' });

    const result = step(state, { type: 'attack', target: second as number });
    if (!result.ok) throw new Error(result.reason);
    expect(result.events[0]).toMatchObject({ type: 'struck', by: 'you', otherId: second });
    // The present screen shows whom the player went for.
    if (result.state.encounter?.fight) expect(encounterView(result.state)?.otherId).toBe(second);
  });

  it('part ways if the player runs, and the fight goes on without them', () => {
    const state = createGame(3, { contestants: 12, scenario: 'fight-three-each' });
    const mates = state.groups.find(({ members }) => members.includes(0))?.members.filter((id) => id !== 0) ?? [];
    const away = until(state, { type: 'flee' }, (after) => after.encounter === null && after.outcome === null);
    const { fights, contestants } = away.state;
    expect(away.ok && away.events).toContainEqual(expect.objectContaining({ type: 'encounter-over', how: 'fled' }));
    expect(fights.at(-1)?.sides?.flat()).toHaveLength(6);
    expect(fights.at(-1)?.fled).toContain(0);
    const left = mates.filter((id) => (contestants[id] as Contestant).health > 0);
    if (left.length > 0) expect(left.some((id) => memoriesOf(away.state, id).includes('left-alone 0'))).toBe(true);
  });

  it('ask for peace, but the player has the last word', () => {
    const { draft, fight } = melee([person(1, { ...PEACEFUL, traits: { empathy: 100, aggression: 60, temptation: 70 }, health: 45 })], [person(2), person(3, PEACEFUL)]);
    unite(draft, [0, 2, 3]);
    draft.contestants[0] = { ...playerOf(draft), position: HERE };
    draft.encounter = { other: 1, stage: 'fight', isWatched: true, cameToTalk: false, asked: [], fight: null };
    const start = startFight(draft, 1, 2, false);
    expect(fight).toBeDefined();
    const events: GameEvent[] = [];
    const turn = takeFightTurn(draft, start, 3, { type: 'talk' }, events);
    expect(turn.ending).toBeNull();
    expect(typesOf(events)).toEqual(['deed', 'deed', 'talked-round']);
    expect(events).toMatchObject([{ by: 3, deed: 'asked-to-stop' }, { by: 1, deed: 'agreed-to-stop' }, { otherId: 1, companion: 3 }]);
    expect(turn.fight).toMatchObject({ offer: 'words', melee: { offeredBy: { id: 1, isForAll: true } } });
    const agreed = takeFightTurn(draft, turn.fight, 0, { type: 'accept-truce' }, []);
    expect(agreed.ending).toEqual({ end: 'truce', by: 1 });
  });

  it('can make peace with one of them, who hands over what they offered', () => {
    const draft = scene([person(1, KILLER), person(2, { items: [FOOD] })]);
    unite(draft, [1, 2]);
    draft.encounter = { other: 1, stage: 'fight', isWatched: true, cameToTalk: false, asked: [], fight: null };
    const fight = startFight(draft, 1, 0, false);
    const accepting = (offer: 'food' | 'words', isForAll: boolean) => {
      const events: GameEvent[] = [];
      const offered: Fight = { ...fight, offer, melee: { ...(fight.melee as Melee), offeredBy: { id: 2, isForAll } } };
      const turn = takeFightTurn(copyState(draft), offered, 0, { type: 'accept-truce' }, events);
      return { ...turn, events };
    };
    const one = accepting('food', false);
    expect(one.ending).toBeNull();
    expect(one.events).toEqual([{ type: 'made-peace', contestantId: 0, otherId: 2, food: FOOD }]);
    expect(accepting('words', false).events).toMatchObject([{ type: 'made-peace', food: null }]);
    // The end of the fight says it all.
    expect(accepting('food', true)).toMatchObject({ events: [], ending: { end: 'truce' } });
  });

  it('are told apart among the dead, with how many are left', () => {
    const draft = scene([person(1, { health: 0, items: [FOOD] }), person(2, { health: 0, items: [FOOD] }), person(3, { health: 0, items: [] })]);
    draft.encounter = {
      other: 1, stage: 'spoils', isWatched: true, cameToTalk: false, asked: [], fight: null,
      spoils: { dead: [1, 3, 2], next: 1, hasTaken: false, companions: [2], helpers: [] },
    };
    // The third has nothing on them, and is passed over.
    expect(encounterView(draft)?.body).toEqual({ isCompanion: false, left: 1 });
    const next = accept(step(deepFreeze(draft) as GameState, { type: 'take', item: 0 }));
    expect(next.encounter?.other).toBe(2);
    expect(encounterView(next)?.body).toEqual({ isCompanion: true, left: 0 });
    // In a fight of two there is only the one.
    const { spoils: _, ...alone } = draft.encounter;
    expect(encounterView({ ...draft, encounter: alone })?.body).toEqual({ isCompanion: false, left: 0 });
    expect(encounterView({ ...draft, encounter: { ...alone, stage: 'face-off' } })?.body).toBeUndefined();
  });
});

describe('fights of every size', () => {
  const SIZES: [ScenarioId, number][] = [
    ['fight-unhurt', 2], ['fight-with-companion', 3], ['fight-two-each', 4], ['fight-three-each', 6], ['fight-timid-companion', 3], ['attacked-guarded', 3],
  ];
  const isOn = ({ encounter }: GameState) => encounter?.stage === 'fight' || encounter?.stage === 'spoils';

  it.each(SIZES)('%s ends, whatever the player does, and goes the same from any point', { timeout: 60_000 }, (scenario, size) => {
    const policies = ['attack', 'hold-back', 'talk', 'any'] as const;
    for (const seed of range(24)) {
      const start = createGame(seed, { contestants: 12, scenario });
      expect(start.encounter?.fight?.melee?.people.length ?? 2).toBe(size);
      const rng = createRng(seed, 1);
      const policy = policies[seed % policies.length];
      const steps: { state: GameState; action: EncounterAction }[] = [];
      let state = start;
      while (isOn(state)) {
        const view = encounterView(state);
        const choices = view?.stage === 'fight' ? fightChoices(state) : encounterChoices(state);
        const wanted = policy === 'any' || view?.stage === 'spoils' ? undefined : choices.find(({ type }) => type === policy);
        const action = wanted ?? (choices[nextInt(rng, choices.length)] as EncounterAction);
        steps.push({ state, action });
        const health = playerOf(state).health;
        const result = step(state, action);
        if (!result.ok) throw new Error(result.reason);
        // Nobody healthy dies of one blow.
        const blows = result.events.filter((event) => event.type === 'struck' && event.by === 'them').length;
        if (health === playerOf(state).maxHealth && blows < 2) expect(playerOf(result.state).health).toBeGreaterThan(0);
        state = result.state;
        expect(steps.length).toBeLessThan(100);
      }
      const middle = Math.floor(steps.length / 2);
      const again = steps.slice(middle).reduce((now, { action }) => roundTrip(accept(step(now, action))), roundTrip(steps[middle]?.state as GameState));
      expect(again).toStrictEqual(state);
    }
  });

  it('end among others as well, once, and with nothing lost', () => {
    const everyone = [KILLER, LOYAL, TIMID, PEACEFUL];
    const ends = new Set<string>();
    for (const i of range(240)) {
      const who = (id: ContestantId) => person(id, everyone[(i * 7 + id * (1 + (i % 3))) % 4] as Changes);
      const mine = [person(1, KILLER), ...(i % 3 > 0 ? [who(3)] : []), ...(i % 3 > 1 ? [who(5)] : [])];
      const theirs = [who(2), ...(i % 2 ? [who(4)] : []), ...(i % 5 > 2 ? [who(6)] : [])].map((one, at) => ({ ...one, id: [2, 4, 6][at] as number }));
      const draft = groups(mine, theirs);
      draft.rng = dice(i);
      const itemsOf = () => draft.contestants.flatMap(({ items }) => items).length;
      const before = itemsOf();
      fightItOut(draft, 1, 2, i % 4 === 0);
      expect(draft.fights).toHaveLength(1);
      const [record] = draft.fights;
      ends.add(record?.end ?? '');
      expect(record?.sides?.flat().length ?? 2).toBe(mine.length + theirs.length);
      expect(itemsOf()).toBe(before);
      for (const id of record?.dead ?? []) expect(draft.contestants[id]?.items).toEqual([]);
      const decided = draft.history.filter(({ type }) => ['joined-fight', 'protected', 'held-back', 'offered-peace', 'made-peace', 'fled', 'disapproved'].includes(type));
      expect(decided.filter(({ reasons }) => reasons.length === 0)).toEqual([]);
    }
    expect([...ends]).toEqual(expect.arrayContaining(['death', 'flight']));
  });
});
