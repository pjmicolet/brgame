import { drawOwnGoal } from '../character.ts';
import { type Npc, npcOf } from '../factors.ts';
import { updateMind } from '../groups.ts';
import { because } from '../judge.ts';
import { changeGoal } from '../lives.ts';
import { memoriesOf } from '../memories.ts';
import type { ContestantId, DraftState, Reason, Revenge, WrongKind } from '../types.ts';

export const updateRevenge = (draft: DraftState, id: ContestantId, changes: Partial<Revenge>): void =>
  updateMind(draft, id, (mind) => (mind.revenge ? { ...mind, revenge: { ...mind.revenge, ...changes } } : mind));

/** Whether someone has set out after this person. */
export const isAfter = ({ goal, revenge }: Npc['mind'], id: ContestantId): boolean =>
  revenge?.stage === 'hunting' && goal.target === id;

/** The main thing someone holds against the person they are after. */
export function grudgeOf({ mind }: Npc): Reason {
  const { target } = mind.goal;
  const kinds: Record<WrongKind, readonly string[]> = {
    'stole-food': ['stole-food', 'robbed-by'],
    hurt: [],
    'killed-companion': ['killed-companion', 'killed-dear'],
    'killed-kin': ['killed-companion', 'killed-dear'],
  };
  const wrong = mind.revenge?.wrong;
  const memory = memoriesOf(mind).find(({ kind, who }) => who === target && wrong && kinds[wrong.kind].includes(kind));
  if (memory) return { type: 'memory', memory: memory.kind, of: target, time: memory.time };
  return wrong?.kind === 'hurt' ? because('badly-hurt', target) : { type: 'goal', goal: 'score', target };
}

/** Let go of it, for these reasons, and find something else to live for. */
export function giveUp(draft: DraftState, id: ContestantId, reasons: readonly Reason[]): void {
  const { mind } = npcOf(draft, id) as Npc;
  changeGoal(draft, id, drawOwnGoal(draft.rng, mind.traits), reasons, mind.goal.target);
}
