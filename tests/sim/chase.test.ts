import { describe, expect, it } from 'vitest';
import {
  companionsView,
  CONFIG,
  createGame,
  encounterChoices,
  encounterView,
  fightChoices,
  isAlive,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  visibleScene,
  type Action,
  type Contestant,
  type Encounter,
  type EncounterAction,
  type GameEvent,
  type GameState,
  type HistoryEntry,
  type HospitalRoomKind,
  type Location,
  type Mind,
  type Site,
} from '../../src/sim/index.ts';
import { fromPast } from '../../src/sim/character.ts';
import { caughtOdds, closeIn, keepUp } from '../../src/sim/chase.ts';
import { wayOut } from '../../src/sim/doors.ts';
import { answerFlight, flightOf, getAway, weighChasing } from '../../src/sim/getaway.ts';
import { unite } from '../../src/sim/groups.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { distance } from '../../src/sim/map.ts';
import { describePlace, placeOfSite } from '../../src/sim/places.ts';
import { createRng, nextInt } from '../../src/sim/rng.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { justInside, playerInRoom } from '../../src/sim/walking.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { deepFreeze, FOOD, patchContestant, perform, playerOf, roundTrip, soloGame, unlocked, WELL_FED } from './helpers.ts';
import { GUARDED, person, typesOf, type Changes } from './people.ts';

const HOUR = 3600;
const DAY = 24 * HOUR;
const MOST = CONFIG.hospital.chase.mostRooms;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const numberOf = (kind: HospitalRoomKind) => HOSPITAL_ROOMS.indexOf(kind);
const go = (room: HospitalRoomKind) => ({ type: 'go', room: numberOf(room) }) as const;
const flee = (room: HospitalRoomKind | 'outside'): EncounterAction => ({ type: 'flee', room: room === 'outside' ? room : numberOf(room) });
const LEAVE = { type: 'leave' } as const;
const CHASE: EncounterAction = { type: 'chase' };
const ENDINGS: ReadonlySet<HistoryEntry['type']> = new Set(['caught-up', 'lost-them', 'stopped-chasing', 'got-out']);

/** Attacks and goes after anyone. */
const KILLER: Changes = {
  traits: { empathy: 0, aggression: 100, determinism: 90, temptation: 65 },
  mind: { value: 'own-life', goal: goalOf('survive') },
};
const siteOf = (game: GameState) => game.sites.find(({ kind }) => kind === 'hospital') as Site;
const [FRONT_ONLY, WITH_BACK_DOOR] = [false, true].map((hasBackDoor) =>
  range(30).map(soloGame).map(unlocked).find((game) => describePlace(game, placeOfSite(siteOf(game))).rooms[numberOf('back-corridor')]?.canLeave === hasBackDoor),
) as [GameState, GameState];

const placeIn = (game: GameState) => describePlace(game, placeOfSite(siteOf(game)));
const locate = (game: GameState, room: HospitalRoomKind): Pick<Contestant, 'position' | 'location' | 'discovered'> & { location: Location } => ({
  position: siteOf(game).position,
  location: { place: placeOfSite(siteOf(game)), room: numberOf(room) },
  discovered: [siteOf(game).id],
});

/** The player and others, all in one room of a hospital with only the front door, unless told otherwise. */
function inside(room: HospitalRoomKind, others: Changes[], player: Partial<Contestant> = {}, game = FRONT_ONLY): GameState {
  const at = locate(game, room);
  const people = others.map((changes, i) => person(i + 1, { ...at, ...changes }));
  return {
    ...game,
    time: 2 * HOUR,
    zones: { active: [], announced: [] },
    contestants: [{ ...playerOf(game), ...WELL_FED, ...at, location: playerInRoom(game, placeIn(game), numberOf(room)), ...player }, ...people],
    meetings: people.map(({ id }) => ({ between: [0, id] as const, aware: [0, id], hasLooked: true })),
  };
}
const FACE_OFF: Encounter = { other: 1, stage: 'face-off', isWatched: true, cameToTalk: false, asked: [], fight: null };
const facing = (state: GameState): GameState => ({ ...state, encounter: FACE_OFF });
const spotting = (state: GameState): GameState => ({ ...state, encounter: { ...FACE_OFF, stage: 'spotted' } });
const roll = (state: GameState, i: number): GameState => ({ ...state, rng: createRng(i, 50) });

/** Person 1 has attacked the player, who has the next move. */
const attacked = (state: GameState, hasPleaded = false): GameState => ({
  ...state,
  encounter: {
    ...FACE_OFF,
    stage: 'fight',
    fight: { between: [1, 0], isSurprise: false, turns: 1, inHand: [null, null], hasPleaded: [hasPleaded, false], offer: null },
  },
});
const resting = (state: GameState) => ({ action: { type: 'rest' }, startedAt: state.time, endsAt: state.time + 9 * HOUR }) as const;
/** The player as they come into another room, with person 1 after them in the one before, or just resting there. */
function onTheRun(state: GameState, from: HospitalRoomKind, isChased = true, rooms = 1): GameState {
  const [player, chaser, ...others] = state.contestants as [Contestant, Contestant];
  const chasing = { action: CHASE, startedAt: state.time, endsAt: state.time + 10 * CONFIG.hospital.chase.stepsPerRoom };
  const here = player.location as Location;
  return deepFreeze({
    ...state,
    contestants: [
      { ...player, location: { ...here, cameFrom: { room: numberOf(from), at: state.time }, stance: justInside(placeIn(state), here.room, numberOf(from)) } },
      { ...chaser, location: { place: here.place, room: numberOf(from) }, activity: isChased ? chasing : resting(state) },
      ...others,
    ],
    flights: [{ runner: 0, from: 1, since: 0, pursuer: isChased ? 1 : null, rooms, reasons: [{ type: 'goal', goal: 'survive', target: null, why: 'itself' }] }],
  });
}
const entries = ({ history }: GameState, ...types: HistoryEntry['type'][]) => history.filter(({ type }) => types.includes(type));
const isIn = (state: GameState, id: number, room: HospitalRoomKind) => state.contestants[id]?.location?.room === numberOf(room);

const take = perform;
/** Try over different dice until something happens. */
function tryUntil(start: GameState, action: Action, test: (state: GameState, events: GameEvent[]) => boolean) {
  for (const i of range(400)) {
    const result = take(roll(start, i), action);
    if (test(result.state, result.events)) return result;
  }
  throw new Error('Never happens');
}

describe('the ways to run', () => {
  it('leave it to the player where to go in a large place', () => {
    for (const kind of HOSPITAL_ROOMS) {
      const state = inside(kind, [{}]);
      expect(encounterChoices(facing(state)).filter(({ type }) => type === 'flee')).toEqual([{ type: 'flee' }]);
      expect(encounterChoices(spotting(state)).filter(({ type }) => type === 'slip-away')).toEqual([{ type: 'slip-away' }]);
      expect(fightChoices(attacked(state)).filter(({ type }) => type === 'flee')).toHaveLength(1);
    }
  });

  it('are as before in ordinary buildings and outdoors', () => {
    const site = FRONT_ONLY.sites.find(({ kind }) => kind === 'lot') as Site;
    for (const location of [null, { place: placeOfSite(site), room: 0 }]) {
      const at = { position: site.position, location };
      const state = facing(inside('ward', [{ ...KILLER, ...at }], at));
      expect(encounterChoices(state)).toEqual([{ type: 'talk' }, { type: 'demand-food' }, { type: 'attack' }, { type: 'flee' }]);
      expect(step(state, flee('ward'))).toMatchObject({ ok: false, reason: 'not-a-choice' });
      const after = take(state, { type: 'flee' }).state;
      expect(playerOf(after).location).toBeNull();
      expect(distance(playerOf(after).position, site.position)).toBeGreaterThan(0);
      expect(after.flights).toBeUndefined();
      expect(entries(after, 'gave-chase', 'let-go')).toEqual([]);
      const fled = tryUntil(attacked(state), { type: 'flee' }, ({ encounter }) => encounter === null).state;
      expect(playerOf(fled).location).toBeNull();
      expect(entries(fled, 'gave-chase', 'let-go')).toEqual([]);
    }
  });

  it('refuse a door, which is for NPCs', () => {
    const state = facing(inside('mortuary', [{}]));
    for (const action of [flee('outside'), flee('basement-corridor'), { type: 'flee', room: 99 }] as Action[]) {
      expect(step(state, action)).toMatchObject({ ok: false, reason: 'not-a-choice' });
    }
  });

  it('take no time by themselves', () => {
    const start = facing(inside('ward', [{}]));
    const { state, events } = take(start, { type: 'flee' });
    expect(typesOf(events)).toEqual(['encounter-over']);
    expect(state.time).toBe(start.time);
    expect(playerOf(state)).toMatchObject({ activity: null, location: playerOf(start).location });
  });
});

describe('where NPCs run', () => {
  const runs = (state: GameState) => {
    const draft = copyState(state);
    getAway(draft, 1, 0, 'flee');
    return draft;
  };
  const doorOf = (state: GameState) => {
    const action = state.contestants[1]?.activity?.action;
    return action?.type === 'flee' ? action.room : undefined;
  };

  it('is towards the way out', () => {
    expect(doorOf(runs(inside('mortuary', [{}])))).toBe(numberOf('basement-corridor'));
    expect(doorOf(runs(inside('back-corridor', [{}])))).toBe(numberOf('front-corridor'));
    expect(doorOf(runs(inside('ward', [{}])))).toBe(numberOf('front-corridor'));
    expect(doorOf(runs(inside('entrance-hall', [{}])))).toBe('outside');
    expect(doorOf(runs(inside('stairs', [{}], {}, WITH_BACK_DOOR)))).toBe(numberOf('back-corridor'));
  });

  it('is not where they saw the other come from, unless that is the only door', () => {
    const cameFrom = (room: HospitalRoomKind, state: GameState) =>
      patchContestant(state, 0, { location: { ...(playerOf(state).location as Location), cameFrom: { room: numberOf(room), at: state.time } } });
    const start = cameFrom('entrance-hall', inside('front-corridor', [{}]));
    // The back corridor is the only other door that leads on.
    for (const i of range(10)) expect(doorOf(runs(roll(start, i)))).toBe(numberOf('back-corridor'));
    expect(doorOf(runs(cameFrom('basement-corridor', inside('mortuary', [{}]))))).toBe(numberOf('basement-corridor'));
    // Someone who came in later does not know.
    const at = start.contestants[1]?.location as Location;
    const late = patchContestant(start, 1, { location: { ...at, cameFrom: { room: numberOf('ward'), at: start.time + 1 } } });
    expect(doorOf(runs(late))).toBe(numberOf('entrance-hall'));
  });

  it('is never into a deadly zone, and without a detour when their area is about to close', () => {
    const start = inside('entrance-hall', [{}]);
    const { quadrants, quadrantTiles } = CONFIG.map;
    const areaOf = ({ x, y }: { x: number; y: number }) => ({ x: Math.floor(x / quadrantTiles), y: Math.floor(y / quadrantTiles) });
    const here = areaOf(playerOf(start).position);
    const around = range(quadrants ** 2)
      .map((i) => ({ x: i % quadrants, y: Math.floor(i / quadrants) }))
      .filter((zone) => zone.x !== here.x || zone.y !== here.y);
    const to = runs({ ...start, zones: { active: around, announced: [] } }).contestants[1]?.activity?.to;
    expect(to && areaOf(to)).toEqual(here);

    const corridor = inside('front-corridor', [{}], {
      location: { ...locate(FRONT_ONLY, 'front-corridor').location, cameFrom: { room: 0, at: 1 } },
    });
    expect(doorOf(runs(corridor))).toBe(numberOf('back-corridor'));
    expect(doorOf(runs({ ...corridor, time: DAY - HOUR, zones: { active: [], announced: [here] } }))).toBe(0);
  });
});

describe('whether someone gives chase', () => {
  const judge = (changes: Changes, player: Partial<Contestant> = {}, wasAttacker = true, rooms = 0) => {
    const state = inside('stairs', [changes], player);
    return weighChasing(state, state.contestants[1] as Contestant & { mind: Mind }, playerOf(state), rooms, wasAttacker);
  };

  it('depends on who they are and on their condition, and always has a reason', () => {
    expect(judge(KILLER)).toMatchObject({ isYes: true });
    const others: [Changes, string][] = [
      [{ ...KILLER, health: 15 }, 'badly-hurt'],
      [{ ...KILLER, mind: { ...KILLER.mind, base: 'pacifist' } }, 'refuses-to-kill'],
      [{ traits: { empathy: 60, aggression: 10, determinism: 30 }, mind: { value: 'family', goal: goalOf('survive', null, 'home') } }, 'aggression'],
    ];
    for (const [changes, reason] of others) {
      const { isYes, reasons } = judge(changes);
      expect(isYes, reason).toBe(false);
      expect(JSON.stringify(reasons)).toContain(reason);
    }
    const afraid = { ...KILLER, mind: { ...KILLER.mind, feelings: [{ toward: 0, affection: 0, trust: 0, fear: 90 }] } };
    expect(judge(afraid).score).toBeLessThan(judge(KILLER).score);
    expect(judge(KILLER, { health: 40 }).score).toBeGreaterThan(judge(KILLER).score);
    expect(judge(KILLER, {}, true, 3).score).toBeLessThan(judge(KILLER).score);
  });

  it('is likely with a score to settle, and out of the question for those who never wanted to fight', () => {
    const avenger: Changes = { traits: { aggression: 60 }, mind: { value: 'family', goal: goalOf('kill', 0) } };
    expect(judge(avenger)).toMatchObject({ isYes: true });
    expect(judge(avenger).reasons[0]).toEqual({ type: 'goal', goal: 'kill', target: 0, why: 'itself' });
    // The same person, once they have been told apart by who began it.
    const calm: Changes = { traits: { aggression: 60 }, mind: { value: 'family', goal: goalOf('survive') } };
    const isSlow = { health: 25, fatigue: 24 * HOUR };
    const [attacker, victim] = [judge(calm, isSlow, true), judge(calm, isSlow, false)];
    expect(victim.isYes && !attacker.isYes).toBe(false);
    expect(judge(calm, {}, false)).toMatchObject({ isYes: false });
    expect(judge(calm, {}, false).reasons.length).toBeGreaterThan(0);
  });

  it('is on record either way, but only after a flight that was seen', () => {
    const peaceful = take(facing(inside('stairs', [{ traits: { empathy: 100, aggression: 60, temptation: 85 } }])), flee('back-corridor')).state;
    expect(entries(peaceful, 'gave-chase', 'let-go')).toMatchObject([{ type: 'let-go', who: 1, with: [0] }]);
    expect(entries(peaceful, 'let-go')[0]?.reasons.length).toBeGreaterThan(0);

    const { state } = tryUntil(attacked(inside('stairs', [KILLER])), flee('back-corridor'), (after) => entries(after, 'gave-chase').length > 0);
    expect(entries(state, 'gave-chase')[0]).toMatchObject({ who: 1, with: [0] });
    expect(entries(state, 'gave-chase')[0]?.reasons.length).toBeGreaterThan(0);

    const away = tryUntil(spotting(inside('stairs', [KILLER])), { type: 'slip-away', room: numberOf('back-corridor') }, (_, events) =>
      events.some((event) => event.type === 'encounter-over' && event.how === 'slipped-away'),
    ).state;
    expect(entries(away, 'gave-chase', 'let-go')).toEqual([]);
    expect(isIn(away, 0, 'back-corridor')).toBe(true);
  });

  it('is up to the one who leads, and whoever is with them comes along', () => {
    const draft = copyState(inside('stairs', [KILLER, { ...KILLER, traits: { ...KILLER.traits, aggression: 50 } }]));
    unite(draft, [1, 2]);
    getAway(draft, 0, 1, 'flee');
    answerFlight(draft, 0, 1, true);
    expect(flightOf(draft, 0)).toMatchObject({ pursuer: 1, from: 1 });
    expect(draft.contestants[2]?.activity).toMatchObject({ action: { type: 'go' }, endsAt: draft.contestants[1]?.activity?.endsAt });
  });

  it('is less likely after someone with company', () => {
    const score = (isTogether: boolean) => {
      const draft = copyState(inside('stairs', [KILLER, {}]));
      if (isTogether) unite(draft, [0, 2]);
      return weighChasing(draft, draft.contestants[1] as Contestant & { mind: Mind }, playerOf(draft), 0, true).score;
    };
    expect(score(true)).toBeLessThan(score(false));
  });
});

const isCaught = (events: readonly GameEvent[]) => events.some((event) => event.type === 'encounter' && event.how === 'they-attacked');

describe('a chase', () => {
  const start = onTheRun(inside('stairs', [KILLER]), 'basement-corridor');

  it('goes on from room to room, with the player free to act in each', () => {
    const { state } = tryUntil(start, go('back-corridor'), (after) => flightOf(after, 0)?.pursuer === 1);
    expect(state.encounter).toBeNull();
    expect(isIn(state, 0, 'back-corridor') && isIn(state, 1, 'stairs')).toBe(true);
    expect(flightOf(state, 0)?.rooms).toBe(2);
    expect(playerOf(state).activity).toBeNull();
  });

  it('can end in being caught, with the pursuer striking first', () => {
    const { state, events } = tryUntil(start, go('back-corridor'), (_, happened) => isCaught(happened));
    expect(typesOf(events)).toEqual(expect.arrayContaining(['changed-room', 'encounter', 'fight-started', 'struck']));
    expect(events.find(({ type }) => type === 'fight-started')).toMatchObject({ by: 'them', isSurprise: true });
    expect(isIn(state, 1, 'back-corridor')).toBe(true);
    expect(state.flights).toBeUndefined();
    expect(entries(state, 'caught-up')).toMatchObject([{ who: 1, with: [0] }]);
    expect(entries(state, 'attacked')[0]?.reasons.length).toBeGreaterThan(0);
  });

  it('is over for whoever does anything else that takes time, or runs back into their arms', () => {
    const thing = visibleScene(start, 0)?.things[0]?.id as number;
    const others: Action[] = [{ type: 'rest' }, { type: 'sleep', hours: 1 }, { type: 'inspect', thing }, go('basement-corridor')];
    for (const action of others) {
      for (const i of range(10)) expect(isCaught(take(roll(start, i), action).events), JSON.stringify(action)).toBe(true);
    }
  });

  it('can end with the pursuer losing them or giving up, who then can meet them again', () => {
    const { state } = tryUntil(start, go('back-corridor'), (after) => entries(after, 'lost-them').length > 0);
    expect(state.flights).toBeUndefined();
    const last = onTheRun(inside('stairs', [KILLER]), 'basement-corridor', true, MOST - 1);
    const { state: after } = tryUntil(last, go('back-corridor'), (one) => entries(one, 'stopped-chasing').length > 0);
    expect(entries(after, 'stopped-chasing')[0]?.reasons).toEqual([{ type: 'situation', situation: 'long-chase', about: 0 }]);
    for (const i of range(60)) expect(take(roll(last, i), go('back-corridor')).state.flights).toBeUndefined();
    // Walking back to where they were, they notice each other or not, as with anyone.
    const met = range(60).filter((i) => {
      const back = roll({ ...state, contestants: state.contestants.map((one) => (one.id === 1 ? { ...one, location: { ...(one.location as Location), room: numberOf('stairs') }, activity: resting(state) } : one)) }, i);
      const there = take(back, go('stairs')).state;
      return (there.encounter ? there : take(there, { type: 'rest' }).state).encounter !== null;
    });
    expect(met.length).toBeGreaterThan(0);
  });

  it('is over outside, where the two do not meet again on the doorstep', () => {
    const hall = onTheRun(inside('entrance-hall', [KILLER]), 'front-corridor');
    for (const i of range(20)) {
      let state = take(roll(hall, i), LEAVE).state;
      expect(playerOf(state).location).toBeNull();
      expect(entries(state, 'got-out')).toMatchObject([{ who: 0, with: [1] }]);
      expect(state.flights).toBeUndefined();
      for (const _ of range(3)) {
        if (distance(playerOf(state).position, (state.contestants[1] as Contestant).position) > CONFIG.contact.endDistance) break;
        state = take(state, { type: 'rest' }).state;
        expect(state.encounter).toBeNull();
      }
    }
  });

  it('is given up when the player has run into someone else', () => {
    const other: Changes = { ...locate(FRONT_ONLY, 'back-corridor'), traits: { empathy: 100, aggression: 60, temptation: 70 }, activity: resting(start) };
    const run = onTheRun({ ...inside('stairs', [KILLER, other]), meetings: [{ between: [0, 1], aware: [0, 1], hasLooked: true }] }, 'basement-corridor');
    const there = tryUntil(run, go('back-corridor'), (after) => flightOf(after, 0)?.pursuer === 1).state;
    const { state } = tryUntil(there, go('front-corridor'), (after) => after.encounter?.stage === 'spotted' && flightOf(after, 0)?.pursuer === 1);
    const after = take(state, { type: 'watch' }).state;
    expect(entries(after, 'stopped-chasing')).toMatchObject([{ who: 1, reasons: [{ type: 'situation', situation: 'someone-else-there', about: 2 }] }]);
    expect(after.encounter?.other).toBe(2);
  });

  it('catches a slow person clearly more often than a fast one', () => {
    const share = (runner: Partial<Contestant>, chaser: Changes) => {
      const run = onTheRun(inside('stairs', [{ ...KILLER, ...chaser }], runner), 'basement-corridor');
      return range(300).filter((i) => isCaught(take(roll(run, i), go('back-corridor')).events)).length / 300;
    };
    const even = share({}, {});
    expect(share({ health: 30 }, {})).toBeGreaterThan(even + 0.2);
    expect(share({ fatigue: 30 * HOUR }, {})).toBeGreaterThan(even);
    expect(share({}, { health: 60 })).toBeLessThan(even);
    const one = playerOf(start);
    const { least, most } = CONFIG.hospital.chase.caught;
    expect(caughtOdds({ ...one, health: 1, fatigue: 99 * HOUR }, one)).toBeLessThanOrEqual(most);
    expect(caughtOdds(one, { ...one, health: 1, fatigue: 99 * HOUR })).toBe(least);
  });
});

describe('what the player can tell', () => {
  const views = (state: GameState) => ({
    time: state.time,
    player: playerOf(state),
    scene: visibleScene(state, 0),
    encounter: encounterView(state),
    choices: encounterChoices(state),
    companions: companionsView(state),
    outcome: state.outcome,
  });

  it('is the same whether someone silent is after them or not', () => {
    const withMate = (isChased: boolean) => {
      const draft = copyState(inside('stairs', [KILLER, {}]));
      unite(draft, [0, 2]);
      return onTheRun(draft, 'basement-corridor', isChased);
    };
    const [chased, alone] = [withMate(true), withMate(false)];
    let silent = 0;
    for (const i of range(200)) {
      const after = take(roll(chased, i), go('back-corridor'));
      const without = take(roll(alone, i), go('back-corridor'));
      expect(typesOf(without.events)).not.toContain('heard-footsteps');
      if (flightOf(after.state, 0)?.pursuer !== 1) continue;
      const heard = after.events.filter(({ type }) => type === 'heard-footsteps');
      expect(after.events.filter(({ type }) => type !== 'heard-footsteps')).toEqual(without.events);
      expect(views(after.state)).toEqual(views(without.state));
      if (heard.length === 0) silent++;
      else expect(heard).toEqual([{ type: 'heard-footsteps', contestantId: 0, room: numberOf('stairs') }]);
    }
    expect(silent).toBeGreaterThan(20);
  });

  it('is what they hear, which is always true and depends on perception', () => {
    const heard = (survival: number) => {
      const run = onTheRun(inside('stairs', [KILLER], { stats: { conversation: 5, fighting: 5, survival } }), 'basement-corridor');
      let [ongoing, count] = [0, 0];
      for (const i of range(300)) {
        const { state, events } = take(roll(run, i), go('back-corridor'));
        const isChased = flightOf(state, 0)?.pursuer === 1;
        const isHeard = typesOf(events).includes('heard-footsteps');
        if (isHeard) expect(isChased).toBe(true);
        if (isChased) ongoing++;
        if (isHeard) count++;
      }
      return count / ongoing;
    };
    expect(heard(9)).toBeGreaterThan(heard(1) + 0.15);
    expect(heard(9)).toBeLessThan(1);
  });
});

describe('the player giving chase', () => {
  const refused = (room: HospitalRoomKind = 'mortuary') => take(facing(inside(room, [GUARDED])), { type: 'talk' });
  const running = refused().state;

  it('is a choice when someone runs, and the player sees which door they take', () => {
    expect(refused().events).toMatchObject([{ type: 'would-not-talk' }, { type: 'ran-off', otherId: 1, room: numberOf('basement-corridor') }]);
    expect(encounterView(running)).toMatchObject({ stage: 'chase', runsTo: numberOf('basement-corridor'), doing: 'running-away' });
    expect(encounterChoices(running)).toEqual([CHASE, { type: 'let-go' }]);
    expect(step(running, go('basement-corridor'))).toMatchObject({ ok: false, reason: 'in-encounter' });
    // Out of the front door they are gone.
    expect(refused('entrance-hall').state.encounter).toBeNull();
    // The same after a fight.
    const armed = { items: [{ kind: 'weapon', type: 'bat', owner: null } as const] };
    const beaten = attacked(inside('mortuary', [{ health: 10, traits: { aggression: 10, determinism: 30 }, mind: { value: 'own-life' } }], armed), true);
    const { state } = tryUntil(beaten, { type: 'use-weapon', weapon: 'bat' }, (after) => after.encounter?.stage === 'chase');
    expect(encounterView(state)?.runsTo).toBe(numberOf('basement-corridor'));
  });

  it('can be left at that', () => {
    const { state, events } = take(running, { type: 'let-go' });
    expect(events).toMatchObject([{ type: 'encounter-over', how: 'let-go' }]);
    expect(entries(state, 'let-go')).toMatchObject([{ who: 0, with: [1] }]);
    // They run on, and out.
    expect(take(state, { type: 'rest' }).state.contestants[1]?.location).toBeNull();
  });

  it('asks again in every room, and ends in a fight, in losing them or with them outside', () => {
    const ends = new Map<string, number>();
    for (const i of range(150)) {
      let state = roll(running, i);
      let rooms = 0;
      let events: GameEvent[] = [];
      while (state.encounter?.stage === 'chase') {
        const door = encounterView(state)?.runsTo;
        ({ state, events } = take(state, CHASE));
        rooms++;
        expect(rooms).toBeLessThanOrEqual(MOST);
        expect(playerOf(state).location?.room).toBe(door);
      }
      const over = events.find((event) => event.type === 'encounter-over');
      const how = over?.how ?? state.encounter?.stage ?? '';
      ends.set(how, (ends.get(how) ?? 0) + 1);
      if (how !== 'fight') continue;
      // The first move is the player's, whatever it is.
      expect(state.encounter?.fight).toMatchObject({ between: [0, 1], turns: 0, isSurprise: true });
      expect(events.at(-1)).toMatchObject({ type: 'fight-started', by: 'you', isSurprise: true });
      expect(take(state, { type: 'attack' }).events[0]).toMatchObject({ type: 'struck', by: 'you' });
      expect(step(state, { type: 'talk' }).ok).toBe(true);
    }
    expect(new Set(ends.keys())).toEqual(new Set(['fight', 'lost-them', 'they-got-out']));
    for (const count of ends.values()) expect(count).toBeGreaterThan(5);
  });

  it('can be broken off on the way', () => {
    const { state } = tryUntil(running, CHASE, (after) => after.encounter?.stage === 'chase');
    const after = take(state, { type: 'let-go' }).state;
    expect(after.encounter).toBeNull();
    expect(entries(after, 'stopped-chasing')).toMatchObject([{ who: 0, with: [1] }]);
  });

  it('corners someone in a room with no other door', () => {
    const draft = copyState(refused('back-corridor').state);
    const { activity } = draft.contestants[1] as Contestant;
    draft.contestants[1] = { ...(draft.contestants[1] as Contestant), activity: activity && { ...activity, action: flee('records') } };
    for (const i of range(20)) expect(take(roll(draft, i), CHASE).state.encounter?.stage).toBe('fight');
  });
});

describe('slipping away', () => {
  const TIMES = 1500;
  const NIGHT = 15 * HOUR;
  /** How often person 1 notices, in percent. */
  const noticed = (state: GameState, action: EncounterAction) => {
    const seen = range(TIMES).filter((i) => take(roll(state, i), action).events.some((event) => event.type === 'encounter-over' && event.how === 'slipped-away'));
    return 100 - (100 * seen.length) / TIMES;
  };
  const LOOKS = { traits: { aggression: 10, determinism: 30 }, items: [], mind: { base: 'pacifist' } } as const;
  const through = (other: Changes, time = 2 * HOUR) => {
    const state = inside('ward', [{ ...LOOKS, ...other }]);
    return noticed(spotting({ ...state, time, contestants: state.contestants.map((one) => (one.id === 1 ? { ...one, activity: other.activity ?? resting({ ...state, time }) } : one)) }), {
      type: 'slip-away', room: numberOf('front-corridor'),
    });
  };

  it('through a door is noticed about half the time by someone awake, less when tired or at night, and never by a sleeper', () => {
    const awake = through({});
    expect(awake).toBeGreaterThan(45);
    expect(awake).toBeLessThan(55);
    const tired = through({ fatigue: ((CONFIG.sleep.tiredAfterHours + CONFIG.sleep.exhaustedAfterHours) / 2) * HOUR });
    expect(tired).toBeGreaterThan(32);
    expect(tired).toBeLessThan(43);
    expect(through({}, NIGHT)).toBeLessThan(awake - 10);
    expect(through({ activity: { action: { type: 'sleep', hours: 8 }, startedAt: HOUR, endsAt: 20 * HOUR } })).toBe(0);
  });

  it('is as hard as ever in an ordinary building, and so is hiding in any room', () => {
    const { noticePercent, mostPercent, conspicuousPercent, openPercent } = CONFIG.contact;
    const lot = FRONT_ONLY.sites.find(({ kind }) => kind === 'lot') as Site;
    const at = { position: lot.position, location: { place: placeOfSite(lot), room: 0 } };
    const house = noticed(spotting(inside('ward', [{ ...LOOKS, ...at }], at)), { type: 'slip-away' });
    expect(Math.min(mostPercent, (noticePercent * conspicuousPercent.slippingAway * openPercent.room) / 10_000)).toBe(mostPercent);
    expect(Math.abs(house - mostPercent)).toBeLessThan(3);

    const state = spotting(inside('ward', [LOOKS]));
    const hidden = range(TIMES).filter((i) => take(roll(state, i), { type: 'hide' }).events.some((event) => event.type === 'encounter-over' && event.how === 'hidden'));
    expect(Math.abs(100 - (100 * hidden.length) / TIMES - (noticePercent * conspicuousPercent.hiding * openPercent.room) / 10_000)).toBeLessThan(5);
  });
});

describe('companions in a large place', () => {
  const DOORS: readonly HospitalRoomKind[] = [
    'front-corridor', 'waiting-room', 'front-corridor', 'ward', 'front-corridor', 'pharmacy', 'front-corridor', 'back-corridor',
    'x-ray-room', 'back-corridor', 'operating-theatre', 'back-corridor', 'records', 'back-corridor', 'stairs', 'basement-corridor',
    'mortuary', 'basement-corridor', 'stairs', 'back-corridor', 'front-corridor', 'entrance-hall',
  ];
  const outside = { location: null };
  /** Two companions of the player, on the doorstep. They have nothing to eat, so they search what they can. */
  const party = (changes: Changes = {}, others: Changes[] = []) => {
    const draft = copyState(inside('entrance-hall', [{ ...outside, ...changes }, { ...outside, traits: { empathy: 75, aggression: 60, determinism: 20 } }, ...others], outside));
    unite(draft, [0, 1, 2]);
    return draft;
  };
  const sameRoom = (state: GameState, ids: readonly number[], leader = 0) =>
    ids.every((id) => {
      const [one, other] = [state.contestants[id], state.contestants[leader]] as [Contestant, Contestant];
      return one.location?.place === other.location?.place && one.location?.room === other.location?.room && distance(one.position, other.position) === 0;
    });

  it('are only beside the player, and there to talk to, in the same room', () => {
    const together = (player: Location | null, companion: Location | null) => {
      const { position } = locate(FRONT_ONLY, 'ward');
      const draft = copyState(inside('ward', [{ location: companion, position }], { location: player }));
      unite(draft, [0, 1]);
      const [view] = companionsView(draft);
      expect(step(draft, { type: 'talk-to', companion: 1 }).ok).toBe(view?.canTalk);
      return view;
    };
    const [ward, xRay] = (['ward', 'x-ray-room'] as const).map((room) => locate(FRONT_ONLY, room).location) as [Location, Location];
    const unseen = { condition: null, weapon: null, doing: null, direction: null, distance: null, canTalk: false };
    expect(together(ward, ward)).toMatchObject({ distance: 0, condition: 'unhurt', canTalk: true });
    // How someone came in makes no difference.
    expect(together(ward, { ...ward, cameFrom: { room: xRay.room, at: 0 } })).toMatchObject({ distance: 0, canTalk: true });
    expect(together(null, null)).toMatchObject({ distance: 0, canTalk: true });
    expect(together(ward, xRay)).toMatchObject(unseen);
    expect(together(ward, null)).toMatchObject(unseen);
    expect(together(null, ward)).toMatchObject(unseen);
    // The rooms of an ordinary house are close enough to call out to each other.
    const lot = FRONT_ONLY.sites.find(({ kind }) => kind === 'lot') as Site;
    const [front, back] = [0, 1].map((room) => ({ place: placeOfSite(lot), room })) as [Location, Location];
    expect(together(front, back)).toMatchObject({ distance: 0, canTalk: true });
  });

  it('are in the same room as the player at every turn, all through the building and out again', () => {
    let state: GameState = party();
    const actions: Action[] = [{ type: 'enter' }, ...DOORS.flatMap((room, i): Action[] => (i % 3 === 0 ? [go(room), { type: 'rest' }] : [go(room)])), LEAVE];
    for (const action of actions) {
      state = take(state, action).state;
      expect(sameRoom(state, [1, 2]), JSON.stringify(action)).toBe(true);
    }
    expect(playerOf(state).location).toBeNull();
    // They make use of the time where they are.
    expect(state.traces[placeOfSite(siteOf(state))]?.opened.length).toBeGreaterThan(3);
  });

  it('are with an NPC who leads them and decides for themselves, in every room on the way out', () => {
    // The player goes in and out of a building elsewhere, which takes as long as going through a door.
    const lot = FRONT_ONLY.sites.find(({ kind }) => kind === 'lot') as Site;
    for (const i of range(12)) {
      const draft = copyState(inside('mortuary', [{}, {}], { position: lot.position, location: null }));
      unite(draft, [1, 2]);
      let state: GameState = roll({ ...draft, meetings: [] }, i);
      const rooms = new Set<number>();
      for (let turn = 0; turn < 20 && state.contestants[1]?.location; turn++) {
        state = take(state, playerOf(state).location ? LEAVE : { type: 'enter' }).state;
        expect(sameRoom(state, [2], 1)).toBe(true);
        const { location } = state.contestants[1] as Contestant;
        if (location) rooms.add(location.room);
      }
      expect(state.contestants[1]?.location).toBeNull();
      expect(rooms.size).toBeGreaterThanOrEqual(5);
    }
  });

  it('do the same with a leader who is steered through every room', () => {
    // The leader is steered from outside, like the player, who is resting far away.
    const draft = copyState(inside('entrance-hall', [{ ...outside, traits: { aggression: 85, determinism: 65 } }, outside], { ...outside, position: playerOf(FRONT_ONLY).position }));
    unite(draft, [1, 2]);
    draft.meetings = [];
    draft.contestants[1] = { ...(draft.contestants[1] as Contestant), mind: null };
    let state: GameState = { ...draft, playerId: 1, contestants: draft.contestants.map((one) => (one.id === 0 ? { ...one, activity: resting(draft) } : one)) };
    for (const action of [{ type: 'enter' }, ...DOORS.map(go), LEAVE] as Action[]) {
      state = take(state, action).state;
      expect(sameRoom(state, [2], 1), JSON.stringify(action)).toBe(true);
    }
  });

  it('fall behind when they are much slower or asleep, and catch up when they can', () => {
    let state: GameState = party({ health: 20 });
    state = take(state, { type: 'enter' }).state;
    expect(sameRoom(state, [2])).toBe(true);
    expect(sameRoom(state, [1])).toBe(false);
    for (const room of ['front-corridor', 'back-corridor'] as const) state = take(state, go(room)).state;
    state = take(state, { type: 'rest' }).state;
    expect(sameRoom(state, [1, 2])).toBe(true);

    const sleeper: Changes = { ...locate(FRONT_ONLY, 'mortuary'), activity: { action: { type: 'sleep', hours: 1 }, startedAt: HOUR, endsAt: 2 * HOUR + 600 } };
    const draft = copyState(inside('mortuary', [sleeper]));
    unite(draft, [0, 1]);
    state = take(take(draft, go('basement-corridor')).state, go('stairs')).state;
    expect(isIn(state, 1, 'mortuary')).toBe(true);
    expect(sameRoom(take(state, { type: 'rest' }).state, [1])).toBe(true);
  });

  it('do not follow deeper into an area that is about to close', () => {
    const draft = party();
    const { x, y } = playerOf(draft).position;
    const here = { x: Math.floor(x / CONFIG.map.quadrantTiles), y: Math.floor(y / CONFIG.map.quadrantTiles) };
    let state: GameState = { ...draft, time: DAY - 3 * HOUR, zones: { active: [], announced: [here] } };
    for (const action of [{ type: 'enter' }, go('front-corridor'), { type: 'rest' }, { type: 'rest' }] as Action[]) state = take(state, action).state;
    while (state.outcome === null) state = take(state, { type: 'rest' }).state;
    expect(playerOf(state).death?.cause).toBe('kill-zone');
    expect([1, 2].every((id) => isAlive(state.contestants[id] as Contestant))).toBe(true);
  });

  const threatened = (from: HospitalRoomKind) => {
    const draft = copyState(inside(from, [KILLER, {}]));
    unite(draft, [0, 2]);
    return draft;
  };

  it('run through the same door as the player, out as well as further in', () => {
    const away = take(facing(threatened('back-corridor')), flee('stairs')).state;
    expect(isIn(away, 0, 'stairs') && sameRoom(away, [2])).toBe(true);
    const out = take(facing(threatened('entrance-hall')), flee('outside')).state;
    expect(playerOf(out).location).toBeNull();
    expect(sameRoom(out, [2])).toBe(true);
  });

  it('fight beside the player when they are caught, if they are in the room', () => {
    const run = onTheRun(threatened('stairs'), 'basement-corridor');
    const { state } = tryUntil(run, go('back-corridor'), (after, events) => isCaught(events) && after.encounter?.stage === 'fight');
    expect(state.encounter?.fight?.between).toEqual([1, 0]);
    expect(state.encounter?.fight?.melee?.people.map(({ id }) => id)).toContain(2);
    const elsewhere = onTheRun(patchContestant(threatened('stairs'), 2, { ...locate(FRONT_ONLY, 'mortuary'), activity: resting(run) }), 'basement-corridor');
    const caught = tryUntil(elsewhere, go('back-corridor'), (after, events) => isCaught(events) && after.encounter?.stage === 'fight').state;
    expect(caught.encounter?.fight?.melee).toBeUndefined();
  });

  it('come together again after a fight that the player ran from, unless they part over it', () => {
    const start = facing(threatened('stairs'));
    let count = 0;
    for (const i of range(160)) {
      let { state } = take(roll(start, i), { type: 'attack' });
      while (state.encounter?.stage === 'fight' && isIn(state, 0, 'stairs')) ({ state } = take(state, flee('back-corridor')));
      if (state.encounter || !isIn(state, 0, 'back-corridor') || state.contestants[2]?.death) continue;
      for (const onward of [go('front-corridor'), go('entrance-hall'), LEAVE, { type: 'rest' }] as const) {
        if (!state.encounter && !state.outcome) ({ state } = take(state, onward));
      }
      if (state.encounter || !isAlive(playerOf(state)) || !isAlive(state.contestants[2] as Contestant)) continue;
      if (entries(state, 'parted').length > 0) continue;
      expect(sameRoom(state, [2])).toBe(true);
      count++;
    }
    expect(count).toBeGreaterThan(3);
  });
});

describe('someone who was after the player, once the player is done with someone else', () => {
  /** The player has been stopped by 2, with 1 after them in such a room and due so many seconds from now. */
  function stopped(stage: 'spoils' | 'talk' | 'spotted', { room = 'ward' as HospitalRoomKind, due = 40, chaser = {} as Changes, more = [] as Changes[] } = {}): GameState {
    const isDead = stage === 'spoils';
    const other: Changes = isDead ? { health: 0, items: [FOOD], death: { cause: 'killed', by: 0, time: 2 * HOUR } as Contestant['death'] } : { traits: { aggression: 10, determinism: 30 } };
    const state = onTheRun(inside('ward', [{ ...KILLER, ...chaser }, other, ...more]), 'back-corridor');
    const [player, one, ...others] = state.contestants as [Contestant, Contestant];
    return deepFreeze({
      ...state,
      contestants: [
        player,
        { ...one, location: { ...(one.location as Location), room: numberOf(room) }, activity: { action: CHASE, startedAt: state.time - 20, endsAt: state.time + due }, ...(chaser.activity && { activity: chaser.activity }) },
        ...others,
      ],
      encounter: { ...FACE_OFF, other: 2, stage },
    });
  }
  const WALK_AWAY: EncounterAction = { type: 'walk-away' };

  it('stands face to face with them at once, and neither gets anything for free', () => {
    for (const stage of ['spoils', 'talk'] as const) {
      const start = stopped(stage);
      const { state, events } = take(start, WALK_AWAY);
      expect(state.time).toBe(start.time);
      expect(typesOf(events)).toEqual(['encounter-over', 'encounter']);
      expect(events.at(-1)).toMatchObject({ otherId: 1, how: 'both-noticed' });
      expect(state.encounter).toMatchObject({ other: 1, stage: 'face-off', fight: null });
      expect(playerOf(state).health).toBe(playerOf(start).health);
      const kinds = new Set(encounterChoices(state).map(({ type }) => type));
      expect(kinds).toEqual(new Set(['talk', 'demand-food', 'attack', 'flee']));
      expect(entries(state, 'caught-up')).toMatchObject([{ who: 1, with: [0] }]);
      // The chase is over, so it does not happen again.
      expect(state.flights).toBeUndefined();
    }
  });

  it('comes in if they were due at that very moment, and not before', () => {
    const now = take(stopped('spoils', { room: 'back-corridor', due: 0 }), WALK_AWAY).state;
    expect(now.encounter).toMatchObject({ other: 1, stage: 'face-off' });
    expect(isIn(now, 1, 'ward')).toBe(true);
    const later = take(stopped('spoils', { room: 'back-corridor', due: 1 }), WALK_AWAY).state;
    expect(later.encounter).toBeNull();
    expect(flightOf(later, 0)?.pursuer).toBe(1);
  });

  it('finds them even if they hide from the other', () => {
    const hidden = range(40).map((i) => take(roll(stopped('spotted'), i), { type: 'hide' })).filter(({ events }) => events.some((event) => event.type === 'encounter-over' && event.how === 'hidden'));
    expect(hidden.length).toBeGreaterThan(3);
    for (const { state } of hidden) {
      expect(state.encounter).toMatchObject({ other: 1, stage: 'face-off' });
      expect(playerOf(state).activity).toBeNull();
    }
  });

  it('does not if they are dead or have turned to something else', () => {
    const cases: Changes[] = [{ health: 0 }, { activity: { action: { type: 'sleep', hours: 8 }, startedAt: HOUR, endsAt: 9 * HOUR } }];
    for (const chaser of cases) {
      const { state } = take(stopped('spoils', { chaser }), WALK_AWAY);
      expect(state.encounter).toBeNull();
      expect(state.flights).toBeUndefined();
    }
  });

  it('has others in the room wait for their turn', () => {
    const start = stopped('spoils', { more: [{}] });
    const { state } = take({ ...start, sightings: [3, 1] }, WALK_AWAY);
    expect(state.encounter?.other).toBe(1);
    expect(state.sightings).toEqual([3]);
  });
});

describe('an NPC who was stopped by someone else, with another NPC after them', () => {
  function stopped(chaser: Changes): GameState {
    const state = inside('ward', [{ traits: { aggression: 10, determinism: 30 } }, { ...KILLER, ...chaser }], locate(FRONT_ONLY, 'back-corridor'));
    const [player, runner, pursuer] = state.contestants as [Contestant, Contestant, Contestant];
    return {
      ...state,
      contestants: [player, { ...runner, activity: resting(state) }, { ...pursuer, activity: { action: CHASE, startedAt: state.time - 20, endsAt: state.time + 40 } }],
      flights: [{ runner: 1, from: 2, since: 0, pursuer: 2, rooms: 1, reasons: [] }],
    };
  }
  const decide = (chaser: Changes = {}) => {
    const draft = copyState(stopped(chaser));
    keepUp(draft);
    return draft;
  };

  it('is attacked after all, or left alone, for a reason and only once', () => {
    const attacked = decide();
    expect(entries(attacked, 'caught-up', 'attacked').slice(0, 2)).toMatchObject([{ who: 2, type: 'caught-up', with: [1] }, { who: 2, type: 'attacked', with: [1] }]);
    expect(attacked.fights[0]).toMatchObject({ between: [2, 1], isSurprise: false });
    const spared = decide({ health: 8, traits: { empathy: 85, aggression: 15, determinism: 15, temptation: 15 } });
    expect(spared.fights).toEqual([]);
    const [entry] = entries(spared, 'stopped-chasing');
    expect(entry).toMatchObject({ who: 2, with: [1] });
    expect(entry?.reasons.length).toBeGreaterThan(0);
    expect(spared.flights).toBeUndefined();
    const count = spared.history.length;
    keepUp(spared);
    expect(spared.history).toHaveLength(count);
  });
});

describe('someone who has joined whoever is after them', () => {
  const joined = () => {
    const draft = copyState(inside('mortuary', range(3).map(() => ({}))));
    const flight = { since: 0, rooms: 1, reasons: [] };
    draft.flights = [{ ...flight, runner: 1, from: 2, pursuer: 2 }];
    unite(draft, [1, 2]);
    return draft;
  };

  it('is not chased any more', () => {
    const draft = joined();
    keepUp(draft);
    expect(draft.flights).toBeUndefined();
  });

  it('is not attacked when the two come into the same room at that very moment', () => {
    const draft = joined();
    closeIn(draft, 2);
    expect(draft.fights).toEqual([]);
    expect(flightOf(draft, 1)?.pursuer).toBeNull();
  });
});

describe('a hospital full of people', () => {
  const GOALS = [goalOf('survive'), goalOf('survive', null, 'home'), goalOf('leave', null, 'answers'), goalOf('company'), goalOf('stop-killing'), goalOf('leave')];
  const VALUES = ['own-life', 'family', 'fairness'] as const;
  const BASES = ['ordinary', 'ordinary', 'ordinary', 'pacifist'] as const;
  /** People of all sorts all over the building, late in the week, some of them travelling together. */
  function crowd(seed: number): GameState {
    const rng = createRng(seed, 5);
    const trait = () => nextInt(rng, 100);
    const pick = <T>(from: readonly T[]) => from[nextInt(rng, from.length)] as T;
    const others = range(9).map((): Changes => ({
      ...locate(FRONT_ONLY, pick(HOSPITAL_ROOMS)),
      health: 20 + nextInt(rng, 80),
      fatigue: nextInt(rng, 14 * HOUR),
      items: [FOOD],
      traits: { empathy: trait(), aggression: trait(), determinism: trait(), temptation: trait() },
      // By day 5 they have been through something, or few would attack anyone.
      mind: { base: pick(BASES), value: pick(VALUES), goal: pick(GOALS), modifiers: [fromPast('violence-fought-off', 'belief')] },
    }));
    const items = [FOOD, { kind: 'weapon', type: 'bat', owner: null } as const];
    const draft = copyState({ ...inside(pick(HOSPITAL_ROOMS), others, { items }), time: 4 * DAY + 2 * HOUR, meetings: [] });
    if (seed % 2 === 0) unite(draft, [2, 3]);
    if (seed % 3 === 0) unite(draft, [0, 4]);
    return { ...draft, contestants: draft.contestants.map((one) => ({ ...one, nourishedUntil: 9 * DAY })) };
  }

  const play = (seed: number) => {
    const rng = createRng(seed, 6);
    const start = crowd(seed);
    let state = start;
    const actions: Action[] = [];
    for (let turn = 0; turn < 60 && state.outcome === null; turn++) {
      const choices = state.encounter?.fight ? fightChoices(state) : encounterChoices(state);
      const scene = visibleScene(state, 0);
      const doors: Action[] = scene ? [...scene.doors.map((room): Action => ({ type: 'go', room })), { type: 'rest' }] : [{ type: 'enter' }];
      const all = choices.length > 0 ? choices : doors;
      const action = all[nextInt(rng, all.length)] as Action;
      const after = take(deepFreeze(state), action).state;
      // Nobody lands outside who was not in a room with a way out.
      if (scene && !scene.canLeave) expect(playerOf(after).location).not.toBeNull();
      for (const { runner, pursuer, rooms } of after.flights ?? []) {
        if (runner !== 0 || pursuer === null || rooms === 0 || after.encounter) continue;
        expect(after.contestants[pursuer]?.location?.room).not.toBe(playerOf(after).location?.room);
      }
      state = after;
      actions.push(action);
    }
    return { seed, start, state, actions };
  };

  it('sees plenty of chases, all of which end in time, with a reason for each decision, and the same every time', { timeout: 60_000 }, () => {
    const count = new Map<string, number>();
    for (const { seed, start, state, actions } of range(100).map(play)) {
      state.history.forEach((entry, i) => {
        count.set(entry.type, (count.get(entry.type) ?? 0) + 1);
        const isDecision = entry.type === 'gave-chase' || entry.type === 'let-go' || entry.type === 'stopped-chasing';
        if (isDecision && entry.who !== 0) expect(entry.reasons.length, `${seed}: ${entry.type}`).toBeGreaterThan(0);
        if (entry.type !== 'gave-chase') return;
        const [runner] = entry.with as [number];
        const isAboutThem = (one: HistoryEntry) => [runner, entry.who].every((id) => one.who === id || one.with.includes(id));
        const over = state.history.slice(i + 1).find((one) => ENDINGS.has(one.type) && isAboutThem(one));
        const isStillOn = flightOf(state, runner)?.pursuer === entry.who;
        const isDead = [runner, entry.who].some((id) => state.contestants[id]?.death);
        expect(over !== undefined || isStillOn || isDead || state.outcome !== null, `${seed}: ${JSON.stringify(entry)}`).toBe(true);
        // Each room takes a minute, or two for the slowest. Only the player can dawdle.
        if (over && runner !== 0) expect(over.time - entry.time).toBeLessThanOrEqual((MOST + 1) * 120);
      });
      for (const { rooms, pursuer } of state.flights ?? []) if (pursuer !== null) expect(rooms).toBeLessThan(MOST);
      if (seed >= 10) continue;
      let again = roundTrip(start);
      for (const action of actions) again = roundTrip(take(again, action).state);
      expect(again).toStrictEqual(roundTrip(state));
    }
    for (const type of ['gave-chase', 'let-go', 'caught-up', 'lost-them', 'got-out', 'stopped-chasing']) {
      expect(count.get(type) ?? 0, type).toBeGreaterThan(0);
    }
  });
});

it('plays back from a replay, chased all the way out', { timeout: 60_000 }, () => {
  const options = { contestants: 12, scenario: 'hospital-chased' } as const;
  for (const seed of range(4)) {
    let state = createGame(seed, options);
    let replay = startReplay({ commit: 'a', isDirty: false }, seed, options, state);
    for (let turn = 0; turn < 80 && state.outcome === null; turn++) {
      const choices = encounterChoices(state);
      const door = playerOf(state).location && !state.encounter ? wayOut(state, playerOf(state), null) : null;
      const [onward] = door === null ? [{ type: 'rest' } as const] : walkFor(state, door === 'outside' ? LEAVE : { type: 'go', room: door });
      const action = choices.find(({ type }) => type === 'flee') ?? choices[0] ?? (onward as Action);
      ({ state } = take(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    const playback = playReplay(parsed.replay);
    expect(playback.divergence).toBeNull();
    expect(playback.state).toStrictEqual(state);
  }
});
