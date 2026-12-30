import { describe, expect, it } from 'vitest';
import {
  depthOfRow,
  lensThrough,
  scaleAtDepth,
  toGround,
  toScreen,
} from '../../src/ui/projection.ts';

const lens = lensThrough({ centreX: 128, horizonY: 56, y: 147, depth: 112, scale: 1.35 });
const camera = { x: 1000.25, y: 900.5 };

describe('projection', () => {
  it('puts the requested depth on the requested row at the requested scale', () => {
    const point = toScreen(lens, camera, { x: camera.x, y: camera.y - 112 });
    expect(point?.x).toBeCloseTo(128);
    expect(point?.y).toBeCloseTo(147);
    expect(point?.scale).toBeCloseTo(1.35);
    expect(depthOfRow(lens, 147)).toBeCloseTo(112);
  });

  it('maps every ground pixel on screen to the ground and back', () => {
    for (let y = 57; y < 224; y += 5) {
      for (let x = 0; x < 256; x += 15) {
        const ground = toGround(lens, camera, { x, y });
        if (!ground) throw new Error('expected ground');
        const back = toScreen(lens, camera, ground);
        expect(back?.x).toBeCloseTo(x);
        expect(back?.y).toBeCloseTo(y);
      }
    }
  });

  it('keeps north up, east right and distant things smaller', () => {
    const near = toScreen(lens, camera, { x: 1000, y: 800 });
    const north = toScreen(lens, camera, { x: 1000, y: 700 });
    const east = toScreen(lens, camera, { x: 1050, y: 800 });
    if (!near || !north || !east) throw new Error('expected points in view');
    expect(north.y).toBeLessThan(near.y);
    expect(north.scale).toBeLessThan(near.scale);
    expect(east.x).toBeGreaterThan(near.x);
    expect(east.y).toBeCloseTo(near.y);
    expect(near.scale).toBeCloseTo(scaleAtDepth(lens, 100.5));
  });

  it('has no ground above the horizon and nothing behind the camera', () => {
    expect(toGround(lens, camera, { x: 128, y: 56 })).toBeNull();
    expect(toScreen(lens, camera, { x: 1000, y: 901 })).toBeNull();
    expect(toScreen(lens, camera, { x: 1000, y: 900.5 })).toBeNull();
  });
});
