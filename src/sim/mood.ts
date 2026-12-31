import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { looksHostile } from './conversation.ts';
import { npcOf, type Npc } from './factors.ts';
import { accusationOf, mannerOf } from './facts.ts';
import { feelingToward, suspects } from './feelings.ts';
import { areCompanions } from './groups.ts';
import { fighterIn } from './sides.ts';
import { impressionOn } from './threats.ts';
import type { Contestant, ContestantId, Encounter, EncounterMood, Fight, GameState } from './types.ts';
import { weighAttacking } from './violence.ts';

const RULES = CONFIG.encounters.mood;

/** Null for the dead, for killers, and for the player, whom the screen looks at in the same way. */
export function encounterMood(state: GameState, encounter: Encounter): EncounterMood | null {
  const other = npcOf(state, encounter.other);
  if (!other || !isAlive(other) || other.isKiller) return null;
  switch (encounter.stage) {
    case 'spotted':
      return 'normal';
    case 'chase':
      return 'scared';
    case 'fight':
      return encounter.fight && wantsOut(encounter.fight, other.id) ? 'scared' : 'aggressive';
    case 'threatened':
    case 'bluff':
      return 'aggressive';
    case 'face-off':
    case 'talk':
      if (encounter.startled) return encounter.startled === 'backs-off' ? 'scared' : 'aggressive';
      return moodByFeeling(state, encounter, other);
    case 'spoils':
      return null;
  }
}

/** They ask the player to stop, or try to run. */
function wantsOut(fight: Fight, id: ContestantId): boolean {
  const { melee, offer, failedRuns } = fight;
  // Between two, nothing tells whether they have struck again since they failed to run.
  if (!melee) return offer !== null || (failedRuns?.includes(id) ?? false);
  const stance = fighterIn(fight, id)?.stance;
  return stance === 'pleads' || stance === 'runs' || melee.offeredBy?.id === id;
}

function moodByFeeling(state: GameState, { talk }: Encounter, me: Npc): EncounterMood {
  const { playerId, time } = state;
  const player = state.contestants[playerId] as Contestant;
  const isAboutToAttack = talk ? looksHostile(state, me, talk) : weighAttacking(state, me, player).score >= RULES.aggressiveFrom;
  if (isAboutToAttack) return 'aggressive';
  const { fear, trust } = feelingToward(me.mind, playerId, time);
  if (fear >= RULES.scaredFrom || impressionOn(state, me, player) === 'frightened') return 'scared';
  const isWary = trust <= RULES.suspiciousUpTo || suspects(me.mind, playerId) || accusationOf(state, me.id) !== null;
  if (isWary) return 'suspicious';
  const isTimid = mannerOf(me, time) === 'frightened' && !areCompanions(state, me.id, playerId);
  return isTimid ? 'scared' : 'normal';
}
