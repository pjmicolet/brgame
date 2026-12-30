import { describe, expect, it } from 'vitest';
import { carefulPolicy, playRun, talkingPolicy, type Policy } from '../../scripts/player.ts';
import {
  accusersView,
  CONFIG,
  conversationView,
  createGame,
  encounterView,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  warningsView,
  type Action,
  type ContestantId,
  type DraftState,
  type GameEvent,
  type GameState,
  type Inquiry,
  type Mind,
  type Revenge,
  type ScenarioId,
  type Wrong,
  type WrongKind,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { tellCompanionNews } from '../../src/sim/companions.ts';
import { newTalk, weighLettingGo } from '../../src/sim/conversation.ts';
import { end, meetPlayer } from '../../src/sim/encounters.ts';
import { areaOf, factsOf, looksOf } from '../../src/sim/facts.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { unite } from '../../src/sim/groups.ts';
import { undergo } from '../../src/sim/lives.ts';
import { kill } from '../../src/sim/run.ts';
import { weighPeace } from '../../src/sim/revenge/words.ts';
import { giveWarning, passOn, placeToWarn, warningFrom } from '../../src/sim/warnings.ts';
import { accept, deepFreeze, FOOD, roundTrip, WEAPON } from './helpers.ts';
import { ASLEEP, HERE, HOUR, linesOf, outcomeOf, person, replyOf, say, scene, talking, type Changes, type Npc } from './people.ts';

const NOTHING = { affection: 0, trust: 0, fear: 0 };
const mindOf = (state: GameState, id: ContestantId) => state.contestants[id]?.mind as Mind;
const typesOf = ({ history }: GameState, who: ContestantId) => history.filter((one) => one.who === who).map(({ type }) => type);
const wronged = (kind: WrongKind = 'hurt', more: Partial<Wrong> = {}): Wrong =>
  ({ kind, victim: null, harm: 40, wasAttacked: true, time: HOUR, position: HERE, toldBy: null, ...more });
const after = (wrong: Wrong): Revenge => ({
  wrong, since: HOUR, stage: 'hunting', armUntil: null, setOutAt: HOUR, heading: null, cameBy: null, newsAt: HOUR,
  lead: null, areas: [], spots: [], foundAt: null, isConfronting: false,
});
/** Someone who is after the player, or after `target`. */
const hunter = (id: ContestantId, wrong: Partial<Wrong> & { kind?: WrongKind } = {}, { mind, ...rest }: Changes = {}, target = 0): Npc =>
  person(id, {
    age: 41, sex: 'male', traits: { bold: 60 }, ...rest,
    mind: { value: 'family', goal: { kind: 'score', target }, revenge: after(wronged(wrong.kind, wrong)), ...mind },
  });
const CALM: Changes = { traits: { bold: 50, calm: 90, honest: 90, trusting: 60, generous: 70 } };
const PEACEFUL: Changes = { traits: { bold: 60 }, mind: { value: 'no-killing' } };
const FURIOUS: Changes = { traits: { bold: 95, calm: 20, honest: 20, trusting: 10, generous: 10 }, mind: { value: 'own-life' } };

const KIND: Changes = { traits: { trusting: 90, generous: 85, honest: 90, loyal: 90 } };
const inquiry = (changes: Partial<Inquiry> = {}): Inquiry => ({
  by: 2, about: 0, asked: 1, time: HOUR, answer: 'refused', hasTold: false, position: { x: 2 * 16 + 3, y: 3 * 16 + 3 }, heardBy: [],
  looks: { sex: 'male', apparentAge: 40, condition: 'unhurt', weapon: null }, ...changes,
});
const FAR = { x: 100, y: 100 };
/** In a conversation with 1, whom 2 has asked about the player. */
const warned = (teller: Changes = KIND, changes: Partial<Inquiry> = {}, setUp: (draft: DraftState) => void = () => {}) =>
  talking([person(1, teller), hunter(2, {}, { position: FAR })], {}, (draft) => {
    draft.inquiries = [inquiry(changes)];
    setUp(draft);
  });

describe('a warning', () => {
  it('comes unasked from the friendly, early on, and only once', () => {
    const { state, ...rest } = say(warned(), 'just-talk');
    expect(replyOf({ state, ...rest })).toBe('A man of about 40 was asking about you. In C4, today.');
    expect(state.warnings).toHaveLength(1);
    expect(warningFrom(state, 1)).toBeNull();
    const again = say({ ...state, encounter: warned().encounter }, 'just-talk');
    expect(again.state.encounter?.talk?.node).toBe('know');
    expect(again.state.warnings).toHaveLength(1);
  });

  it('comes from others when they are asked what they have seen', () => {
    const plain: Changes = { traits: { trusting: 54, honest: 80 } };
    const { state } = say(warned(plain), 'just-talk');
    expect(state.encounter?.talk?.node).toBe('know');
    const told = say(state, 'ask-their-news');
    expect(told.state.encounter?.talk?.node).toBe('warning');
    expect(told.events).toContainEqual(expect.objectContaining({ type: 'told-seen', seen: expect.objectContaining({ kind: 'hunter', warning: 0 }) }));
    // The same goes for the question outside of the lines.
    expect(accept(step(state, { type: 'ask-seen' })).warnings).toHaveLength(1);
  });

  it('says how the other looked at that moment, and the name only if they know it', () => {
    const looks = { sex: 'male', apparentAge: 40, condition: 'badly-hurt', weapon: 'axe' } as const;
    expect(replyOf(say(warned(KIND, { looks }), 'just-talk'))).toMatch(/He was badly hurt, and had an axe\.$/);
    const known = say(warned({ ...KIND, ties: [{ kind: 'coworker', with: 2 }] }), 'just-talk');
    expect(replyOf(known)).toMatch(/^Given2 was asking about you\. A man of about 40\./);
    expect(warningsView(known.state)).toMatchObject([{ name: 'Given2', condition: null, weapon: null }]);
  });

  it.each<[string, Changes, Partial<Inquiry>, string | null, RegExp]>([
    ['the honest admit it', KIND, { answer: 'lead', hasTold: true }, 'told', /told him where I saw you/],
    ['others leave it out', { traits: { ...KIND.traits, honest: CONFIG.revenge.admitFromHonest - 1 } }, { answer: 'lead', hasTold: true }, null, /What matters is that you know/],
    ['those who kept quiet', KIND, { answer: 'refused' }, 'kept-quiet', /didn't tell him anything/],
    ['those who knew nothing', KIND, { answer: 'nothing' }, 'knew-nothing', /hadn't seen you/],
    ['old news was still told', KIND, { answer: 'nothing', hasTold: true }, 'told', /told him where I saw you/],
    ['those who only stood by', KIND, { asked: 3, heardBy: [1], hasTold: true }, 'other-told', /someone I was with, who said/],
    ['the same if it was not told', KIND, { asked: 3, heardBy: [1] }, 'other-did-not', /someone I was with/],
  ])('says what they answered: %s', (_, teller, changes, admitted, text) => {
    const { state } = say(warned(teller, changes), 'just-talk');
    expect(warningsView(state)[0]?.admitted).toBeNull();
    const answer = say(state, 'what-did-you-say');
    expect(replyOf(answer)).toMatch(text);
    expect(warningsView(answer.state)[0]?.admitted).toBe(admitted);
  });

  it('is not given about someone they care about, or by those who never heard', () => {
    expect(warningFrom(warned(), 1)).toBe(0);
    expect(warningFrom(warned(KIND, { asked: 3 }), 1)).toBeNull();
    expect(warningFrom(warned(KIND, { about: 3 }), 1)).toBeNull();
    expect(warningFrom(warned(KIND, {}, (draft) => unite(draft, [1, 2])), 1)).toBeNull();
    const fond = { mind: { feelings: [{ toward: 2, affection: 80, trust: 50, fear: 0 }] }, ...KIND };
    expect(warningFrom(warned(fond), 1)).toBeNull();
  });

  it('comes from companions as soon as they and the player are awake and close', () => {
    const draft = scene([person(1, KIND), hunter(2, {}, { position: FAR })]);
    unite(draft, [0, 1]);
    draft.inquiries = [inquiry({ answer: 'lead', hasTold: true })];
    const tell = (changes: Changes = {}, player: Changes = {}) => {
      const one = roundTrip(draft);
      one.contestants[1] = { ...(one.contestants[1] as Npc), ...(changes as object) };
      one.contestants[0] = { ...(one.contestants[0] as Npc), ...(player as object) };
      return { events: tellCompanionNews(one), state: one };
    };
    const { events, state } = tell();
    expect(events).toMatchObject([{ type: 'companion', what: 'warned', otherId: 1 }]);
    expect(events[0]).toMatchObject({ text: expect.stringMatching(/^The woman takes you aside\. "A man of about 40 was asking about you\. In C4, today\. I told him where I saw you\. I'm sorry\."$/) });
    expect(tellCompanionNews(state)).toEqual([]);
    expect(tell(ASLEEP).events).toEqual([]);
    expect(tell({}, ASLEEP).events).toEqual([]);
    expect(tell({ position: FAR }).events).toEqual([]);
  });
});

describe('a warning called out', () => {
  /** 1, whom 2 has asked about the player, comes close. */
  const passing = (me: Changes, aware = [0, 1], setUp: (draft: DraftState) => void = () => {}, player: Changes = {}) =>
    meets(person(1, me), player, aware, [hunter(2, {}, { position: FAR })], (draft) => {
      draft.inquiries = [inquiry({ answer: 'lead', hasTold: true })];
      setUp(draft);
    });
  const calls = (events: readonly GameEvent[]) => events.filter((event) => event.type === 'encounter' && event.warning !== undefined);

  it('comes as they meet, without being asked, and then the player can talk or go', () => {
    const { draft, events } = passing(KIND);
    expect(events).toMatchObject([{ type: 'encounter', how: 'both-noticed', warning: 0, text: expect.stringMatching(/^Hey! Wait\..* A man of about 40 was asking about you\. In C4, today\.$/) }]);
    expect(events[0]).not.toHaveProperty('isUnseen');
    expect(encounterView(draft)?.calledOut).toEqual({ id: 0, text: textOf(events)[0] });
    expect(draft.history).toContainEqual(expect.objectContaining({ who: 1, type: 'warned', with: [0] }));
    expect(draft.history.find(({ type }) => type === 'warned')?.reasons.length).toBeGreaterThan(0);
    expect(accept(step(draft, { type: 'flee' })).warnings).toHaveLength(1);
    const talk = accept(step(draft, { type: 'talk' }));
    expect(linesOf(talk)).toContain('what-did-you-tell');
    const { state } = say(talk, 'what-did-you-tell');
    expect(warningsView(state)).toMatchObject([{ admitted: 'told' }]);
    // The same words do not come a second time.
    expect(say(talk, 'just-talk').state.encounter?.talk?.node).toBe('know');
  });

  it('reaches a player who had not noticed them, unless asleep', () => {
    expect(passing(KIND, [1]).events).toMatchObject([{ type: 'encounter', how: 'they-approached', isUnseen: true, warning: 0 }]);
    expect(passing(KIND, [1], undefined, ASLEEP).draft.warnings).toEqual([]);
    expect(passing(KIND, [0]).draft.warnings).toEqual([]);
  });

  it('comes from the honest and generous, and not from those who are neither, or who dislike or fear the player', () => {
    const { warn } = CONFIG.revenge;
    const feels = (affection: number, fear: number): Changes => ({ ...KIND, mind: { feelings: [{ toward: 0, affection, trust: 20, fear }] } });
    expect(calls(passing(feels(warn.dislikedBelow + 1, warn.fearedFrom - 1)).events)).toHaveLength(1);
    expect(calls(passing(feels(warn.dislikedBelow, 0)).events)).toEqual([]);
    expect(calls(passing(feels(20, warn.fearedFrom)).events)).toEqual([]);
    expect(calls(passing({ traits: { honest: 5, generous: 5, trusting: 30 }, mind: { value: 'own-life' } }).events)).toEqual([]);
  });

  it('does not repeat what someone else has said already, and never comes from someone the player fought', () => {
    const known = (draft: DraftState) => void giveWarning(draft, 1, 0);
    expect(calls(passing(KIND, [0, 1], known).events)).toEqual([]);
    const fought = (draft: DraftState) => {
      draft.fights = [{ between: [0, 1], position: HERE, time: HOUR, isSurprise: false, turns: 3, end: 'flight', by: 1 }];
    };
    expect(calls(passing(KIND, [0, 1], fought).events)).toEqual([]);
  });

  it('is worth a walk: to the player if in sight, or to where those who like them last saw them', () => {
    const from = (position: { x: number; y: number }, affection: number, hours = 1) => {
      const draft = scene([person(1, { ...KIND, position, mind: { feelings: [{ toward: 0, affection, trust: 20, fear: 0 }] } }), hunter(2, {}, { position: FAR })]);
      draft.inquiries = [inquiry()];
      draft.contacts.push({ between: [0, 1], noticedBy: [1], position: { x: 44, y: 44 }, time: HOUR });
      draft.time = (1 + hours) * HOUR;
      return placeToWarn(draft, 1);
    };
    const { seekFrom, seekHours } = CONFIG.revenge.warn;
    const { sightSteps } = CONFIG.revenge;
    expect(from({ x: HERE.x + sightSteps, y: HERE.y }, 0)).toEqual(HERE);
    expect(from({ x: HERE.x + sightSteps + 1, y: HERE.y }, seekFrom - 1)).toBeNull();
    expect(from({ x: HERE.x + sightSteps + 1, y: HERE.y }, seekFrom)).toEqual({ x: 44, y: 44 });
    expect(from({ x: HERE.x + sightSteps + 1, y: HERE.y }, seekFrom, seekHours + 1)).toBeNull();
  });
});

describe('hearing of it from others', () => {
  const told = (teller: Changes = KIND, more: Changes = {}) => {
    const draft = scene([person(1, teller), hunter(2, {}, { position: FAR }), person(3, { ...KIND, ...more }), person(4, KIND)]);
    draft.inquiries = [inquiry({ hasTold: true, answer: 'lead' })];
    passOn(draft, 1, 3);
    return draft;
  };

  it('is passed on by those who were there, and goes no further', () => {
    const draft = told();
    expect(draft.rumours).toEqual([{ inquiry: 0, to: 3, from: 1, time: draft.time }]);
    passOn(draft, 1, 3);
    passOn(draft, 3, 4);
    expect(draft.rumours).toHaveLength(1);
  });

  it('is not told to the one who was asking, nor by those who care about them, nor late', () => {
    const draft = told();
    draft.rumours = [];
    passOn(draft, 1, 2);
    expect(draft.rumours).toEqual([]);
    expect(told({ ...KIND, mind: { feelings: [{ toward: 2, affection: 80, trust: 50, fear: 0 }] } }).rumours).toEqual([]);
    draft.time += (CONFIG.revenge.rumourHours + 1) * HOUR;
    passOn(draft, 1, 3);
    expect(draft.rumours).toEqual([]);
  });

  it('reaches the player once, as something they were told', () => {
    const start = talking([person(1, KIND), hunter(2, {}, { position: FAR }), person(3, KIND)], {}, (draft) => {
      draft.inquiries = [inquiry({ asked: 3, hasTold: true, answer: 'lead' })];
      passOn(draft, 3, 1);
    });
    const said = say(start, 'just-talk');
    expect(replyOf(said)).toBe('Someone told me a man of about 40 was asking about you. In C4, today.');
    expect(warningsView(said.state)).toMatchObject([{ isHearsay: true, from: { id: 1 } }]);
    // They cannot say what was answered, as they were not there.
    expect(linesOf(said.state)).toContain('did-you-see');
    expect(linesOf(said.state)).not.toContain('what-did-you-say');
    const asked = say(said.state, 'did-you-see');
    expect(replyOf(asked)).toBe('I never saw him myself. I only know what I was told.');
    expect(warningsView(asked.state)).toMatchObject([{ admitted: null }]);
    expect(linesOf(asked.state)).not.toContain('gave-me-away');
    expect(warningFrom(asked.state, 1)).toBeNull();
  });
});

describe('what the player makes of a warning', () => {
  const looks = { sex: 'male', apparentAge: 40, condition: 'unhurt', weapon: 'axe' } as const;
  const AXE = { ...WEAPON, type: 'axe' } as const;
  const facing = (id: ContestantId, people: Npc[], setUp: (draft: DraftState) => void = () => {}) => {
    const draft = scene(people);
    draft.inquiries = [inquiry({ looks })];
    giveWarning(draft, 1, 0);
    draft.encounter = { other: id, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null };
    setUp(draft);
    return draft;
  };
  const man = (id: ContestantId, items: Npc['items'] = []) => person(id, { sex: 'male', age: 38, items });

  it('is a guess from how they look, whoever it is, and never without anything striking', () => {
    const seen = (items: Npc['items'], id: ContestantId) => encounterView(facing(id, [person(1), man(2, items), man(3, items)]))?.warnedOf;
    expect(seen([AXE], 2)).toEqual([{ id: 0, isSure: false }]);
    // Someone else with the same looks could just as well be the one.
    expect(seen([AXE], 3)).toEqual(seen([AXE], 2));
    expect(seen([], 2)).toEqual([]);
    expect(encounterView(facing(2, [person(1), person(2, { sex: 'female', age: 38, items: [AXE] })]))?.warnedOf).toEqual([]);
  });

  it('is certain once they have said it to the player themselves', () => {
    const accused = (draft: DraftState) => {
      draft.accusations = [{ by: 2, wrong: 'hurt', time: draft.time }];
      draft.acquaintances = [{ id: 2, isNamed: false }];
    };
    const draft = facing(2, [person(1), hunter(2)], accused);
    expect(encounterView(draft)).toMatchObject({ hasAccused: true, warnedOf: [{ id: 0, isSure: true }] });
    expect(warningsView(draft)).toMatchObject([{ person: 2, isOver: false }]);
  });

  it('is kept as it was said, with nothing about who it really was', () => {
    const { state } = say(warned(), 'just-talk');
    const [view] = warningsView(state);
    expect(view).toEqual({
      id: 0, sex: 'male', apparentAge: 40, name: null, condition: null, weapon: null, position: { x: 35, y: 51 }, time: HOUR,
      from: { id: 1, sex: 'female', apparentAge: 30, name: null }, toldAt: state.time, admitted: null, person: null, isOver: false,
    });
  });
});

/** Someone walks up to the player, who knows that they are there. */
function meets(me: Npc, player: Changes = {}, aware = [0, 1], more: Npc[] = [], setUp: (draft: DraftState) => void = () => {}) {
  const draft = scene([me, ...more], player as object);
  draft.meetings = [{ between: [0, 1], aware, hasLooked: true }];
  setUp(draft);
  const events = meetPlayer(draft, 1);
  return { draft, events };
}
const textOf = (events: readonly GameEvent[]) => events.flatMap((event) => ('text' in event && (event.type === 'encounter' || event.type === 'fight-started') ? [event.text] : []));

describe('the first words of someone who is after the player', () => {
  const dead = (id: ContestantId, changes: Changes = {}) => person(id, { sex: 'male', health: 0, death: { cause: 'killed', time: HOUR, by: 0, weapon: null }, ...changes });

  it.each<[string, Npc, RegExp]>([
    ['hurt badly', hunter(1, { harm: 80 }), /^You left me for dead\. I didn't die\.$/],
    ['hurt in a fight the player began', hunter(1, { harm: 40 }), /C3, today\. You started it, and you hurt me\.$/],
    ['hurt in a fight they began', hunter(1, { wasAttacked: false }), /^I know who started it/],
    ['robbed', hunter(1, { kind: 'stole-food' }), /^You took my food\./],
    ['lost a friend', hunter(1, { kind: 'killed-companion', victim: 2 }, { ties: [{ kind: 'friend', with: 2 }] }), /^Given2 was my friend\. You killed him\.$/],
    ['lost a brother', hunter(1, { kind: 'killed-kin', victim: 2 }, { ties: [{ kind: 'family', with: 2 }] }), /^Given2 was my brother\. You killed him\.$/],
    ['was told', hunter(1, { kind: 'killed-kin', victim: 2, toldBy: 3 }, { ties: [{ kind: 'family', with: 2 }] }), /Someone told me it was you/],
  ])('say what was done: %s', (_, me, text) => {
    const { events, draft } = meets(me, {}, [0, 1], [dead(2, { age: 41 })]);
    expect(textOf(events)).toHaveLength(1);
    expect(textOf(events)[0]).toMatch(text);
    expect(draft.accusations).toEqual([expect.objectContaining({ by: 1, wrong: mindOf(draft, 1).revenge?.wrong.kind, time: draft.time })]);
  });

  it('come with a surprise attack as well', () => {
    const { events } = meets(hunter(1, {}, FURIOUS), ASLEEP, [1]);
    const types = events.map(({ type }) => type);
    expect(events.find(({ type }) => type === 'fight-started')).toMatchObject({ isSurprise: true, text: expect.stringMatching(/You started it/) });
    expect(types.indexOf('fight-started')).toBeLessThan(types.indexOf('struck'));
  });

  it('are not spoken by anyone else, nor before the other has seen the player', () => {
    expect(textOf(meets(hunter(1, {}, CALM, 2), {}, [0, 1], [person(2)]).events)).toEqual([]);
    expect(textOf(meets(hunter(1), {}, [0]).events)).toEqual([]);
  });

  it('differ the second time', () => {
    const earlier = (draft: DraftState) => void (draft.accusations = [{ by: 1, wrong: 'hurt', time: HOUR }]);
    expect(textOf(meets(hunter(1), {}, [0, 1], [], earlier).events)[0]).toMatch(/^There you are/);
  });

  it('are never about the player as if they were someone else', () => {
    const says = (target: ContestantId) => {
      const me = person(1, { traits: { trusting: 54 }, mind: { goal: { kind: 'score', target } } });
      return replyOf(say(talking([me, person(2)]), 'just-talk', 'ask-goal'));
    };
    expect(says(0)).toMatch(/^You and I have something to settle/);
    expect(says(2)).toMatch(/^There's someone here I know/);
  });
});

describe('hearing the player out', () => {
  it('is for those who refuse to kill, and for the calm and honest', () => {
    for (const changes of [CALM, PEACEFUL]) {
      const { draft } = meets(hunter(1, {}, changes));
      expect(draft.encounter).toMatchObject({ stage: 'face-off', cameToTalk: true });
      expect(typesOf(draft, 1)).toContain('confronted');
    }
    const { draft } = meets(hunter(1, {}, FURIOUS));
    expect(draft.encounter?.stage).toBe('fight');
  });

  it('is done once by those who would kill', () => {
    const earlier = (draft: DraftState) => void (draft.accusations = [{ by: 1, wrong: 'hurt', time: HOUR }]);
    expect(meets(hunter(1, {}, CALM), {}, [0, 1], [], earlier).draft.encounter?.stage).toBe('fight');
  });

  it('is not over just because the encounter is, unless they refuse to kill', () => {
    const { draft } = meets(hunter(1, {}, CALM));
    end(draft, 'parted');
    expect(mindOf(draft, 1).revenge).toMatchObject({ stage: 'hunting', isConfronting: false });
  });
});

/** In a conversation with someone who is after the player. */
const facing = (me: Npc, player: Changes = { items: [FOOD, WEAPON] }, more: Npc[] = [], setUp: (draft: DraftState) => void = () => {}) =>
  talking([me, ...more], player as object, (draft) => {
    draft.encounter = { ...(draft.encounter as NonNullable<GameState['encounter']>), cameToTalk: true, talk: newTalk('hunter') };
    draft.accusations = [{ by: 1, wrong: me.mind.revenge?.wrong.kind as WrongKind, time: draft.time }];
    setUp(draft);
  });

describe('talking them down', () => {
  const EASY = hunter(1, { wasAttacked: false }, { ...CALM, traits: { bold: 40, calm: 95, honest: 95, generous: 95 } });
  const REFUSING = ['nothing-to-say', 'what-do-you-want', 'owe-you-nothing'];
  const GOOD = ['they-began', 'offer-hunter-food', 'let-it-end'];

  it('ends their revenge as made peace, and never has them join', () => {
    const { state, events } = say(facing(EASY), ...GOOD);
    expect(outcomeOf({ state, events })).toBe('peace');
    expect(mindOf(state, 1)).toMatchObject({ revenge: null });
    expect(memoriesOf(mindOf(state, 1))).toContainEqual(expect.objectContaining({ kind: 'made-peace', who: 0 }));
    expect(typesOf(state, 1)).toEqual(expect.arrayContaining(['made-peace', 'settled-score']));
    expect(state.groups).toEqual([]);
    expect(state.fights).toEqual([]);
    expect(state.encounter).toBeNull();
  });

  it('that fails brings the attack', () => {
    const { state, events } = say(facing(hunter(1, {}, FURIOUS)), 'nothing-to-say');
    expect(outcomeOf({ state, events })).toBe('attacks');
    expect(state.encounter?.stage).toBe('fight');
    // They have only just said what it is about.
    expect(events.find(({ type }) => type === 'fight-started')).not.toHaveProperty('text');
  });

  it('or has them leave and go on looking', () => {
    const { state, events } = say(facing(hunter(1, {}, PEACEFUL)), ...REFUSING);
    expect(outcomeOf({ state, events })).toBe('leaves');
    expect(mindOf(state, 1).revenge).toMatchObject({ stage: 'hunting', isConfronting: false });
  });

  it('is over after so many times for those who refuse to kill', () => {
    const confronting = hunter(1, {}, PEACEFUL);
    const me = { ...confronting, mind: { ...confronting.mind, revenge: { ...(confronting.mind.revenge as Revenge), isConfronting: true } } };
    const times = (count: number) => (draft: DraftState) =>
      void (draft.accusations = Array.from({ length: count }, (_, i) => ({ by: 1, wrong: 'hurt' as const, time: i === count - 1 ? draft.time : i })));
    const { mostConfrontations } = CONFIG.revenge;
    expect(mindOf(say(facing(me, {}, [], times(mostConfrontations - 1)), ...REFUSING).state, 1).revenge).not.toBeNull();
    expect(mindOf(say(facing(me, {}, [], times(mostConfrontations)), ...REFUSING).state, 1).revenge).toBeNull();
  });

  it('takes an answer: walking away is none', () => {
    const calm = accept(step(facing(hunter(1, {}, PEACEFUL)), { type: 'walk-away' }));
    expect(mindOf(calm, 1).revenge?.stage).toBe('hunting');
    expect(accept(step(facing(hunter(1, {}, FURIOUS)), { type: 'walk-away' })).encounter?.stage).toBe('fight');
  });

  it('hands over what was offered', () => {
    const start = say(facing(EASY), 'own-up').state;
    const { state, events } = say(start, 'offer-hunter-weapon');
    expect(events).toContainEqual({ type: 'gave-weapon', contestantId: 0, otherId: 1, item: WEAPON });
    expect(state.history).toContainEqual(expect.objectContaining({ who: 0, type: 'gave-weapon', with: [1] }));
    expect(state.contestants.map(({ items }) => items)).toEqual([[FOOD], [WEAPON]]);
  });

  it('only lets the player explain what is true', () => {
    expect(linesOf(facing(hunter(1, { wasAttacked: false })))).toContain('they-began');
    expect(linesOf(facing(hunter(1, { wasAttacked: true })))).not.toContain('they-began');
    const me = hunter(1, { kind: 'killed-companion', victim: 2 });
    const killedIn = (between: [ContestantId, ContestantId]) => (draft: DraftState) => {
      draft.fights = [{ between, position: HERE, time: HOUR, isSurprise: false, turns: 3, end: 'death', by: 0 }];
    };
    expect(linesOf(facing(me, {}, [person(2)], killedIn([2, 0])))).toContain('victim-began');
    expect(linesOf(facing(me, {}, [person(2)], killedIn([0, 2])))).not.toContain('victim-began');
  });

  it('is easier with those who began it, are honourable or have been after it for long, and hardest for family', () => {
    const score = (wrong: Partial<Wrong> & { kind?: WrongKind }, changes: Changes = {}, hours = 0) => {
      const draft = scene([hunter(1, wrong, changes), person(2)]);
      draft.time = (1 + hours) * HOUR;
      return weighPeace(draft, draft.contestants[1] as Npc, NOTHING).score;
    };
    expect(score({ wasAttacked: false })).toBeGreaterThan(score({}));
    expect(score({}, CALM)).toBeGreaterThan(score({}));
    expect(score({}, PEACEFUL)).toBeGreaterThan(score({}));
    expect(score({}, {}, 20)).toBeGreaterThan(score({}));
    expect(score({ kind: 'killed-companion', victim: 2 })).toBeGreaterThan(score({ kind: 'killed-kin', victim: 2 }));
  });

  it('has the shares in the right order, over people of many kinds', () => {
    const levels = [15, 50, 85];
    const people = levels.flatMap((bold) => levels.flatMap((calm) => levels.flatMap((honest) => levels.map((generous) => ({ bold, calm, honest, generous })))));
    const WAYS = {
      good: ['they-began', 'own-up', 'offer-hunter-food', 'let-it-end'],
      middling: ['say-sorry', 'what-do-you-want', 'let-it-end'],
      bad: ['nothing-to-say', 'no-regrets', 'what-do-you-want', 'let-it-end'],
    };
    const endsWell = (start: GameState, way: readonly string[]): boolean => {
      let said = { state: start, events: [] as GameEvent[] };
      while (said.state.encounter?.stage === 'talk') {
        const lines = linesOf(said.state);
        said = say(said.state, way.find((id) => lines.includes(id)) ?? (lines.at(-1) as string));
      }
      return outcomeOf(said) === 'peace';
    };
    const peaceful = (way: keyof typeof WAYS, wrong: Partial<Wrong> & { kind?: WrongKind }) =>
      people.filter((traits) => {
        // What was done to them has left its mark on what they feel.
        const mark = (draft: DraftState) => undergo(draft, 1, wrong.kind === 'killed-kin' ? 'killed-companion' : 'attacked', 0);
        return endsWell(facing(hunter(1, wrong, { traits }), { items: [FOOD] }, [person(2)], mark), WAYS[way]);
      }).length;
    const theyBegan = { wasAttacked: false };
    expect(peaceful('good', theyBegan)).toBeGreaterThan(peaceful('middling', theyBegan));
    expect(peaceful('middling', theyBegan)).toBeGreaterThanOrEqual(peaceful('bad', theyBegan));
    expect(peaceful('bad', theyBegan)).toBe(0);
    expect(peaceful('good', theyBegan)).toBeGreaterThan(peaceful('good', {}));
    expect(peaceful('good', {})).toBeGreaterThan(0);
    expect(peaceful('good', { kind: 'killed-kin', victim: 2 })).toBe(0);
  });

  it('gives a reason for every answer', () => {
    for (const changes of [CALM, PEACEFUL, FURIOUS]) {
      const state = facing(hunter(1, {}, changes));
      expect(weighLettingGo(state, state.contestants[1] as Npc, newTalk('hunter')).reasons.length).toBeGreaterThan(0);
    }
  });
});

describe('someone who is after another person', () => {
  const at = { x: 5 * 16 + 3, y: 3 * 16 + 3 };
  const prey = (changes: Changes = {}) => person(2, { sex: 'male', age: 41, position: { x: 60, y: 40 }, ...changes });
  const sighting = (draft: DraftState) => draft.contacts.push({ between: [0, 2], noticedBy: [0], position: at, time: 1.5 * HOUR });
  const asked = (setUp: (draft: DraftState) => void = () => {}, changes: Changes = CALM) =>
    say(talking([hunter(1, {}, changes, 2), prey()], {}, setUp), 'just-talk');

  it('comes up to the player to ask, and does so once', () => {
    const { draft, events } = meets(hunter(1, {}, CALM, 2), {}, [0, 1], [prey()]);
    expect(events).toMatchObject([{ type: 'encounter', how: 'they-approached' }]);
    expect(factsOf(draft, 1, null)).toMatchObject({ asking: true, hunting: true });
    const { state } = asked();
    expect(replyOf(asked())).toMatch(/man of about 40.*Have you seen him\?/);
    expect(state.inquiries).toMatchObject([{ by: 1, about: 2, asked: 0, answer: 'refused', hasTold: false }]);
    expect(factsOf(state, 1, null).asking).toBe(false);
  });

  it('takes what the player really saw as a lead like any other', () => {
    const { state: start } = asked(sighting);
    expect(conversationView(start)?.lines[0]?.text).toBe('Yes. In F4, today.');
    const { state } = say(start, 'prey-seen');
    expect(state.inquiries.at(-1)).toMatchObject({ answer: 'lead', hasTold: true });
    expect(mindOf(state, 1).revenge?.lead).toEqual({ position: at, time: 1.5 * HOUR, from: 0, isChecked: false });
    expect(state.history).toContainEqual(expect.objectContaining({ who: 0, type: 'brought-word', with: [1, 2], news: 'seen' }));
    expect(state.history).toContainEqual(expect.objectContaining({ who: 1, type: 'got-lead', reasons: [{ type: 'situation', situation: 'told-by', about: 0 }] }));
  });

  it('gets no lies: only what is true is on offer', () => {
    expect(linesOf(asked().state)).toEqual(['prey-not-seen', 'prey-wont-say', 'prey-let-go']);
    expect(linesOf(asked(sighting).state)).toEqual(['prey-seen', 'prey-wont-say', 'prey-let-go']);
    const { state } = say(asked().state, 'prey-not-seen');
    expect(state.inquiries.at(-1)).toMatchObject({ answer: 'nothing', hasTold: false });
  });

  it('holds it against the player if they will not tell', () => {
    const { state } = asked(sighting);
    const feeling = (one: GameState) => feelingToward(mindOf(one, 1), 0, one.time);
    const { state: refused } = say(state, 'prey-wont-say');
    expect(feeling(refused).trust).toBeLessThan(feeling(state).trust);
    expect(refused.inquiries.at(-1)).toMatchObject({ answer: 'refused' });
    expect(refused.history).toContainEqual(expect.objectContaining({ who: 0, type: 'kept-quiet', with: [1, 2] }));
    expect(mindOf(refused, 1).revenge?.lead).toBeNull();
  });

  it('is done with it if the player killed that person', () => {
    const killed = (draft: DraftState) => {
      draft.contestants[2] = { ...(draft.contestants[2] as Npc), health: 0, death: { cause: 'killed', time: HOUR, by: 0, weapon: null } };
    };
    const { state } = say(asked(killed).state, 'prey-killed');
    expect(state.inquiries.at(-1)).toMatchObject({ answer: 'dead' });
    expect(memoriesOf(mindOf(state, 1))).toContainEqual(expect.objectContaining({ kind: 'death', who: 2 }));
  });
});

describe('someone who has told the player what they did', () => {
  const NEXT_DAY = 24 * HOUR;
  const accuser = (changes: Changes = CALM, wrong = {}, more: Npc[] = []) => meets(hunter(1, wrong, changes), {}, [0, 1], more).draft;
  const died = (state: GameState, by: ContestantId | null): GameState => ({
    ...state,
    encounter: null,
    contestants: state.contestants.map((one) => one.id !== 1 ? one : { ...one, health: 0, death: { cause: by === null ? 'hunger' : 'killed', time: state.time, ...(by !== null && { by, weapon: null }) } }),
  });
  const naming = (state: GameState): GameState => ({ ...state, acquaintances: [{ id: 1, isNamed: true }] });

  it('is known by what the player saw and heard', () => {
    const draft = accuser({ ...CALM, health: 40, items: [WEAPON] });
    expect(accusersView(draft)).toEqual([{
      person: 1, sex: 'male', apparentAge: 40, name: null, condition: expect.any(String), weapon: WEAPON.type, position: HERE, time: draft.time,
      wrong: 'hurt', said: { victim: null, place: { position: HERE, time: HOUR }, wasTold: false },
      accusedAt: draft.time, lastAccusedAt: draft.time, warningIds: [], isOver: false, ending: null,
    }]);
    const gone = accept(step(draft, { type: 'flee' }));
    // Nothing that happens out of sight shows.
    const later = { ...gone, time: gone.time + HOUR, contestants: gone.contestants.map((one) => (one.id === 1 ? { ...one, health: 5, items: [], position: FAR } : one)) };
    expect(accusersView(later)).toEqual(accusersView(gone));
    // Nor that they have given up.
    const { mind } = later.contestants[1] as Npc;
    const givenUp = { ...later, contestants: later.contestants.map((one) => (one.id === 1 ? { ...one, mind: { ...mind, goal: { kind: 'home' as const, target: null }, revenge: null } } : one)) };
    expect(accusersView(givenUp)).toEqual(accusersView(gone));
  });

  it('named the dead only if they said the name', () => {
    const dead = person(2, { sex: 'male', health: 0, death: { cause: 'killed', time: HOUR, by: 0, weapon: null } });
    const wrong = { kind: 'killed-kin' as const, victim: 2 };
    const kin: Changes = { ...CALM, ties: [{ kind: 'family', with: 2 }] };
    expect(accusersView(accuser(kin, wrong, [dead]))[0]?.said).toMatchObject({ victim: 'Given2', wasTold: false });
    expect(accusersView(accuser(kin, { ...wrong, toldBy: 3 }, [dead]))[0]?.said).toMatchObject({ victim: 'Given2', wasTold: true });
  });

  it('goes with the warnings that are certainly about them, and no others', () => {
    const draft = accuser(CALM, {}, [person(2, { position: FAR })]);
    end(draft, 'parted');
    draft.inquiries = [inquiry({ by: 1, asked: 2 }), inquiry({ by: 1, asked: 2, looks: { sex: 'female', apparentAge: 20, condition: 'unhurt', weapon: null } })];
    giveWarning(draft, 2, 0);
    giveWarning(draft, 2, 1);
    expect(accusersView(draft)).toMatchObject([{ person: 1, warningIds: [0] }]);
  });

  it('is over once there is peace', () => {
    const { state } = say(facing(hunter(1, { wasAttacked: false }, { traits: { bold: 40, calm: 95, honest: 95, generous: 95 } }), undefined, [], (draft) => {
      draft.accusations = draft.accusations.map((one) => ({ ...one, seen: { condition: null, weapon: null, position: HERE, time: draft.time } }));
    }), 'they-began', 'offer-hunter-food', 'let-it-end');
    expect(accusersView(state)).toMatchObject([{ isOver: true, ending: 'peace' }]);
  });

  it('is over once the player knows that they are dead, and not before', () => {
    const draft = accuser();
    end(draft, 'parted');
    const endingOf = (state: GameState) => accusersView(state)[0]?.ending;
    const dawn = (state: GameState) => ({ ...state, time: state.time + NEXT_DAY });
    expect(endingOf(died(draft, 0))).toBe('killed');
    // Killed by someone else, out of sight.
    expect(endingOf(died(naming(draft), 2))).toBeNull();
    expect(endingOf(dawn(died(naming(draft), 2)))).toBe('dead');
    // A name that means nothing to the player.
    expect(endingOf(dawn(died(draft, 2)))).toBeNull();
    expect(endingOf({ ...died(draft, 2), seenDead: [1] })).toBe('dead');
  });

  it('is seen to die if it happens before the eyes of the player', () => {
    const draft = accuser();
    kill(draft, 1, 'hunger');
    expect(draft.seenDead).toEqual([1]);
    const apart = accuser();
    end(apart, 'parted');
    kill(apart, 1, 'hunger');
    expect(apart.seenDead).toEqual([]);
  });

  it('ends a warning by the name that came with it at dawn, but not by a death that says nothing of who it was', () => {
    const teller: Changes = { ...KIND, ties: [{ kind: 'coworker', with: 2 }] };
    const { state } = say(warned(teller), 'just-talk');
    const dead = (by: ContestantId | undefined): GameState => ({
      ...state,
      contestants: state.contestants.map((one) => one.id !== 2 ? one : { ...one, health: 0, death: { cause: 'killed', time: state.time, weapon: null, ...(by !== undefined && { by }) } }),
    });
    for (const by of [0, 1]) {
      expect(warningsView(dead(by))).toMatchObject([{ isOver: false }]);
      expect(warningsView({ ...dead(by), time: state.time + NEXT_DAY })).toMatchObject([{ isOver: true, ending: 'dead' }]);
    }
    const { state: unnamed } = say(warned(), 'just-talk');
    const gone = { ...unnamed, time: unnamed.time + NEXT_DAY, contestants: dead(1).contestants };
    expect(warningsView(gone)).toMatchObject([{ isOver: false }]);
  });
});

describe('whom someone is asking about', () => {
  const asking = (setUp: (draft: DraftState) => void = () => {}) =>
    say(talking([hunter(1, {}, CALM, 2), person(2, { sex: 'male', age: 41, position: FAR }), person(3, { sex: 'male', age: 38 }), person(4, { sex: 'female', age: 41 })], {}, setUp), 'just-talk').state;
  const met = (...ids: ContestantId[]) => (draft: DraftState) => {
    draft.acquaintances = [...draft.acquaintances, ...ids.map((id) => ({ id, isNamed: id === 3 }))];
  };

  it('is what they said, and everyone the player has met who fits', () => {
    expect(conversationView(asking())?.asksAbout).toEqual({ sex: 'male', apparentAge: 40, known: [] });
    expect(conversationView(asking(met(3, 4)))?.asksAbout?.known).toEqual([{ id: 3, name: { given: 'Given3', family: expect.any(String) }, isCompanion: false }]);
    // Which of them it is remains open, as they gave no name.
    expect(conversationView(asking(met(2, 3)))?.asksAbout?.known.map(({ id }) => id)).toEqual([2, 3]);
    const together = asking((draft) => {
      met(3)(draft);
      unite(draft, [0, 3]);
    });
    expect(conversationView(together)?.asksAbout?.known).toMatchObject([{ id: 3, isCompanion: true }]);
  });

  it('is only there while they ask', () => {
    const state = asking(met(2));
    expect(conversationView(say(state, 'prey-wont-say').state)).not.toHaveProperty('asksAbout');
    expect(conversationView(warned())).not.toHaveProperty('asksAbout');
  });
});

describe('played runs', () => {
  const SCENES: ScenarioId[] = ['meet-warner', 'hunted-far', 'warned-stranger', 'warned-companion', 'hunter-talks', 'hunter-asks', 'hunted-near'];
  /** Anything the player was told or shown must hold in the state that it was said in. */
  function check(before: GameState, after: GameState, events: readonly GameEvent[]): void {
    for (const warning of after.warnings.slice(before.warnings.length)) {
      const { by, about, asked, heardBy, position, time, looks, hasTold } = after.inquiries[warning.inquiry] as Inquiry;
      const { told, from } = warning;
      expect([by, about]).toEqual([warning.who, after.playerId]);
      const source = warning.isHearsay ? after.rumours.find((one) => one.to === from && one.inquiry === warning.inquiry)?.from : from;
      expect([asked, ...heardBy]).toContain(source);
      expect(told).toMatchObject({ position, time, sex: after.contestants[by]?.sex, apparentAge: looks.apparentAge, weapon: looks.weapon });
      expect(before.warnings.some((one) => one.from === from && one.inquiry === warning.inquiry)).toBe(false);
      if (warning.admitted === 'told') expect(hasTold).toBe(true);
      const texts = events.flatMap((event) => (event.type === 'said' ? [event.reply] : event.type === 'companion' ? [event.text] : event.type === 'encounter' && event.warning !== undefined ? [event.text ?? ''] : []));
      if (texts.length > 0) expect(texts.join(' ')).toContain(looksOf(told));
      if (texts.length > 0) expect(texts.join(' ')).toContain(areaOf(position));
    }
    for (const { by, wrong } of after.accusations.slice(before.accusations.length)) {
      const text = events.flatMap((event) => ('text' in event && 'otherId' in event && event.otherId === by ? [event.text] : [])).join(' ');
      const own = after.contestants[by]?.mind?.revenge?.wrong;
      if (own) expect(own.kind).toBe(wrong);
      if (own && /You started it/.test(text)) expect(own.wasAttacked).toBe(true);
      if (own?.victim != null) expect(after.contestants[own.victim]?.death?.by).toBe(after.playerId);
    }
    for (const view of warningsView(after)) {
      expect(Object.keys(view).filter((key) => key !== 'isHearsay' && key !== 'ending').sort()).toEqual(['admitted', 'apparentAge', 'condition', 'from', 'id', 'isOver', 'name', 'person', 'position', 'sex', 'time', 'toldAt', 'weapon']);
      if (view.person !== null) expect(after.acquaintances.some(({ id }) => id === view.person)).toBe(true);
    }
    for (const { person, said, isOver, ending } of accusersView(after)) {
      if (said.victim !== null) expect(after.contestants.some(({ name, death }) => name.given === said.victim && death?.by === after.playerId)).toBe(true);
      expect(isOver).toBe(ending !== null);
      if (ending === 'dead' || ending === 'killed') expect(after.contestants[person]?.death).not.toBeNull();
    }
    const talk = conversationView(after);
    if (talk) expect(talk.lines.length).toBeGreaterThanOrEqual(2);
  }

  it.each(SCENES)('only ever hear what is true, from %s', { timeout: 60_000 }, (scenario) => {
    let warnings = 0;
    for (const [seed, policy] of ([talkingPolicy, carefulPolicy, talkingPolicy] as Policy[]).entries()) {
      let last: GameState | null = null;
      let steps = 0;
      for (const { before, after, events } of playRun(seed, { contestants: 20, policy, scenario })) {
        check(before, after, events);
        last = after;
        if (++steps > 150) break;
      }
      warnings += last?.warnings.length ?? 0;
    }
    if (scenario.startsWith('warned')) expect(warnings).toBeGreaterThan(0);
  });

  it('play back exactly', () => {
    for (const [scenario, lines] of [['hunter-talks', ['own-up', 'offer-hunter-weapon', 'let-it-end']], ['hunter-asks', ['just-talk', 'prey-seen']]] as const) {
      const options = { contestants: 12, scenario };
      let state = createGame(3, options);
      let replay = startReplay({ commit: 'a', isDirty: false }, 3, options, state);
      const actions: Action[] = [{ type: 'talk' }, ...lines.map((line) => ({ type: 'say', line }) as const)];
      for (const action of actions) {
        const result = step(state, action);
        if (!result.ok) break;
        ({ state } = result);
        replay = recordAction(replay, action, state);
      }
      const parsed = parseReplay(JSON.stringify(replay));
      if (!parsed.ok) throw new Error(parsed.error);
      const playback = playReplay(parsed.replay);
      expect(playback.divergence).toBeNull();
      expect(playback.state).toStrictEqual(state);
    }
  });

  it('have no words in the state', () => {
    const { state } = say(warned(), 'just-talk');
    expect(JSON.stringify(deepFreeze(state))).not.toContain('asking about you');
  });
});
