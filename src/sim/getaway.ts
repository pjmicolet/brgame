import { actionCost } from './actions.ts';
import { CONFIG } from './config.ts';
import { distance } from './map.ts';
import { explore } from './paths.ts';
import { nextInt } from './rng.ts';
import { isInAnnouncedZone } from './zones.ts';
import type { Contestant, ContestantId, DraftState, EncounterAction, Position } from './types.ts';

/** Getting away from people, and other things to do about them that take time. */

export function startActivity(draft: DraftState, id: ContestantId, action: EncounterAction, to?: Position): void {
  const contestant = draft.contestants[id] as Contestant;
  const endsAt = draft.time + actionCost(contestant, action);
  // Wherever they were heading, that way no longer starts here.
  const mind = to && contestant.mind ? { ...contestant.mind, route: '' } : contestant.mind;
  const activity = { action: { ...action }, startedAt: draft.time, endsAt, ...(to && { to }) };
  draft.contestants[id] = { ...contestant, mind, activity };
}

/** Start off for a place out of the way of someone, and out of danger if possible. */
export function getAway(
  draft: DraftState,
  id: ContestantId,
  from: ContestantId,
  type: 'slip-away' | 'flee',
): void {
  const { position } = draft.contestants[id] as Contestant;
  const { position: threat } = draft.contestants[from] as Contestant;
  const { active, announced } = draft.zones;
  const closed = isInAnnouncedZone(draft, position) ? active : [...active, ...announced];
  const reach = explore(draft.map, position, closed, CONFIG.encounters.getAwaySteps);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i));
  const furthest = Math.max(...tiles.map((tile) => distance(tile, threat)));
  const best = tiles.filter((tile) => distance(tile, threat) === furthest);
  startActivity(draft, id, { type }, best[nextInt(draft.rng, best.length)] as Position);
}
