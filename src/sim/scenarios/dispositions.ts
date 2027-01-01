import { CONFIG } from '../config.ts';
import { newTalk, weighAsking } from '../conversation.ts';
import { fromHoldingBack, planAgainstPlayer } from '../encounters/threat-opening.ts';
import { weighTalking } from '../encounters.ts';
import type { Npc } from '../factors.ts';
import { feelingToward } from '../feelings.ts';
import { refusesToKill } from '../qualities.ts';
import { weighJoining } from '../social/joining.ts';
import { playerIn } from '../staging/basics.ts';
import type { Contestant, GameState } from '../types.ts';
import { weighAttacking } from '../violence.ts';

export const attacks = (state: GameState, stranger: Npc, player: Contestant): boolean =>
  weighAttacking(state, stranger, player, fromHoldingBack(state, stranger.id)).isYes;

/** What decides whether someone is hostile, whatever the player happens to carry. */
export const unarmed = (state: GameState): Contestant => ({ ...playerIn(state), items: [] });

export const isPeaceful = (state: GameState, stranger: Npc): boolean =>
  !attacks(state, stranger, playerIn(state)) &&
  !attacks(state, stranger, unarmed(state)) &&
  planAgainstPlayer(state, stranger.id) === null;

/** Distrustful, and harmless however well they think they would do in a fight. */
export const isWary = (state: GameState, { mind }: Npc): boolean =>
  refusesToKill(mind) && feelingToward(mind, state.playerId, state.time).trust <= CONFIG.encounters.mood.suspiciousUpTo;

export const talks = (state: GameState, stranger: Npc): boolean =>
  weighTalking(stranger, playerIn(state), state.time).isYes;

export const joins = (state: GameState, stranger: Npc): boolean =>
  weighJoining(stranger, [playerIn(state)], state.time).isYes;

/** Whether they would say yes to the player who asks right away. */
export const comesAlong = (state: GameState, stranger: Npc): boolean =>
  isPeaceful(state, stranger) && talks(state, stranger) && weighAsking(state, stranger, newTalk('stranger')).isYes;
