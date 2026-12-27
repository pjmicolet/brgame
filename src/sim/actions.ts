import { hoursToTicks } from './clock.ts';
import { CONFIG } from './config.ts';
import { isWalkable, siteAt, terrainAt } from './map.ts';
import { nextInt } from './rng.ts';
import type {
  Action,
  Activity,
  Contestant,
  Direction,
  DraftState,
  GameEvent,
  GameState,
  Item,
  Position,
  RejectionReason,
  Ticks,
} from './types.ts';

const OFFSETS: ReadonlyMap<Direction, Position> = new Map([
  ['north', { x: 0, y: -1 }],
  ['east', { x: 1, y: 0 }],
  ['south', { x: 0, y: 1 }],
  ['west', { x: -1, y: 0 }],
]);

/** Null if `direction` is not a direction. */
function neighbour({ x, y }: Position, direction: Direction): Position | null {
  const offset = OFFSETS.get(direction);
  return offset ? { x: x + offset.x, y: y + offset.y } : null;
}

export function isExhausted(contestant: Contestant): boolean {
  return contestant.fatigue >= hoursToTicks(CONFIG.sleep.exhaustedAfterHours);
}

/** Why a contestant who is free to act cannot do this, or null if they can. */
export function checkAction(
  state: GameState,
  contestant: Contestant,
  action: Action,
): RejectionReason | null {
  switch (action?.type) {
    case 'move': {
      const target = neighbour(contestant.position, action.direction);
      if (target === null) return 'invalid-action';
      if (isExhausted(contestant)) return 'exhausted';
      return isWalkable(terrainAt(state.map, target)) ? null : 'blocked';
    }
    case 'search':
    case 'scan':
    case 'rest':
      return isExhausted(contestant) ? 'exhausted' : null;
    case 'sleep': {
      const { hours } = action;
      const valid = Number.isInteger(hours) && hours >= 1 && hours <= CONFIG.actions.maxSleepHours;
      return valid ? null : 'invalid-action';
    }
    default:
      return 'invalid-action';
  }
}

/** How long an action takes this contestant at their current health. */
export function actionCost(contestant: Contestant, action: Action): Ticks {
  return slowByInjury(baseCost(action), contestant);
}

/** The longest an action can take anyone, however badly hurt. */
export function slowestCost(action: Action): Ticks {
  return 2 * baseCost(action);
}

function baseCost(action: Action): Ticks {
  const { walkTilesPerHour, searchHours, scanHours, restHours } = CONFIG.actions;
  switch (action.type) {
    case 'move':
      return hoursToTicks(1) / walkTilesPerHour;
    case 'search':
      return hoursToTicks(searchHours);
    case 'scan':
      return hoursToTicks(scanHours);
    case 'rest':
      return hoursToTicks(restHours);
    case 'sleep':
      return hoursToTicks(action.hours);
  }
}

/** Rises evenly from no extra time at full health to double time at very low health. */
function slowByInjury(cost: Ticks, { health, maxHealth }: Contestant): Ticks {
  const { slowestHealthPercent } = CONFIG.injury;
  const extra = (cost * (maxHealth - health) * 100) / (maxHealth * (100 - slowestHealthPercent));
  return cost + Math.min(cost, Math.round(extra));
}

/** Apply the effects of a finished activity to the draft. */
export function completeAction(
  draft: DraftState,
  contestant: Contestant,
  { action, startedAt, endsAt }: Activity,
): GameEvent[] {
  const { id: contestantId } = contestant;
  const update = (changes: Partial<Contestant>) => {
    draft.contestants[contestantId] = { ...contestant, ...changes };
  };
  const fatigue = contestant.fatigue + (endsAt - startedAt);

  switch (action.type) {
    case 'move': {
      const from = contestant.position;
      const to = neighbour(from, action.direction) ?? from;
      update({ position: to, fatigue });
      return [{ type: 'moved', contestantId, from, to }];
    }
    case 'search': {
      const found = takeItem(draft, contestant.position);
      update({ items: found ? [...contestant.items, found] : contestant.items, fatigue });
      return [{ type: 'searched', contestantId, found }];
    }
    case 'scan':
      update({ fatigue });
      return [{ type: 'scanned', contestantId }];
    case 'rest': {
      const { health, maxHealth } = contestant;
      const healed = Math.min(CONFIG.rest.healing, maxHealth - health);
      update({ health: health + healed, fatigue });
      return [{ type: 'rested', contestantId, healed }];
    }
    case 'sleep': {
      update({ fatigue: Math.max(0, contestant.fatigue - sleepRecovery(action.hours)) });
      return [{ type: 'slept', contestantId }];
    }
  }
}

const sleepRecovery = (hours: number): Ticks => hoursToTicks(hours) * CONFIG.sleep.recoveryPerHour;

/** The contestant as they are if woken now, rested by the share of the sleep they got. */
export function wake(sleeper: Contestant, now: Ticks): Contestant {
  const { activity, fatigue } = sleeper;
  if (activity?.action.type !== 'sleep') return sleeper;
  const { action, startedAt, endsAt } = activity;
  const recovered = Math.floor(
    (sleepRecovery(action.hours) * (now - startedAt)) / (endsAt - startedAt),
  );
  return { ...sleeper, activity: null, fatigue: Math.max(0, fatigue - recovered) };
}

/** Try to find one item at a position, removing it from the site there. */
function takeItem(draft: DraftState, position: Position): Item | null {
  const site = siteAt(draft.sites, position);
  const [item, ...rest] = site?.items ?? [];
  if (!site || !item) return null;
  if (nextInt(draft.rng, 100) >= CONFIG.search.findPercent) return null;
  draft.sites[site.id] = { ...site, items: rest };
  return item;
}
