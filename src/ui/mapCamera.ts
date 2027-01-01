import { lensThrough } from './projection.ts';
import { SCREEN, STRIP_HEIGHT, TILE, WINDOW } from './screen.ts';

/** Where the map is seen from. */

/** Where on a tile someone stands, in ground pixels from its north-west corner. */
export const FOOTING = { x: TILE / 2, y: 12 };

/** How far the camera stays behind the player, in ground pixels. */
export const FOLLOW_DISTANCE = 112;
export const PLAYER_ROW = 134;

export const LENS = lensThrough({
  centreX: SCREEN.width / 2,
  horizonY: WINDOW.top + STRIP_HEIGHT + 24,
  y: PLAYER_ROW,
  depth: FOLLOW_DISTANCE,
  scale: 1.35,
});

/** Nearest scenery worth drawing: anything closer is wholly below the screen. */
export const NEAREST_DEPTH = 45;
