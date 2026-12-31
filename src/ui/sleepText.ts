import { isAlive, type Contestant, type ContestantEvent, type ContestantId, type GameEvent, type GameState, type SleepEffect, type SleepForecast } from '../sim/index.ts';
import { hasFood } from './waste.ts';

/** Words for what sleep does for the player's health, before and after. */

export interface Forecast {
  text: string;
  tone: 'plain' | 'warning' | 'alarm';
}

const said = (tone: Forecast['tone'], ...lines: string[]): Forecast[] => lines.map((text) => ({ text, tone }));

/** What to expect of a sleep that nothing disturbs, which nobody can count on. */
export function describeSleepAhead({ healed, blockedBy, endsStarving, diesOfHunger }: SleepForecast): Forecast[] {
  if (diesOfHunger) return said('alarm', 'You would starve to death', 'before you wake.');
  if (blockedBy === 'starving') return said('warning', 'Too hungry: it will not heal you,', 'and hunger will cost you health.');
  const gain =
    healed > 0 ? said('plain', `It could give you ${healed} health back`)
    : blockedBy === 'full-health' ? said('plain', 'You are at full health already')
    : said('warning', 'Too short to heal you');
  return endsStarving ? [...gain, ...said('warning', 'You will be starving when you wake,', 'and hunger costs you health.')] : gain;
}

const playerIn = (state: GameState) => state.contestants[state.playerId] as Contestant;

function damageTo(id: ContestantId, event: GameEvent): number {
  const isHit = (event.type === 'struck' && event.contestantId === id) || (event.type === 'soldier-shot' && event.target === id);
  return isHit ? (event.damage ?? 0) : 0;
}

/**
 * The player's health on waking, which is before anyone struck them, and what hunger had cost them by
 * then. The sim leaves that out of `healed`. Null if they are dead.
 */
function healthOnWaking(healed: number, before: GameState, after: GameState, events: readonly GameEvent[]): { health: number; lost: number } | null {
  const player = playerIn(after);
  if (!isAlive(player)) return null;
  const blows = events.reduce((sum, event) => sum + damageTo(after.playerId, event), 0);
  const health = player.health + blows;
  return { health, lost: Math.max(0, playerIn(before).health + healed - health) };
}

/** After waking, by themselves or from the announcement. */
export function describeSlept({ healed, blockedBy }: SleepEffect, before: GameState, after: GameState, events: readonly GameEvent[]): string {
  const player = playerIn(after);
  const woke = healthOnWaking(healed, before, after, events);
  const lost = woke?.lost ?? 0;
  const { maxHealth } = player;
  const now = !woke ? '' : woke.health >= maxHealth ? ' You are at full health.' : ` You have ${woke.health} of ${maxHealth}.`;
  if (healed > 0) return `You get ${healed} health back${lost > 0 ? `, but hunger costs you ${lost}` : ''}.${now}`;
  if (blockedBy === 'starving') {
    // The health bar shows what is left. With that number as well this would be too long for the map.
    const remedy = hasFood(player) ? 'Eat something soon.' : 'Find something to eat.';
    return `You are starving and recover nothing${lost > 0 ? `. Hunger costs you ${lost} health` : ''}. ${remedy}`;
  }
  const why = blockedBy === 'full-health' ? 'You were at full health already' : 'It was too short to heal you';
  return lost > 0 ? `${why}, but hunger costs you ${lost}.${now}` : `${why}.`;
}

/**
 * The same when someone cuts a rest or sleep short. This has to be brief, to leave room for who it is on
 * the same page, so it gives what is left after hunger: the change in the health bar right below.
 */
export function describeCutShort(
  { action, healed, blockedBy }: Extract<ContestantEvent, { type: 'interrupted' }>,
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): string {
  if (action !== 'sleep' && action !== 'rest') return '';
  const gained = healed - (healthOnWaking(healed, before, after, events)?.lost ?? 0);
  if (gained > 0) return `You got ${gained} health back.`;
  if (gained < 0) return `Hunger cost you ${-gained} health.`;
  if (healed > 0) return 'Hunger undid the healing.';
  if (blockedBy === 'starving') return 'Too hungry to heal.';
  if (blockedBy === 'full-health') return 'You were at full health.';
  return blockedBy ? 'Too short to heal you.' : '';
}
