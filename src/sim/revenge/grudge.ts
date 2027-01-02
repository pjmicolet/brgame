import { drawOwnGoal } from '../character.ts';
import { type Npc, npcOf } from '../factors.ts';
import { updateMind } from '../groups.ts';
import { because } from '../judge.ts';
import { changeGoal } from '../lives.ts';
import { memoriesAbout } from '../memories.ts';
import { targetOf } from '../own-goals.ts';
import type { ContestantId, DraftState, MemoryKind, Reason, Revenge, WrongKind } from '../types.ts';

export const updateRevenge = (draft: DraftState, id: ContestantId, changes: Partial<Revenge>): void =>
  updateMind(draft, id, (mind) => (mind.revenge ? { ...mind, revenge: { ...mind.revenge, ...changes } } : mind));

/** Whether someone has set out after this person. */
export const isAfter = (mind: Npc['mind'], id: ContestantId): boolean =>
  mind.revenge?.stage === 'hunting' && targetOf(mind) === id;

/** The main thing someone holds against the person they are after. */
export function grudgeOf({ mind }: Npc): Reason {
  const target = targetOf(mind);
  const kinds: Record<WrongKind, readonly MemoryKind[]> = {
    'stole-food': ['stole-food', 'robbed-by'],
    hurt: [],
    'killed-companion': ['killed-companion', 'killed-dear'],
    'killed-kin': ['killed-companion', 'killed-dear'],
  };
  const wrong = mind.revenge?.wrong;
  const [memory] = wrong ? memoriesAbout(mind, target, kinds[wrong.kind]) : [];
  if (memory) return { type: 'memory', memory: memory.kind, of: target, time: memory.time };
  return wrong?.kind === 'hurt' ? because('badly-hurt', target) : { type: 'goal', goal: 'kill', target, why: 'itself' };
}

/** Let go of it, for these reasons, and find something else to live for. */
export function giveUp(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const { mind } = npcOf(draft, id) as Npc;
  changeGoal(draft, id, drawOwnGoal(draft.rng, mind), reasons, targetOf(mind));
}
