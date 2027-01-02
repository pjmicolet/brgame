import { groupOf, record, updateMind } from './groups.ts';
import type { ContestantId, DraftState, Mind, Modifier } from './types.ts';

/** What changes someone during the run. It goes into the history, unlike what they bring from their past. */

/** Change someone, and record which modifiers that gave, strengthened or ended. */
export function changeMind(draft: DraftState, id: ContestantId, change: (mind: Mind) => Mind): void {
  const before = modifiersOf(draft, id);
  updateMind(draft, id, change);
  const after = modifiersOf(draft, id);
  if (after === before) return;
  const isMore = (one: Modifier) => one.percent > (before.find((other) => isSame(one, other))?.percent ?? 0);
  for (const one of after.filter(isMore)) note(draft, id, 'gained-modifier', one);
  for (const one of before) {
    if (!after.some((other) => isSame(one, other))) note(draft, id, 'lost-modifier', one);
  }
}

export function loseModifiers(draft: DraftState, id: ContestantId): void {
  if (!modifiersOf(draft, id).some((one) => isOver(draft, id, one))) return;
  changeMind(draft, id, (mind) => ({ ...mind, modifiers: mind.modifiers.filter((one) => !isOver(draft, id, one)) }));
}

const modifiersOf = (draft: DraftState, id: ContestantId): readonly Modifier[] => draft.contestants[id]?.mind?.modifiers ?? NONE;
const NONE: readonly Modifier[] = [];

/** Hardship lasts as long as the state that it comes from. */
function isOver(draft: DraftState, id: ContestantId, { cause, until }: Modifier): boolean {
  if (cause.type === 'experience' && cause.kind === 'starving') return !draft.contestants[id]?.mind?.isStarving;
  if (cause.type === 'experience' && cause.kind === 'lonely') return groupOf(draft, id) !== null;
  return until !== null && until <= draft.time;
}

const isSame = (one: Modifier, other: Modifier): boolean =>
  one === other || (one.cause.type === 'experience' && other.cause.type === 'experience' && one.cause.kind === other.cause.kind);

function note(draft: DraftState, id: ContestantId, type: 'gained-modifier' | 'lost-modifier', { kind, cause }: Modifier): void {
  const others = cause.type === 'experience' && cause.who !== null ? [cause.who] : [];
  record(draft, id, type, others, [], { modifier: kind, cause });
}
