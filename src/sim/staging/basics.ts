import { actionCost, interrupt } from '../actions.ts';
import type { Character } from '../character.ts';
import { hoursToTicks } from '../clock.ts';
import { hasDeparted, isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { npcOf, type Npc } from '../factors.ts';
import { groupOf } from '../groups.ts';
import { createItem, type PlainItemType } from '../items.ts';
import { distance } from '../map.ts';
import { createPasts } from '../pasts.ts';
import { deriveRng, RNG_STREAM, shuffle, type Rng } from '../rng.ts';
import { copyState, playNpcs } from '../step.ts';
import type { Action, Contestant, ContestantId, DraftState, Experience, GameState, Item, Past, Position } from '../types.ts';

/**
 * Tools to set up the situations in scenarios. They only decide who is where, in what shape and of
 * what character. Everything that then happens between people follows from the ordinary rules.
 */

export type Persona = Pick<Character, 'base' | 'traits' | 'value' | 'goal'> & { violentPast?: Experience };

export const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

export const change = (draft: DraftState, id: ContestantId, changes: Partial<Contestant>): void => {
  draft.contestants[id] = { ...(draft.contestants[id] as Contestant), ...changes };
};

/**
 * Let everyone else live through the first hours of the run. The player sits them out in a corner
 * of the sea, where nobody can meet them, and has eaten when an NPC would have. Only for day 1.
 */
export function letTimePass(start: GameState, hours: number, awakeHours: number): DraftState {
  const until = hoursToTicks(hours);
  const waiting = copyState(start);
  const { departsAt } = playerIn(start);
  change(waiting, start.playerId, {
    departsAt: Math.min(departsAt, until),
    position: { x: 0, y: 0 },
    activity: { action: { type: 'rest' }, startedAt: 0, endsAt: until },
  });
  const draft = copyState(playNpcs(waiting).state);

  const { items, nourishedUntil } = playerIn(draft);
  const isFed = nourishedUntil - until > hoursToTicks(CONFIG.npc.eatWhenHoursLeft);
  const eaten = isFed ? -1 : items.findIndex(({ kind }) => kind === 'food');
  change(draft, draft.playerId, {
    fatigue: hoursToTicks(awakeHours),
    items: items.filter((_, i) => i !== eaten),
    nourishedUntil: eaten < 0 ? nourishedUntil : nourishedUntil + hoursToTicks(CONFIG.hunger.hoursPerFood),
  });
  return draft;
}

/** NPCs who have set out, drawn in random order. Those with company come last, so as not to take them away from it. */
export function drawPeople(draft: DraftState, rng: Rng): ContestantId[] {
  const people = draft.contestants.filter((one) => one.mind && isAlive(one) && hasDeparted(one, draft.time)).map(({ id }) => id);
  shuffle(rng, people);
  return people.sort((a, b) => Number(groupOf(draft, a) !== null) - Number(groupOf(draft, b) !== null));
}

/** Move an NPC, who stops what they were doing. */
export function bring(draft: DraftState, id: ContestantId, position: Position): void {
  const { contestant } = interrupt(draft.contestants[id] as Contestant, draft.time);
  const mind = contestant.mind && { ...contestant.mind, route: '', inClosingArea: false };
  draft.contestants[id] = { ...contestant, mind, position, location: null };
  draft.meetings = draft.meetings.filter(({ between: [a, b] }) => {
    if (a !== id && b !== id) return true;
    const other = draft.contestants[a === id ? b : a] as Contestant;
    return distance(other.position, position) <= CONFIG.contact.endDistance;
  });
}

/** Have someone be in the middle of something for a while already. */
export function begin(draft: DraftState, id: ContestantId, action: Action, since: number): void {
  const startedAt = draft.time - since;
  const endsAt = startedAt + actionCost(draft.contestants[id] as Contestant, action);
  change(draft, id, { activity: { action, startedAt, endsAt } });
}

export function provide(draft: DraftState, id: ContestantId, type: PlainItemType, isEnough: (item: Item) => boolean): void {
  const { items } = draft.contestants[id] as Contestant;
  if (!items.some(isEnough)) change(draft, id, { items: [...items, createItem(type)] });
}

/** The player has this and no other weapon. */
export const arm = (draft: DraftState, weapon: Item): void =>
  change(draft, draft.playerId, { items: [...playerIn(draft).items.filter(({ kind }) => kind !== 'weapon'), weapon] });

/** Make someone a different person, with a past to match. */
export function giveCharacter(draft: DraftState, id: ContestantId, character: Persona): void {
  const npc = npcOf(draft, id) as Npc;
  const rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 2, id);
  const [past] = createPasts(rng, [{ ...npc, ties: [] }], [{ ...character, modifiers: [], feelings: [] }]) as [Past];
  const { job, home } = npc.mind.past;
  const { violentPast, ...changes } = character;
  // It stands for all that hardened them, in place of what the first hours happened to bring.
  const experiences = violentPast ? [violentPast, ...npc.mind.experiences.map((one) => ({ ...one, hardening: 0 }))] : npc.mind.experiences;
  change(draft, id, { mind: { ...npc.mind, ...changes, modifiers: [], experiences, past: { ...past, job, home } } });
}
