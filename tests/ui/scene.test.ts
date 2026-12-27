import { describe, expect, it } from 'vitest';
import type { Spot } from '../../src/sim/index.ts';
import { boxOfObject, objectAt, type SceneObject } from '../../src/ui/scene.ts';
import { SCREEN, toGamePixel, WINDOW } from '../../src/ui/screen.ts';

const sprite = { width: 1, height: 1, pixels: new Uint8Array(1) };
const thing = (id: number, spot: Spot, size = 10): SceneObject => ({
  id,
  label: `Thing ${id}`,
  sprite,
  width: size,
  height: size,
  spot,
});
const middleOf = (object: SceneObject) => {
  const { left, top, width, height } = boxOfObject(object);
  return { x: Math.floor(left + width / 2), y: Math.floor(top + height / 2) };
};

describe('a first-person scene', () => {
  it('has room for something in every spot, each where it can be pointed at', () => {
    const objects: SceneObject[] = [];
    for (const side of ['left', 'middle', 'right'] as const) {
      for (const depth of ['near', 'far'] as const) {
        for (const surface of ['floor', 'wall'] as const) {
          const object = thing(objects.length, { side, depth, surface });
          objects.push(object);
          const { left, top, width, height } = boxOfObject(object);
          expect(left).toBeGreaterThanOrEqual(WINDOW.left);
          expect(top).toBeGreaterThanOrEqual(WINDOW.top);
          expect(left + width).toBeLessThanOrEqual(WINDOW.left + WINDOW.width);
          expect(top + height).toBeLessThanOrEqual(WINDOW.top + WINDOW.height);
          expect(objectAt([object], middleOf(object))).toBe(object);
        }
      }
    }
  });

  it('points at the nearer of two things in line, whatever order they are listed in', () => {
    const near = thing(1, { side: 'middle', depth: 'near', surface: 'floor' }, 16);
    const far = thing(2, { side: 'middle', depth: 'far', surface: 'floor' }, 16);
    expect(objectAt([near, far], middleOf(near))).toBe(near);
    expect(objectAt([far, near], middleOf(near))).toBe(near);
    expect(objectAt([near, far], { x: 0, y: 0 })).toBeNull();
  });
});

describe('the mouse', () => {
  it('finds the right pixel at any whole-number scale, with the canvas anywhere', () => {
    for (const scale of [1, 2, 3, 5]) {
      for (const ratio of [1, 1.5, 2]) {
        const size = scale / ratio;
        const canvas = {
          left: 37 / ratio,
          top: 11 / ratio,
          width: SCREEN.width * size,
          height: SCREEN.height * size,
        };
        for (const [x, y] of [[0, 0], [100, 57], [255, 223]] as const) {
          const page = { x: canvas.left + (x + 0.5) * size, y: canvas.top + (y + 0.5) * size };
          expect(toGamePixel(canvas, page)).toEqual({ x, y });
        }
      }
    }
  });
});
