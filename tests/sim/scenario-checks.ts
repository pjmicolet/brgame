import { qualityOf, refusesToKill } from '../../src/sim/qualities.ts';
import { expect, it } from 'vitest';
import {
  ammunitionView,
  boatView,
  checkScenario,
  clockAt,
  collarView,
  companionsView,
  CONFIG,
  conversationView,
  createGame,
  encounterChoices,
  encounterView,
  goalsView,
  gravesInSight,
  harbourView,
  isInAnnouncedZone,
  isWalkable,
  lockedDoorView,
  nextActor,
  parseReplay,
  playReplay,
  quadrantAt,
  recordAction,
  SCENARIOS,
  siteAt,
  startReplay,
  step,
  terrainAt,
  trailView,
  visibleScene,
  visibleSites,
  walkView,
  warningsView,
  type Action,
  type Contestant,
  type GameState,
  type LargeKind,
  type Mind,
  type ScenarioId,
} from '../../src/sim/index.ts';
import { required } from '../../src/sim/assert.ts';
import type { Manner } from '../../src/sim/dialogue/types.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { insistenceWith, mannerOf } from '../../src/sim/facts.ts';
import { weighTalking } from '../../src/sim/encounters.ts';
import { ROOMS } from '../../src/sim/furniture.ts';
import { HOSPITAL_ROOMS } from '../../src/sim/hospital.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { distance } from '../../src/sim/map.ts';
import { describePlace, hoardsIn } from '../../src/sim/places.ts';
import { weighJoining } from '../../src/sim/social/joining.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { accept, deepFreeze, perform, playerOf, roundTrip } from './helpers.ts';

type Npc = Contestant & { mind: Mind };

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
/** With everyone there, and with so few that someone usually has to be made to fit. */
const RUNS: { seed: number; options: { contestants?: number } }[] = [
  ...range(2).map((seed) => ({ seed, options: {} })),
  ...range(6).map((i) => ({ seed: 1000 + i, options: { contestants: 2 + (i % 3) } })),
];

const otherIn = (state: GameState): Npc => state.contestants[state.encounter?.other ?? -1] as Npc;
const attacks = (state: GameState, player: Contestant) => weighAttacking(state, otherIn(state), player).isYes;
const isKeenToTalk = (state: GameState) => weighTalking(otherIn(state), playerOf(state), state.time).isYes;

function expectFaceOff(state: GameState): void {
  expect(encounterView(state)?.stage).toBe('face-off');
  expect(state.encounter?.cameToTalk).toBe(false);
}

function expectThreat(state: GameState, weapon: string): void {
  expect(encounterView(state)).toMatchObject({ stage: 'threatened', weapon, threat: { demand: 'food', reading: null } });
  expect(encounterChoices(state)).toContainEqual({ type: 'hand-over' });
}

/** They hurt the player even if they get what they demand. */
const expectPartingBlow = (weapon: string) => (state: GameState) => {
  expectThreat(state, weapon);
  const after = accept(step(state, { type: 'hand-over' }));
  expect(playerOf(after).health).toBeLessThan(playerOf(state).health);
  expect(playerOf(after).health).toBeGreaterThan(0);
};

const expectFight = (condition: string) => (state: GameState) => {
  expect(encounterView(state)).toMatchObject({ stage: 'fight', condition, fight: { round: 1 } });
  // They started it, and nobody has struck yet.
  expect(state.encounter?.fight).toMatchObject({ between: [otherIn(state).id, 0], turns: 0, isSurprise: false });
  expect(playerOf(state).health).toBe(playerOf(state).maxHealth);
  expect(state.history.findLast(({ type }) => type !== 'gained-modifier')).toMatchObject({ who: otherIn(state).id, type: 'attacked', with: [0] });
};

/** So many people with the player and with the stranger, who has attacked. */
const expectGroups = (mates: number, foes: number) => (state: GameState) => {
  const view = encounterView(state);
  expect(state.encounter?.fight).toMatchObject({ between: [otherIn(state).id, 0], turns: 0, isSurprise: false });
  const people = view?.fight?.people ?? [];
  expect(people.filter(({ side, isYou }) => side === 'yours' && !isYou)).toHaveLength(mates);
  expect(people.filter(({ side }) => side === 'theirs')).toHaveLength(foes);
  expect(people.every(({ isYou, side, condition }) => isYou || (side === 'theirs' && condition !== null) || condition === 'unhurt')).toBe(true);
  expect(companionsView(state)).toHaveLength(mates);
};

const expectOutdoorsAlone = (state: GameState) => {
  expect(state.encounter).toBeNull();
  expect(playerOf(state).location).toBeNull();
};

const expectTalk = (manner: Manner) => (state: GameState) => {
  expect(state.encounter).toMatchObject({ stage: 'talk', talk: { node: 'opening', said: [] } });
  expect(mannerOf(otherIn(state), state.time)).toBe(manner);
  expect(attacks(state, playerOf(state))).toBe(false);
  expect(conversationView(state)?.lines.length).toBeGreaterThanOrEqual(2);
};

/** They talked before, and want an answer now. */
function expectSecondTalk(state: GameState): void {
  const { id } = expectHunter(state);
  expect(state.talks).toMatchObject([{ with: id, outcome: 'leaves' }]);
  expect(state.encounter).toMatchObject({ other: id, stage: 'talk', talk: { tree: 'hunter-again' } });
  expect(conversationView(state)?.lines.length).toBeGreaterThanOrEqual(3);
}

/** Someone whom the player attacked before is after them, by a way that ordinary play could have gone. */
function expectHunter(state: GameState): Npc {
  const [hunter, ...others] = state.contestants.filter(({ mind }) => mind?.revenge && mind.goal.target === 0) as Npc[];
  expect(others).toEqual([]);
  const { id, mind } = hunter as Npc;
  expect(mind.revenge).toMatchObject({ stage: 'hunting', wrong: { kind: 'hurt', wasAttacked: true } });
  const steps = state.history.filter((entry) => entry.who === id || entry.with.includes(id)).map(({ type }) => type);
  for (const type of ['attacked', 'fled', 'took-up-revenge', 'set-out']) expect(steps).toContain(type);
  expect(state.fights.some(({ between, time }) => between.includes(0) && between.includes(id) && time < state.time)).toBe(true);
  expect(state.acquaintances.some((one) => one.id === id)).toBe(true);
  return hunter as Npc;
}
const quadrantsBetween = (a: Contestant, b: Contestant): number => {
  const [one, other] = [quadrantAt(a.position), quadrantAt(b.position)];
  return Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));
};

const people: Partial<Record<ScenarioId, (state: GameState) => void>> = {
  'meet-friendly': (state) => {
    expectFaceOff(state);
    expect(attacks(state, playerOf(state))).toBe(false);
    expect(weighJoining(otherIn(state), [playerOf(state)], state.time).isYes).toBe(true);
    const { events } = perform(state, { type: 'talk' });
    // They may be within sight of a large place.
    expect(events.filter(({ type }) => type !== 'learned-of-place')).toMatchObject([{ type: 'agreed-to-talk' }]);
  },
  'meet-wary': (state) => {
    expectFaceOff(state);
    expect(attacks(state, { ...playerOf(state), items: [] })).toBe(false);
    expect(isKeenToTalk(state)).toBe(false);
  },
  'talk-frightened': expectTalk('frightened'),
  'talk-friendly': expectTalk('friendly'),
  'talk-hard': expectTalk('hard'),
  'talk-grieving': (state) => {
    expectTalk('grieving')(state);
    const lost = memoriesOf(otherIn(state).mind).find(({ kind }) => kind === 'death')?.who;
    expect(state.contestants[lost as number]?.health).toBe(0);
  },
  'with-companion': (state) => {
    expect(state.encounter).toBeNull();
    expect(state.groups.find(({ members }) => members.includes(0))).toMatchObject({ leader: 0 });
    expect(companionsView(state)[0]).toMatchObject({ canTalk: true });
  },
  'meet-seeker': (state) => {
    expectFaceOff(state);
    const { goal } = otherIn(state).mind;
    const sought = state.contestants[goal.target as number] as Npc;
    expect(goal.kind).toBe('protect');
    expect(isKeenToTalk(state)).toBe(true);
    expect(sought.health).toBeGreaterThan(0);
    expect(distance(sought.position, playerOf(state).position)).toBeLessThanOrEqual(CONFIG.scenarios.soughtFar.max);
    expect(goalsView(state)).toEqual([]);
  },
  'with-seeker': (state) => {
    expect(state.encounter).toBeNull();
    const [goal] = goalsView(state);
    expect(goal).toMatchObject({ status: 'open', asker: { isWithYou: true }, sought: { id: null } });
    const sought = state.contestants[state.goals[0]?.target as number] as Npc;
    expect(sought.health).toBeGreaterThan(0);
    expect(distance(sought.position, playerOf(state).position)).toBeLessThanOrEqual(CONFIG.scenarios.soughtNear.max);
  },
  'meet-refused': (state) => {
    expectFaceOff(state);
    const { id } = otherIn(state);
    expect(encounterView(state)).toMatchObject({ hasMet: true });
    expect(state.talks).toMatchObject([{ with: id, said: ['ask-now'], time: state.time - CONFIG.scenarios.refusedHoursAgo * 3600 }]);
    expect(isKeenToTalk(state)).toBe(true);
    expect(insistenceWith(state, id)).toEqual({ isInsisting: true, isWarned: false });
  },
  'meet-with-news': (state) => {
    expectFaceOff(state);
    expect(encounterView(state)).toMatchObject({ hasMet: true });
    expect(goalsView(state)).toMatchObject([{ status: 'open', asker: { id: otherIn(state).id }, sought: { id: expect.any(Number) } }]);
    expect(state.contestants[state.goals[0]?.target as number]?.health).toBe(0);
    // They have not heard.
    expect(memoriesOf(otherIn(state).mind).some(({ kind, who }) => kind === 'death' && who === state.goals[0]?.target)).toBe(false);
    const talking = accept(step(state, { type: 'talk' }));
    const report = accept(step(talking, { type: 'say', line: 'raise-goal' }));
    expect(conversationView(report)?.lines.map(({ id }) => id)).toContain('tell-dead');
  },
  'meet-hostile': (state) => {
    expectFaceOff(state);
    expect(encounterView(state)?.weapon).not.toBe('none');
    expect(playerOf(state).items.some(({ type }) => type === 'pistol')).toBe(true);
    // Only the pistol holds them back.
    expect(attacks(state, playerOf(state))).toBe(false);
    expect(attacks(state, { ...playerOf(state), items: [] })).toBe(true);
  },
  'meet-unaware': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', doing: 'resting' });
    const meeting = state.meetings.find(({ between }) => between.includes(0) && between.includes(otherIn(state).id));
    expect(meeting?.aware).toEqual([0]);
    expect(encounterChoices(state)).toContainEqual({ type: 'watch' });
  },
  'seen-first-outdoors': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', attention: 'turned-away' });
    expect(encounterChoices(state)).toContainEqual({ type: 'sneak-past' });
  },
  'seen-first-busy': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', doing: 'eating', attention: 'busy' });
    expect(otherIn(state).activity?.endsAt).toBeGreaterThan(state.time);
    expect(encounterChoices(state)).toContainEqual({ type: 'attack' });
  },
  'seen-first-hospital': (state) => {
    expect(playerOf(state).location?.stance).toBeDefined();
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', attention: 'turned-away' });
    expect(encounterChoices(state)).toContainEqual({ type: 'sneak-past' });
  },
  'killer-met': (state) => {
    expect(encounterView(state)).toMatchObject({ isKiller: true, name: otherIn(state).name });
    expect(playerOf(state).items).toContainEqual(expect.objectContaining({ type: 'pistol' }));
    expect(state.encounter?.stage).toBe('fight');
  },
  'killer-seen-first': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', isKiller: true, name: otherIn(state).name });
  },
  'seen-first-asleep': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'spotted', attention: 'asleep' });
  },
  ambushed: (state) => {
    const { health, maxHealth } = playerOf(state);
    expect(state.encounter?.fight).toMatchObject({ between: [otherIn(state).id, 0], turns: 1, isSurprise: true });
    expect(health).toBeLessThan(maxHealth);
    expect(health).toBeGreaterThan(0);
  },
  'fight-unhurt': expectFight('unhurt'),
  'fight-hurt': expectFight('hurt'),
  'fight-badly-hurt': expectFight('badly-hurt'),
  'fight-barely-standing': expectFight('barely-standing'),
  'fight-with-companion': expectGroups(1, 1),
  'fight-two-each': expectGroups(1, 2),
  'fight-three-each': expectGroups(2, 3),
  'fight-timid-companion': (state) => {
    expectGroups(1, 1)(state);
    const mate = state.contestants[companionsView(state)[0]?.id as number] as Npc;
    expect(qualityOf(mate.mind, 'aggression')).toBeLessThan(CONFIG.encounters.conversation.manners.frightened.belowAggression);
  },
  'attacked-guarded': (state) => {
    expectGroups(1, 1)(state);
    expect(clockAt(state.time).isNight).toBe(true);
    // They have slept for some of the night, and not a blow has been struck.
    expect(playerOf(state)).toMatchObject({ activity: null, health: playerOf(state).maxHealth });
    const mate = companionsView(state)[0]?.id as number;
    expect(state.meetings.find(({ between }) => between.includes(mate) && between.includes(otherIn(state).id))?.aware).toContain(mate);
  },
  'attacked-asleep': (state) => {
    expect(clockAt(state.time).isNight).toBe(true);
    expect(state.encounter?.fight).toMatchObject({ between: [otherIn(state).id, 0], turns: 1, isSurprise: true });
    expect(playerOf(state).activity).toBeNull();
  },
  'hunter-talks': (state) => {
    const hunter = expectHunter(state);
    expect(state.encounter).toMatchObject({ other: hunter.id, stage: 'face-off', cameToTalk: true });
    expect(encounterView(state)).toMatchObject({ hasAccused: true, accusation: expect.stringMatching(/you/i) });
    const talk = accept(step(state, { type: 'talk' }));
    expect(talk.encounter?.talk?.tree).toBe('hunter');
    expect(conversationView(talk)?.lines.length).toBeGreaterThanOrEqual(3);
  },
  'hunter-returns': (state) => expectSecondTalk(state),
  'hunter-returns-harmless': (state) => {
    expectSecondTalk(state);
    expect(refusesToKill(otherIn(state).mind)).toBe(true);
  },
  'hunter-asks': (state) => {
    const { mind, id } = otherIn(state);
    expect(state.encounter).toMatchObject({ stage: 'face-off', cameToTalk: true });
    expect(mind.revenge?.stage).toBe('hunting');
    expect(mind.goal.target).not.toBe(0);
    const talk = accept(step(state, { type: 'talk' }));
    expect(conversationView(talk)?.says).toMatch(/ask you something/);
    const asked = accept(step(talk, { type: 'say', line: 'just-talk' }));
    expect(asked.encounter?.talk?.node).toBe('asks');
    expect(asked.inquiries.at(-1)).toMatchObject({ by: id, asked: 0, about: mind.goal.target });
    expect(conversationView(asked)?.lines[0]?.id).toBe('prey-seen');
  },
  'warned-stranger': (state) => {
    expectTalk('friendly')(state);
    expect(state.warnings).toEqual([]);
    expect(warningsView(accept(step(state, { type: 'say', line: 'just-talk' })))).toMatchObject([{ from: { id: otherIn(state).id }, person: null, isOver: false }]);
  },
  'meet-warner': (state) => {
    const { id } = otherIn(state);
    expect(state.encounter).toMatchObject({ stage: 'face-off', cameToTalk: true, called: 0 });
    expect(encounterView(state)?.calledOut).toMatchObject({ id: 0, text: expect.stringMatching(/asking about you/) });
    expect(warningsView(state)).toMatchObject([{ from: { id }, admitted: null }]);
    const talk = accept(step(state, { type: 'talk' }));
    expect(conversationView(talk)?.lines.map((line) => line.id)).toContain('what-did-you-tell');
    expect(warningsView(accept(step(talk, { type: 'say', line: 'what-did-you-tell' })))).toHaveLength(1);
  },
  'warned-companion': (state) => {
    expect(state.encounter).toBeNull();
    expect(state.warnings).toEqual([]);
    const [companion] = companionsView(state);
    const result = step(state, { type: 'rest' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.events).toContainEqual(expect.objectContaining({ type: 'companion', what: 'warned', otherId: companion?.id, text: expect.stringContaining('asking about you') }));
  },
  'hunted-far': (state) => {
    expectOutdoorsAlone(state);
    const hunter = expectHunter(state);
    expect(quadrantsBetween(hunter, playerOf(state))).toBeGreaterThan(CONFIG.revenge.nearQuadrants);
    expect(hunter.mind.revenge?.heading).not.toBeNull();
  },
  'hunted-near': (state) => {
    expectOutdoorsAlone(state);
    const hunter = expectHunter(state);
    expect(quadrantsBetween(hunter, playerOf(state))).toBeLessThanOrEqual(CONFIG.revenge.nearQuadrants);
    expect(hunter.mind.revenge?.heading).toBeNull();
  },
  'hunted-met': (state) => {
    expect(expectHunter(state).id).toBe(otherIn(state).id);
    expect(encounterView(state)).toMatchObject({ stage: 'fight', hasMet: true });
    expect(state.encounter?.fight).toMatchObject({ between: [otherIn(state).id, 0], turns: 0, isSurprise: false });
    expect(state.history.findLast(({ type }) => type !== 'gained-modifier')).toMatchObject({ who: otherIn(state).id, type: 'attacked', with: [0] });
  },
  'threat-gun': (state) => {
    expectFaceOff(state);
    expect(playerOf(state).items).toContainEqual(expect.objectContaining({ type: 'pistol', shots: 6 }));
    expect(encounterChoices(state)).toEqual(expect.arrayContaining([{ type: 'demand-food' }, { type: 'demand-weapon' }]));
    expect(otherIn(state).items.some(({ kind }) => kind === 'food')).toBe(true);
  },
  'threat-empty-gun': (state) => {
    expectFaceOff(state);
    expect(playerOf(state).items).toContainEqual(expect.objectContaining({ type: 'pistol', shots: 0 }));
    for (const type of ['demand-food', 'demand-weapon'] as const) {
      expect(encounterView(accept(step(state, { type })))?.stage).toBe('bluff');
    }
  },
  'threat-group': (state) => {
    expectFaceOff(state);
    expect(companionsView(state)).toHaveLength(2);
    expect(playerOf(state).items.some(({ type }) => type === 'pistol' || type === 'automatic')).toBe(false);
    expect(encounterView(state)?.impression).not.toBe('unimpressed');
  },
  'threat-from-loaded-gun': (state) => {
    expectThreat(state, 'pistol');
    expect(otherIn(state).items[0]?.shots).toBeGreaterThan(0);
    expect(encounterView(state)?.threat?.text).not.toContain('...');
  },
  'threat-from-empty-gun': (state) => {
    expectThreat(state, 'pistol');
    expect(otherIn(state).items[0]?.shots).toBe(0);
    expect(encounterView(state)?.threat?.text).toContain('...');
  },
  'threat-from-frightened': (state) => {
    expectThreat(state, 'pistol');
    expect(otherIn(state).items[0]?.shots).toBeGreaterThan(0);
    expect(encounterView(state)?.threat?.text).toContain('...');
  },
  'threat-from-blade': (state) => {
    expectThreat(state, 'knife');
    expect(encounterChoices(state)).not.toContainEqual({ type: 'call-bluff' });
  },
  'threat-from-ruthless': expectPartingBlow('knife'),
  'threat-from-ruthless-gun': (state) => {
    expect(otherIn(state).items).toMatchObject([{ type: 'pistol', shots: CONFIG.fighting.shots.pistol }]);
    expectPartingBlow('pistol')(state);
  },
  'companions-asleep': (state) => {
    expect(companionsView(state)).toMatchObject([{ canAttack: true, canTalk: false }, { canAttack: true, canTalk: false }]);
    expect(playerOf(state).items.map(({ type }) => type)).toContain('knife');
  },
  'companion-plans-it': (state) => {
    expect(clockAt(state.time).isNight).toBe(false);
    expect(companionsView(state)).toMatchObject([{ canTalk: true }]);
    const result = step(state, { type: 'rest' });
    expect(result.ok && result.events).toContainEqual(expect.objectContaining({ type: 'companion', what: 'spoke-darkly' }));
  },
  'companion-strikes': (state) => {
    const { encounter, contestants } = accept(step(state, { type: 'sleep', hours: 3 }));
    const { death } = contestants[state.playerId] as Contestant;
    if (death) expect(death).toMatchObject({ cause: 'killed', weapon: 'bat', inSleep: true });
    else expect(encounter).toMatchObject({ stage: 'fight', fight: { isSurprise: false } });
  },
  'companion-last': (state) => {
    expect(companionsView(state)).toMatchObject([{ canAttack: true, canTalk: false }]);
    expect(state.contestants.filter(({ health }) => health > 0)).toHaveLength(2);
  },
  night: (state) => {
    expectOutdoorsAlone(state);
    expect(clockAt(state.time)).toMatchObject({ day: 1, isNight: true });
  },
  'before-dawn': (state) => {
    expectOutdoorsAlone(state);
    expect(clockAt(state.time)).toMatchObject({ day: 1, hour: 5 });
    const result = step(state, { type: 'rest' });
    expect(result.ok && result.events).toContainEqual(expect.objectContaining({ type: 'dawn', day: 2 }));
  },
};

/** In a room of a large place, or outside it for null, with nobody around. */
/** At night, with all it takes to leave, and no soldier who gets in the way. */
const expectAtBoat = (view: { isFatal: boolean; companions: object[] }) => (state: GameState) => {
  expect(visibleScene(state, 0)).toMatchObject({ placeKind: 'harbour', roomKind: 'quay' });
  expect(clockAt(state.time).isNight).toBe(true);
  expect(boatView(state)).toMatchObject({ hasFuel: true, hasBattery: true, ...view });
  const { events } = perform(state, { type: 'leave-by-boat', with: [] });
  expect(events.map(({ type }) => type)).toEqual(['left-by-boat', ...(view.isFatal ? ['died'] : []), 'ended']);
};

/** Close enough to see who holds it, which they are told on their first action. */
const expectNearHarbour = ({ isKnown }: { isKnown: boolean }) => (state: GameState) => {
  expectOutdoorsAlone(state);
  const harbour = required(state.sites.find(({ kind }) => kind === 'harbour'), 'There is no harbour');
  expect(distance(harbour.position, playerOf(state).position)).toBeLessThanOrEqual(CONFIG.sites.largeSeenFrom);
  expect(clockAt(state.time).isNight).toBe(false);
  expect(visibleSites(state, 0).some(({ id }) => id === harbour.id)).toBe(isKnown);
  const news = isKnown ? { type: 'saw-soldiers-hold' } : { type: 'learned-of-place', how: 'saw', heldBySoldiers: true };
  expect(perform(state, { type: 'scan' }).events).toContainEqual(expect.objectContaining({ ...news, contestantId: 0, site: harbour.id }));
};

const expectIn = (large: LargeKind, kind: string | null) => (state: GameState) => {
  expect(state.encounter).toBeNull();
  const { position, location } = playerOf(state);
  expect(siteAt(state.sites, position)?.kind).toBe(large);
  expect(visibleSites(state, 0)).toContainEqual(expect.objectContaining({ kind: large }));
  if (kind === null) expect(location).toBeNull();
  else expect(visibleScene(state, 0)).toMatchObject({ placeKind: large, roomKind: kind });
  const near = state.contestants.filter((one) => one.id !== 0 && one.health > 0 && distance(one.position, position) <= 1);
  expect(near).toEqual([]);
};

/** In front of the part of the code in a large place, having read those of others. */
function expectCodePart(state: GameState, large: LargeKind, read: readonly LargeKind[]): void {
  expectIn(large, visibleScene(state, 0)?.roomKind ?? null)(state);
  expect(trailView(state).parts.map(({ place }) => place)).toEqual(read);
  const after = accept(step(state, { type: 'inspect', thing: walkView(state)?.facedThing as number }));
  expect(trailView(after).parts.map(({ place }) => place)).toEqual([...read, large]);
}

function expectHurtWithMedicine(state: GameState): void {
  const { items, health, maxHealth } = playerOf(state);
  expect(items.map(({ type }) => type)).toEqual(expect.arrayContaining(['bandages', 'medicine-kit']));
  expect(maxHealth - health).toBeGreaterThan(CONFIG.medicine['medicine-kit'].healing);
}

/** What to check at the start of each scenario. */
function expectCollars(state: GameState, missing: readonly LargeKind[], triesLeft: number): void {
  const [companion] = companionsView(state);
  expect(state.encounter).toBeNull();
  expect(playerOf(state).location).toBeNull();
  expect(trailView(state).missing).toEqual(missing);
  expect(collarView(state)).toMatchObject({
    hasTool: true,
    collars: [{ wearer: 0, canTry: true, triesLeft }, { wearer: companion?.id, canTry: true, triesLeft: CONFIG.collar.tries }],
  });
}

export const checks: Partial<Record<ScenarioId, (state: GameState) => void>> = {
  ...people,
  ...Object.fromEntries(
    Object.keys(ROOMS).map((kind) => [
      `room-${kind}`,
      (state: GameState) => {
        expect(state.encounter).toBeNull();
        expect(visibleScene(state, 0)?.roomKind).toBe(kind);
        expect(visibleScene(state, 0)?.placeKind).not.toBe('hospital');
        const { position } = playerOf(state);
        const near = state.contestants.filter((one) => one.id !== 0 && one.health > 0 && distance(one.position, position) <= 1);
        expect(near).toEqual([]);
      },
    ]),
  ),
  'hospital-outside': expectIn('hospital', null),
  ...Object.fromEntries(HOSPITAL_ROOMS.map((kind) => [`hospital-${kind}`, expectIn('hospital', kind)])),
  mine: expectIn('mine', 'mine-entrance'),
  'power-station': expectIn('power-station', 'gatehouse'),
  lighthouse: expectIn('lighthouse', 'porch'),
  'boat-ready': expectAtBoat({ isFatal: false, companions: [] }),
  'boat-live-collar': expectAtBoat({ isFatal: true, companions: [] }),
  'boat-group': expectAtBoat({ isFatal: false, companions: [{ canCome: true }, { canCome: true }] }),
  'boat-group-live-collar': expectAtBoat({ isFatal: false, companions: [{ canCome: true }, { canCome: false, whyNot: 'live-collar' }] }),
  'harbour-outside': expectNearHarbour({ isKnown: false }),
  'harbour-known': expectNearHarbour({ isKnown: true }),
  'harbour-watch': (state) => {
    expectIn('harbour', 'dunes')(state);
    expect(harbourView(state)).toMatchObject({ isAlarm: false, canWatch: true });
    expect(clockAt(state.time).isNight).toBe(true);
  },
  'harbour-spotted': (state) => {
    expectIn('harbour', 'harbour-yard')(state);
    const view = harbourView(state);
    expect(view?.isAlarm).toBe(true);
    expect(view?.soldiers.map(({ id }) => id)).toContain(0);
    expect(clockAt(state.time).isNight).toBe(true);
  },
  'harbour-group': (state) => {
    expect(visibleScene(state, 0)).toMatchObject({ placeKind: 'harbour', roomKind: 'dunes' });
    expect(companionsView(state)).toHaveLength(2);
    for (const { id } of [playerOf(state), ...companionsView(state)]) {
      const one = state.contestants[id];
      expect(one?.location?.room).toBe(0);
      expect(one?.items.some(({ kind }) => kind === 'weapon')).toBe(true);
    }
    expect(clockAt(state.time).isNight).toBe(true);
  },
  ...Object.fromEntries(
    (['hospital', 'mine', 'power-station', 'lighthouse'] as const).map((large) => [`code-${large}`, (state: GameState) => expectCodePart(state, large, [])]),
  ),
  'code-all-but-one': (state) => expectCodePart(state, 'lighthouse', ['hospital', 'mine', 'power-station']),
  'collar-whole-code': (state) => expectCollars(state, [], CONFIG.collar.tries),
  'collar-last-minutes': (state) => {
    expectOutdoorsAlone(state);
    expect(clockAt(state.time)).toMatchObject({ day: CONFIG.run.days, hour: 5 });
    expect(playerOf(state).collar).toBe('disarmed');
    const result = step(state, { type: 'rest' });
    expect(result.ok && result.state.outcome).toBe('sole-survivor');
    const wearers = state.contestants.filter(({ health, collar }) => health > 0 && collar === 'live');
    expect(wearers.length).toBeGreaterThan(1);
    const died = accept(step(state, { type: 'rest' })).contestants.filter(({ death }) => death?.cause === 'detonation');
    expect(died.map(({ id }) => id)).toEqual(wearers.map(({ id }) => id));
  },
  'collar-one-missing': (state) => expectCollars(state, ['lighthouse'], CONFIG.collar.tries),
  'collar-last-try': (state) => expectCollars(state, ['lighthouse'], 1),
  medicine: (state) => {
    expectOutdoorsAlone(state);
    expectHurtWithMedicine(state);
  },
  'hospital-hurt': (state) => {
    expectIn('hospital', 'ward')(state);
    expectHurtWithMedicine(state);
  },
  ...Object.fromEntries(
    ([['full', 'full'], ['partly', 'partly-emptied'], ['stripped', 'stripped']] as const).map(([name, signs]) => [
      `hospital-${name}`,
      (state: GameState) => {
        expectIn('hospital', 'entrance-hall')(state);
        expect(walkView(state)?.signs).toBe(signs);
      },
    ]),
  ),
  ...Object.fromEntries(
    ([['axe', 'axe'], ['knife', 'knife'], ['hands', null], ['keys', 'keys']] as const).map(([name, tool]) => [
      `pharmacy-${name}`,
      (state: GameState) => {
        expectIn('hospital', 'front-corridor')(state);
        const door = lockedDoorView(state);
        expect(door?.roomKind).toBe('pharmacy');
        expect(new Set(door?.ways.map(({ action }) => action.tool))).toEqual(new Set(tool ? [tool, null] : [null]));
      },
    ]),
  ),
  'pharmacy-break-in': (state) => {
    expect(state.encounter).toBeNull();
    expect(visibleScene(state, 0)?.roomKind).toBe('entrance-hall');
    const visitor = state.contestants.find(({ mind }) => mind?.visit?.stage === 'inside') as Contestant;
    expect(visitor.items.filter(({ kind }) => kind === 'weapon').map(({ type }) => type)).toEqual(['axe']);
    expect(visibleScene(state, visitor.id)?.lockedDoors).toEqual([HOSPITAL_ROOMS.indexOf('pharmacy')]);
  },
  radar: (state) => {
    const { discovered, location } = playerOf(state);
    expect(discovered).toEqual([]);
    const place = describePlace(state, location?.place as string);
    const thing = hoardsIn(state, place).findLast(({ item }) => item.type === 'radar')?.thing as number;
    expect(place.things[thing]?.room).toBe(location?.room);
    const result = step(state, { type: 'inspect', thing });
    expect(result.ok && result.events).toContainEqual(expect.objectContaining({ type: 'learned-of-place', how: 'radar' }));
  },
  'ammunition-found': (state) => {
    const { items, location } = playerOf(state);
    expect(items).toContainEqual(expect.objectContaining({ type: 'pistol', shots: 0 }));
    const place = describePlace(state, location?.place as string);
    const thing = hoardsIn(state, place).findLast(({ item }) => item.type === 'ammunition')?.thing as number;
    expect(place.things[thing]?.room).toBe(location?.room);
    const found = accept(step(state, { type: 'inspect', thing }));
    expect(ammunitionView(found).loadable).toMatchObject([{ gun: 'pistol', shots: 0 }]);
  },
  graves: (state) => {
    expectOutdoorsAlone(state);
    expect(clockAt(state.time).isNight).toBe(false);
    const { position } = playerOf(state);
    const seen = gravesInSight(state).map((grave) => ({ steps: distance(grave.position, position), causes: grave.dead.map(({ cause }) => cause) }));
    expect(seen).toEqual([
      { steps: 5, causes: ['hunger', 'kill-zone'] },
      { steps: 3, causes: ['killed'] },
    ]);
    const isJustOutOfSight = (one: Contestant) => one.death !== null && distance(one.position, position) === 10;
    expect(state.contestants.filter(isJustOutOfSight)).toHaveLength(1);
  },
  'hospital-companion': (state) => {
    expect(state.encounter).toBeNull();
    const [mate] = companionsView(state);
    expect(mate).toMatchObject({ canTalk: true });
    expect(visibleScene(state, 0)?.roomKind).toBe('entrance-hall');
    expect(visibleScene(state, mate?.id as number)?.roomKind).toBe('entrance-hall');
  },
  'hospital-attacked': (state) => {
    expectFight('unhurt')(state);
    expect(visibleScene(state, 0)?.roomKind).toBe('basement-corridor');
    expect(otherIn(state).location?.room).toBe(playerOf(state).location?.room);
    expect(encounterChoices(state).filter(({ type }) => type === 'flee')).toHaveLength(1);
  },
  'hospital-chased': (state) => {
    expect(state.encounter).toBeNull();
    expect(visibleScene(state, 0)?.roomKind).toBe('stairs');
    const flight = state.flights?.find(({ runner }) => runner === 0);
    expect(flight).toMatchObject({ pursuer: expect.any(Number), rooms: 1 });
    expect(state.contestants[flight?.pursuer as number]?.location?.room).toBe(HOSPITAL_ROOMS.indexOf('basement-corridor'));
  },
  'hospital-visitors': (state) => {
    expect(state.encounter).toBeNull();
    expect(visibleScene(state, 0)?.roomKind).toBe('entrance-hall');
    const visitors = state.contestants.flatMap(({ mind, location, health, maxHealth }) =>
      mind?.visit?.stage === 'inside' ? [{ kind: mind.visit.kind, room: HOSPITAL_ROOMS[location?.room ?? -1], isHurt: health * 2 < maxHealth }] : [],
    );
    expect(visitors).toHaveLength(2);
    expect(visitors).toContainEqual({ kind: 'medicine', room: 'ward', isHurt: true });
    expect(visitors).toContainEqual({ kind: 'ambush', room: 'pharmacy', isHurt: false });
  },
  'hospital-pursuit': (state) => {
    expect(encounterView(state)).toMatchObject({ stage: 'chase', doing: 'running-away' });
    expect(visibleScene(state, 0)?.roomKind).toBe('stairs');
    expect(encounterChoices(state)).toEqual([{ type: 'chase' }, { type: 'let-go' }]);
  },
};

/** Do something, whatever is going on. */
function anyAction(state: GameState, turn: number): Action {
  const choices = encounterChoices(state);
  const scene = visibleScene(state, 0);
  const walk = walkView(state);
  const onward: Action = scene?.canLeave === false ? { type: 'go', room: scene.doors[0] as number } : { type: 'leave' };
  const wayOut = walk ? (walkFor(state, onward)[0] as Action) : onward;
  const others: Action[] = scene ? [wayOut] : [{ type: 'rest' }, { type: 'enter' }];
  const actions = choices.length > 0 ? choices : others;
  return actions[turn % actions.length] as Action;
}

/** Each part of the scenarios has its own test file, so that they run at the same time. */
const PARTS = 3;

/** The tests that every scenario has to pass, for one part of them. */
export function testScenarios(part: 0 | 1 | 2): void {
  const scenarios = SCENARIOS.filter((_, i) => i % PARTS === part);

  it.each(scenarios)('$id starts as it says, on any island', { timeout: 60_000 }, ({ id }) => {
    for (const { seed, options } of RUNS) {
      if (checkScenario(id, options.contestants) !== null) continue;
      const state = deepFreeze(createGame(seed, { ...options, scenario: id }));
      const player = playerOf(state);
      expect(state).toMatchObject({ seed, playerId: 0, outcome: null, sightings: [] });
      expect(state).toStrictEqual(roundTrip(state));
      expect(nextActor(state)).toBe(0);
      expect(player.departsAt).toBeLessThanOrEqual(state.time);
      expect(isInAnnouncedZone(state, player.position)).toBe(false);
      for (const one of state.contestants) expect(isWalkable(terrainAt(state.map, one.position))).toBe(true);
      expect(state.sites.map((site) => site.id)).toEqual(range(state.sites.length));
      for (const { name } of companionsView(state)) expect(name).not.toBeNull();
      checks[id]?.(state);
    }
  });

  it.each(scenarios)('$id plays back exactly from a replay', { timeout: 60_000 }, ({ id }) => {
    const options = { contestants: 12, scenario: id };
    let state = createGame(5, options);
    let replay = startReplay({ commit: 'a', isDirty: false }, 5, options, state);
    for (let turn = 0; turn < 12 && state.outcome === null; turn++) {
      const action = anyAction(state, turn);
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.replay.options).toEqual(options);
    const playback = playReplay(parsed.replay);
    expect(playback.divergence).toBeNull();
    expect(playback.state).toStrictEqual(state);
  });
}
