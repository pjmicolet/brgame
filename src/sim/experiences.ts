import { CONFIG } from './config.ts';
import { hardeningBy, withoutWatching } from './hardening.ts';
import type { Experience, Mind, Trait, Traits } from './types.ts';

/** `to` is nobody and `how` is `suffered` unless given. */
export type Happening = Pick<Experience, 'kind' | 'who' | 'time'> & Partial<Pick<Experience, 'to' | 'how'>>;

/** Add something to what someone lived through, and let it change who they are a little. */
export function addExperience(mind: Mind, happening: Happening): Mind {
  const event = { to: null, how: 'suffered', ...happening } as const;
  const { shift } = CONFIG.experiences.kinds[event.kind];
  return {
    ...mind,
    traits: shift ? shifted(mind.traits, shift) : mind.traits,
    experiences: [...withoutWatching(mind.experiences, event), { ...event, hardening: hardeningBy(mind, event) }],
  };
}

function shifted(traits: Traits, { trait, by }: { trait: Trait; by: number }): Traits {
  const { min, max } = CONFIG.character.traits;
  return { ...traits, [trait]: Math.min(max, Math.max(min, traits[trait] + by)) };
}
