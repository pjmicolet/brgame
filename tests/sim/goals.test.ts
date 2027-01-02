import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  conversationView,
  createGame,
  goalsView,
  parseReplay,
  playReplay,
  recordAction,
  SCENARIOS,
  startReplay,
  step,
  type Action,
  type ContestantId,
  type DraftState,
  type GameEvent,
  type GameState,
  type GoalView,
  type Position,
  type TieKind,
} from '../../src/sim/index.ts';
import { isBelievedAlive, memoriesOf as memoriesIn } from '../../src/sim/memories.ts';
import { relationFor } from '../../src/sim/facts.ts';
import { dropGoal, followGoals, takeOn } from '../../src/sim/goals.ts';
import { unite } from '../../src/sim/groups.ts';
import { undergo } from '../../src/sim/lives.ts';
import { newTalk } from '../../src/sim/conversation.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { accept, FOOD, lived, playerOf, roundTrip, withoutModifiers } from './helpers.ts';
import { HERE, HOUR, linesOf, outcomeOf, person, replyOf, say, scene, STILL, talking, type Changes, type Npc } from './people.ts';

/** Person 1 asks the player to find person 2. Person 3 looks like person 2, and person 4 does not. */
const DAY = 24 * HOUR;
const FAR: Position = { x: 80, y: 80 };
const AT: Position = { x: 2 * 16 + 3, y: 3 * 16 + 3 };
const LOOKS: Changes = { sex: 'male', age: 41 };
const FOND = { affection: 60, trust: 50, fear: 0 };
const ASK = ['just-talk', 'ask-goal', 'offer-help'];

const asker = (more: Changes = {}, kind: TieKind = 'family') =>
  person(1, { sex: 'female', age: 38, ...more, ties: [{ kind, with: 2 }], mind: { goal: goalOf('find', 2), feelings: [{ toward: 2, ...FOND }], ...more.mind } });
const sought = (more: Changes = {}, kind: TieKind = 'family') =>
  person(2, { ...LOOKS, position: FAR, ...more, ties: [{ kind, with: 1 }], mind: { feelings: [{ toward: 1, ...FOND }], ...more.mind } });
const lookalike = (more: Changes = {}) => person(3, { ...LOOKS, position: FAR, ...more });
const other = (more: Changes = {}) => person(4, { sex: 'female', age: 20, position: FAR, ...more });
const everyone = (a: Changes = {}, b: Changes = {}): Npc[] => [asker(a), sought(b), lookalike(), other()];

const firstGoal = (state: GameState): GoalView => goalsView(state)[0] as GoalView;
const known = (state: GameState) => firstGoal(state).known.map(({ text }) => text);
const goalEvents = (events: readonly GameEvent[]) => events.flatMap((event) => (event.type === 'goal' ? [[event.what, event.text]] : []));
const historyOf = (state: GameState, who: ContestantId) => withoutModifiers(state).filter((entry) => entry.who === who).map(({ type }) => type);
const memoriesOf = (state: GameState, id: ContestantId) => memoriesIn((state.contestants[id] as Npc).mind).filter(({ who }) => who === 0).map(({ kind }) => kind);

/** The player has taken it on, and is on their own again. */
function searching(people = everyone(), setUp: (draft: DraftState) => void = () => {}): DraftState {
  const draft = scene(people);
  takeOn(draft, 1);
  setUp(draft);
  return draft;
}
const follow = (draft: DraftState, events: readonly GameEvent[] = []) => goalEvents(followGoals(draft, events));
const notice = (draft: DraftState, id: ContestantId, noticedBy: ContestantId[] = [0], position = AT) =>
  void draft.contacts.push({ between: [0, id], noticedBy, position, time: draft.time });
/** Start talking to someone. */
function talkTo(draft: DraftState, id: ContestantId): GameState {
  draft.contestants[id] = { ...(draft.contestants[id] as Npc), position: playerOf(draft).position };
  draft.encounter = { other: id, stage: 'talk', isWatched: false, cameToTalk: false, asked: [], fight: null, talk: newTalk('stranger') };
  return roundTrip(draft);
}
const nameOf = (draft: DraftState, id: ContestantId) => void (draft.acquaintances = [...draft.acquaintances, { id, isNamed: true }]);
const die = (draft: DraftState, id: ContestantId, time = draft.time, by?: ContestantId) =>
  void (draft.contestants[id] = { ...(draft.contestants[id] as Npc), health: 0, death: { cause: 'killed', time, ...(by !== undefined && { by }) } });

describe('taking on a goal', () => {
  it('follows from someone who is looking for a person, and is up to the player', () => {
    const start = say(talking(everyone()), ...ASK);
    expect(replyOf(start)).toContain('Given2');
    expect(start.state.goals).toEqual([]);
    const refused = say(start.state, 'no-promise');
    expect(goalsView(refused.state)).toEqual([]);

    const taken = say(start.state, 'take-favour');
    expect(goalEvents(taken.events)).toEqual([['taken', 'Given1 asked you to find Given2, her brother, a man of about 40.']]);
    expect(firstGoal(taken.state)).toMatchObject({
      id: 0, status: 'open', title: 'Find Given2', known: [], ending: null,
      asker: { id: 1, name: 'Given1', isWithYou: false },
      sought: { id: null, name: 'Given2', relation: 'her brother', sex: 'male', apparentAge: 40, isWithYou: false },
      told: ['Given1 is looking for Given2, her brother, a man of about 40.', 'Given1 has no idea where Given2 is.'],
    });
    expect(taken.state.history.map(({ who, type, with: others }) => [who, type, others])).toEqual([
      [1, 'asked-to-look', [0, 2]],
      [0, 'promised-to-look', [1, 2]],
    ]);
    expect(taken.state.history[0]?.reasons).toEqual([{ type: 'goal', goal: 'find', target: 2, why: 'itself' }]);
  });

  it('is never offered by anyone who is not looking for somebody', () => {
    const offers = (people: Npc[], setUp?: (draft: DraftState) => void) => linesOf(say(talking(people, {}, setUp), 'just-talk', 'ask-goal').state).includes('offer-help');
    expect(offers(everyone())).toBe(true);
    expect(offers([person(1), sought()])).toBe(false);
    expect(offers(everyone({ mind: { experiences: [lived('death', HOUR, 2)] } }))).toBe(false);
    expect(offers(everyone(), (draft) => unite(draft, [1, 2]))).toBe(false);
  });

  it('comes with the last place the one who asks knows of, if any', () => {
    const contact = { between: [1, 2], noticedBy: [1], position: AT, time: HOUR } as const;
    const told = (setUp: (draft: DraftState) => void) => {
      const { state } = say(talking(everyone(), {}, setUp), ...ASK, 'take-favour');
      return firstGoal(state).told[1];
    };
    expect(told((draft) => void draft.contacts.push(contact))).toBe('The last place Given1 knows of is C4, today.');
    // It was the other who noticed them.
    expect(told((draft) => void draft.contacts.push({ ...contact, noticedBy: [2] }))).toMatch(/no idea/);
    expect(told((draft) => void draft.history.push({ time: HOUR, at: AT, who: 2, type: 'lost', with: [1], reasons: [] }))).toMatch(/C4/);
  });

  it('can be true in real runs only: whoever gives it seeks that person', { timeout: 60_000 }, () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const state = createGame(seed, { scenario: 'with-seeker', contestants: 12 });
      const [goal] = state.goals as [GameState['goals'][number]];
      const me = state.contestants[goal.asker] as Npc;
      expect(me.mind.goal).toEqual(goalOf('find', goal.target));
      expect(me.ties.map((tie) => tie.with)).toContain(goal.target);
      expect(state.contestants[goal.target]?.name.given).toBe(firstGoal(state).sought.name);
    }
  });

  it('makes the player think back to people who fit, without saying who they are', () => {
    const draft = scene(everyone());
    for (const id of [2, 3, 4]) notice(draft, id);
    notice(draft, 2, [2], HERE);
    takeOn(draft, 1);
    expect(known(draft)).toEqual(Array(2).fill('You saw a man of about 40 in C4, today. It may be Given2.'));
    expect(firstGoal(draft).sought.id).toBeNull();
  });

  it('calls people what they are to each other, for the player', () => {
    expect(relationFor('my brother', 'your', 'you')).toBe('your brother');
    expect(relationFor('someone I know', 'your', 'you')).toBe('someone you know');
    expect(relationFor('someone I work with', 'her', 'she')).toBe('someone she works with');
    expect(relationFor('someone I trusted', 'his', 'he')).toBe('someone he trusted');
  });
});

describe('finding out more', () => {
  it('looks the same whether it was them or someone like them', () => {
    const after = (id: ContestantId, noticedBy: ContestantId[] = [0]) => {
      const draft = searching();
      notice(draft, id, noticedBy);
      const events = follow(draft);
      return { events, view: firstGoal(draft) };
    };
    const seen = after(2);
    expect(seen.events).toEqual([['progress', 'You saw a man of about 40 in C4, today. It may be Given2.']]);
    expect(after(3)).toEqual(seen);
    for (const nothing of [after(4), after(2, [2])]) expect(nothing).toMatchObject({ events: [], view: { known: [] } });
  });

  it('is told once for each time', () => {
    const draft = searching();
    notice(draft, 2);
    expect(follow(draft)).toHaveLength(1);
    expect(follow(draft)).toEqual([]);
    draft.time += HOUR;
    notice(draft, 2, [0], HERE);
    expect(follow(draft)).toHaveLength(1);
    expect(known(draft)).toEqual(['You saw a man of about 40 in C3, today. It may be Given2.']);
  });

  it('comes from what others have seen', () => {
    const asked = (id: ContestantId, noticedBy: ContestantId[]) => {
      const draft = searching([...everyone().slice(0, 3), other({ traits: { empathy: 100, aggression: 30, determinism: 30, temptation: 30 } })]);
      draft.contacts.push({ between: [id, 4], noticedBy, position: AT, time: HOUR });
      return say(talkTo(draft, 4), 'just-talk', 'ask-missing');
    };
    const helped = asked(2, [4]);
    expect(replyOf(helped)).toBe('Someone like that? Yes. In C4, today. I hope it helps.');
    expect(goalEvents(helped.events)).toEqual([['progress', 'You were told of a man of about 40 in C4, today. It may be Given2.']]);
    expect(goalEvents(asked(3, [4]).events)).toEqual(goalEvents(helped.events));
    const none = asked(2, [2]);
    expect(replyOf(none)).toBe('No. Nobody like that.');
    expect(goalEvents(none.events)).toEqual([]);
    // Someone who travels with them can hardly say they saw nobody.
    const draft = searching([...everyone().slice(0, 3), other({ traits: { empathy: 100, aggression: 30, determinism: 30, temptation: 30 } })]);
    draft.contestants[2] = { ...(draft.contestants[2] as Npc), position: HERE };
    unite(draft, [2, 4]);
    expect(replyOf(say(talkTo(draft, 4), 'just-talk', 'ask-missing'))).toMatch(/^Someone like that/);
  });

  it('rules out whoever gives another name, and is certain about whoever gives the right one', () => {
    const draft = searching();
    notice(draft, 2);
    notice(draft, 3);
    follow(draft);
    expect(known(draft)).toHaveLength(2);
    nameOf(draft, 3);
    expect(follow(draft)).toEqual([]);
    expect(known(draft)).toHaveLength(1);
    nameOf(draft, 2);
    expect(follow(draft)).toEqual([['progress', 'You met Given2 in C4, today.']]);
    expect(firstGoal(draft)).toMatchObject({ known: [{}], sought: { id: 2 } });
  });

  it('comes from asking those who fit', () => {
    const { state, events } = say(talkTo(searching(), 3), 'wanted-maybe');
    expect(replyOf({ state, events })).toBe("No. That's not me. I hope you find whoever it is.");
    expect(goalEvents(events)).toEqual([]);
    expect(firstGoal(state).sought.id).toBeNull();
    // They are not asked again, and someone who does not fit never is.
    expect(linesOf(talkTo(copyState({ ...state, encounter: null }), 3))).not.toContain('wanted-maybe');
    expect(linesOf(talkTo(searching(), 4)).some((id) => id.startsWith('wanted'))).toBe(false);
  });

  it('hears a name read out at dawn, and not before', () => {
    const draft = searching();
    die(draft, 2);
    expect(follow(draft)).toEqual([]);
    draft.time = DAY - 1;
    expect(follow(draft)).toEqual([]);
    draft.time = DAY;
    expect(follow(draft)).toEqual([['progress', 'Given2 is dead. The name was read out at dawn, today.']]);
    expect(firstGoal(draft).status).toBe('open');
    expect(follow(draft)).toEqual([]);
  });

  it('does not say whom the player has killed, unless they knew', () => {
    const kill = (id: ContestantId, isKnown: boolean) => {
      const draft = searching(everyone(), (one) => void (isKnown && nameOf(one, id)));
      follow(draft);
      die(draft, id, draft.time, 0);
      return follow(draft, [{ type: 'you-killed', contestantId: 0, otherId: id, weapon: null }]);
    };
    expect(kill(2, false)).toEqual([['progress', 'You killed a man of about 40 in F6, today. It may have been Given2.']]);
    expect(kill(3, false)).toEqual(kill(2, false));
    expect(kill(3, true)).toEqual([]);
    expect(kill(2, true)).toEqual([['progress', 'Given2 is dead. You killed him.']]);
  });
});

describe('telling the one who is sought', () => {
  it('makes some glad, who may set out themselves', () => {
    const { state, events } = say(talkTo(searching(), 2), 'wanted-maybe');
    expect(replyOf({ state, events })).toBe("Given1 is looking for me? She's alive? Where is she?");
    expect(goalEvents(events)).toEqual([['progress', 'Given2 knows that Given1 is looking for him, and is glad of it.']]);
    const told = say(state, 'tell-where').state;
    expect((told.contestants[2] as Npc).mind.goal).toEqual(goalOf('find', 1));
    expect(historyOf(told, 2)).toEqual(['glad-to-be-sought', 'changed-goal']);
    // It is easier to get them to come along, too.
    expect(outcomeOf(say(state, 'come-to-seeker'))).toBe('joins');
  });

  it('tells those who mourn the seeker that they are alive', () => {
    const { state } = say(talkTo(searching(everyone(), (draft) => undergo(draft, 2, 'death', 1)), 2), 'wanted-maybe');
    expect((state.contestants[2] as Npc).mind.experiences).toContainEqual(expect.objectContaining({ kind: 'knows-alive', who: 1, how: 'told' }));
  });

  it('is unwelcome to others, by what is between them', () => {
    const cold = { mind: { feelings: [{ toward: 1, affection: 5, trust: 0, fear: 0 }] } };
    const draft = searching([asker({}, 'ex'), sought(cold, 'ex')]);
    const { state, events } = say(talkTo(draft, 2), 'wanted-maybe');
    expect(replyOf({ state, events })).toBe("Given1. ...I don't want to be found. Not by her. Can you understand that?");
    expect(state.history.at(-1)).toMatchObject({ who: 2, type: 'would-not-be-found', with: [1, 0], reasons: [{ situation: 'bad-blood' }] });
    expect(linesOf(state)).toEqual(['respect-it', 'plead-for-seeker', 'thought-you-should-know', 'only-came-to-ask']);
  });
});

describe('how a goal ends', () => {
  /** Tell the one who asked. */
  const report = (draft: DraftState, ...lines: string[]) => say(talkTo(draft, 1), 'raise-goal', ...lines);
  const sees = (draft: DraftState) => linesOf(report(draft).state);

  it('fulfilled: with news that they are alive', () => {
    const draft = searching();
    nameOf(draft, 2);
    notice(draft, 2);
    follow(draft);
    const { state, events } = report(draft, 'tell-met');
    expect(goalEvents(events)).toEqual([['fulfilled', 'You told Given1 that Given2 is alive.']]);
    expect(firstGoal(state)).toMatchObject({ status: 'fulfilled', ending: { how: 'told-alive' } });
    expect(memoriesOf(state, 1)).toEqual(['helped']);
    expect(historyOf(state, 0)).toEqual(['promised-to-look', 'brought-word']);
    expect(withoutModifiers(state).at(-1)).toMatchObject({ who: 1, type: 'took-well', with: [0, 2], news: 'met' });
    // They go and look there.
    const { looked } = (state.contestants[1] as Npc).mind;
    expect(looked).toHaveLength(CONFIG.map.quadrants ** 2 - 1);
    expect(looked).not.toContainEqual({ x: 2, y: 3 });
  });

  it('fulfilled: with news that they do not want to be found', () => {
    const draft = searching([asker({}, 'ex'), sought({ mind: { feelings: [] } }, 'ex')]);
    const told = copyState(accept(step(say(talkTo(draft, 2), 'wanted-maybe').state, { type: 'walk-away' })));
    expect(sees(told)).toEqual(expect.arrayContaining(['tell-unwilling', 'tell-met']));
    const { state, events } = report(told, 'tell-unwilling');
    expect(firstGoal(state)).toMatchObject({ status: 'fulfilled', ending: { how: 'told-unwilling' } });
    expect(goalEvents(events)[0]?.[1]).toBe('You told Given1 that Given2 does not want to be found.');
  });

  it('fulfilled: with the news of a death, which each takes in their own way', () => {
    const tell = (more: Changes) => {
      const draft = searching(everyone(more));
      nameOf(draft, 2);
      follow(draft);
      die(draft, 2);
      follow(draft, [{ type: 'companion', contestantId: 0, otherId: 2, what: 'died', text: '' }]);
      expect(known(draft).at(-1)).toBe('Given2 is dead. You were there.');
      return report(draft, 'tell-dead');
    };
    const calm = tell({ traits: { empathy: 80, aggression: 30, determinism: 75, temptation: 90 } });
    expect(firstGoal(calm.state)).toMatchObject({ status: 'fulfilled', ending: { how: 'told-dead' } });
    expect(memoriesIn((calm.state.contestants[1] as Npc).mind).map(({ kind, who }) => [kind, who])).toEqual([['death', 2], ['helped', 0]]);
    const bitter = tell({ traits: { empathy: 20, aggression: 65, determinism: 10, temptation: 5 } });
    expect(memoriesOf(bitter.state, 1)).toEqual(['let-down']);
    expect(withoutModifiers(bitter.state).at(-1)).toMatchObject({ type: 'took-badly', news: 'dead' });
    expect(replyOf(bitter)).not.toBe(replyOf(calm));
  });

  it('failed: the player has to say that they killed them', () => {
    const draft = searching(everyone({ mind: { base: 'pacifist' } }), (one) => nameOf(one, 2));
    follow(draft);
    die(draft, 2, draft.time, 0);
    follow(draft, [{ type: 'you-killed', contestantId: 0, otherId: 2, weapon: null }]);
    expect(sees(draft)).not.toContain('tell-dead');
    const { state, events } = report(draft, 'tell-killed');
    expect(firstGoal(state)).toMatchObject({ status: 'failed', ending: { how: 'confessed' } });
    expect(outcomeOf({ state, events })).toBe('leaves');
    expect(memoriesOf(state, 1)).toEqual(['let-down']);
  });

  it('failed: they died first, and the one who asked knew', () => {
    const draft = searching();
    die(draft, 2);
    const me = draft.contestants[1] as Npc;
    draft.contestants[1] = { ...me, mind: { ...me.mind, experiences: [lived('death', HOUR, 2)] } };
    // The player hears of it from them.
    const start = report(draft);
    expect(goalEvents(start.events)).toEqual([['progress', 'Given2 is dead. Given1 knew already.']]);
    const { state } = say(start.state, 'share-loss');
    expect(firstGoal(state)).toMatchObject({ status: 'failed', ending: { how: 'died-first' } });
    expect(memoriesOf(state, 1)).toEqual(['helped']);
  });

  describe('when they mourn someone who is alive with an open collar', () => {
    const mourned = (setUp: (draft: DraftState) => void = () => {}, more: Changes = {}) =>
      searching(everyone(more), (draft) => {
        undergo(draft, 1, 'death', 2);
        draft.contestants[2] = { ...(draft.contestants[2] as Npc), collar: 'disarmed', collarOpenedAt: HOUR };
        setUp(draft);
      });
    const isMourning = (state: GameState) => !isBelievedAlive((state.contestants[1] as Npc).mind, 2);

    it('gives the player no word of a death, and lets them tell the truth', () => {
      const start = report(mourned());
      expect(goalEvents(start.events)).toEqual([]);
      expect(linesOf(start.state)).toContain('tell-alive');
      expect(linesOf(start.state)).not.toContain('share-loss');
      const { state, events } = say(start.state, 'tell-alive');
      expect(goalEvents(events)).toEqual([['fulfilled', 'You told Given1 that Given2 is alive.']]);
      expect(replyOf({ state, events })).toMatch(/^Alive\. /);
      expect(isMourning(state)).toBe(false);
    });

    it('can be told by a player who already told them of meeting', () => {
      const draft = mourned((one) => {
        nameOf(one, 2);
        notice(one, 2);
        follow(one);
        one.goals = one.goals.map((goal) => ({ ...goal, clues: goal.clues.map((clue) => ({ ...clue, isTold: true })) }));
      });
      expect(firstGoal(report(draft, 'tell-alive').state)).toMatchObject({ status: 'fulfilled', ending: { how: 'told-alive' } });
    });

    it('can be told after giving up, which stays so', () => {
      const { state, events } = report(mourned((draft) => void dropGoal(draft, 0)), 'tell-alive');
      expect(goalEvents(events)).toEqual([]);
      expect(firstGoal(state).status).toBe('dropped');
      expect(isMourning(state)).toBe(false);
    });

    it('stays open if they travel with the player', () => {
      const draft = mourned((one) => unite(one, [0, 1]), STILL);
      const talk = accept(step(roundTrip(draft), { type: 'talk-to', companion: 1 }));
      const { state } = say(talk, 'raise-goal', 'tell-alive');
      expect(firstGoal(state).status).toBe('open');
      expect(isMourning(state)).toBe(false);
    });
  });

  it('failed: the one who asked is dead, as soon as the player knows', () => {
    const draft = searching();
    die(draft, 1);
    expect(follow(draft)).toEqual([]);
    expect(firstGoal(draft).status).toBe('open');
    draft.time = DAY;
    expect(follow(draft)).toEqual([['failed', 'Given1 is dead. Nobody is waiting for word of Given2 any more.']]);
    const killed = searching();
    die(killed, 1, killed.time, 0);
    expect(follow(killed, [{ type: 'you-killed', contestantId: 0, otherId: 1, weapon: null }])).toHaveLength(1);
  });

  it('fulfilled without the player: they found each other', () => {
    const draft = searching(everyone(), (one) => unite(one, [1, 2]));
    expect(sees(draft)).toEqual(['share-joy', 'not-the-time', 'just-came-by']);
    expect(firstGoal(report(draft, 'share-joy').state)).toMatchObject({ status: 'fulfilled', ending: { how: 'found-alone' } });
  });

  it('dropped: to their face', () => {
    const trusting = report(searching(everyone({ traits: { empathy: 90, aggression: 25, determinism: 85, temptation: 100 } })), 'give-up-looking');
    expect(firstGoal(trusting.state).ending).toMatchObject({ how: 'dropped' });
    expect(memoriesOf(trusting.state, 1)).toEqual([]);
    const bitter = report(searching(everyone({ traits: { empathy: 60 } })), 'give-up-looking');
    expect(memoriesOf(bitter.state, 1)).toEqual(['let-down']);
    expect(replyOf(bitter)).toBe('You gave me your word. You gave me your word!');
  });

  it('dropped: without a word, until they ask', () => {
    const draft = searching();
    const result = step(draft, { type: 'drop-goal', goalId: 0 });
    if (!result.ok) throw new Error(result.reason);
    expect(goalEvents(result.events)).toEqual([['dropped', 'You gave up looking for Given2.']]);
    expect(result.state.time).toBe(draft.time);
    expect(memoriesOf(result.state, 1)).toEqual([]);
    expect(step(result.state, { type: 'drop-goal', goalId: 0 })).toMatchObject({ reason: 'out-of-reach' });
    expect(step(draft, { type: 'drop-goal', goalId: 7 })).toMatchObject({ reason: 'out-of-reach' });
    expect(step(draft, { type: 'drop-goal', goalId: '0' } as unknown as Action)).toMatchObject({ reason: 'invalid-action' });
    expect(step(talkTo(searching(), 1), { type: 'drop-goal', goalId: 0 })).toMatchObject({ reason: 'in-encounter' });
    const told = report(copyState(result.state), 'gave-up-looking');
    expect(memoriesOf(told.state, 1)).toEqual(['let-down']);
    expect(goalEvents(told.events)).toEqual([]);
  });

  it('stays open after a mere sighting, which is only told once, or when there is nothing to tell', () => {
    const draft = searching();
    expect(sees(draft)).toContain('tell-nothing');
    notice(draft, 3);
    follow(draft);
    expect(sees(draft)).toEqual(['tell-seen', 'give-up-looking', 'not-the-time', 'just-came-by']);
    const { state } = report(draft, 'tell-seen', 'leave-it-there');
    expect(firstGoal(state).status).toBe('open');
    expect(sees(copyState(state))).toContain('tell-nothing');
  });
});

describe('bringing them together', () => {
  /** The one who asked travels with the player, and the one they seek is face to face with them. */
  const reunion = (target: Changes = {}, kind: TieKind = 'friend') => {
    const draft = searching([asker(STILL, kind), sought({ position: HERE, ...target }, kind)]);
    unite(draft, [0, 1]);
    draft.encounter = { other: 2, stage: 'face-off', isWatched: false, cameToTalk: false, asked: [], fight: null };
    draft.meetings = [{ between: [0, 2], aware: [0, 2], hasLooked: true }];
    return draft;
  };

  it('is what happens when they meet, and both remember it', () => {
    const draft = reunion();
    expect(follow(draft)).toEqual([['fulfilled', 'Given1 and Given2 have found each other.']]);
    expect(firstGoal(draft)).toMatchObject({ ending: { how: 'reunited' }, sought: { id: 2 } });
    expect([1, 2].map((id) => memoriesOf(draft, id))).toEqual([['helped'], ['helped']]);
    expect(historyOf(draft, 1)).toContain('found-each-other');
    expect(historyOf(draft, 2)).toEqual(['glad-to-be-sought']);
  });

  it('ends their belief that the other is dead', () => {
    const draft = reunion();
    undergo(draft, 1, 'death', 2);
    undergo(draft, 2, 'death', 1);
    follow(draft);
    expect(isBelievedAlive((draft.contestants[1] as Npc).mind, 2)).toBe(true);
    expect((draft.contestants[2] as Npc).mind.experiences).toContainEqual(expect.objectContaining({ kind: 'knows-alive', who: 1, how: 'saw' }));
  });

  it('needs both of them there, awake and known to be there', () => {
    const spotted = reunion();
    spotted.encounter = { ...(spotted.encounter as NonNullable<GameState['encounter']>), stage: 'spotted' };
    const unseen = reunion();
    unseen.encounter = null;
    unseen.meetings = [];
    const asleep = reunion({ activity: { action: { type: 'sleep', hours: 5 }, startedAt: 0, endsAt: 9 * HOUR } });
    const apart = reunion({ position: { x: HERE.x + CONFIG.goals.reunionSteps + 1, y: HERE.y } });
    for (const draft of [spotted, unseen, asleep, apart]) expect(follow(draft)).toEqual([]);
    unseen.meetings = [{ between: [1, 2], aware: [1], hasLooked: true }];
    expect(follow(unseen)).toHaveLength(1);
  });

  it('leaves it to them who goes with whom', () => {
    const draft = reunion({ traits: { empathy: 85, aggression: 40, temptation: 90 } });
    follow(draft);
    const { state, events } = ((): { state: GameState; events: GameEvent[] } => {
      const result = step(roundTrip(draft), { type: 'flee' });
      if (!result.ok) throw new Error(result.reason);
      return result;
    })();
    expect(state.groups).toMatchObject([{ members: [1, 2] }]);
    expect(events.find((event) => event.type === 'companion')).toMatchObject({ what: 'parted', text: expect.stringMatching(/found who I needed/) });
    expect(state.companionNews).toEqual([]);
  });

  it('can be done against the wishes of one of them, who holds it against the player', () => {
    const draft = reunion({ mind: { feelings: [{ toward: 1, affection: -40, trust: -20, fear: 10 }] } }, 'ex');
    draft.encounter = { ...(draft.encounter as NonNullable<GameState['encounter']>), stage: 'talk', talk: newTalk('stranger') };
    draft.contestants[1] = { ...(draft.contestants[1] as Npc), position: FAR };
    const warned = copyState(say(roundTrip(draft), 'wanted-maybe').state);
    warned.contestants[1] = { ...(warned.contestants[1] as Npc), position: HERE };
    expect(follow(warned)).toEqual([['fulfilled', 'Given1 has found Given2, who does not look glad.']]);
    expect(memoriesOf(warned, 2)).toEqual(['gave-away']);
    warned.encounter = null;
    follow(warned);
    expect(warned.groups).toMatchObject([{ members: [0, 1] }]);
    expect(historyOf(warned, 2)).toContain('refused');
  });
});

describe('waiting for word', () => {
  it('is something only some can do, and they do stay around', () => {
    const ask = (more: Changes) => say(talking(everyone(more)), ...ASK, 'take-favour', 'wait-for-word');
    const restless = ask({ traits: { aggression: 60, determinism: 0 } });
    expect(replyOf(restless)).toMatch(/can't just sit here/);
    expect(restless.state.history.some(({ type, reasons }) => type === 'would-not-wait' && reasons.length > 0)).toBe(true);
    const calm = ask({ traits: { empathy: 60, aggression: 25, determinism: 85, temptation: 70 }, items: [FOOD, FOOD, FOOD, FOOD, FOOD] });
    expect(replyOf(calm)).toMatch(/for a day/);
    expect(firstGoal(calm.state).told[2]).toBe('Given1 said she would stay around F6 until day 2.'.replace('F6', areaOfHere));

    const next = (changes: Partial<GameState>, position: Position) => {
      const draft = copyState({ ...calm.state, ...changes });
      const me = { ...(draft.contestants[1] as Npc), position };
      draft.contestants[1] = me;
      return decide(viewOf(draft, 1), me.mind, { a: 1, b: 2, c: 3, d: 4 });
    };
    expect(next({}, HERE)).toMatchObject({ action: { type: 'rest' }, mind: { waiting: { position: HERE } } });
    expect(next({}, { x: HERE.x + 6, y: HERE.y })).toMatchObject({ action: { type: 'move', direction: 'west' } });
    const until = (calm.state.contestants[1] as Npc).mind.waiting?.until as number;
    expect(next({ time: until }, HERE).mind.waiting).toBeNull();
  });
  const areaOfHere = `${'ABCDEFGH'.charAt(Math.floor(HERE.x / 16))}${Math.floor(HERE.y / 16) + 1}`;
});

describe('several goals', () => {
  it('are kept apart, also when they are about the same person', () => {
    const second = person(5, { sex: 'male', age: 60, position: FAR, ties: [{ kind: 'friend', with: 2 }], mind: { goal: goalOf('find', 2) } });
    const draft = searching([...everyone(), second]);
    takeOn(draft, 5);
    expect(goalsView(draft).map(({ asker: by, sought: who }) => [by.name, who.name, who.relation])).toEqual([
      ['Given1', 'Given2', 'her brother'],
      ['Given5', 'Given2', 'his friend'],
    ]);
    const first = say(talkTo(draft, 2), 'wanted-maybe');
    expect(replyOf(first)).toContain('Given5');
    // The other can be brought up later in the same conversation, or in the next.
    const next = talkTo(copyState({ ...first.state, encounter: null }), 2);
    expect(replyOf(say(next, 'wanted-known'))).toContain('Given1');
    dropGoal(draft, 0);
    expect(goalsView(draft).map(({ status }) => status)).toEqual(['dropped', 'open']);
  });
});

describe('talking about it with a companion', () => {
  it('works like with anyone, except that they go on together', () => {
    const draft = scene(everyone(STILL));
    unite(draft, [0, 1]);
    const talk = (state: GameState, ...lines: string[]) => say(accept(step(state, { type: 'talk-to', companion: 1 })), ...lines);
    const taken = talk(roundTrip(draft), 'what-next', 'offer-help', 'take-favour');
    expect(outcomeOf(taken)).toBe('stays');
    expect(firstGoal(taken.state)).toMatchObject({ status: 'open', asker: { isWithYou: true } });
    const later = copyState(taken.state);
    nameOf(later, 2);
    notice(later, 2);
    follow(later);
    // The search is not over before they have found each other.
    const { state } = talk(later, 'raise-goal', 'tell-met', 'leave-it-there');
    expect(firstGoal(state).status).toBe('open');
    expect(linesOf(talk(state, 'raise-goal').state)).toContain('give-up-looking');
  });
});

describe('a companion who asks the player for food', () => {
  const ask = () => {
    const draft = scene([person(1, { nourishedUntil: 0 })], { items: [FOOD] });
    unite(draft, [0, 1]);
    considerOthers(draft, 1);
    return draft;
  };
  const wait = CONFIG.social.playerAnswerHours * HOUR;

  it('remembers it if they get none', () => {
    const draft = ask();
    draft.time += wait - 1;
    considerOthers(draft, 1);
    expect(memoriesOf(draft, 1)).toEqual([]);
    draft.time += 1;
    considerOthers(draft, 1);
    considerOthers(draft, 1);
    expect(memoriesOf(draft, 1)).toEqual(['refused-food']);
    expect(draft.history.filter(({ type }) => type === 'refused-food')).toMatchObject([{ who: 0, with: [1] }]);
  });

  it('does not if they do', () => {
    const result = say(accept(step(roundTrip(ask()), { type: 'talk-to', companion: 1 })), 'feed-companion');
    const draft = copyState(result.state);
    draft.time += 2 * wait;
    considerOthers(draft, 1);
    expect(memoriesOf(draft, 1)).toEqual(['gave-last-food']);
    expect(historyOf(draft, 0)).not.toContain('refused-food');
  });
});

describe('the goals in replays', () => {
  it('play back exactly', { timeout: 60_000 }, () => {
    const scenarios = SCENARIOS.map(({ id }) => id).filter((id) => id.includes('seeker') || id.includes('news'));
    expect(scenarios).toHaveLength(3);
    for (const scenario of scenarios) {
      const options = { scenario, contestants: 12 } as const;
      let state = createGame(5, options);
      let replay = startReplay({ commit: 'a', isDirty: false }, 5, options, state);
      const act = (action: Action) => {
        state = accept(step(state, action));
        replay = recordAction(replay, action, state);
      };
      if (state.encounter) {
        act({ type: 'talk' });
        for (let i = 0; i < 6 && conversationView(state); i++) act({ type: 'say', line: linesOf(state)[0] as string });
      }
      if (state.goals[0]?.ending === null && !state.encounter) act({ type: 'drop-goal', goalId: 0 });
      const parsed = parseReplay(JSON.stringify(replay));
      if (!parsed.ok) throw new Error(parsed.error);
      const playback = playReplay(parsed.replay);
      expect(playback.divergence).toBeNull();
      expect(playback.state).toStrictEqual(state);
      expect(roundTrip(state)).toStrictEqual(state);
    }
  });
});
