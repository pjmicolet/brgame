import { encounterChoices, type Action, type Encounter, type GameState } from '../src/sim/index.ts';
import { hoursToTicks } from '../src/sim/clock.ts';
import type { Run } from '../src/ui/run.ts';
import { timeLabel } from './replay-report.ts';

/** How the player gets out of each stage of an encounter with the least fuss. The first that is possible. */
const WAYS_OUT: Readonly<Record<Encounter['stage'], readonly Action['type'][]>> = {
  spotted: ['hide'],
  'face-off': ['talk'],
  talk: ['walk-away'],
  bluff: ['back-down'],
  threatened: ['hand-over', 'have-nothing'],
  chase: ['let-go'],
  fight: ['accept-truce', 'flee'],
  spoils: ['walk-away'],
};

/** Rest for so many hours, and get out of every encounter that comes up. `take` is for each action. Returns how it went. */
export function waitHours(run: Pick<Run, 'state'>, hours: number, take: (action: Action) => void): string {
  const until = run.state.time + hoursToTicks(hours);
  let encounters = run.state.encounter ? 1 : 0;
  while (run.state.time < until && run.state.outcome === null) {
    const wasAlone = run.state.encounter === null;
    take(nextAction(run.state));
    if (wasAlone && run.state.encounter) encounters++;
  }
  const { time, outcome } = run.state;
  const met = `The player waited until ${timeLabel(time)}, and got out of ${encounters} encounter(s)`;
  return outcome === null ? `${met}.` : `${met}. STOPPED EARLY: the run is over, ${JSON.stringify(outcome)}.`;
}

function nextAction(state: GameState): Action {
  if (!state.encounter) return { type: 'rest' };
  const choices = encounterChoices(state);
  for (const way of WAYS_OUT[state.encounter.stage]) {
    const choice = choices.find(({ type }) => type === way);
    if (choice) return choice;
  }
  throw new Error(`No way out of the encounter: ${state.encounter.stage}`);
}
