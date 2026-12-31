import { required } from './assert.ts';
import { collarCode } from './collar-code.ts';
import { canTalkTo } from './companion-reach.ts';
import { CONFIG } from './config.ts';
import { companionsOf } from './groups.ts';
import { trailView } from './readings.ts';
import type { Action, CollarView, Contestant, ContestantId, GameState, RejectionReason } from './types.ts';

/** Whose collar the player can open, and what they know of the code. */

export type OpenCollar = Extract<Action, { type: 'open-collar' }>;

export const wearerIn = ({ contestants }: GameState, id: ContestantId): Contestant => required(contestants[id], `There is no contestant ${id}`);
const hasTool = ({ items }: Contestant): boolean => items.some(({ type }) => type === 'collar-tool');
export const triesLeft = ({ wrongTries = 0 }: Contestant): number => CONFIG.collar.tries - wrongTries;

/** The code may come from anywhere. */
export function checkCollar(state: GameState, contestant: Contestant, { wearer, code }: OpenCollar): RejectionReason | null {
  const isCode = typeof code === 'string' && /^\d{4}$/.test(code);
  if (contestant.id !== state.playerId || !Number.isInteger(wearer) || !isCode) return 'invalid-action';
  return whyNot(state, contestant, wearer);
}

function whyNot(state: GameState, player: Contestant, wearer: ContestantId): RejectionReason | null {
  if (!hasTool(player)) return 'no-collar-tool';
  if (wearer !== player.id && !canTalkTo(state, wearer)) return 'out-of-reach';
  return wearerIn(state, wearer).collar === 'live' ? null : 'collar-open';
}

export function collarView(state: GameState): CollarView {
  const player = wearerIn(state, state.playerId);
  const { parts } = trailView(state);
  return {
    hasTool: hasTool(player),
    collars: [player, ...companionsOf(state, player.id)].map((one) => ({
      wearer: one.id,
      isOpen: one.collar === 'disarmed',
      canTry: state.encounter === null && whyNot(state, player, one.id) === null,
      triesLeft: triesLeft(one),
    })),
    digits: collarCode(state.seed).map(({ position }) => parts.find((part) => part.position === position)?.digit ?? null),
  };
}
