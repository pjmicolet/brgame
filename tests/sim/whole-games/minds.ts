import type { Mind, Reason } from '../../../src/sim/index.ts';

type Groups = typeof import('../../../src/sim/groups.ts');

const minds = new WeakMap<readonly Reason[], Mind>();

/**
 * What someone was like when these reasons first went into the history. A plan or a chase that is carried
 * out later records the same array again, and they may have changed since they weighed it.
 */
export const mindWhenWeighed = (reasons: readonly Reason[]): Mind | undefined => minds.get(reasons);

/** For `vi.mock` in the test file, which has to come before anything loads the sim. */
export function rememberMinds(groups: Groups): Groups {
  const record: Groups['record'] = (draft, who, type, others, reasons = [], details) => {
    groups.record(draft, who, type, others, reasons, details);
    const mind = draft.contestants[who]?.mind;
    if (mind && !minds.has(reasons)) minds.set(reasons, mind);
  };
  return { ...groups, record };
}
