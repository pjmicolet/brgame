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
      return moodInFight(state, encounter.fight, other);
    case 'threatened':
    case 'bluff':
      return 'aggressive';
    case 'face-off':
      if (encounter.startled) return encounter.startled === 'backs-off' ? 'scared' : 'aggressive';
      return moodTowardPlayer(state, encounter, other);
    case 'talk':
      return moodTowardPlayer(state, encounter, other);
    case 'spoils':
      return null;
  }
}

function moodInFight(state: GameState, fight: Fight | null, me: Npc): EncounterMood {
  if (!fight) return 'aggressive';
  if (wantsOut(fight, me.id)) return 'scared';
  const stance = fighterIn(fight, me.id)?.stance;
  return stance === 'stopped' || stance === 'holds-back' ? moodByFeeling(state, me) : 'aggressive';
}

/** They ask the player to stop, or try to run. */
function wantsOut(fight: Fight, id: ContestantId): boolean {
  const { melee, offer, failedRuns } = fight;
  // Between two, nothing tells whether they have struck again since they failed to run.
  if (!melee) return offer !== null || (failedRuns?.includes(id) ?? false);
  const stance = fighterIn(fight, id)?.stance;
  return stance === 'pleads' || stance === 'runs' || melee.offeredBy?.id === id;
}

function moodTowardPlayer(state: GameState, { talk }: Encounter, me: Npc): EncounterMood {
  const player = state.contestants[state.playerId] as Contestant;
  const isAboutToAttack = talk ? looksHostile(state, me, talk) : weighAttacking(state, me, player).score >= RULES.aggressiveFrom;
  return isAboutToAttack ? 'aggressive' : moodByFeeling(state, me);
}

function moodByFeeling(state: GameState, me: Npc): Exclude<EncounterMood, 'aggressive'> {
  const { playerId, time } = state;
  const player = state.contestants[playerId] as Contestant;
  const { fear, trust } = feelingToward(me.mind, playerId, time);
  if (fear >= RULES.scaredFrom || impressionOn(state, me, player) === 'frightened') return 'scared';
  const isWary = trust <= RULES.suspiciousUpTo || suspects(me.mind, playerId) || accusationOf(state, me.id) !== null;
  if (isWary) return 'suspicious';
  const isTimid = mannerOf(me, time) === 'frightened' && !areCompanions(state, me.id, playerId);
  return isTimid ? 'scared' : 'normal';
}
