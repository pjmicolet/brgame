import { CONFIG } from './config.ts';
import { distance } from './map.ts';
import type { Contestant, Death, GameState, Grave } from './types.ts';

type Dead = Contestant & { death: Death };

/** The graves that the player can see from where they are, in the order of the first death at each. */
export function gravesInSight({ contestants, playerId }: GameState): readonly Grave[] {
  const player = contestants[playerId];
  if (!player) return [];
  const dead = contestants
    .filter((one): one is Dead => one.death !== null && one.id !== playerId)
    .filter(({ position }) => distance(position, player.position) <= CONFIG.graves.seenFrom)
    .sort((a, b) => a.death.time - b.death.time);

  const isFirstThere = ({ position }: Dead, i: number) => dead.findIndex((one) => distance(one.position, position) === 0) === i;
  return dead.filter(isFirstThere).map(({ position }) => ({
    position,
    dead: dead.filter((one) => distance(one.position, position) === 0).map(inscription),
  }));
}

const inscription = ({ id, name, death: { time, cause, weapon = null } }: Dead): Grave['dead'][number] => ({
  id,
  name,
  time,
  cause,
  weapon,
});
