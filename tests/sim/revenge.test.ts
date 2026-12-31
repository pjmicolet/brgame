import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createGame,
  encounterView,
  quadrantAt,
  simulateGame,
  type Contestant,
  type ContestantId,
  type DraftState,
  type Fight,
  type GameState,
  type Goal,
  type Memory,
  type Mind,
  type Position,
  type Revenge,
  type Wrong,
  type WrongKind,
} from '../../src/sim/index.ts';
import { isBelievedAlive, memoriesOf } from '../../src/sim/memories.ts';
import { end, meetPlayer } from '../../src/sim/encounters.ts';
import { concludeFight, fightItOut } from '../../src/sim/fight.ts';
import { feelingToward } from '../../src/sim/feelings.ts';
import { unite } from '../../src/sim/groups.ts';
import { createItem } from '../../src/sim/items.ts';
import { undergo } from '../../src/sim/lives.ts';
import { decide, viewOf } from '../../src/sim/npc.ts';
import { exchangeNews } from '../../src/sim/revenge/asking.ts';
import { witnessKilling } from '../../src/sim/revenge/witnessing.ts';
import { bearingTo, noteFound } from '../../src/sim/revenge/leads.ts';
import { pursueRevenge } from '../../src/sim/revenge/pursuing.ts';
import { considerAvenging, takeStock, weighRevenge } from '../../src/sim/revenge/taking-up.ts';
import { considerOthers } from '../../src/sim/social/considering.ts';
import { meet } from '../../src/sim/social/meeting.ts';
import { createRng } from '../../src/sim/rng.ts';
import { weighAttacking } from '../../src/sim/violence.ts';
import { deepFreeze, FOOD } from './helpers.ts';
import { ASLEEP, HERE, HOUR, person, scene, type Changes, type Npc } from './people.ts';

const RULES = CONFIG.revenge;
const SIZE = 16;
const wants = (kind: Goal['kind'], target: ContestantId | null = null): Goal => ({ kind, target });
const BOLD: Changes = { traits: { bold: 90 }, mind: { value: 'own-life', goal: wants('survive') } };
const mindOf = (state: GameState, id: ContestantId) => state.contestants[id]?.mind as Mind;
const typesOf = ({ history }: GameState, who?: ContestantId) =>
  history.filter((entry) => who === undefined || entry.who === who).map(({ type }) => type);
const entryOf = ({ history }: GameState, type: string) => history.find((entry) => entry.type === type);
const inQuadrant = (x: number, y: number): Position => ({ x: x * SIZE + 8, y: y * SIZE + 8 });
const memory = (kind: Memory['kind'], time: number, who: ContestantId | null): Memory => ({ kind, who, time, count: 1 });
const change = (draft: DraftState, id: ContestantId, changes: Partial<Contestant>) => {
  draft.contestants[id] = { ...(draft.contestants[id] as Contestant), ...changes };
};
const wronged = (kind: WrongKind = 'hurt', more: Partial<Wrong> = {}): Wrong => ({
  kind,
  victim: null,
  harm: 40,
  wasAttacked: true,
  time: HOUR,
  position: HERE,
  toldBy: null,
  ...more,
});
const after = (changes: Partial<Revenge> = {}): Revenge => ({
  wrong: wronged(),
  since: HOUR,
  stage: 'hunting',
  armUntil: null,
  setOutAt: HOUR,
  heading: null,
  cameBy: null,
  newsAt: HOUR,
  lead: null,
  areas: [],
  spots: [],
  foundAt: null,
  isConfronting: false,
  ...changes,
});
/** Someone who is after 2. */
const hunter = (revenge: Partial<Revenge> = {}, { mind, ...rest }: Changes = {}, id = 1): Npc =>
  person(id, { traits: { bold: 90 }, ...rest, mind: { value: 'own-life', goal: wants('score', 2), revenge: after(revenge), ...mind } });

/** A fight that 2 had with 1, in which 1 lost so much health. */
const fightOf = (health: number, between: [ContestantId, ContestantId] = [2, 1]): Fight => ({
  between, isSurprise: false, turns: 4, inHand: [null, null], hasPleaded: [false, false], offer: null, harm: [{ by: 2, to: 1, health }],
});
function hurt(health: number, me: Changes = BOLD, setUp: (draft: DraftState) => void = () => {}): DraftState {
  const draft = scene([person(1, me), person(2)]);
  setUp(draft);
  undergo(draft, 1, 'attacked', 2);
  takeStock(draft, fightOf(health));
  return draft;
}

describe('taking up revenge', () => {
  it('needs serious harm', () => {
    expect(mindOf(hurt(RULES.harmPercent - 1), 1).revenge).toBeNull();
    const draft = hurt(RULES.harmPercent);
    expect(mindOf(draft, 1)).toMatchObject({ goal: wants('score', 2), revenge: { stage: 'recovering', wrong: { kind: 'hurt', harm: RULES.harmPercent } } });
    expect(typesOf(draft, 1)).toEqual(expect.arrayContaining(['took-up-revenge', 'changed-goal']));
    expect(entryOf(draft, 'took-up-revenge')).toMatchObject({ with: [2], wrong: 'hurt' });
    expect(entryOf(draft, 'took-up-revenge')?.reasons.length).toBeGreaterThan(0);
  });

  it('is likelier for the bold, the worse it was, and if the other started it', () => {
    const score = (bold: number, wrong: Partial<Wrong> = {}) => weighRevenge(person(1, { ...BOLD, traits: { bold } }), 2, wronged('hurt', wrong), HOUR).score;
    expect(score(80)).toBeGreaterThan(score(50));
    expect(score(80, { harm: 60 })).toBeGreaterThan(score(80, { harm: 40 }));
    expect(score(80)).toBeGreaterThan(score(80, { wasAttacked: false }));
  });

  it('is not for the timid, who are afraid instead', () => {
    const wrong = wronged('hurt', { harm: 95 });
    const by = (bold: number) => weighRevenge(person(1, { ...BOLD, traits: { bold } }), 2, wrong, HOUR);
    expect(by(RULES.timidBelow - 1)).toMatchObject({ isYes: false, reasons: [{ trait: 'bold', isHigh: false }] });
    expect(by(RULES.timidBelow).reasons).not.toEqual(by(RULES.timidBelow - 1).reasons);
    const draft = hurt(90, { ...BOLD, traits: { bold: 10 } });
    expect(mindOf(draft, 1).revenge).toBeNull();
    expect(feelingToward(mindOf(draft, 1), 2, draft.time).fear).toBeGreaterThan(0);
  });

  it('does not follow a fight that ended in peace', () => {
    const draft = scene([person(1, BOLD), person(2)]);
    undergo(draft, 1, 'attacked', 2);
    undergo(draft, 1, 'made-peace', 2);
    takeStock(draft, fightOf(60));
    expect(mindOf(draft, 1).revenge).toBeNull();
  });

  it('is taken up by those who refuse to kill as well', () => {
    expect(mindOf(hurt(70, { ...BOLD, traits: { bold: 95 }, mind: { value: 'no-killing', goal: wants('truth') } }), 1).goal).toEqual(wants('score', 2));
  });

  it('gives way to living for someone else, unless that was their own family', () => {
    for (const goal of [wants('protect', 3), wants('home')]) {
      const me: Changes = { ...BOLD, mind: { value: 'family', goal }, ties: [{ kind: 'partner', with: 3 }, { kind: 'friend', with: 4 }] };
      expect(mindOf(hurt(80, me), 1).goal).toEqual(goal);
      const avenge = (victim: ContestantId) => {
        const draft = scene([person(1, me), person(2), person(3), person(4)]);
        undergo(draft, 1, 'killed-companion', 2);
        considerAvenging(draft, 1, victim, 2, null);
        return mindOf(draft, 1).goal;
      };
      expect(avenge(4)).toEqual(goal);
      expect(avenge(3)).toEqual(wants('score', 2));
    }
  });

  it('is for one person at a time, and only a graver wrong comes before it', () => {
    const start = (kind: WrongKind) => {
      const draft = scene([hunter({ wrong: wronged(kind) }, { ties: [{ kind: 'family', with: 5 }] }), person(2), person(3), person(4), person(5)]);
      undergo(draft, 1, 'killed-companion', 3);
      return draft;
    };
    const avenge = (kind: WrongKind, victim: ContestantId) => {
      const draft = start(kind);
      considerAvenging(draft, 1, victim, 3, null);
      return draft;
    };
    expect(mindOf(avenge('hurt', 4), 1)).toMatchObject({ goal: wants('score', 3), revenge: { wrong: { kind: 'killed-companion', victim: 4 } } });
    expect(typesOf(avenge('hurt', 4), 1)).toEqual(['gave-up-revenge', 'changed-goal', 'took-up-revenge']);
    expect(mindOf(avenge('killed-companion', 4), 1).goal.target).toBe(2);
    expect(mindOf(avenge('killed-companion', 5), 1).goal.target).toBe(3);
    expect(mindOf(avenge('killed-kin', 5), 1).goal.target).toBe(2);
  });
});

describe('knowing who did it', () => {
  const near = { x: HERE.x + 2, y: HERE.y };
  /** 2 kills 3, while 1, who is a friend of 3, is about. */
  function kill(me: Changes, isAware = true): DraftState {
    const draft = scene([person(1, { ...BOLD, position: near, ties: [{ kind: 'friend', with: 3 }], ...me }), person(2), person(3), person(4)]);
    if (isAware) draft.meetings = [{ between: [1, 3], aware: [1], hasLooked: true }];
    witnessKilling(draft, 3, 2, []);
    change(draft, 3, { health: 0, death: { cause: 'killed', by: 2, time: draft.time } as Contestant['death'] });
    return draft;
  }

  it('takes having seen it', () => {
    const { sight } = CONFIG.social;
    const seen = kill({ position: { x: HERE.x + sight, y: HERE.y } });
    expect(memoriesOf(mindOf(seen, 1))).toContainEqual(expect.objectContaining({ kind: 'killed-dear', who: 2 }));
    expect(mindOf(seen, 1).goal).toEqual(wants('score', 2));
    expect(seen.killings).toMatchObject([{ victim: 3, by: 2, knownTo: [2, 1] }]);
    for (const unseen of [kill({}, false), kill(ASLEEP), kill({ position: { x: HERE.x + sight + 1, y: HERE.y } })]) {
      expect(unseen.killings).toMatchObject([{ knownTo: [2] }]);
      expect(mindOf(unseen, 1).revenge).toBeNull();
      expect(memoriesOf(mindOf(unseen, 1)).some(({ kind }) => kind === 'killed-dear')).toBe(false);
    }
  });

  it('or being told by someone who has, and not just hearing of the death', () => {
    const open: Changes = { traits: { trusting: 95, honest: 95, loyal: 50, generous: 90 }, position: near };
    const draft = kill({ position: near }, false);
    undergo(draft, 1, 'death', 3);
    exchangeNews(draft, 1, 4);
    expect(mindOf(draft, 1).revenge).toBeNull();
    draft.contestants[4] = { ...person(4, open) };
    draft.killings = draft.killings.map((one) => ({ ...one, knownTo: [2, 4] }));
    exchangeNews(draft, 1, 4);
    expect(entryOf(draft, 'learned-who')).toMatchObject({ who: 1, with: [4, 2, 3], reasons: [{ situation: 'told-by', about: 4 }] });
    expect(mindOf(draft, 1)).toMatchObject({ goal: wants('score', 2), revenge: { wrong: { toldBy: 4 }, lead: { from: 4 } } });
    expect(draft.killings[0]?.knownTo).toEqual([2, 4, 1]);
  });

  it('holds in whole runs: nobody is after someone without knowing what they did', () => {
    for (const seed of [21, 22, 23]) {
      const { history, killings, fights } = deepFreeze(simulateGame(seed));
      for (const { who, with: [target, victim], wrong, time } of history.filter(({ type }) => type === 'took-up-revenge')) {
        if (victim !== undefined) expect(killings.find((one) => one.victim === victim && one.by === target)?.knownTo).toContain(who);
        else if (wrong === 'hurt') expect(fights.some((one) => one.time === time)).toBe(true);
        else expect(wrong).toBe('stole-food');
      }
    }
  });
});

describe('getting ready', () => {
  const FIT = RULES.fitPercent;
  const pursue = (revenge: Partial<Revenge>, me: Changes = {}, time = 2 * HOUR) => {
    const draft = scene([hunter({ stage: 'recovering', setOutAt: null, ...revenge }, me), person(2, { position: { x: 60, y: 40 } })]);
    draft.time = time;
    pursueRevenge(draft, 1);
    return draft;
  };
  const armed = { items: [createItem('knife')] };

  it('waits until they are fit enough', () => {
    expect(mindOf(pursue({}, { ...armed, health: FIT - 1 }), 1).revenge?.stage).toBe('recovering');
    const draft = pursue({}, { ...armed, health: FIT });
    expect(mindOf(draft, 1).revenge).toMatchObject({ stage: 'hunting', setOutAt: draft.time });
    expect(entryOf(draft, 'set-out')).toMatchObject({ who: 1, with: [2], reasons: [{ situation: 'badly-hurt' }, { situation: 'fit-again' }] });
  });

  it('includes looking for a weapon for a while, unless they refuse to kill', () => {
    const { armHours } = RULES;
    const draft = pursue({});
    expect(mindOf(draft, 1).revenge).toMatchObject({ stage: 'arming', armUntil: draft.time + armHours * HOUR });
    expect(mindOf(pursue({}, { mind: { value: 'no-killing' } }), 1).revenge?.stage).toBe('hunting');
    const until = 5 * HOUR;
    expect(mindOf(pursue({ stage: 'arming', armUntil: until }, {}, until - 1), 1).revenge?.stage).toBe('arming');
    expect(entryOf(pursue({ stage: 'arming', armUntil: until }, {}, until), 'set-out')?.reasons).toContainEqual({ type: 'situation', situation: 'no-weapon-found', about: null });
    expect(entryOf(pursue({ stage: 'arming', armUntil: until }, armed), 'set-out')?.reasons).toContainEqual({ type: 'situation', situation: 'well-armed', about: null });
  });

  it('keeps them away from the other until then', () => {
    const willing = (stage: Revenge['stage']) => {
      const draft = scene([hunter({ stage }), person(2)]);
      return weighAttacking(draft, draft.contestants[1] as Npc, draft.contestants[2] as Contestant).score;
    };
    expect(willing('hunting')).toBeGreaterThan(willing('recovering'));
  });
});

describe('finding someone', () => {
  it('goes by a direction only if they are more than two quadrants away', () => {
    const from = inQuadrant(3, 3);
    expect(RULES.nearQuadrants).toBe(2);
    for (const [x, y] of [[3, 3], [5, 3], [5, 5], [1, 1], [3, 1], [1, 5]] as const) expect(bearingTo(from, inQuadrant(x, y))).toBeNull();
    expect(bearingTo(from, inQuadrant(6, 3))).toBe('east');
    expect(bearingTo(from, inQuadrant(0, 5))).toBe('west');
    expect(bearingTo(from, inQuadrant(4, 0))).toBe('north');
    expect(bearingTo(from, inQuadrant(1, 6))).toBe('south');
    // The edges of a quadrant, not steps, are what counts.
    expect(bearingTo({ x: 3 * SIZE, y: 40 }, { x: 6 * SIZE - 1, y: 40 })).toBeNull();
    expect(bearingTo({ x: 4 * SIZE - 1, y: 40 }, { x: 6 * SIZE, y: 40 })).toBe('east');
  });

  /** What 1 decides and knows, with 2 at such a place. */
  function choose(target: Position, revenge: Partial<Revenge> = {}, me: Position = inQuadrant(1, 1)) {
    const draft = scene([hunter(revenge, { position: me, items: [FOOD, createItem('knife')] }), person(2, { position: target })]);
    considerOthers(draft, 1);
    const view = viewOf(draft, 1);
    const { action, mind } = decide(view, mindOf(draft, 1), createRng(5, 0));
    return { view, action, mind };
  }

  it('never lets the exact place get into what they decide', () => {
    const far = [inQuadrant(5, 1), inQuadrant(7, 3), { x: 6 * SIZE + 1, y: 2 }, inQuadrant(6, 5)].map((place) => choose(place));
    for (const choice of far) expect(choice).toEqual(far[0]);
    expect(far[0]?.mind.revenge?.heading).toBe('east');
    expect(far[0]?.mind.route).toMatch(/^e/i);
    // Close by, but out of sight, they do not even get that.
    const near = [inQuadrant(3, 1), inQuadrant(3, 3), inQuadrant(1, 3), inQuadrant(2, 3)].map((place) => choose(place));
    for (const choice of near) expect(choice).toEqual(near[0]);
    expect(near[0]?.mind.revenge?.heading).toBeNull();
  });

  it('never leads into a danger zone, or one that is about to be', () => {
    // A wall of zones, and nothing but zones to the east.
    const column = (x: number) => Array.from({ length: 8 }, (_, y) => ({ x, y }));
    for (const [zones, revenge] of [
      [{ active: column(2), announced: [] }, {}],
      [{ active: [], announced: [2, 3, 4, 5, 6, 7].flatMap(column) }, {}],
      [{ active: [{ x: 2, y: 1 }], announced: [] }, { lead: { position: inQuadrant(2, 1), time: HOUR, from: 3, isChecked: false } }],
    ] as const) {
      for (const target of [inQuadrant(5, 1), inQuadrant(2, 1)]) {
        const draft = scene([hunter(revenge, { position: inQuadrant(1, 1), items: [FOOD, createItem('knife')] }), person(2, { position: target })]);
        draft.zones = zones;
        const deadly = [...zones.active, ...zones.announced];
        change(draft, 1, { mind: { ...mindOf(draft, 1), newsDay: 1, announcement: { ...mindOf(draft, 1).announcement, isMissed: false } } });
        for (let i = 0; i < 40; i++) {
          considerOthers(draft, 1);
          const { action, mind } = decide(viewOf(draft, 1), mindOf(draft, 1), draft.rng);
          change(draft, 1, { mind });
          if (action.type !== 'move') continue;
          const { x, y } = (draft.contestants[1] as Contestant).position;
          const steps = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] } as const;
          const [dx, dy] = steps[action.direction as keyof typeof steps];
          const position = { x: x + dx, y: y + dy };
          change(draft, 1, { position });
          expect(deadly).not.toContainEqual(quadrantAt(position));
        }
      }
    }
  });

  it('gets them there from far away, and gives them the direction again if the other gets away', () => {
    const draft = scene([hunter({ stage: 'hunting' }, { position: inQuadrant(0, 1) }), person(2, { position: inQuadrant(3, 1) })]);
    pursueRevenge(draft, 1);
    expect(mindOf(draft, 1).revenge?.heading).toBe('east');
    change(draft, 1, { position: inQuadrant(1, 1) });
    pursueRevenge(draft, 1);
    expect(mindOf(draft, 1).revenge).toMatchObject({ heading: null, cameBy: 'east' });
    change(draft, 2, { position: inQuadrant(1, 6) });
    pursueRevenge(draft, 1);
    expect(mindOf(draft, 1).revenge?.heading).toBe('south');
  });

  it('follows the latest lead, and does not go through the same area twice in a row', () => {
    const lead = { position: inQuadrant(2, 1), time: HOUR, from: 3, isChecked: false };
    const { mind } = choose(inQuadrant(3, 3), { lead });
    const end = [...mind.route].reduce(({ x, y }, letter) => ({
      x: x + (letter.toLowerCase() === 'e' ? 1 : letter.toLowerCase() === 'w' ? -1 : 0),
      y: y + (letter.toLowerCase() === 's' ? 1 : letter.toLowerCase() === 'n' ? -1 : 0),
    }), inQuadrant(1, 1));
    // The first step has been taken off already.
    expect(Math.abs(end.x - lead.position.x) + Math.abs(end.y - lead.position.y)).toBeLessThanOrEqual(1);
    const { mind: next } = choose(inQuadrant(3, 3), { areas: [quadrantAt(inQuadrant(1, 1))] });
    expect(quadrantAt(next.revenge?.spots.at(-1) as Position)).not.toEqual(quadrantAt(inQuadrant(1, 1)));
  });

  it('is noted once they notice the other', () => {
    const draft = scene([hunter({ lead: { position: HERE, time: 2 * HOUR, from: 3, isChecked: false } }), person(2)]);
    noteFound(draft, 1, 3);
    expect(draft.history).toEqual([]);
    noteFound(draft, 1, 2);
    expect(entryOf(draft, 'found-target')).toMatchObject({ who: 1, with: [2], reasons: [{ situation: 'told-by', about: 3 }, { situation: 'badly-hurt' }] });
    expect(mindOf(draft, 1).revenge?.foundAt).toBe(draft.time);
  });
});

describe('asking after someone', () => {
  const OPEN: Changes = { traits: { trusting: 95, honest: 95, generous: 90, bold: 50 } };
  const seenAt = { x: 60, y: 44 };
  function ask(other: Changes = OPEN, setUp: (draft: DraftState) => void = () => {}, revenge: Partial<Revenge> = {}) {
    const draft = scene([hunter(revenge), person(2, { position: { x: 60, y: 60 } }), person(3, other)]);
    draft.time = 10 * HOUR;
    draft.contacts = [{ between: [2, 3], noticedBy: [3], position: seenAt, time: 9 * HOUR }];
    setUp(draft);
    exchangeNews(draft, 1, 3);
    return draft;
  }

  it('gets the truth about where they were last seen', () => {
    const draft = ask();
    expect(draft.inquiries).toEqual([{
      by: 1, about: 2, asked: 3, time: draft.time, answer: 'lead', hasTold: true, heardBy: [], position: draft.contestants[1]?.position,
      looks: { sex: 'female', apparentAge: 30, condition: 'unhurt', weapon: null },
    }]);
    expect(mindOf(draft, 1).revenge?.lead).toEqual({ position: seenAt, time: 9 * HOUR, from: 3, isChecked: false });
    expect(typesOf(draft)).toEqual(['asked-about', 'got-lead']);
    expect(draft.history.every(({ reasons }) => reasons.length > 0)).toBe(true);
  });

  it('gets nothing from those who did not see them, or too long ago', () => {
    const limit = CONFIG.encounters.newsHours * HOUR;
    const seen = (noticedBy: ContestantId[], ago: number) =>
      ask(OPEN, (draft) => {
        draft.time = 50 * HOUR;
        draft.contacts = [{ between: [2, 3], noticedBy, position: seenAt, time: draft.time - ago }];
      }).inquiries[0]?.answer;
    expect(seen([2], HOUR)).toBe('nothing');
    expect(seen([3], limit)).toBe('lead');
    expect(seen([3], limit + 1)).toBe('nothing');
  });

  it('gets no answer from companions of the other, or from the suspicious', () => {
    const loyal = ask(OPEN, (draft) => void unite(draft, [2, 3]));
    expect(loyal.inquiries[0]?.answer).toBe('refused');
    expect(entryOf(loyal, 'kept-quiet')).toMatchObject({ who: 3, with: [1], reasons: [{ situation: 'cares-about', about: 2 }] });
    expect(ask({ traits: { trusting: 2, honest: 5 } }).inquiries[0]?.answer).toBe('refused');
  });

  it('is only done close by, by those who have set out, and not again soon', () => {
    expect(ask(OPEN, undefined, { heading: 'north' }).inquiries).toEqual([]);
    expect(ask(OPEN, undefined, { stage: 'arming' }).inquiries).toEqual([]);
    expect(ask(ASLEEP).inquiries).toEqual([]);
    const draft = ask();
    draft.time += RULES.askAgainHours * HOUR - 1;
    exchangeNews(draft, 1, 3);
    expect(draft.inquiries).toHaveLength(1);
    draft.time += 1;
    exchangeNews(draft, 1, 3);
    expect(draft.inquiries).toHaveLength(2);
  });

  it('may bring out that they are dead, which settles it', () => {
    const draft = ask(OPEN, (state) => {
      change(state, 2, { health: 0, death: { cause: 'killed', by: 9, time: HOUR } as Contestant['death'] });
      undergo(state, 3, 'death', 2);
    });
    expect(draft.inquiries[0]?.answer).toBe('dead');
    considerOthers(draft, 1);
    expect(entryOf(draft, 'settled-score')).toMatchObject({ who: 1, with: [2], reasons: [{ memory: 'death', of: 2 }] });
    expect(mindOf(draft, 1).revenge).toBeNull();
  });

  describe('whose name was read out over an open collar', () => {
    /** The one asked believes it. */
    const askMourner = (setUp: (draft: DraftState) => void) => {
      const draft = ask(OPEN, (state) => {
        change(state, 2, { collar: 'disarmed', collarOpenedAt: HOUR });
        undergo(state, 3, 'death', 2);
        setUp(state);
      });
      return { answer: draft.inquiries[0]?.answer, isMourned: !isBelievedAlive(mindOf(draft, 1), 2) };
    };
    const knowBetter = (draft: DraftState) => undergo(draft, 1, 'knows-alive', 2, { how: 'saw' });

    it('does not talk them out of what they saw', () => {
      expect(askMourner(knowBetter)).toEqual({ answer: 'lead', isMourned: false });
    });

    it('is believed if they did not know better', () => {
      expect(askMourner(() => {})).toEqual({ answer: 'dead', isMourned: true });
    });

    it('is believed if they have really died since', () => {
      const died = askMourner((draft) => {
        knowBetter(draft);
        change(draft, 2, { health: 0, death: { cause: 'killed', by: 9, time: 9 * HOUR } });
      });
      expect(died).toEqual({ answer: 'dead', isMourned: true });
    });
  });
});

describe('those who refuse to kill', () => {
  const peaceful: Changes = { mind: { value: 'no-killing' }, traits: { bold: 90, generous: 90 } };

  it('have it out face to face, and leave it at that', () => {
    const draft = scene([hunter({}, peaceful), person(2, { traits: { bold: 20, generous: 95, honest: 95 } })]);
    meet(draft, [1, 2], [1], fightItOut);
    expect(typesOf(draft, 1)).toEqual(['found-target', 'confronted', 'settled-score', 'changed-goal']);
    expect(draft.fights).toEqual([]);
    expect(entryOf(draft, 'settled-score')?.reasons).toEqual([{ type: 'situation', situation: 'had-it-out', about: 2 }]);
  });

  it('come up to the player, which looks like any other meeting', () => {
    const me = { ...hunter({}, peaceful), position: HERE };
    const draft = scene([{ ...me, mind: { ...me.mind, goal: wants('score', 0) } }], { position: HERE });
    draft.meetings = [{ between: [0, 1], aware: [0, 1], hasLooked: true }];
    const events = meetPlayer(draft, 1);
    expect(events.length).toBeGreaterThan(0);
    expect(typesOf(draft, 1)).toContain('confronted');
    expect(typesOf(draft, 1)).not.toContain('attacked');
    expect(JSON.stringify([events, encounterView(draft)])).not.toMatch(/score|revenge|confront/);
    end(draft, 'you-left' as Parameters<typeof end>[1]);
    expect(entryOf(draft, 'settled-score')).toMatchObject({ who: 1, with: [0] });
  });
});

describe('an end to it', () => {
  const at = (revenge: Partial<Revenge>, hours: number, more = 0, me: Changes = {}) => {
    const draft = scene([hunter(revenge, me), person(2, { position: { x: 60, y: 60 } })]);
    draft.time = hours * HOUR + more;
    pursueRevenge(draft, 1);
    return draft;
  };

  it('comes after so long without any lead', () => {
    const { noLeadHours, huntHours, recoverHours } = RULES;
    const cases = [
      ['no-lead', noLeadHours, { newsAt: 0, setOutAt: 0 }],
      ['long-hunt', huntHours, { newsAt: huntHours * HOUR, setOutAt: 0 }],
      ['never-recovered', recoverHours, { since: 0, setOutAt: null, stage: 'recovering' }],
    ] as const;
    for (const [situation, hours, revenge] of cases) {
      const me = { health: situation === 'never-recovered' ? 30 : 100 };
      expect(mindOf(at(revenge, hours, 0, me), 1).revenge).not.toBeNull();
      const draft = at(revenge, hours, 1, me);
      expect(entryOf(draft, 'gave-up-revenge')).toMatchObject({ with: [2], reasons: [{ situation, about: 2 }] });
      expect(mindOf(draft, 1)).toMatchObject({ revenge: null });
      expect(mindOf(draft, 1).goal.kind).not.toBe('score');
    }
  });

  it('comes when they waste away or lose all hope', () => {
    const { wastingPercent } = RULES;
    const starving = (health: number) => at({}, 2, 0, { health, mind: { isStarving: true } });
    expect(mindOf(starving(wastingPercent), 1).revenge).not.toBeNull();
    expect(entryOf(starving(wastingPercent - 1), 'gave-up-revenge')?.reasons).toEqual([{ type: 'need', need: 'hungry' }]);
    expect(entryOf(at({}, 2, 0, { mind: { outlook: 'give-up' } }), 'gave-up-revenge')?.reasons).toEqual([{ type: 'outlook', outlook: 'give-up' }]);
  });

  it('comes with peace, and only another wrong starts it again', () => {
    const draft = scene([hunter(), person(2)]);
    undergo(draft, 1, 'made-peace', 2);
    takeStock(draft, { ...fightOf(0), harm: [] });
    expect(entryOf(draft, 'settled-score')?.reasons).toEqual([memory('made-peace', draft.time, 2)].map(({ kind, who, time }) => ({ type: 'memory', memory: kind, of: who, time })));
    draft.time += HOUR;
    considerOthers(draft, 1);
    expect(mindOf(draft, 1).revenge).toBeNull();
    change(draft, 1, { mind: { ...mindOf(draft, 1), goal: wants('survive') } });
    undergo(draft, 1, 'attacked', 2);
    takeStock(draft, fightOf(80));
    expect(mindOf(draft, 1).revenge).toMatchObject({ stage: 'recovering' });
  });

  it('is not when the other gets away from them: they know where that was', () => {
    const draft = scene([hunter(), person(2)]);
    concludeFight(draft, { ...fightOf(0), harm: [] }, { end: 'flight', by: 2 } as Parameters<typeof concludeFight>[2]);
    expect(mindOf(draft, 1).revenge).toMatchObject({ stage: 'hunting', newsAt: draft.time, lead: { position: HERE, isChecked: true } });
  });
});

describe('whole runs', () => {
  const STEPS = ['took-up-revenge', 'set-out', 'asked-about', 'got-lead', 'found-target', 'confronted', 'settled-score', 'gave-up-revenge', 'learned-who'];
  const runs = [31, 32, 33, 34].map((seed) => deepFreeze(simulateGame(seed)));

  it('give a reason for every step, in an order that makes sense', () => {
    let hunts = 0;
    for (const { history } of runs) {
      expect(history.filter(({ type, reasons }) => STEPS.includes(type) && reasons.length === 0)).toEqual([]);
      const state = new Map<ContestantId, { target: ContestantId; isOut: boolean }>();
      for (const { who, type, with: [target] } of history) {
        if (type === 'took-up-revenge') {
          hunts++;
          state.set(who, { target: target as ContestantId, isOut: false });
        } else if (type === 'set-out') {
          expect(state.get(who)?.target).toBe(target);
          state.set(who, { target: target as ContestantId, isOut: true });
        } else if (['got-lead', 'found-target', 'confronted'].includes(type)) {
          expect(state.get(who)).toEqual({ target, isOut: true });
        } else if (type === 'settled-score' || type === 'gave-up-revenge') state.delete(who);
      }
    }
    expect(hunts).toBeGreaterThan(8);
  });

  it('are the same for the same seed', () => {
    expect(simulateGame(31)).toEqual(runs[0]);
  });

  it('have no hunts that outlast their limits', () => {
    for (const { contestants, time } of runs) {
      for (const { mind, death } of contestants) {
        if (!mind?.revenge?.setOutAt) continue;
        const hours = ((death?.time ?? time) - mind.revenge.setOutAt) / HOUR;
        // They think of it between one thing and the next, the longest of which is a night's sleep.
        expect(hours).toBeLessThanOrEqual(RULES.huntHours + 12);
      }
    }
  });

  it('can start with someone who is after the player already', () => {
    const state = createGame(2, { scenario: 'hunted-far' });
    const [me] = state.contestants.filter(({ mind }) => mind?.revenge && mind.goal.target === 0) as Npc[];
    expect(me?.mind.revenge?.heading).not.toBeNull();
  });
});
