import { describe, expect, it } from 'vitest';
import { beside, Building, isSameSpot, spotKey, type Plan } from '../../src/ui/crawl/grid.ts';
import { HOSPITAL } from '../../src/ui/crawl/hospitalPlan.ts';
import { DIRECTIONS, turned } from '../../src/ui/directions.ts';

const hospital = new Building(HOSPITAL);

/** Two rooms side by side, joined by a door in the top row and an opening at the bottom. */
const PLAN: Plan = {
  legend: { A: 'a', B: 'b' },
  levels: [['AAABB', 'AAABB', 'AAABB', 'A....']],
  links: [
    { level: 0, x: 2, y: 0, side: 'east', kind: 'door', look: '' },
    { level: 0, x: 2, y: 2, side: 'east', kind: 'opening', look: '' },
  ],
  furniture: [{ level: 0, x: 1, y: 1, kind: 'bed' }],
  start: { level: 0, x: 0, y: 0, facing: 'east' },
};
const at = (x: number, y: number) => ({ level: 0, x, y });

describe('a building on a grid', () => {
  const building = new Building(PLAN);

  it('has walls where rooms meet and around the outside, and doors that work from both sides', () => {
    expect(building.edgeAt(at(0, 0), 'east')).toBe('none');
    expect(building.edgeAt(at(2, 1), 'east')).toBe('wall');
    expect(building.edgeAt(at(0, 0), 'north')).toBe('wall');
    expect(building.edgeAt(at(2, 0), 'east')).toBe(building.edgeAt(at(3, 0), 'west'));
    expect(building.stepFrom(at(2, 0), 'east')?.to).toEqual(at(3, 0));
    expect(building.stepFrom(at(2, 1), 'east')).toBeNull();
  });

  it('is seen through openings, but not through walls or doors', () => {
    expect(building.canSee(at(0, 2), at(4, 2))).toBe(true);
    expect(building.canSee(at(0, 0), at(4, 0))).toBe(false);
    expect(building.canSee(at(0, 1), at(4, 1))).toBe(false);
    expect(building.canSee(at(2, 1), at(4, 2))).toBe(false);
  });

  it('is seen the same from both ends of a line', () => {
    for (const from of hospital.spots()) {
      for (const to of hospital.spots()) expect(hospital.canSee(from, to)).toBe(hospital.canSee(to, from));
    }
  });

  it('shows what is ahead and nothing behind', () => {
    const seen = building.visibleFrom({ ...at(1, 2), facing: 'east' }, 9).map(spotKey);
    expect(seen).toEqual(expect.arrayContaining(['0:1,2', '0:2,2', '0:3,2', '0:4,2', '0:2,1']));
    expect(seen).not.toContain('0:0,2');
    expect(seen).not.toContain('0:3,0');
    expect(building.visibleFrom({ ...at(1, 2), facing: 'east' }, 1).map(spotKey)).not.toContain('0:3,2');
  });
});

describe('the plan of the hospital', () => {
  it('has only rooms that it names, and all of them', () => {
    const letters = new Set(HOSPITAL.levels.flat().flatMap((row) => [...row]).filter((letter) => letter !== '.'));
    expect([...letters].sort()).toEqual(Object.keys(HOSPITAL.legend).sort());
    for (const rows of HOSPITAL.levels) expect(new Set(rows.map((row) => row.length)).size).toBe(1);
  });

  it('has doors only in walls between two different rooms', () => {
    for (const link of HOSPITAL.links) {
      expect(hospital.roomAt(link), JSON.stringify(link)).not.toBeNull();
      const beyond = hospital.roomAt(beside(link, link.side));
      if (link.kind === 'door' || link.kind === 'opening') expect(beyond, JSON.stringify(link)).not.toBeNull();
      expect(beyond, JSON.stringify(link)).not.toBe(hospital.roomAt(link));
    }
  });

  it('keeps both sides of every way through free', () => {
    for (const link of HOSPITAL.links) {
      expect(hospital.furnitureAt(link)).toBeNull();
      const step = hospital.stepFrom(link, link.side);
      if (step) expect(hospital.furnitureAt(step.to)).toBeNull();
    }
  });

  it('has stairs that lead back to where they started', () => {
    const stairs = HOSPITAL.links.filter(({ kind }) => kind === 'stairs');
    expect(stairs).toHaveLength(2);
    for (const { to, ...from } of stairs) {
      if (!to) throw new Error('These stairs lead nowhere');
      const back = stairs.find((other) => isSameSpot(other, to));
      expect(back?.to && isSameSpot(back.to, from)).toBe(true);
      // Whoever comes out has the stairs behind them.
      expect(back?.side).toBe(turned(to.facing, 2));
    }
  });

  it('lets every free tile and every piece of furniture be reached from the entrance', () => {
    const steps = hospital.walkFrom(HOSPITAL.start);
    for (const spot of hospital.spots()) {
      const isReached = hospital.furnitureAt(spot)
        ? DIRECTIONS.some((side) => {
            const from = hospital.stepFrom(spot, side);
            return from !== null && steps.has(spotKey(from.to));
          })
        : steps.has(spotKey(spot));
      expect(isReached, spotKey(spot)).toBe(true);
    }
  });

  it('has furniture inside rooms, one piece to a tile', () => {
    for (const thing of HOSPITAL.furniture) expect(hospital.roomAt(thing), JSON.stringify(thing)).not.toBeNull();
    expect(new Set(HOSPITAL.furniture.map(spotKey)).size).toBe(HOSPITAL.furniture.length);
  });
});
