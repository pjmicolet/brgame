import { baseCost } from './actions.ts';
import { required } from './assert.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { faceEachOther, noteLook, whoNotices } from './contacts.ts';
import { areCompanions } from './groups.ts';
import { canSee, type Showing } from './noticing.ts';
import { nextInt, type Rng } from './rng.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, GameState, Meeting, Ticks } from './types.ts';
import { isOnGrid } from './walking.ts';

/**
 * In a large place the player does not meet people on the threshold: each of them looks up some time
 * after the two have come into the same room, whether the player walks, searches or stands still.
 */

const playerIn = (state: GameState): Contestant => required(state.contestants[state.playerId], 'There is no player');

/** Decide when those who now share a room with the player look up, and forget it for those who no longer do. */
export function planLooks(draft: DraftState): void {
  const player = playerIn(draft);
  if (!isOnGrid(player) && !draft.meetings.some(({ looksAt }) => looksAt !== undefined)) return;
  draft.meetings = draft.meetings.map((meeting) => {
    const { looksAt, ...rest } = meeting;
    if (!isAboutToLook(draft, player, meeting)) return looksAt === undefined ? meeting : rest;
    return looksAt === undefined ? { ...meeting, looksAt: draft.time + drawDelay(draft.rng) } : meeting;
  });
}

function isAboutToLook(state: GameState, player: Contestant, { between, hasLooked }: Meeting): boolean {
  if (hasLooked || !between.includes(player.id) || !isOnGrid(player)) return false;
  const other = otherIn(state, between);
  return isAlive(other) && canSee(state, player, other) && !areCompanions(state, player.id, other.id);
}

/** At least the time of one step. */
function drawDelay(rng: Rng): Ticks {
  const stepTicks = baseCost({ type: 'step', way: 'forward' });
  let steps = 1;
  while (nextInt(rng, 100) >= CONFIG.hospital.lookPercent) steps++;
  return steps * stepTicks;
}

/** When the clock has to stop for the next look. Someone halfway between two tiles first finishes the step. */
export function nextLook(state: GameState): Ticks {
  if (isMidStep(playerIn(state))) return Infinity;
  const times = state.meetings.flatMap(({ looksAt }) => (looksAt === undefined ? [] : [looksAt]));
  return Math.max(state.time + 1, Math.min(Infinity, ...times));
}

const isMidStep = ({ activity }: Contestant): boolean => activity?.action.type === 'step';

/** Those who are due look up now. `shows` is what the player was doing until this moment. */
export function takeLooks(draft: DraftState, shows: Showing): GameEvent[] {
  const player = playerIn(draft);
  if (isMidStep(player) || !isAlive(player)) return [];
  const due = draft.meetings.filter(
    (meeting) => (meeting.looksAt ?? Infinity) <= draft.time && isAboutToLook(draft, player, meeting),
  );
  const looks = due.map(({ between }): Meeting => {
    const aware = whoNotices(draft, player, otherIn(draft, between), shows);
    return { between, aware, hasLooked: true };
  });
  const events = looks.flatMap((meeting) => noteLook(draft, meeting, player.position));
  return [...events, ...faceEachOther(draft, looks)];
}

function otherIn({ contestants, playerId }: GameState, [a, b]: Meeting['between']): Contestant {
  const id: ContestantId = a === playerId ? b : a;
  return required(contestants[id], `There is no contestant ${id}`);
}
