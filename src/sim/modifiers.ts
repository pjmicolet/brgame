import { record, updateMind } from './groups.ts';
import type { Cause, ContestantId, DraftState, LivedModifier, Modifier } from './types.ts';

/** What changes someone during the run. It goes into the history, unlike what they bring from their past. */

export function gainModifier(draft: DraftState, id: ContestantId, kind: LivedModifier, percent: number, cause: Cause): void {
  if (!draft.contestants[id]?.mind) return;
  const gained = { kind, cause, gained: draft.time, until: null, percent };
  updateMind(draft, id, (mind) => ({ ...mind, modifiers: [...mind.modifiers, gained] }));
  note(draft, id, 'gained-modifier', gained);
}

export function loseModifiers(draft: DraftState, id: ContestantId): void {
  const modifiers = draft.contestants[id]?.mind?.modifiers ?? [];
  const isOver = ({ until }: Modifier) => until !== null && until <= draft.time;
  const lost = modifiers.filter(isOver);
  if (lost.length === 0) return;
  updateMind(draft, id, (mind) => ({ ...mind, modifiers: modifiers.filter((one) => !isOver(one)) }));
  for (const modifier of lost) note(draft, id, 'lost-modifier', modifier);
}

function note(draft: DraftState, id: ContestantId, type: 'gained-modifier' | 'lost-modifier', { kind, cause }: Modifier): void {
  const others = cause.type === 'experience' && cause.who !== null ? [cause.who] : [];
  record(draft, id, type, others, [], { modifier: kind, cause });
}
