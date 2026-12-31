import { baseCost } from '../actions.ts';
import { required } from '../assert.ts';
import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { updateContacts } from '../contacts.ts';
import { askToJoin, newTalk, rememberTalk } from '../conversation.ts';
import { DIRECTIONS, nextTile } from '../directions.ts';
import { npcOf, type Npc } from '../factors.ts';
import { neighbours, toPosition } from '../grid.ts';
import { separate } from '../groups.ts';
import { createItem, type PlainItemType } from '../items.ts';
import { makeKiller } from '../killers.ts';
import { takeLooks } from '../looks.ts';
import { isWalkable, terrainAt } from '../map.ts';
import { deriveRng, nextInt, RNG_STREAM, type Rng } from '../rng.ts';
import { impress } from '../social/impressions.ts';
import { copyState } from '../step.ts';
import type { Action, Contestant, ContestantId, Direction, DraftState, GameState, HospitalRoomKind, Item, Position } from '../types.ts';
import { begin, bring, change, drawPeople, giveCharacter, playerIn, provide, type Persona } from './basics.ts';
import { accompany, type Company } from './companions.ts';
import { holdGrudge, talkBefore } from './grudges.ts';
import { beAsked, hunt } from './hunters.ts';
import { bereave, hasLovedOne, separateFromSomeone, type StepRange } from './loved-ones.ts';
import { standAtLargePlace, standOutside } from './places.ts';

const RULES = CONFIG.scenarios;

export interface Meeting {
  /** Whether someone is right for it, standing next to the player and with a first impression of them. */
  suits: (state: GameState, stranger: Npc) => boolean;
  /** If nobody is, someone gets the first of these characters that makes them so. */
  characters: readonly Persona[];
  /** What the encounter has to look like. Chance decides who notices whom, so it may take a few tries. */
  isRight: (state: GameState) => boolean;
  /** Health of the stranger, as a percentage. As it is if left out. */
  healthPercent?: number;
  /** Given to the player, unless they have one. */
  playerNeeds?: PlainItemType;
  /** Given to the stranger, unless they have something of the same kind. */
  strangerNeeds?: PlainItemType;
  /** All that the stranger carries. */
  strangerHas?: readonly Item[];
  /** The stranger has not eaten for a long time. */
  isStarving?: true;
  isKiller?: true;
  /** What the stranger is in the middle of, in which case it is the player who comes along. */
  strangerDoes?: Action;
  /** How long the player has been asleep. */
  sleptHours?: number;
  /** The stranger was with someone they cared about, who has just been killed. */
  isMourning?: true;
  /**
   * The stranger is looking for someone they know, who is so many steps from the player. `null` if
   * that person has been killed beside the player, who had promised to find them.
   */
  seeks?: StepRange | null;
  /** The player asked the stranger to come along a while ago, and they said no. */
  hasRefused?: true;
  /** The player attacked and hurt the stranger some hours ago, who got away and has been after them since. */
  hasGrudge?: true;
  /**
   * They have found the player once already, who said these lines of the dialogue, and left without an answer that
   * they could live with. It needs `hasGrudge`.
   */
  hasTalked?: readonly string[];
  /** Someone who is after the player has just asked the stranger about them, who had seen the player pass by. */
  wasAsked?: true;
  /** The stranger is after someone else who is close by, and whom the player has seen. */
  isAfterOther?: true;
  /** The room of the hospital that they are both in. Outdoors if left out. */
  room?: HospitalRoomKind;
  company?: Company;
}

/** Both have noticed each other, and nobody has done anything yet. */
export const isFaceOff = ({ encounter }: GameState): boolean => encounter?.stage === 'face-off' && !encounter.cameToTalk;

/** Bring the player and a stranger together. Returns the state as they meet. */
export function meetStranger(draft: DraftState, rng: Rng, meeting: Meeting): DraftState {
  const { playerId } = draft;
  if (meeting.room) standAtLargePlace(draft, rng, 'hospital', meeting.room);
  else standOutside(draft, rng);
  const { playerNeeds } = meeting;
  if (playerNeeds) provide(draft, playerId, playerNeeds, ({ type }) => type === playerNeeds);
  if (meeting.sleptHours !== undefined) {
    const action = { type: 'sleep', hours: CONFIG.sleep.collapseHours } as const;
    begin(draft, playerId, action, hoursToTicks(meeting.sleptHours));
  }
  const { staged, id } = castStranger(draft, rng, meeting);
  const arriving = meeting.strangerDoes ? playerId : id;
  if (arriving === playerId && !meeting.room) staged.heading = { direction: directionTo(staged, id), time: staged.time };
  for (let i = 0; i < RULES.attempts; i++) {
    const attempt = copyState(staged);
    attempt.rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 1, i);
    updateContacts(attempt, arriving);
    lookNow(attempt);
    const { encounter, sightings } = attempt;
    if (encounter?.other === id && sightings.length === 0 && meeting.isRight(attempt)) return attempt;
  }
  throw new Error(`Seed ${draft.seed}: the player and contestant ${id} never met as they should`);
}

/** The way the player walks who comes up to someone on the next tile. */
function directionTo(state: GameState, id: ContestantId): Direction {
  const { x, y } = (state.contestants[id] as Contestant).position;
  const isThere = (direction: Direction) => {
    const next = nextTile(playerIn(state).position, direction);
    return next.x === x && next.y === y;
  };
  return required(DIRECTIONS.find(isThere), `Contestant ${id} is not beside the player`);
}

/** In a large place, people would otherwise take a while to look up. */
function lookNow(draft: DraftState): void {
  draft.meetings = draft.meetings.map((one) => (one.hasLooked ? one : { ...one, looksAt: draft.time }));
  takeLooks(draft, 'walking');
}

/** Find someone who suits, or else make someone suit. */
function castStranger(draft: DraftState, rng: Rng, meeting: Meeting): { staged: DraftState; id: ContestantId } {
  const people = drawPeople(draft, rng);
  if (meeting.isMourning || meeting.seeks !== undefined) {
    const isLoving = (id: ContestantId) => hasLovedOne(draft.contestants[id] as Contestant);
    people.sort((a, b) => Number(isLoving(b)) - Number(isLoving(a)));
  }
  const position = playerIn(draft).location ? playerIn(draft).position : drawTileBeside(draft, rng);

  for (const character of [null, ...meeting.characters]) {
    for (const id of people) {
      const staged = copyState(draft);
      if (character) giveCharacter(staged, id, character);
      if (meeting.isKiller) staged.contestants[id] = makeKiller(npcOf(staged, id) as Npc, rng);
      placeStranger(staged, id, position, meeting);
      if (!givePast(staged, id, people, meeting, rng)) continue;
      if (meeting.suits(staged, npcOf(staged, id) as Npc)) return { staged, id };
    }
  }
  throw new Error(`Seed ${draft.seed}: nobody can be made to suit the scenario`);
}

function drawTileBeside(draft: DraftState, rng: Rng): Position {
  const { x, y } = playerIn(draft).position;
  const beside = neighbours(y * draft.map.width + x)
    .map(toPosition)
    .filter((position) => isWalkable(terrainAt(draft.map, position)));
  return beside[nextInt(rng, beside.length)] as Position;
}

function placeStranger(draft: DraftState, id: ContestantId, position: Position, meeting: Meeting): void {
  const { healthPercent, strangerNeeds, strangerDoes, strangerHas, isStarving } = meeting;
  separate(draft, id);
  bring(draft, id, position);
  const { location } = playerIn(draft);
  if (location) change(draft, id, { location: { place: location.place, room: location.room } });
  if (healthPercent !== undefined) {
    const { maxHealth } = draft.contestants[id] as Contestant;
    change(draft, id, { health: Math.max(1, Math.round((maxHealth * healthPercent) / 100)) });
  }
  if (strangerHas) change(draft, id, { items: strangerHas });
  if (isStarving) change(draft, id, { nourishedUntil: draft.time - hoursToTicks(1) });
  if (strangerNeeds) {
    const { kind } = createItem(strangerNeeds);
    provide(draft, id, strangerNeeds, (item) => item.kind === kind);
  }
  if (strangerDoes) begin(draft, id, strangerDoes, Math.min(hoursToTicks(RULES.busyMinutes / 60), baseCost(strangerDoes) / 2));
}

/** Have the stranger have been through what the meeting asks for. False if this is not possible for them. */
function givePast(draft: DraftState, id: ContestantId, people: readonly ContestantId[], meeting: Meeting, rng: Rng): boolean {
  const { position } = draft.contestants[id] as Contestant;
  const { company, seeks } = meeting;
  if (meeting.hasGrudge && !holdGrudge(draft, id, position)) return false;
  if (meeting.hasTalked && !talkBefore(draft, id, meeting.hasTalked)) return false;
  if (meeting.isAfterOther && !hunt(draft, id, people, rng)) return false;
  if (meeting.wasAsked && !beAsked(draft, id, people, rng)) return false;
  if (meeting.isMourning) bereave(draft, id);
  if (company && !accompany(draft, id, people, company)) return false;
  if (seeks !== undefined && !separateFromSomeone(draft, id, seeks, rng)) return false;
  // What they make of the player depends on who they are, so this comes last.
  impress(draft, id, draft.playerId);
  return !meeting.hasRefused || isTurnedDown(draft, id);
}

/** Have the player ask someone to come along, a while ago. False if they would have said yes. */
function isTurnedDown(draft: DraftState, id: ContestantId): boolean {
  const { time } = draft;
  draft.time = time - hoursToTicks(RULES.refusedHoursAgo);
  const talk = { ...newTalk('stranger'), said: ['ask-now'] };
  const { outcome, obstacle } = askToJoin(draft, id, talk);
  rememberTalk(draft, id, { ...talk, obstacle }, outcome);
  if (!draft.acquaintances.some((one) => one.id === id)) draft.acquaintances = [...draft.acquaintances, { id, isNamed: false }];
  draft.time = time;
  return outcome !== 'joins';
}
