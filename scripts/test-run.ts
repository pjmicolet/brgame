import { createGame, recordAction, startReplay, type Build, type Contestant, type PlayedStep, type Replay } from '../src/sim/index.ts';
import { clockAtText, itemName } from '../src/ui/text.ts';
import { aggressivePolicy, carefulPolicy, playRun, randomPolicy, talkingPolicy, type PlayOptions, type Policy } from './player.ts';
import { findSuspicious, nameFindings, type Finding } from './run-flags.ts';

/** One run of a playtest, played, recorded and flagged. */

/** They take turns, in this order. */
export const STYLES = {
  careful: carefulPolicy,
  talking: talkingPolicy,
  aggressive: aggressivePolicy,
  random: randomPolicy,
} satisfies Record<string, Policy>;

export interface TestRun {
  replay: Replay;
  /** As in the flags of the replay, with their names. */
  findings: ReturnType<typeof nameFindings>;
  /** Such as "died on day 2, 14:05 (killed, a knife)". */
  ending: string;
}

/** Play a run to its end, or to where the game crashes. */
export function testRun(build: Build, seed: number, { policy, ...options }: PlayOptions): TestRun {
  let replay = startReplay(build, seed, options, createGame(seed, options));
  const steps: PlayedStep[] = [];
  const crashes: Finding[] = [];
  try {
    for (const played of playRun(seed, { ...options, ...(policy && { policy }) })) {
      replay = recordAction(replay, played.action, played.after);
      steps.push(played);
    }
  } catch (error) {
    crashes.push({ kind: 'crash', from: steps.length, at: steps.length, weight: 1, comment: describeCrash(error) });
  }
  const findings = nameFindings([...findSuspicious(steps), ...crashes]);
  const flags = findings.map(({ at, name, comment }) => ({ at, name, comment }));
  return { replay: { ...replay, flags }, findings, ending: crashes.length > 0 ? 'CRASHED' : describeEnding(steps) };
}

/** The error, which names the action that caused it, and the place in the code if the game threw it. */
function describeCrash(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const thrown = error.cause instanceof Error ? error.cause : null;
  const place = (thrown ?? error).stack?.split('\n').find((line) => line.includes('/src/'))?.trim();
  return [error.message, place].filter(Boolean).join(' ');
}

function describeEnding(steps: readonly PlayedStep[]): string {
  const last = steps.at(-1);
  if (!last) return 'nothing was played';
  const { contestants, playerId, outcome, time } = last.after;
  const { death } = contestants[playerId] as Contestant;
  if (!death) return `${outcome} on ${clockAtText(time)}`;
  const weapon = death.weapon ? `, ${itemName(death.weapon)}` : '';
  return `died on ${clockAtText(death.time)} (${death.cause}${weapon})`;
}
