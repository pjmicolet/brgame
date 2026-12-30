import { actionCost } from './actions.ts';
import { chanceToOpen, effortOf, waysToOpen } from './break-in.ts';
import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { describePlace } from './places.ts';
import type { Contestant, DoorWayView, GameState, LockedDoorView, OpenDoorAction } from './types.ts';
import { lockedDoorAhead } from './walking.ts';

/** Null if the player is not facing a locked door, or has someone to deal with first. */
export function lockedDoorView(state: GameState): LockedDoorView | null {
  const player = state.contestants[state.playerId];
  if (!player?.location?.stance || state.encounter) return null;
  const place = describePlace(state, player.location.place);
  const room = lockedDoorAhead(place, player.location.stance);
  const roomKind = room === null ? undefined : place.rooms[room]?.kind;
  if (room === null || !roomKind) return null;
  return { room, roomKind, ways: waysToOpen(player, room).map((action) => wayView(player, action)) };
}

function wayView(player: Contestant, action: OpenDoorAction): DoorWayView {
  const { rooms, snapsPercent, tiringHours } = effortOf(action);
  return {
    action,
    chance: action.way === 'unlock' ? 'certain' : chanceInWords(chanceToOpen(player, action)),
    noise: noiseInWords(rooms),
    minutes: Math.round((actionCost(player, action) * 60) / hoursToTicks(1)),
    mayBreak: snapsPercent > 0,
    isTiring: tiringHours > 0,
  };
}

function chanceInWords(percent: number): DoorWayView['chance'] {
  const { good, fair, poor } = CONFIG.locks.chanceWords;
  if (percent >= good) return 'good';
  if (percent >= fair) return 'fair';
  return percent >= poor ? 'poor' : 'slight';
}

function noiseInWords(rooms: number): DoorWayView['noise'] {
  const { quiet, loud } = CONFIG.locks.noiseWords;
  if (rooms === 0) return 'silent';
  if (rooms <= quiet) return 'quiet';
  return rooms <= loud ? 'loud' : 'very-loud';
}
