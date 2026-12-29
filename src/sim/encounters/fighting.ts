import { startFight, takeFightTurn } from '../fight.ts';
import { record } from '../groups.ts';
import type { Move } from '../moves.ts';
import { isIn, passTurn } from '../sides.ts';
import type { DraftState, Encounter, Fight, GameEvent } from '../types.ts';
import { change, encounterIn } from './basics.ts';
import { face, opening } from './beginning.ts';
import { goOn } from './course.ts';

/** What the player does in a fight. How it goes on from there, and ends, is in course.ts. */

/** The player attacks. If the other did not see it coming, the first blow lands before they can act. */
export function attack(draft: DraftState): GameEvent[] {
  const { other, stage } = encounterIn(draft);
  const { playerId } = draft;
  const isSurprise = stage === 'spotted';
  if (isSurprise) face(draft);
  record(draft, playerId, 'attacked', [other]);
  const fight = startFight(draft, playerId, other, isSurprise);
  change(draft, { stage: 'fight', fight });
  const events = opening(draft, other, fight);
  if (!isSurprise) {
    goOn(draft, { fight, ending: null }, other, events);
    const now = draft.encounter?.fight;
    // If the one they were after is out of it already, the player has to choose again.
    if (!now || !isIn(now, other)) return events;
  }
  return [...events, ...fightOn(draft, { type: 'attack' })];
}

/** The player takes their turn in a fight, and the others answer. */
export function fightOn(draft: DraftState, move: Move): GameEvent[] {
  const events: GameEvent[] = [];
  const { playerId } = draft;
  const { other, fight: before } = draft.encounter as Encounter & { fight: Fight };
  // Without a target, the player means whoever they are facing.
  const target = 'target' in move && move.target !== undefined ? move.target : other;
  const aimed = move.type === 'attack' || move.type === 'give-food' ? { ...move, target } : move;
  if (target !== other) change(draft, { other: target });
  const isOpening = before.turns === 0 && before.isSurprise;
  const turn = takeFightTurn(draft, before, playerId, aimed, events);
  const { fight, next } = passTurn(turn.fight, playerId);
  // After a first blow that nobody saw coming, it goes on as if the other side had been attacked just now.
  goOn(draft, { ...turn, fight }, isOpening ? before.between[1] : next, events, target);
  return events;
}
