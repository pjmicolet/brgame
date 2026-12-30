import { because } from '../judge.ts';
import { act, REST, type Context, type Decision } from './context.ts';
import { leaveFor } from './hospital.ts';
import { goOut } from './travel.ts';

/** Do as they decided when they heard someone breaking in. */
export function answerNoise(ctx: Context): Decision | null {
  const { mind, view } = ctx;
  const { noise, visit } = mind;
  if (!noise) return null;
  if (view.time >= noise.until || view.scene?.placeKind !== 'hospital') {
    delete mind.noise;
    return null;
  }
  switch (noise.response) {
    case 'went-to-look':
      return view.wayToNoise === null || noise.lookedIn.includes(noise.room) ? null : act(ctx, { type: 'go', room: view.wayToNoise });
    case 'kept-clear':
      return act(ctx, REST);
    case 'made-off':
      return visit?.stage === 'inside' ? leaveFor(ctx, visit, visit.ending ?? because('heard-break-in')) : goOut(ctx);
  }
}
