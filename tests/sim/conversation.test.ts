import { describe, expect, it } from 'vitest';
import { playRun, talkingPolicy } from '../../scripts/player.ts';
import {
  companionsView,
  CONFIG,
  conversationView,
  createGame,
  encounterChoices,
  type Mind,
  parseReplay,
  playReplay,
  recordAction,
  startReplay,
  step,
  type Action,
  type Contestant,
  type ContestantId,
  type DraftState,
  type GameState,
  type ScenarioId,
  type TalkOutcome,
} from '../../src/sim/index.ts';
import { memoriesOf } from '../../src/sim/memories.ts';
import { tellCompanionNews } from '../../src/sim/companions.ts';
import { lineFor, newTalk, nodeOf, weighAsking } from '../../src/sim/conversation.ts';
import { factsOf, insistenceWith, relationOf } from '../../src/sim/facts.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { separate, unite } from '../../src/sim/groups.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { leave } from '../../src/sim/social/leaving.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { goalOf } from '../../src/sim/staging/basics.ts';
import { copyState } from '../../src/sim/step.ts';
import { accept, FOOD, lived, playerOf, roundTrip, WEAPON } from './helpers.ts';
import { ASLEEP, arrive, HERE, HOUR, linesOf, noticed, outcomeOf, person, replyOf, say, scene, STILL, talking, type Changes, type Npc, type Said } from './people.ts';

const WARM: Changes = { traits: { empathy: 95, aggression: 35, determinism: 65, temptation: 35 }, mind: { goal: goalOf('company') } };
const WARY: Changes = { traits: {  }, items: [FOOD], mind: { goal: goalOf('leave', null, 'answers') } };
const COLD: Changes = { traits: { empathy: 0, aggression: 65, determinism: 35, temptation: 0 }, items: [FOOD], mind: { goal: goalOf('survive') } };

const groupOf = (state: GameState) => state.groups.find(({ members }) => members.includes(0));

describe('talking', () => {
  it('begins with what they say, and goes on with the line that was picked', () => {
    const { state } = arrive(scene([person(1, { ...WARM, ...STILL })]), 0, noticed(0, 1));
    expect(conversationView(state)).toBeNull();
    const start = accept(step(state, { type: 'talk' }));
    expect(conversationView(start)).toMatchObject({ otherId: 1, isCompanion: false, exchanges: 0, says: "Oh. Hello. It's all right, I'm not going to run." });
    const next = say(start, 'just-talk');
    expect(next.events).toEqual([{
      type: 'said', contestantId: 0, otherId: 1, line: 'just-talk', text: 'Easy. I only want to talk.', reply: "Good. I'd rather talk than run. So, what is it?",
    }]);
    expect(conversationView(next.state)).toMatchObject({ exchanges: 1, says: replyOf(next) });
    // The older questions can still be asked in between, and leave the conversation where it is.
    const asked = accept(step(next.state, { type: 'ask-seen' }));
    expect(asked.encounter?.talk).toMatchObject({ node: 'know', news: { kind: 'nothing' } });
    expect(linesOf(asked)).not.toContain('ask-their-news');
  });

  it('comes with a name from everyone who joins, if the player does not know it yet', () => {
    const ask = (setUp?: (draft: DraftState) => void) => say(talking([person(1, WARM), person(2, WARM)], {}, setUp), 'just-talk', 'ask-early');
    const alone = ask();
    expect(outcomeOf(alone)).toBe('joins');
    expect(alone.events.map(({ type }) => type)).toEqual(['said', 'told-name', 'talk-over', 'encounter-over']);
    expect(alone.events[1]).toMatchObject({ otherId: 1, name: { given: 'Given1' } });
    expect(replyOf(alone)).toBe("Yes. Gladly. I was hoping somebody would ask. I'm Given1, by the way.");
    expect(companionsView(alone.state).map(({ name }) => name?.given)).toEqual(['Given1']);

    const known = ask((draft) => void (draft.acquaintances = [{ id: 1, isNamed: true }]));
    expect(known.events.map(({ type }) => type)).not.toContain('told-name');
    expect(replyOf(known)).toBe('Yes. Gladly. I was hoping somebody would ask.');

    const both = say(talking([person(1, WARM), person(2, WARM)], {}, (draft) => unite(draft, [1, 2])), 'just-talk', 'ask-early-all');
    expect(outcomeOf(both)).toBe('joins');
    expect(both.events.filter(({ type }) => type === 'told-name')).toMatchObject([{ otherId: 1 }, { otherId: 2 }]);
    expect(replyOf(both)).toMatch(/I'm Given1, by the way\. And this is Given2\.$/);
    expect(companionsView(both.state).every(({ name }) => name !== null)).toBe(true);
  });

  it('only takes lines that apply, by id', () => {
    const state = talking([person(1)]);
    for (const line of ['nonsense', 'lower-weapon', 'killed-nobody', '', undefined, null]) {
      expect(step(state, { type: 'say', line } as Action)).toMatchObject({ ok: false, reason: 'not-a-choice' });
    }
    expect(step({ ...state, encounter: null }, { type: 'say', line: 'just-talk' })).toMatchObject({ reason: 'no-encounter' });
    // A line that is there but not among those shown is fine, so that replays survive new lines.
    const crowded = talking([person(1, { nourishedUntil: 0 })], { items: [FOOD, WEAPON] }, (draft) => {
      draft.encounter = { ...(draft.encounter as NonNullable<GameState['encounter']>), isWatched: true };
    });
    expect(linesOf(crowded)).toEqual(['share-food', 'lower-weapon', 'ask-now', 'just-talk']);
    expect(step(crowded, { type: 'say', line: 'was-watching' }).ok).toBe(true);
  });

  it('changes how they feel, once for each line', () => {
    const feeling = (state: GameState) => feelingToward((state.contestants[1] as Npc).mind, 0, state.time);
    const state = talking([person(1)]);
    const { state: after } = say(state, 'show-hands');
    expect(feeling(after).trust).toBeGreaterThan(feeling(state).trust);
    expect(after.encounter?.talk?.moved.trust).toBe(feeling(after).trust);
    const again = { ...after, encounter: state.encounter, talks: [{ with: 1, time: 0, outcome: 'parted', said: ['show-hands'], moved: { affection: 0, trust: 0, fear: 0 } }] } as const;
    expect(feeling(say(again, 'show-hands').state)).toEqual(feeling(after));
  });

  it('can bring food along, which is a kindness and nothing more', () => {
    const hungry = person(1, { ...COLD, items: [], nourishedUntil: 0 });
    const { state, events } = say(talking([hungry], { items: [FOOD, FOOD] }), 'share-food');
    expect(events).toMatchObject([{ type: 'said', line: 'share-food' }, { type: 'gave-food' }]);
    expect(state.contestants.map(({ items }) => items.length)).toEqual([1, 1]);
    expect(memoriesOf((state.contestants[1] as Npc).mind)).toMatchObject([{ kind: 'shared-food', who: 0 }]);
    expect(state.encounter?.talk?.node).toBe('know');
  });

  it('never holds any text in the state, so that rewriting it breaks no replay', () => {
    const { state } = say(talking([person(1)]), 'just-talk', 'ask-goal');
    expect(state.encounter?.talk).toEqual({
      tree: 'stranger', node: 'goal', said: ['just-talk', 'ask-goal'], moved: { affection: 0, trust: 3, fear: 0 }, news: null, obstacle: null,
    });
  });
});

describe('what the player knows', () => {
  const brother = { kind: 'family', with: 2 } as const;
  const seeker = (more: Changes = {}) => person(1, { ...more, ties: [brother], mind: { goal: goalOf('find', 2) } });
  const sought = person(2, { sex: 'male', age: 41, position: { x: 80, y: 80 }, ties: [{ kind: 'family', with: 1 }] });
  const at = { x: 2 * 16 + 3, y: 3 * 16 + 3 };
  const askForGoal = (setUp?: (draft: DraftState) => void) => say(talking([seeker(), sought], {}, setUp), 'just-talk', 'ask-goal').state;
  const textOf = (state: GameState, id: string) => conversationView(state)?.lines.find((line) => line.id === id)?.text;

  it('is only offered when it is true, with the real place and day', () => {
    const none = askForGoal();
    expect(conversationView(none)?.says).toBe('...My brother. A man of about 40. Have you seen him?');
    expect(linesOf(none)).toContain('not-seen-them');
    expect(linesOf(none)).not.toContain('saw-them');

    const contact = (noticedBy: number[]) => (draft: DraftState) => void draft.contacts.push({ between: [0, 2], noticedBy, position: at, time: HOUR });
    const seen = askForGoal(contact([0]));
    expect(textOf(seen, 'saw-them')).toBe('I saw a man of about 40 in C4, today.');
    expect(linesOf(seen)).not.toContain('not-seen-them');
    // He noticed the player, but not the other way round.
    expect(linesOf(askForGoal(contact([2])))).not.toContain('saw-them');

    const heard = askForGoal((draft) => void (draft.heard = [{ who: 2, from: 3, position: at, time: HOUR }]));
    expect(textOf(heard, 'heard-of-them')).toBe('I heard of a man of about 40. C4, today.');
    const thanked = say(seen, 'saw-them');
    expect(replyOf(thanked)).toMatch(/^C4\./);
  });

  it('comes from what others say, too', () => {
    const teller = person(1, { traits: { empathy: 100, aggression: 40, determinism: 35, temptation: 35 } });
    const state = talking([teller, sought], {}, (draft) => void draft.contacts.push({ between: [1, 2], noticedBy: [1], position: at, time: HOUR }));
    const told = say(state, 'just-talk', 'ask-their-news');
    expect(replyOf(told)).toBe("I saw a man of about 40 in C4, today. That's all I know.");
    expect(told.state.heard).toEqual([{ who: 2, from: 1, position: at, time: HOUR }]);
  });

  it('includes who they have killed, and who started it', () => {
    const kills = (attacker: number, victim: number) => (draft: DraftState) => {
      draft.fights.push({ between: [attacker, victim], position: HERE, time: 0, isSurprise: false, turns: 3, end: 'death', by: 0 });
    };
    const lines = (setUp?: (draft: DraftState) => void) => linesOf(say(talking([person(1)], {}, setUp), 'just-talk', 'ask-goal', 'understand').state);
    expect(lines()).toEqual(['killed-nobody', 'will-not-say', 'have-you']);
    expect(lines(kills(3, 0))).toEqual(['killed-attackers', 'will-not-say', 'have-you', 'ask-instead']);
    expect(lines(kills(0, 3))).toEqual(['killed-others', 'will-not-say', 'have-you', 'ask-instead']);
  });

  it('is matched by them: nobody speaks of the dead as alive', () => {
    const mourner = seeker();
    const experiences = [lived('death', HOUR, 2)];
    const feelings = [{ toward: 2, affection: 80, trust: 60, fear: 0 }];
    const state = talking([{ ...mourner, mind: { ...mourner.mind, experiences, feelings } }, { ...sought, health: 0, death: { cause: 'killed', time: HOUR } }]);
    const { state: after } = say(state, 'just-talk', 'ask-goal');
    expect(conversationView(after)?.says).toBe("My brother is dead. ...I don't know what I'm for now.");
    expect(textOf(after, 'sorry-for-loss')).toBe("I'm sorry about your brother.");
  });

  it('makes a killing hard to forgive', () => {
    const dead = { ...sought, health: 0, death: { cause: 'killed', time: HOUR, by: 0 } } as const;
    const over = (mind: Partial<Mind>, traits: Changes['traits'] = {}) => {
      const one = seeker({ traits });
      const state = talking([{ ...one, mind: { ...one.mind, ...mind } }, dead]);
      return say(say(state, 'just-talk', 'ask-goal').state, 'i-killed-them');
    };
    expect(outcomeOf(over({ base: 'pacifist' }))).toBe('leaves');
    const attack = over({ base: 'ordinary' }, { empathy: 20, aggression: 75, determinism: 65 });
    expect(outcomeOf(attack)).toBe('attacks');
    expect(attack.events.map(({ type }) => type)).toEqual(['said', 'talk-over', 'encounter', 'fight-started']);
    expect(replyOf(attack)).toBe('You killed him. You killed him!');
    expect(attack.state.encounter).toMatchObject({ stage: 'fight', fight: { between: [1, 0], isSurprise: false } });
    expect(attack.state.encounter?.talk).toBeUndefined();
  });

  it('calls people what they are to each other', () => {
    const me = (age: number) => person(1, { age, ties: [brother] });
    const him = person(2, { sex: 'male', age: 40 });
    expect([38, 18, 62].map((age) => relationOf(me(age), him))).toEqual(['my brother', 'my father', 'my son']);
    expect(relationOf(person(1), him)).toBe('someone I trusted');
  });
});

describe('asking someone to join', () => {
  it('is up to them, and what was said counts for a lot', () => {
    const friend = say(talking([person(1, WARM)]), 'ask-now');
    expect(outcomeOf(friend)).toBe('joins');
    expect(friend.events.at(-1)).toMatchObject({ type: 'encounter-over', how: 'parted' });
    expect(groupOf(friend.state)).toEqual({ members: [0, 1], leader: 0 });
    expect(friend.state.history.find(({ type }) => type === 'joined')).toMatchObject({ who: 1, with: [0] });

    const wary = talking([person(1, WARY)]);
    expect(outcomeOf(say(wary, 'ask-now'))).toBe('not-yet');
    const kind = say(wary, 'show-hands', 'ask-goal', 'understand', 'killed-nobody', 'ask-watch');
    expect(outcomeOf(kind)).toBe('joins');
    const reasons = kind.state.history.find(({ type }) => type === 'joined')?.reasons;
    expect(reasons).toContainEqual({ type: 'situation', situation: 'what-was-said', about: 0 });

    const cold = say(talking([person(1, COLD)]), 'ask-now');
    expect(outcomeOf(cold)).toBe('refuses');
    expect(cold.state.history.at(-1)).toMatchObject({ who: 1, type: 'refused', with: [0] });
  });

  it('can be tried again after a while, and they remember', () => {
    const { state } = say(talking([person(1, WARY)]), 'ask-now');
    expect(state.talks).toMatchObject([{ with: 1, outcome: 'not-yet', said: ['ask-now'] }]);
    expect(state.history.at(-1)).toMatchObject({ who: 1, type: 'put-off', with: [0] });
    const hours = CONFIG.encounters.conversation.askAgainHours['not-yet'] * HOUR;
    const [asked] = state.talks as [GameState['talks'][number]];
    const later = (since: number) =>
      talking([person(1, WARY)], {}, (draft) => {
        Object.assign(draft, { talks: state.talks, acquaintances: state.acquaintances, time: asked.time + since });
      });
    expect(insistenceWith(later(hours - 1), 1)).toEqual({ isInsisting: true, isWarned: false });
    expect(insistenceWith(later(hours), 1)).toEqual({ isInsisting: false, isWarned: false });
    expect(linesOf(later(hours - 1))).toContain('ask-again');
    expect(linesOf(later(hours))).toContain('ask-again');
    expect(conversationView(later(hours))?.says).toMatch(/not yet/);
    const weigh = (one: GameState) => weighAsking(one, one.contestants[1] as Npc, newTalk('stranger')).score;
    const before = { ...later(hours), talks: [{ ...asked, moved: { affection: 10, trust: 10, fear: 0 } }] };
    expect(weigh(before)).toBeGreaterThan(weigh(later(hours)));
  });

  it('takes no more than three, and the consent of everyone', () => {
    const { maxGroup } = CONFIG.social;
    expect(maxGroup).toBe(3);
    const company = (party: ContestantId[], theirs: ContestantId[], third: Changes = WARM) =>
      say(
        talking([person(1, WARM), person(2, third), person(3, WARM)], {}, (draft) => {
          if (party.length > 1) unite(draft, party);
          if (theirs.length > 1) unite(draft, theirs);
        }),
        'ask-now',
      );
    const all = company([0], [1, 2]);
    expect([outcomeOf(all), groupOf(all.state)?.members]).toEqual(['joins', [0, 1, 2]]);
    const third = company([0, 2], [1]);
    expect([outcomeOf(third), groupOf(third.state)?.members]).toEqual(['joins', [0, 1, 2]]);

    const crowd = company([0, 2], [1, 3]);
    expect([outcomeOf(crowd), replyOf(crowd)]).toEqual(['refuses', expect.stringMatching(/too many/)]);
    const cold: Changes = { ...COLD, mind: { ...COLD.mind, feelings: [{ toward: 0, affection: -80, trust: -80, fear: 0 }, { toward: 1, affection: -80, trust: -80, fear: 0 }] } };
    const theirs = company([0], [1, 2], cold);
    expect([outcomeOf(theirs), replyOf(theirs)]).toEqual(['refuses', expect.stringMatching(/not only up to me/)]);
    const yours = company([0, 2], [1], cold);
    expect([outcomeOf(yours), replyOf(yours)]).toEqual(['refuses', expect.stringMatching(/not wanted/)]);
    expect(yours.state.history).toContainEqual(expect.objectContaining({ who: 2, type: 'refused', with: [1] }));
    expect(groupOf(yours.state)?.members).toEqual([0, 2]);
  });
});

describe('how they are taking it', () => {
  const hintAt = (conversation: number, changes: Changes) => {
    const { stats } = person(0);
    return conversationView(talking([person(1, changes)], { stats: { ...stats, conversation } }))?.hint;
  };

  it('is clearer the better the player is at Conversation, and never a number', () => {
    const { clearHintsFrom, vagueHintsFrom } = CONFIG.encounters.conversation;
    const different = (skill: number) => new Set([WARM, WARY, COLD].map((one) => hintAt(skill, one))).size;
    expect(different(vagueHintsFrom - 1)).toBe(1);
    expect(different(vagueHintsFrom)).toBe(3);
    expect(hintAt(clearHintsFrom, WARM)).not.toBe(hintAt(clearHintsFrom - 1, WARM));
    for (const skill of [1, 5, 10]) expect(hintAt(skill, WARM)).not.toMatch(/[0-9{}]/);
  });
});

/** Go through the tree in every way there is, up to an amount. */
function everyPath(start: GameState, visit: (before: GameState, after: Said, line: string) => void): number {
  let ends = 0;
  const walk = (state: GameState, depth: number) => {
    expect(depth).toBeLessThanOrEqual(5);
    for (const id of linesOf(state)) {
      const said = say(state, id);
      visit(state, said, id);
      if (said.state.encounter?.talk) walk(said.state, depth + 1);
      else ends++;
    }
  };
  walk(start, 1);
  return ends;
}

describe('every way through', () => {
  const scenarios = ['talk-frightened', 'talk-friendly', 'talk-hard', 'talk-grieving'] as const satisfies readonly ScenarioId[];

  it('ends with an outcome and a reason, and nothing the player says is false', { timeout: 60_000 }, () => {
    const outcomes = new Set<string>();
    const kinds: Partial<Record<TalkOutcome, string>> = {
      joins: 'joined', 'not-yet': 'put-off', refuses: 'refused', leaves: 'walked-off', attacks: 'attacked', parted: 'talked',
    };
    for (const scenario of scenarios) {
      const start = createGame(3, { scenario, contestants: 6 });
      const ends = everyPath(start, (before, after, line) => {
        const other = before.encounter?.other as ContestantId;
        const said = after.events.find((event) => event.type === 'said');
        checkClaim(before, line, said?.text as string);
        const outcome = outcomeOf(after);
        expect(outcome === undefined).toBe(Boolean(after.state.encounter?.talk));
        if (outcome === undefined) return;
        outcomes.add(outcome);
        expect(after.state.talks.at(-1)).toMatchObject({ with: other, outcome });
        const entry = after.state.history.slice(before.history.length).find(({ who, type }) => who === other && type === kinds[outcome]);
        expect(entry?.reasons.length, `${scenario}: ${outcome}`).toBeGreaterThan(0);
        expect(entry?.with).toContain(0);
      });
      expect(ends).toBeGreaterThan(20);
    }
    for (const outcome of ['joins', 'not-yet', 'refuses', 'parted']) expect(outcomes).toContain(outcome);
  });

  it('can end in an attack by someone hard who is pushed too far', () => {
    const touchy = person(1, { traits: { empathy: 30, aggression: 65, determinism: 95, temptation: 25 }, items: [FOOD], mind: { value: 'own-life', goal: goalOf('survive', null, 'home') } });
    const state = talking([touchy]);
    expect(factsOf(state, 1, null).manner).toBe('hard');
    expect(outcomeOf(say(state, 'show-hands'))).toBe('attacks');
  });
});

/** The things that lines claim, checked in another way than their conditions do. */
function checkClaim(state: GameState, line: string, text: string): void {
  const me = playerOf(state);
  const kills = state.contestants.filter(({ death }) => death?.by === 0);
  const isArmed = me.items.some(({ kind }) => kind === 'weapon');
  const claims: Record<string, boolean> = {
    'lower-weapon': isArmed,
    'show-hands': !isArmed,
    'killed-nobody': kills.length === 0,
    'killed-attackers': kills.length > 0 && state.fights.filter(({ by, end }) => by === 0 && end === 'death').every(({ between }) => between[0] !== 0),
    'killed-others': kills.length > 0,
    'share-food': me.items.some(({ kind }) => kind === 'food'),
    'was-watching': state.encounter?.isWatched === true,
    'give-own-name': text === `I'm ${me.name.given}.`,
    'ask-their-name': !state.acquaintances.some(({ id, isNamed }) => id === state.encounter?.other && isNamed),
  };
  const target = (state.contestants[state.encounter?.other as number] as Npc).mind.goal?.target;
  const isAbout = ({ between, noticedBy }: GameState['contacts'][number]) => between.includes(target as number) && noticedBy.includes(0);
  if (line === 'saw-them' || line === 'companion-seen') claims[line] = state.contacts.some(isAbout);
  if (line === 'not-seen-them') {
    const base = state.sites.find(({ kind }) => kind === 'base')?.position ?? { x: 0, y: 0 };
    const isFar = ({ x, y }: { x: number; y: number }) => Math.abs(x - base.x) + Math.abs(y - base.y) > CONFIG.encounters.baseRange;
    claims[line] = !state.contacts.some((contact) => isAbout(contact) && isFar(contact.position));
  }
  if (line === 'heard-of-them' || line === 'companion-heard') claims[line] = state.heard.some(({ who }) => who === target);
  if (line in claims) expect(claims[line], `${line}: ${text}`).toBe(true);
}

describe('travelling with a companion', () => {
  const start = createGame(2, { scenario: 'with-companion' });
  const id = companionsView(start)[0]?.id as ContestantId;

  it('lasts through a night, and can be talked about and ended', { timeout: 60_000 }, () => {
    let state = start;
    const act = (action: Action) => {
      const result = step(state, action);
      if (!result.ok) throw new Error(`${action.type}: ${result.reason}`);
      ({ state } = result);
      return result;
    };
    // Others may turn up. They are not what this is about.
    const settle = () => {
      for (let i = 0; state.encounter && i < 60; i++) {
        const choices = encounterChoices(state);
        act(choices.find(({ type }) => type === 'flee' || type === 'hide' || type === 'walk-away') ?? (choices[0] as Action));
      }
    };
    while (state.time < 14 * HOUR) {
      act({ type: 'rest' });
      settle();
    }
    while (state.time < 25 * HOUR) {
      act({ type: 'sleep', hours: 4 });
      settle();
    }
    const [companion] = companionsView(state);
    expect(companion).toMatchObject({ id, doing: expect.anything() });
    // They follow the player about.
    for (let i = 0; i < 40 && !companionsView(state)[0]?.canTalk; i++) {
      act({ type: 'rest' });
      settle();
    }
    expect(act({ type: 'talk-to', companion: id }).events).toMatchObject([{ type: 'agreed-to-talk', otherId: id }]);
    expect(conversationView(state)).toMatchObject({ isCompanion: true, otherId: id });
    const [how, thanks] = [act({ type: 'say', line: 'how-are-you' }), act({ type: 'say', line: 'thank-companion' })];
    expect(how.events).toMatchObject([{ type: 'said' }]);
    expect(outcomeOf(thanks)).toBe('stays');
    expect(groupOf(state)?.members).toContain(id);

    for (let i = 0; i < 40 && !companionsView(state)[0]?.canTalk; i++) act({ type: 'rest' });
    act({ type: 'talk-to', companion: id });
    const over = act({ type: 'say', line: 'part-ways' });
    expect(outcomeOf(over)).toBe('parts');
    expect(over.events.some(({ type }) => type === 'companion')).toBe(false);
    expect(companionsView(state)).toEqual([]);
    expect(state.history).toContainEqual(expect.objectContaining({ who: id, type: 'parted', with: [0], reasons: [{ type: 'situation', situation: 'they-ended-it', about: 0 }] }));
  });

  it('means that they come along', () => {
    let state = start;
    const away = () => companionsView(state)[0]?.distance ?? Number.POSITIVE_INFINITY;
    const from = playerOf(state).position;
    for (let i = 0; i < 24 && !state.encounter; i++) {
      const steps = (['east', 'south', 'west', 'north'] as const).map((direction) => step(state, { type: 'move', direction }));
      const [best] = steps.filter((one) => one.ok).sort((a, b) => far(b.state, from) - far(a.state, from));
      if (best) ({ state } = best);
    }
    expect(far(state, from)).toBeGreaterThan(3);
    expect(away()).toBeLessThanOrEqual(CONFIG.npc.nearPlayerSteps);
  });
  const far = (state: GameState, { x, y }: { x: number; y: number }) => Math.abs(playerOf(state).position.x - x) + Math.abs(playerOf(state).position.y - y);

  it('is only possible to talk about while they are near and awake', () => {
    const near = scene([person(1, STILL), person(2, STILL)]);
    unite(near, [0, 1]);
    const talkTo = (state: GameState, companion: unknown) => step(state, { type: 'talk-to', companion } as Action);
    expect(talkTo(near, 1).ok).toBe(true);
    expect(talkTo(near, 2)).toMatchObject({ reason: 'out-of-reach' });
    expect(talkTo(near, '1')).toMatchObject({ reason: 'invalid-action' });
    for (const changes of [ASLEEP, { position: { x: HERE.x + CONFIG.npc.nearPlayerSteps + 1, y: HERE.y } }]) {
      const off = scene([person(1, { ...STILL, ...changes })]);
      unite(off, [0, 1]);
      expect(talkTo(off, 1)).toMatchObject({ reason: 'out-of-reach' });
      expect(companionsView(off)[0]?.canTalk).toBe(false);
    }
  });

  /** A group of the player and person 1, and maybe others. */
  function group(members: Npc[], player: Partial<Contestant> = {}): DraftState {
    const draft = scene(members, player);
    unite(draft, [0, ...members.map((one) => one.id)]);
    return draft;
  }
  const newsOf = (draft: DraftState) => tellCompanionNews(draft).map((event) => (event.type === 'companion' ? event.what : event.type));

  it('tells the player what they could notice, and no more', () => {
    const after = (player: Partial<Contestant>, how: 'parted' | 'slipped-away' | 'stole-food', other: Changes = {}) => {
      const draft = group([person(1, other)], player);
      leave(draft, 1, how, [], how === 'stole-food' ? 0 : undefined);
      return newsOf(draft);
    };
    expect(after({}, 'parted')).toEqual(['parted']);
    expect(after(ASLEEP, 'parted')).toEqual(['gone']);
    expect(after({}, 'parted', { position: { x: 90, y: 90 } })).toEqual(['gone']);
    expect(after(ASLEEP, 'slipped-away')).toEqual(['gone']);
    expect(after(ASLEEP, 'stole-food')).toEqual(['stole-food']);
    // It was somebody else's food, and nobody saw it happen.
    const three = group([person(1), person(2, { items: [FOOD] })], ASLEEP);
    leave(three, 1, 'stole-food', [], 2);
    expect(newsOf(three)).toEqual(['gone']);
    expect(three.companionNews).toEqual([]);
  });

  it('gives the player no modifiers, as they have no mind', () => {
    const draft = group([person(1)], ASLEEP);
    leave(draft, 1, 'slipped-away', []);
    expect(draft.history.map(({ who, type }) => `${who} ${type}`)).toEqual(['1 slipped-away']);
  });

  it('can end in theft at night, by the rules that hold for anyone', () => {
    const plan = { type: 'stole-food', reasons: [] } as const;
    const draft = group([person(1, { mind: { plan } })], { ...ASLEEP, items: [FOOD, FOOD] });
    considerOthers(draft, 1);
    expect(groupOf(draft)).toBeUndefined();
    expect(draft.contestants.map(({ items }) => items.length)).toEqual([0, 2]);
    expect(newsOf(draft)).toEqual(['stole-food']);
  });

  it('has them ask for food without ever taking it for granted', () => {
    const draft = group([person(1, { nourishedUntil: 0 })], { items: [FOOD] });
    considerOthers(draft, 1);
    considerOthers(draft, 1);
    expect(newsOf(draft)).toEqual(['hungry']);
    expect(playerOf(draft).items).toHaveLength(1);
  });

  it('does not let strangers into the group unasked, but their family', () => {
    const together = (kind: 'partner' | 'friend') => {
      const tie = (one: ContestantId): Changes => ({ ...WARM, ties: [{ kind, with: one }], mind: { feelings: [{ toward: one, affection: 70, trust: 60, fear: 0 }] } });
      const draft = group([person(1, tie(2))]);
      draft.contestants.push(person(2, tie(1)));
      meet(draft, [1, 2], [1, 2]);
      return draft;
    };
    expect(groupOf(together('friend'))?.members).toEqual([0, 1]);
    const kin = together('partner');
    expect(groupOf(kin)).toEqual({ members: [0, 1, 2], leader: 0 });
    expect(newsOf(kin)).toEqual(['brought']);
  });

  it('means a warning from whoever keeps watch', () => {
    const killer = person(2, {
      traits: { empathy: 10, aggression: 100, determinism: 95, temptation: 80 },
      items: [WEAPON],
      mind: { value: 'own-life', goal: goalOf('survive') },
    });
    const attacked = (companion: Changes) => {
      const draft = group([person(1, { ...companion, mind: { base: 'pacifist' } })], ASLEEP);
      draft.contestants.push(killer);
      draft.time = 5 * 24 * HOUR + 2 * HOUR;
      const always = ({ encounter, meetings }: DraftState) =>
        encounter?.stage === 'fight' && meetings.some(({ between, aware }) => between.join() === '1,2' && aware.includes(1) === (companion !== ASLEEP));
      return arrive(draft, 2, always).state.encounter?.fight?.isSurprise;
    };
    expect(attacked(STILL)).toBe(false);
    expect(attacked(ASLEEP)).toBe(true);
  });

  it('leaves the others together when the player is gone', () => {
    const draft = copyState(group([person(1), person(2)]));
    separate(draft, 0);
    expect(draft.groups).toMatchObject([{ members: [1, 2] }]);
  });
});

describe('replays', () => {
  it('play conversations back exactly, and tell when a line no longer exists', () => {
    const options = { scenario: 'talk-friendly', contestants: 12 } as const;
    let state = createGame(5, options);
    let replay = startReplay({ commit: 'a', isDirty: false }, 5, options, state);
    while (state.encounter?.talk) {
      const action = { type: 'say', line: linesOf(state).at(-1) as string } as const;
      state = accept(step(state, action));
      replay = recordAction(replay, action, state);
    }
    const parsed = parseReplay(JSON.stringify(replay));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(playReplay(parsed.replay)).toMatchObject({ divergence: null });
    expect(playReplay(parsed.replay).state).toStrictEqual(state);
    const renamed = { ...replay, actions: [{ type: 'say', line: 'gone' } as const, ...replay.actions.slice(1)] };
    expect(playReplay(renamed).divergence).toMatchObject({ firstBad: 1, rejected: 'not-a-choice' });
  });

  it('hold for whole runs of a player who talks to everyone', { timeout: 100_000 }, () => {
    const seen = new Set<string>();
    const outcomes = ['joins', 'not-yet', 'refuses', 'argued'];
    // Arguments are rare, so after the first few it goes on at a seed that had one when this was written.
    const seeds = [1, 2, 3, 4, 5, 6, 7, ...Array.from({ length: 40 }, (_, i) => 285 + i)];
    for (const seed of seeds) {
      if (seed > 7 && outcomes.every((outcome) => seen.has(outcome))) break;
      const steps = [...playRun(seed, { policy: talkingPolicy })];
      for (const { before, action, after, events } of steps) {
        expect(after.companionNews).toEqual([]);
        for (const event of events) {
          if (event.type === 'talk-over') seen.add(event.outcome);
          if (event.type === 'companion') seen.add(event.what);
          if (event.type === 'said') checkClaim(before, event.line, event.text);
        }
        if (action.type === 'say') expect(lineFor(before, action.line)).not.toBeNull();
        expect(groupOf(after)?.members.length ?? 1).toBeLessThanOrEqual(CONFIG.social.maxGroup);
        if (after.encounter?.talk) expect('lines' in nodeOf(after.encounter.talk)).toBe(true);
      }
      expect(steps.at(-1)?.after.outcome).not.toBeNull();
      if (seed > 1) continue;
      let state = roundTrip((steps[0] as (typeof steps)[number]).before);
      for (const { action } of steps) state = roundTrip(accept(step(state, action)));
      expect(state).toStrictEqual(steps.at(-1)?.after);
    }
    expect([...seen]).toEqual(expect.arrayContaining(outcomes));
  });
});
