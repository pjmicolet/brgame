import { collarCode } from '../src/sim/collar-code.ts';
import {
  boatView,
  collarView,
  conversationView,
  encounterChoices,
  harbourView,
  playReplay,
  readingsView,
  trailView,
  walkView,
  type Action,
  type Build,
  type GameOptions,
  type GameState,
  type PlayedStep,
  type Replay,
} from '../src/sim/index.ts';
import { kindOf, livingSoldiers, roomOfSoldier } from '../src/sim/soldiers.ts';
import { Run } from '../src/ui/run.ts';
import { writeAction } from './event-actions.ts';
import { describe, toText } from './replay-report.ts';
import { waitHours } from './event-wait.ts';
import { tellStory } from './story.ts';

/** An event played from its start, in one seed. */
export interface EventRun {
  start: GameState;
  /** After the last action. */
  state: GameState;
  steps: readonly PlayedStep[];
  replay: Replay;
  /** How waiting for some hours went, after the actions. */
  waited?: string;
}

/** Not every island has room for every event. Throws the reason if this one does not. */
export const setUp = (build: Build, seed: number, options: GameOptions): Run => new Run(build, seed, options);

/** An `inspect` that names no thing is for the one right in front of the player, and the code `code` is the right one. */
function aim(action: Action, state: GameState): Action {
  if (action.type === 'open-collar' && action.code === 'code') {
    return { ...action, code: collarCode(state.seed).map(({ digit }) => digit).join('') };
  }
  const thing = walkView(state)?.facedThing ?? null;
  return action.type === 'inspect' && !('thing' in action) && thing !== null ? { type: 'inspect', thing } : action;
}

/** Takes the actions, and then waits for so many hours. Throws if an action is not possible at its turn. */
export function playEvent(run: Run, actions: readonly Action[], hours = 0): EventRun {
  const start = run.state;
  const steps: PlayedStep[] = [];
  const take = (written: Action): void => {
    const before = run.state;
    const action = aim(written, before);
    const result = run.act(action);
    if (!result.ok) throw new Error(`Action ${steps.length + 1}, ${writeAction(action)}, was rejected: ${result.reason}. ${possible(before)}`);
    steps.push({ action, before, after: result.state, events: result.events });
  };
  actions.forEach(take);
  const waited = hours > 0 ? waitHours(run, hours, take) : undefined;
  return { start, state: run.state, steps, replay: run.replay, ...(waited && { waited }) };
}

/** Throws if one of these types of events never happened. */
export function expectEvents({ steps }: EventRun, expected: readonly string[]): void {
  const happened = new Set<string>(steps.flatMap(({ events }) => events.map(({ type }) => type)));
  const missing = expected.filter((type) => !happened.has(type));
  if (missing.length > 0) throw new Error(`Never happened: ${missing.join(', ')}. What did: ${[...happened].join(', ') || 'nothing'}`);
}

export function tellEvent(run: EventRun): string {
  const { replay, steps, state, waited } = run;
  const summary = describe(replay, replay.actions.length, playReplay(replay), []);
  const types = steps.map(({ action, events }, i) => `${i + 1} ${writeAction(action)}: ${events.map(({ type }) => type).join(', ') || 'no events'}`);
  const story = steps.length > 0 ? tellStory(replay, steps, 0) : [];
  return [toText(summary), ...story, ...types, ...(waited ? [waited] : []), ...tellReadings(state), ...tellCollars(state), ...tellHarbour(state), ...tellBoat(state), possible(state)].join('\n');
}

function tellReadings(state: GameState): string[] {
  const readings = readingsView(state);
  if (readings.length === 0) return [];
  const { parts, missing, leads } = trailView(state);
  return [
    ...readings.map(({ placeKind, room, source, text }) => `Read in the ${placeKind}, ${room}, ${source}: ${text}`),
    `Code: ${parts.map(({ place, position, digit }) => `number ${position} is ${digit} (${place})`).join(', ') || 'no parts'}. Missing: ${missing.join(', ') || 'none'}. Leads: ${leads.join(', ') || 'none'}`,
  ];
}

function tellCollars(state: GameState): string[] {
  const { hasTool, collars, digits } = collarView(state);
  if (!hasTool) return [];
  const told = collars.map(({ wearer, isOpen, canTry, triesLeft }) =>
    `${wearer} ${isOpen ? 'open' : `live, ${triesLeft} tries left`}${canTry ? '' : ', not possible now'}`);
  return [`Digits known: ${digits.map((digit) => digit ?? '?').join('')}. Collars: ${told.join('; ')}`];
}

function tellHarbour(state: GameState): string[] {
  const view = harbourView(state);
  if (!view) return [];
  const seen = view.soldiers.map(({ id }) => id);
  const told = livingSoldiers(state).map((id) => `${id} in ${kindOf(roomOfSoldier(state, id))}${seen.includes(id) ? '' : ' (unseen)'}`);
  const room = state.contestants[state.playerId]?.location?.room ?? 0;
  return [`Harbour: player in ${kindOf(room)}, ${view.isAlarm ? 'ALARM' : 'no alarm'}. Soldiers: ${told.join(', ') || 'none'}`];
}

function tellBoat(state: GameState): string[] {
  const view = boatView(state);
  if (!view) return [];
  const { hasFuel, hasBattery, seats, isFatal, companions } = view;
  const told = companions.map((one) => `${one.id} ${one.canCome ? 'can come' : `can't come (${one.whyNot})`}`);
  return [`Boat: ${hasFuel ? 'fuel' : 'no fuel'}, ${hasBattery ? 'battery' : 'no battery'}, ${seats} seats${isFatal ? ', FATAL: own collar live' : ''}. Companions: ${told.join(', ') || 'none'}`];
}

function possible(state: GameState): string {
  const lines = conversationView(state)?.lines.map(({ id }) => `say:${id}`) ?? [];
  const thing = state.encounter ? null : (walkView(state)?.facedThing ?? null);
  const choices = [...encounterChoices(state).map(writeAction), ...lines, ...(thing === null ? [] : [`inspect:${thing}`])];
  return choices.length > 0 ? `Possible now: ${choices.join(' ')}` : 'Nobody is facing the player.';
}
