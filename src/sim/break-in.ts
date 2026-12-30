import { required } from './assert.ts';
import { tiredness } from './condition.ts';
import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { lockedRooms, openDoorTo } from './locks.ts';
import { describePlace } from './places.ts';
import { nextInt } from './rng.ts';
import type { Contestant, DoorWay, DraftState, GameEvent, GameState, ItemType, OpenDoorAction, RejectionReason, Ticks } from './types.ts';
import { lockedDoorAhead } from './walking.ts';

/** Getting through a locked door, for the player and NPCs alike. */

const RULES = CONFIG.locks;

/** What a try with one tool takes, and what can come of it. */
interface Effort {
  percent: number;
  minutes: number;
  /** How many rooms away it is heard. */
  rooms: number;
  snapsPercent: number;
  tiringHours: number;
}

const effortsOf = (way: DoorWay): Partial<Record<ItemType | 'hands', Effort>> => RULES.ways[way];

const isWay = (way: unknown): way is DoorWay => typeof way === 'string' && Object.hasOwn(RULES.ways, way);

export const effortOf = ({ way, tool }: Pick<OpenDoorAction, 'way' | 'tool'>): Effort =>
  required(effortsOf(way)[tool ?? 'hands'], `Nobody can ${way} a door with ${tool ?? 'their hands'}`);

/** How much more tiring a try is than the time it takes. */
export const strainOfTry = (action: OpenDoorAction): Ticks => hoursToTicks(effortOf(action).tiringHours);

/** Keys count only in the place that they belong to. */
const carries = ({ items, location }: Contestant, tool: ItemType | null): boolean =>
  tool === null || items.some(({ type, place }) => type === tool && (type !== 'keys' || place === location?.place));

/** Every way in for someone with what they carry. */
export function waysToOpen(contestant: Contestant, room: number): OpenDoorAction[] {
  return (Object.keys(RULES.ways) as DoorWay[]).flatMap((way) =>
    (Object.keys(effortsOf(way)) as (ItemType | 'hands')[])
      .map((key) => (key === 'hands' ? null : key))
      .filter((tool) => carries(contestant, tool))
      .map((tool): OpenDoorAction => ({ type: 'open-door', room, way, tool })),
  );
}

/** Never zero, however tired they are. */
export function chanceToOpen(contestant: Contestant, action: OpenDoorAction): number {
  if (action.way === 'unlock') return 100;
  const rested = 1 - (tiredness(contestant) * RULES.tiredLossPercent) / 100;
  return Math.max(RULES.leastPercent, effortOf(action).percent * rested);
}

/** The action may come from anywhere. */
export function checkDoor(state: GameState, contestant: Contestant, { room, way, tool }: OpenDoorAction): RejectionReason | null {
  if (!Number.isInteger(room) || !isWay(way) || !Object.hasOwn(effortsOf(way), tool ?? 'hands')) return 'invalid-action';
  const { location } = contestant;
  if (!location) return 'not-in-location';
  const place = describePlace(state, location.place);
  const isThere = location.stance ? lockedDoorAhead(place, location.stance) === room : place.rooms[location.room]?.lockedDoors.includes(room);
  if (!isThere) return 'out-of-reach';
  return carries(contestant, tool) ? null : 'not-a-choice';
}

/** How a try ends. Draws on the random numbers of the run, unless someone else has opened the door meanwhile. */
export function tryDoor(
  draft: DraftState,
  contestant: Contestant,
  action: OpenDoorAction,
): { items: Contestant['items']; strain: Ticks; event: GameEvent } {
  const { room, way, tool } = action;
  const { items, id: contestantId } = contestant;
  const event = { type: 'tried-door', contestantId, room, way, broke: null } as const;
  const { location } = contestant;
  const place = describePlace(draft, required(location, `Contestant ${contestantId} is at no door`).place);
  const site = required(place.site, 'Open ground has no locked doors');
  if (!lockedRooms(draft, site).includes(room)) {
    return { items, strain: 0, event: { ...event, outcome: 'open-already' } };
  }
  const { snapsPercent } = effortOf(action);
  const isOpened = nextInt(draft.rng, 10_000) < 100 * chanceToOpen(contestant, action);
  const hasSnapped = nextInt(draft.rng, 100) < snapsPercent;
  if (isOpened) openDoorTo(draft, site, room);
  const used = items.findIndex(({ type }) => type === tool);
  return {
    items: hasSnapped ? items.filter((_, i) => i !== used) : items,
    strain: strainOfTry(action),
    event: { ...event, outcome: isOpened ? 'opened' : 'failed', broke: hasSnapped ? tool : null },
  };
}
