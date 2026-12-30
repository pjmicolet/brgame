import { canSay } from '../conversation.ts';
import { STRANGER } from '../dialogue/stranger.ts';
import type { Line, Node } from '../dialogue/types.ts';
import { takeTurn } from '../step.ts';
import type { Action, GameState } from '../types.ts';

/** The player does something, and nobody else has had their turn yet. */
export const act = (state: GameState, action: Action): GameState => {
  const result = takeTurn(state, state.playerId, action);
  if (!result.ok) throw new Error(`Seed ${state.seed}: ${JSON.stringify(action)} was rejected: ${result.reason}`);
  return result.state;
};

/** Ask whoever the player is talking to to come along, with the first line that does. */
export function askAlong(state: GameState): GameState {
  const line = STRANGER.nodes[STRANGER.start] as Extract<Node, { lines: unknown }>;
  const ask = line.lines.find(({ id, to }) => typeof to !== 'string' && canSay(state, id)) as Line;
  return act(state, { type: 'say', line: ask.id });
}
