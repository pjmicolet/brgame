import { required } from '../assert.ts';
import { startFight, takeFightTurn } from '../fight.ts';
import { record } from '../groups.ts';
import type { Move } from '../moves.ts';
import { isIn, passTurn, takeInHand } from '../sides.ts';
import type { DraftState, GameEvent, ItemType } from '../types.ts';
import { bestWeapon } from '../violence.ts';
import { change, encounterIn, playerIn } from './basics.ts';
import { face, opening } from './beginning.ts';
import { goOn } from './course.ts';

export function attack(draft: DraftState, weapon: ItemType | null = bestWeapon(playerIn(draft))): GameEvent[] {
  const { other, stage } = encounterIn(draft);
  const { playerId } = draft;
  const isSurprise = stage === 'spotted';
  if (isSurprise) face(draft);
  record(draft, playerId, 'attacked', [other]);
  const fight = takeInHand(startFight(draft, playerId, other, isSurprise), playerId, weapon);
  const { threat: _, ...encounter } = encounterIn(draft);
  draft.encounter = { ...encounter, stage: 'fight', fight };
  const events = opening(draft, other, fight);
  if (!isSurprise) {
    goOn(draft, { fight, ending: null }, other, events);
    const now = draft.encounter?.fight;
    // If the one they were after is out of it already, the player has to choose again.
    if (!now || !isIn(now, other)) return events;
  }
  return [...events, ...fightOn(draft, { type: 'attack' })];
}

export function fightOn(draft: DraftState, move: Move): GameEvent[] {
  const events: GameEvent[] = [];
  const { playerId } = draft;
  const { other, fight } = encounterIn(draft);
  const before = required(fight, `Player ${playerId} is not in a fight with ${other}`);
  // Without a target, the player means whoever they are facing.
  const target = 'target' in move && move.target !== undefined ? move.target : other;
  const aimed = move.type === 'attack' || move.type === 'give-food' ? { ...move, target } : move;
  if (target !== other) change(draft, { other: target });
  const isOpening = before.turns === 0 && before.isSurprise;
  const turn = takeFightTurn(draft, before, playerId, aimed, events);
  const passed = passTurn(turn.fight, playerId);
  // After a first blow that nobody saw coming, it goes on as if the other side had been attacked just now.
  goOn(draft, { ...turn, fight: passed.fight }, isOpening ? before.between[1] : passed.next, events, target);
  return events;
}
