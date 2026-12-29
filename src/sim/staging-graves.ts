import { hoursToTicks } from './clock.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { separate } from './groups.ts';
import { distance, siteAt } from './map.ts';
import { explore } from './paths.ts';
import { nextInt, type Rng } from './rng.ts';
import { kill } from './run.ts';
import { bring, change, playerIn, standOutside } from './staging.ts';
import type { ContestantId, Death, DraftState, Position } from './types.ts';

const RULES = CONFIG.scenarios.graves;

/** Put the player outdoors, with a grave close by, a shared one further off and one just out of sight. */
export function standAmongGraves(draft: DraftState, rng: Rng): DraftState {
  const { near, shared, outOfSight } = RULES;
  const [near1, shared1, shared2, far1, survivor] = draft.contestants
    .filter((one) => one.id !== draft.playerId && isAlive(one) && hasDeparted(one, draft.time))
    .map(({ id }) => id);
  if (near1 === undefined || shared1 === undefined || shared2 === undefined || far1 === undefined || survivor === undefined) {
    throw new Error(`Seed ${draft.seed}: too few people are left for the graves`);
  }
  const [nearTile, sharedTile, farTile] = findGround(draft, rng);
  bury(draft, near1, nearTile, near.minutesAgo, { cause: 'killed', weapon: 'knife' });
  // Nobody dies of these on the first day, but this way there is one of each to read.
  bury(draft, shared1, sharedTile, shared.minutesAgo[0], { cause: 'hunger' });
  bury(draft, shared2, sharedTile, shared.minutesAgo[1], { cause: 'kill-zone' });
  bury(draft, far1, farTile, outOfSight.minutesAgo, { cause: 'killed', weapon: null });
  return draft;
}

/** Move the player to where no other grave is near, and there is a tile for each of the new ones. */
function findGround(draft: DraftState, rng: Rng): [Position, Position, Position] {
  for (let i = 0; i < CONFIG.scenarios.attempts; i++) {
    standOutside(draft, rng);
    const { position } = playerIn(draft);
    const isTaken = draft.contestants.some((one) => !isAlive(one) && distance(one.position, position) <= RULES.outOfSight.steps);
    if (isTaken) continue;
    const near = tileAway(draft, rng, RULES.near.steps);
    const shared = tileAway(draft, rng, RULES.shared.steps);
    const far = tileAway(draft, rng, RULES.outOfSight.steps);
    if (near && shared && far) return [near, shared, far];
  }
  throw new Error(`Seed ${draft.seed}: no room for the graves`);
}

/** Open ground exactly so many steps from the player, without a detour. Null if there is none. */
function tileAway(draft: DraftState, rng: Rng, steps: number): Position | null {
  const { map, sites, zones } = draft;
  const { position } = playerIn(draft);
  const reach = explore(map, position, [...zones.active, ...zones.announced], steps);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i)).filter(
    (tile) => distance(tile, position) === steps && siteAt(sites, tile) === null,
  );
  return tiles.length === 0 ? null : (tiles[nextInt(rng, tiles.length)] as Position);
}

function bury(draft: DraftState, id: ContestantId, position: Position, minutesAgo: number, how: Pick<Death, 'cause' | 'weapon'>): void {
  // Their companions were elsewhere, and do not know.
  separate(draft, id);
  bring(draft, id, position);
  kill(draft, id, how.cause);
  change(draft, id, { death: { ...how, time: draft.time - hoursToTicks(minutesAgo / 60) } });
}
