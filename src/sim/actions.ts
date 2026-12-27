import { hoursToTicks } from './clock.ts';
import { injurySlowdown, isStarving, slowdown } from './condition.ts';
import { CONFIG } from './config.ts';
import { isWalkable, siteAt, terrainAt } from './map.ts';
import { scan, search } from './search.ts';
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
export function neighbour({ x, y }: Position, direction: Direction): Position | null {
  const offset = OFFSETS.get(direction);
  return offset ? { x: x + offset.x, y: y + offset.y } : null;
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
      return isWalkable(terrainAt(state.map, target)) ? null : 'blocked';
    }
    case 'search':
      return siteAt(state.sites, contestant.position)?.kind === 'base' ? 'locked' : null;
    case 'scan':
    case 'rest':
      return null;
    case 'eat':
      return contestant.items.some(isFood) ? null : 'no-food';
    case 'sleep': {
      const { hours } = action;
      const valid = Number.isInteger(hours) && hours >= 1 && hours <= CONFIG.actions.maxSleepHours;
      return valid ? null : 'invalid-action';
    }
    default:
      return 'invalid-action';
  }
}

const isFood = (item: Item): boolean => item.kind === 'food';

/** How long an action takes this contestant. Being tired does not make sleep take longer. */
export function actionCost(contestant: Contestant, action: Action): Ticks {
  const extra = action.type === 'sleep' ? injurySlowdown(contestant) : slowdown(contestant);
  const cost = baseCost(action);
  return cost + Math.round(cost * extra);
}

/** The longest an action can take anyone, however hurt and tired. */
export function slowestCost(action: Action): Ticks {
  return 2 * baseCost(action);
}

function baseCost(action: Action): Ticks {
  const { walkTilesPerHour, searchHours, scanHours, restHours, eatHours } = CONFIG.actions;
  switch (action.type) {
    case 'move':
      return hoursToTicks(1) / walkTilesPerHour;
    case 'search':
      return hoursToTicks(searchHours);
    case 'scan':
      return hoursToTicks(scanHours);
    case 'rest':
      return hoursToTicks(restHours);
    case 'eat':
      return hoursToTicks(eatHours);
    case 'sleep':
      return hoursToTicks(action.hours);
  }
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
      const { found, ...rest } = search(draft, { ...contestant, fatigue });
      const discovered = [...contestant.discovered, ...rest.discovered];
      update({
        items: found ? [...contestant.items, found] : contestant.items,
        discovered,
        fatigue,
        mind: contestant.mind && {
          ...contestant.mind,
          searched: { found: found !== null, pickedClean: rest.pickedClean },
        },
      });
      return [{ type: 'searched', contestantId, found, ...rest }];
    }
    case 'scan': {
      const discovered = scan(draft, { ...contestant, fatigue });
      update({ discovered: [...contestant.discovered, ...discovered], fatigue });
      return [{ type: 'scanned', contestantId, discovered }];
    }
    case 'rest': {
      const { health, maxHealth } = contestant;
      const healed = isStarving(contestant, endsAt)
        ? 0
        : Math.min(CONFIG.rest.healing, maxHealth - health);
      update({ health: health + healed, fatigue });
      return [{ type: 'rested', contestantId, healed }];
    }
    case 'eat': {
      const { items, nourishedUntil } = contestant;
      const index = items.findIndex(isFood);
      const food = items[index];
      if (!food) return [];
      const { hoursPerFood, fullHours } = CONFIG.hunger;
      const fed = Math.max(endsAt, nourishedUntil) + hoursToTicks(hoursPerFood);
      update({
        items: items.filter((_, i) => i !== index),
        nourishedUntil: Math.min(fed, endsAt + hoursToTicks(fullHours)),
        fatigue,
      });
      return [{ type: 'ate', contestantId, food }];
    }
    case 'sleep': {
      update({ fatigue: Math.max(0, contestant.fatigue - sleepRecovery(action.hours)) });
      return [{ type: 'slept', contestantId }];
    }
  }
}

const sleepRecovery = (hours: number): Ticks => hoursToTicks(hours) * CONFIG.sleep.recoveryPerHour;

/** The contestant asleep where they stand. From here on it is a sleep like any other. */
export function collapse(contestant: Contestant, now: Ticks): Contestant {
  const action: Action = { type: 'sleep', hours: CONFIG.sleep.collapseHours };
  const endsAt = now + actionCost(contestant, action);
  return { ...contestant, activity: { action, startedAt: now, endsAt } };
}

/**
 * The contestant as they are if woken now, rested by the share of the sleep they got. The alarm
 * keeps even the most exhausted going for a while, so that they have a chance to get away.
 */
export function wake(sleeper: Contestant, now: Ticks): Contestant {
  const { activity, fatigue } = sleeper;
  if (activity?.action.type !== 'sleep') return sleeper;
  const { action, startedAt, endsAt } = activity;
  const recovered = Math.floor(
    (sleepRecovery(action.hours) * (now - startedAt)) / (endsAt - startedAt),
  );
  const { exhaustedAfterHours, wokenGraceHours } = CONFIG.sleep;
  const most = hoursToTicks(exhaustedAfterHours - wokenGraceHours);
  return {
    ...sleeper,
    activity: null,
    fatigue: Math.min(most, Math.max(0, fatigue - recovered)),
  };
}
