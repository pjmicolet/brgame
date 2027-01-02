import type { HistoryEntry, Mind } from '../../../src/sim/index.ts';

type Groups = typeof import('../../../src/sim/groups.ts');

const minds = new WeakMap<HistoryEntry, Mind>();

/** What someone was like when it went into the history. Later events can change their traits either way. */
export const mindWhen = (entry: HistoryEntry): Mind | undefined => minds.get(entry);

/** For `vi.mock` in the test file, which has to come before anything loads the sim. */
export function rememberMinds(groups: Groups): Groups {
  const record: Groups['record'] = (draft, who, ...rest) => {
    groups.record(draft, who, ...rest);
    const mind = draft.contestants[who]?.mind;
    if (mind) minds.set(draft.history.at(-1) as HistoryEntry, mind);
  };
  return { ...groups, record };
}
