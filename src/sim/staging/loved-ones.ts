import { hoursToTicks } from '../clock.ts';
import { hasDeparted, isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { npcOf, type Npc } from '../factors.ts';
import { followGoals, meetSought, takeOn } from '../goals.ts';
import { separate, unite, updateMind } from '../groups.ts';
import { distance } from '../map.ts';
import { nextInt, type Rng } from '../rng.ts';
import { kill } from '../run.ts';
import type { Contestant, ContestantId, DraftState, Position, TieKind } from '../types.ts';
import { begin, bring, change, goalOf, playerIn } from './basics.ts';
import { groundWithin, isClear } from './places.ts';

/** Ties to someone who would be mourned. */
const CLOSE: ReadonlySet<TieKind> = new Set(['family', 'partner', 'friend']);

export const hasLovedOne = ({ ties }: Contestant): boolean => ties.some(({ kind }) => CLOSE.has(kind));

/** Whether someone other than this person and the player is out on the island. */
function isAround(draft: DraftState, id: ContestantId, one: ContestantId): boolean {
  const other = draft.contestants[one] as Contestant;
  return one !== id && one !== draft.playerId && isAlive(other) && hasDeparted(other, draft.time);
}

/** Have someone be killed at their side: their partner or family if they are here, or else a friend. */
export function bereave(draft: DraftState, id: ContestantId): void {
  const { ties } = draft.contestants[id] as Contestant;
  const close = ties.filter(({ kind }) => CLOSE.has(kind));
  const strangers = draft.contestants.map((one) => one.id).filter((one) => !ties.some((tie) => tie.with === one));
  const lost = [...close.map((tie) => tie.with), ...strangers].find((one) => isAround(draft, id, one));
  if (lost === undefined) return;
  separate(draft, id);
  separate(draft, lost);
  bring(draft, lost, (draft.contestants[id] as Contestant).position);
  updateMind(draft, id, (mind) => ({
    ...mind,
    feelings: [...mind.feelings.filter(({ toward }) => toward !== lost), { toward: lost, affection: 70, trust: 60, fear: 0 }],
  }));
  unite(draft, [id, lost]);
  // The killer got away. Nobody else needs to have a part in this.
  kill(draft, lost, 'killed');
}

/** How many steps from the player. */
export interface StepRange {
  min: number;
  max: number;
}

/**
 * Have someone look for a person they know: one they have a tie to if there is, or else a friend.
 * That person is so many steps from the player, or for `null` was killed beside the player, who had
 * promised to find them. False if there is nobody, or nowhere to put them.
 */
export function separateFromSomeone(draft: DraftState, id: ContestantId, steps: StepRange | null, rng: Rng): boolean {
  const target = findSought(draft, id);
  if (target === undefined) return false;
  befriend(draft, id, target);
  befriend(draft, target, id);
  updateMind(draft, id, (mind) => ({ ...mind, goal: goalOf('find', target), looked: [], pursued: [] }));
  separate(draft, target);
  if (steps) return waitElsewhere(draft, target, steps, rng);
  promiseAndLose(draft, id, target);
  return true;
}

function findSought(draft: DraftState, id: ContestantId): ContestantId | undefined {
  const { ties } = draft.contestants[id] as Contestant;
  const lovedOne = ties.filter(({ kind }) => CLOSE.has(kind)).map((tie) => tie.with).find((one) => isAround(draft, id, one));
  if (lovedOne !== undefined || ties.length > 0) return lovedOne;
  return draft.contestants.find((one) => isAround(draft, id, one.id) && one.ties.length === 0)?.id;
}

/** Make someone fond of the other, unless they have a tie already. */
function befriend(draft: DraftState, id: ContestantId, other: ContestantId): void {
  const { ties, mind } = npcOf(draft, id) as Npc;
  if (ties.some((tie) => tie.with === other)) return;
  change(draft, id, { ties: [...ties, { kind: 'friend', with: other }] });
  const feelings = [...mind.feelings.filter(({ toward }) => toward !== other), { toward: other, affection: 60, trust: 55, fear: 0 }];
  updateMind(draft, id, (current) => ({ ...current, feelings }));
}

/** Put someone at rest so many steps from the player, with nobody near. False if there is no such tile. */
function waitElsewhere(draft: DraftState, id: ContestantId, { min, max }: StepRange, rng: Rng): boolean {
  const { position } = playerIn(draft);
  const tiles = groundWithin(draft, max)
    .map(({ tile }) => tile)
    .filter((tile) => distance(tile, position) >= min && isClear(draft, tile, CONFIG.contact.distance, id));
  if (tiles.length === 0) return false;
  bring(draft, id, tiles[nextInt(rng, tiles.length)] as Position);
  begin(draft, id, { type: 'rest' }, 0);
  return true;
}

/** The player has promised to look for someone, and was there when that person was killed. */
function promiseAndLose(draft: DraftState, id: ContestantId, target: ContestantId): void {
  const { playerId, time } = draft;
  draft.time = time - hoursToTicks(CONFIG.scenarios.promisedHoursAgo);
  takeOn(draft, id);
  draft.time = time;
  bring(draft, target, playerIn(draft).position);
  meetSought(draft, 0, target);
  // Whoever did it got away.
  unite(draft, [playerId, target]);
  const events = kill(draft, target, 'killed');
  draft.companionNews = [];
  followGoals(draft, [...events, { type: 'companion', contestantId: playerId, otherId: target, what: 'died', text: '' }]);
}
