import { CONFIG } from './config.ts';
import { SIZE } from './grid.ts';
import { TERRAIN_CODES } from './map.ts';
import type { IslandMap, PlaceInScene, Position, SmallScene, ThingInScene } from './types.ts';

/** The land of a small scene, on a map of the usual size. */

const { fieldTiles } = CONFIG.smallScene;
const FIELD: readonly string[] = Array<string>(fieldTiles).fill(TERRAIN_CODES.field.repeat(fieldTiles));
const MIDDLE: PlaceInScene = [fieldTiles / 2, fieldTiles / 2];

export const landOf = ({ land }: SmallScene): readonly string[] => land ?? FIELD;

/** With the building that stands in the field if the scene has no land of its own. */
export function thingsOf({ land, things = [] }: SmallScene): readonly ThingInScene[] {
  const isMiddleTaken = things.some((thing) => 'site' in thing && String(thing.at) === String(MIDDLE));
  return land || isMiddleTaken ? things : [{ site: 'lot', at: MIDDLE }, ...things];
}

/** Where the north-west corner of the land is: at that of an area, so that it lies in as few of them as possible. */
function cornerOf(land: readonly string[]): Position {
  const { quadrants, quadrantTiles, seaBorder } = CONFIG.map;
  const start = (tiles: number) => Math.max(seaBorder, Math.floor((quadrants - Math.ceil(tiles / quadrantTiles)) / 2) * quadrantTiles);
  return { x: start(land[0]?.length ?? 0), y: start(land.length) };
}

export function onMap(scene: SmallScene, [x, y]: PlaceInScene): Position {
  const corner = cornerOf(landOf(scene));
  return { x: corner.x + x, y: corner.y + y };
}

export function createMap(scene: SmallScene): IslandMap {
  const land = landOf(scene);
  const corner = cornerOf(land);
  const rows = Array.from({ length: SIZE }, (_, y) => {
    const row = land[y - corner.y] ?? '';
    return (TERRAIN_CODES.sea.repeat(corner.x) + row).padEnd(SIZE, TERRAIN_CODES.sea);
  });
  return { width: SIZE, height: SIZE, rows };
}
