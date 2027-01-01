import type { PlanLink, WalkView } from '../../sim/index.ts';
import { createRoomPalette } from '../palette.ts';
import { artFor, standingOn } from './art.ts';
import { drawCrawl, type Tile } from './crawlView.ts';
import type { Pose, Walker } from './walker.ts';

/** The picture of a large place from where the player stands, or anywhere on the way there. */

const FALL_OFF = [1, 1.35] as const;

export class Corridor {
  private colours = createRoomPalette(0);
  private night = 0;
  private drawn = '';

  /**
   * Draw it if anything changed since the last time. Returns whether it did. `opened` are the tiles of the
   * furniture that the player has seen opened.
   */
  draw(
    target: Uint32Array,
    { floorPlan, look: placeLook }: Pick<WalkView, 'floorPlan' | 'look'>,
    walker: Walker,
    night: number,
    locked: readonly PlanLink[],
    opened: ReadonlySet<string>,
  ): boolean {
    const art = artFor(floorPlan, placeLook);
    const { look } = art;
    const pose: Pose = walker.pose();
    const open = look.doors.map(({ link }) => walker.opennessOf(link));
    const shut = look.doors.map(({ link }) => (locked.includes(link) ? 1 : 0));
    const key = `${shut.join('')}/${night}/${pose.level}/${pose.x}/${pose.y}/${pose.quarters}/${pose.dark}/${open.join()}/${[...opened].join()}`;
    if (key === this.drawn) return false;
    this.drawn = key;
    if (night !== this.night) this.colours = createRoomPalette(night);
    this.night = night;
    look.doors.forEach(({ edges, ...door }, i) => {
      for (const edge of edges) Object.assign(edge, shut[i] ? door.locked : door.unlocked, { openness: open[i] as number });
    });
    const tiles = look.tiles[pose.level] as (Tile | null)[][];
    drawCrawl(target, this.colours, {
      tileAt: (x, y) => tiles[y]?.[x] ?? null,
      fallOff: FALL_OFF[pose.level] ?? 1,
      standing: standingOn(art, pose.level, opened),
      plates: look.plates[pose.level] ?? [],
    }, pose);
    return true;
  }

  /** Something else was drawn over it. */
  forgetDrawing(): void {
    this.drawn = '';
  }
}
