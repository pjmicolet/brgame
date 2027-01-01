import { describe, expect, it } from 'vitest';
import {
  companionsView,
  createGame,
  encounterView,
  step,
  visibleScene,
  walkView,
  type Action,
  type Contestant,
  type ContestantEvent,
  type GameEvent,
  type GameState,
  type ScenarioId,
  type Scene,
} from '../../src/sim/index.ts';
import { walkFor } from '../../src/sim/ways.ts';
import { Clicks, type KeyPress } from '../../src/ui/clicks.ts';
import { answerEncounter, entriesOf, reopen, UNANSWERED_HINTS, writeStep, type EncounterMenu, type Written } from '../../src/ui/encounterMenu.ts';
import { hasGlyph, textWidth, wrapText } from '../../src/ui/glyphs.ts';
import { NO_MEMORY, rememberAction, rememberStart, type Memory } from '../../src/ui/memory.ts';
import { describeCompany, describeRunning, type OnTheRun } from '../../src/ui/onTheRun.ts';
import { TEXT_WIDTH, textLines } from '../../src/ui/style.ts';
import { NO_VISITS } from '../../src/ui/visits.ts';
import { firstSeed, startWithFew } from '../firstSeed.ts';

const press = (code: string, repeat = false): KeyPress => ({ code, key: code, repeat, shiftKey: false });
const playerOf = (state: GameState) => state.contestants[state.playerId] as Contestant;
const sceneOf = (state: GameState) => visibleScene(state, state.playerId) as Scene;

// Playing

interface Played {
  before: GameState;
  action: Action;
  after: GameState;
  events: readonly GameEvent[];
  /** What the player remembers before and after. */
  known: Memory;
  memory: Memory;
  written: Written;
}

function act(before: GameState, action: Action, known: Memory): Played {
  const result = step(before, action);
  if (!result.ok) throw new Error(`${JSON.stringify(action)}: ${result.reason}`);
  const { state: after, events } = result;
  const written = writeStep(before, action, after, events, known.visits, known.run);
  return { before, action, after, events, known, written, memory: rememberAction(known, before, action, result) };
}

const textOf = ({ screens, message }: Written): string =>
  [...screens.flatMap((screen) => (screen.type === 'encounter' ? screen.pages.flatMap(({ lines }) => lines.map(({ text }) => text)) : 'lines' in screen ? screen.lines : [])), message ?? ''].join(' ');
const typesOf = ({ events }: Pick<Played, 'events'>) => events.map(({ type }) => type);

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

/** Run, and walk on into one room after another, for as long as it takes. */
function runFrom(scenario: ScenarioId, seed: number): Played[] {
  let state = createGame(seed, { contestants: 12, scenario });
  let memory = rememberStart(state);
  const steps: Played[] = [];
  let last = -1;
  const take = (action: Action) => {
    const played = act(state, action, memory);
    steps.push(played);
    ({ after: state, memory } = played);
  };
  for (let i = 0; i < 14 && state.outcome === null && walkView(state); i++) {
    const stage = encounterView(state)?.stage;
    if (stage === 'face-off' || stage === 'spotted' || stage === 'fight') {
      take({ type: 'flee' });
      continue;
    }
    if (stage) break;
    const scene = sceneOf(state);
    const { doors } = scene;
    const room = doors.find((door) => door !== last) ?? doors[0];
    if (room === undefined) break;
    last = scene.room;
    for (const action of walkFor(state, { type: 'go', room })) {
      if (state.encounter || state.outcome !== null) break;
      take(action);
    }
  }
  return steps;
}

const runs = [...SEEDS.flatMap((seed) => runFrom('hospital-attacked', seed)), ...SEEDS.flatMap((seed) => runFrom('hospital-chased', seed))];
const pursuerIn = ({ after }: Played) => after.flights?.find(({ runner }) => runner === after.playerId)?.pursuer ?? null;
const intoRoom = runs.filter((one) => one.memory.run !== null && one.after.encounter === null && typesOf(one).includes('changed-room'));
const heard = intoRoom.filter((one) => typesOf(one).includes('heard-footsteps'));
const silent = intoRoom.filter((one) => pursuerIn(one) !== null && !typesOf(one).includes('heard-footsteps'));
const alone = intoRoom.filter((one) => pursuerIn(one) === null);
const caught = runs.filter((one) => typesOf(one).includes('changed-room') && one.events.some((event) => event.type === 'fight-started' && event.by === 'them' && event.isSurprise));

/** Loaded by a name that TypeScript does not follow, as there is no canvas in the tests. */
const HUD: string = '../../src/ui/hud.ts';
const { drawHud } = (await import(HUD)) as { drawHud: (context: unknown, clicks: Clicks, model: unknown) => void };

/** Everything the player gets to see beside the picture, drawn into a list. */
function screenOf({ after, memory, written }: Played): string {
  const drawn: unknown[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) => target[name] ?? ((...args: unknown[]) => drawn.push([name, target.fillStyle, ...args])),
    set: (target, name: string, value) => ((target[name] = value), true),
  });
  const view = walkView(after);
  const walk = view && { view, seen: memory.seen, showsPlan: true, run: memory.run, healthBefore: null };
  const message = wrapText(written.message ?? '', TEXT_WIDTH);
  drawHud(context, new Clicks(), {
    state: after, player: playerOf(after), message, place: null, walk, menu: null, ground: null, notes: [], blink: false,
    flagging: null, toast: null, writesFiles: false, isMuted: false, scenario: null,
  });
  expect(drawn.length).toBeGreaterThan(20);
  return JSON.stringify([drawn, written, memory.run]);
}

/** The same with nobody after the player, and whoever was after them somewhere else. */
function withoutPursuer(one: Played): Played {
  const pursuer = pursuerIn(one);
  const { flights: _, ...state } = one.after;
  const contestants = state.contestants.map((other) => (other.id === pursuer ? { ...other, activity: null, location: null } : other));
  const after: GameState = { ...state, contestants };
  const { known, before, action, events } = one;
  return { ...one, after, written: writeStep(before, action, after, events, known.visits, known.run), memory: rememberAction(known, before, action, { state: after, events }) };
}

describe('getting away and walking on', () => {
  it('happens in every way there is', () => {
    for (const list of [heard, silent, alone, caught]) expect(list.length).toBeGreaterThan(5);
  });

  it('starts as soon as the player is away, naming nobody', () => {
    const away = runs.filter((one) => one.action.type === 'flee' && !one.after.encounter && one.memory.run !== null);
    expect(away.length).toBeGreaterThan(5);
    for (const { after, memory } of away) {
      expect(memory.run).toMatchObject({ hasReached: false, isHeard: false });
      expect(describeRunning(after, memory.run as OnTheRun)).toBe('You are on the run. Stopping costs time.');
    }
  });

  it('says at once where the player is, what they hear, and that stopping costs time', () => {
    for (const one of intoRoom) {
      expect(one.written.screens.filter(({ type }) => type === 'encounter')).toEqual([]);
      const isHeard = typesOf(one).includes('heard-footsteps');
      expect(one.memory.run?.isHeard).toBe(isHeard);
      expect(one.written.message?.startsWith(describeRunning(one.after, one.memory.run as OnTheRun)), one.written.message ?? '').toBe(true);
      expect(one.written.message).toContain(isHeard ? 'Footsteps behind you!' : 'You hear no footsteps.');
      expect(one.written.message).toContain('Stopping costs time.');
      // Nobody is named, as the player only hears them.
      expect(one.written.message).not.toMatch(/the (man|woman)\b|\b(he|she)\b/);
    }
  });

  it('shows nothing of someone who follows without a sound', () => {
    for (const one of silent) expect(screenOf(one)).toBe(screenOf(withoutPursuer(one)));
  });

  it('goes on through turns, and ends with anything else that takes time', () => {
    const free = alone.find(({ after }) => sceneOf(after).things.length > 0) as Played;
    const turn = act(free.after, { type: 'turn', facing: walkView(free.after)?.stance.facing === 'north' ? 'east' : 'north' }, free.memory);
    expect(turn.memory.run).toEqual(free.memory.run);
    const thing = sceneOf(free.after).things[0]?.id as number;
    const searched = walkFor(free.after, { type: 'inspect', thing }).reduce<Played>((one, action) => act(one.after, action, one.memory), free);
    expect(searched.memory.run).toBeNull();
  });

  it('tells being caught on one page, by the one they ran from', () => {
    for (const one of caught) {
      const menu = one.written.screens.find(({ type }) => type === 'encounter') as EncounterMenu;
      const text = menu.pages[0]?.lines.map((line) => line.text).join(' ') ?? '';
      expect(menu.pages[0]).toMatchObject({ screen: 'fight', isAttack: true });
      expect(text).toMatch(/^You only get as far as the .*(attacks you|opens fire on you|shoots at you) before you see it coming!$/);
      expect(textOf(one.written)).not.toMatch(/You get away|hear no footsteps|Footsteps/);
      expect(one.memory.run).toBeNull();
    }
  });

  it('fits beside any number of companions, for every room', () => {
    const rooms = new Map(runs.map(({ after }) => [sceneOf(after)?.roomKind, after]));
    const [mate] = companionsView(createCompany(1).after);
    expect(mate).toBeDefined();
    for (const state of rooms.values()) {
      for (const run of [{ hasReached: false, isHeard: false }, { hasReached: true, isHeard: false }, { hasReached: true, isHeard: true }]) {
        const text = describeRunning(state, { ...run, from: [] });
        expect([...text].every(hasGlyph)).toBe(true);
        for (const [mates, more] of [[1, 'Your companion falls behind.'], [2, 'Both keep up.'], [2, 'Both fall behind.'], [2, 'No. 3 falls behind.']] as const) {
          expect(wrapText(`${text} ${more}`, TEXT_WIDTH).length, `${text} ${more}`).toBeLessThanOrEqual(textLines(mates));
        }
      }
    }
  });
});

describe('someone who runs from the player', () => {
  const starts = SEEDS.map((seed) => startWithFew('hospital-pursuit', seed));

  function chase(state: GameState): Played[] {
    const steps: Played[] = [];
    let memory = rememberStart(state);
    while (encounterView(state)?.stage === 'chase') {
      const played = act(state, { type: 'chase' }, memory);
      steps.push(played);
      ({ after: state, memory } = played);
    }
    return steps;
  }
  const chases = starts.map(chase);
  const steps = chases.flat();
  const isEnd = ({ events }: Played, how: 'lost-them' | 'they-got-out') => events.some((event) => event.type === 'encounter-over' && event.how === how);

  it('opens with nothing selected, so that one more key press goes after nobody', () => {
    const [state] = starts as [GameState];
    const menu = reopen(state);
    expect(menu.choice).toBeNull();
    expect(answerEncounter(menu, state, press('Enter'), 0)).toBeNull();
    expect(entriesOf(state, false).map(({ label }) => label)).toEqual(['Go after', 'Let go']);
    for (const hint of Object.values(UNANSWERED_HINTS)) expect(textWidth(hint)).toBeLessThanOrEqual(TEXT_WIDTH);
  });

  it('says where they go, after every room, and then a single key is enough to go on', () => {
    const onwards = steps.filter((one) => typesOf(one).includes('ran-off'));
    expect(onwards.length).toBeGreaterThan(3);
    for (const one of onwards) {
      const menu = one.written.screens.at(-1) as EncounterMenu;
      expect(menu).toMatchObject({ choice: 0, pages: [{ screen: 'fight', figure: 'there', view: { stage: 'chase' } }] });
      expect(textOf(one.written)).toMatch(/^You reach the /);
      // A room is only named if the player has been in it.
      expect(textOf(one.written)).toMatch(/(He|She) runs on (into the [a-z' -]+|from you)\./);
    }
  });

  it('says what came of it', () => {
    const caughtUp = steps.filter((one) => one.events.some((event) => event.type === 'encounter' && event.how === 'you-caught-up'));
    const out = steps.filter((one) => isEnd(one, 'they-got-out'));
    for (const list of [caughtUp, out]) expect(list.length).toBeGreaterThan(0);
    for (const one of caughtUp) {
      expect(textOf(one.written)).toMatch(/^You catch up with .*\. The first move is yours\./);
      expect(textOf(one.written)).not.toMatch(/You attack/);
      expect(one.written.screens).toHaveLength(1);
    }
    for (const one of out) expect(textOf(one.written)).toMatch(/(He|She) is out of the building\. You are too late\./);
    const let_ = act(starts[0] as GameState, { type: 'let-go' }, NO_MEMORY);
    expect(textOf(let_.written)).toMatch(/You let (him|her) go\./);
  });

  it('says that the player lost them', () => {
    const lost = firstSeed('someone the player loses', (seed) => chase(startWithFew('hospital-pursuit', seed)).find((one) => isEnd(one, 'lost-them')) ?? null);
    expect(textOf(lost.written)).toMatch(/You have lost (him|her)\./);
  });
});

/** Someone travels with the player, and both walk into the next room. */
function createCompany(seed: number): Played {
  const state = createGame(seed, { contestants: 12, scenario: 'hospital-companion' });
  let memory = rememberStart(state);
  const room = sceneOf(state).doors[0] as number;
  let played: Played | undefined;
  for (const action of walkFor(state, { type: 'go', room })) {
    played = act(played?.after ?? state, action, memory);
    ({ memory } = played);
  }
  return { ...(played as Played), before: state };
}

describe('companions', () => {
  const { before, after } = createCompany(1);
  const mate = companionsView(after)[0]?.id as number;
  const sendTo = (state: GameState, room: number): GameState => ({
    ...state,
    contestants: state.contestants.map((one) => (one.id === mate && one.location ? { ...one, location: { ...one.location, room } } : one)),
  });

  it('are told of when the player would notice', () => {
    const behind = sendTo(after, 0);
    expect(describeCompany(before, after, true)).toMatch(/ keeps up\.$/);
    expect(describeCompany(before, after, false)).toBe('');
    expect(describeCompany(before, behind, true)).toMatch(/ falls behind\.$/);
    expect(describeCompany(behind, after, false)).toMatch(/ catches up\.$/);
    // Where they are by then is not something the player knows.
    expect(describeCompany(behind, sendTo(after, 3), true)).toBe('');
  });

  it('come up on the run, after the room and what was heard', () => {
    const run: OnTheRun = { hasReached: false, isHeard: false, from: [] };
    const own: ContestantEvent[] = [{ type: 'changed-room', contestantId: after.playerId, room: 1 }];
    const { message } = writeStep(before, { type: 'step', way: 'forward' }, after, own, NO_VISITS, run);
    expect(message).toMatch(/^You reach the corridor\. You hear no footsteps\. Stopping costs time\. .* keeps up\.$/);
  });
});
