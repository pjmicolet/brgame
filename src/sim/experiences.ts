import { hardeningBy, withoutWatching } from './hardening.ts';
import type { Experience, Mind } from './types.ts';

/** `to` is nobody and `how` is `suffered` unless given. */
export type Happening = Pick<Experience, 'kind' | 'who' | 'time'> & Partial<Pick<Experience, 'to' | 'how'>>;

/** Add something to what someone lived through. */
export function addExperience(mind: Mind, happening: Happening): Mind {
  const event = { to: null, how: 'suffered', ...happening } as const;
  return {
    ...mind,
    experiences: [...withoutWatching(mind.experiences, event), { ...event, hardening: hardeningBy(mind, event) }],
  };
}
