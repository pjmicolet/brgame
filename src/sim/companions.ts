import { appearanceOf, conditionOf } from './appearance.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { newTalk } from './conversation.ts';
import { HAPPENINGS } from './dialogue/remarks.ts';
import { ADMISSIONS, TAKES_ASIDE, WARNINGS } from './dialogue/warnings.ts';
import { compassTo, doingOf } from './encounter-view.ts';
import { isAsleep } from './factors.ts';
import { word } from './facts.ts';
import { areCompanions, companionsOf } from './groups.ts';
import { distance } from './map.ts';
import { isInOtherRoom } from './places.ts';
import type { CompanionView, Contestant, ContestantId, DraftState, GameEvent, GameState } from './types.ts';
import { weaponSeenOn } from './violence.ts';
import { admit, companionsWithWarnings, giveWarning } from './warnings.ts';

/** The people who travel with the player, as the player knows them. */

export function companionsView(state: GameState): CompanionView[] {
  const { playerId, acquaintances } = state;
  const me = state.contestants[playerId] as Contestant;
  if (me.mind) return [];
  return companionsOf(state, playerId).map((other) => {
    const { id, name, position } = other;
    const isInSight = distance(position, me.position) <= CONFIG.social.sight && !isInOtherRoom(state, me, other);
    return {
      id,
      ...appearanceOf(other),
      name: acquaintances.some((one) => one.id === id && one.isNamed) ? name : null,
      condition: isInSight ? conditionOf(other) : null,
      weapon: isInSight ? (weaponSeenOn(me, other) ?? 'none') : null,
      doing: isInSight ? doingOf(other) : null,
      direction: isInSight ? compassTo(me.position, position) : null,
      distance: isInSight ? distance(position, me.position) : null,
      canTalk: canTalkTo(state, id),
      canAttack: canAttackCompanion(state, id),
    };
  });
}

/** Whether a companion is awake and near enough to call over. */
export const canTalkTo = (state: GameState, id: ContestantId): boolean =>
  canAttackCompanion(state, id) && !isAsleep(state.contestants[id] as Contestant);

/** Whether a companion is alive and close by, with no walls of a large place in between, and the player is free to turn to them. */
export function canAttackCompanion(state: GameState, id: ContestantId): boolean {
  const { playerId, contestants } = state;
  const other = contestants[id];
  if (!other || !areCompanions(state, id, playerId) || state.encounter) return false;
  const me = contestants[playerId] as Contestant;
  if (!isAlive(other) || isInOtherRoom(state, me, other)) return false;
  return distance(me.position, other.position) <= CONFIG.npc.nearPlayerSteps;
}

/** Tell the player what they have noticed about their companions since their last turn. */
export function tellCompanionNews(draft: DraftState): GameEvent[] {
  const { companionNews: news, playerId } = draft;
  if (news.length > 0) draft.companionNews = [];
  if (!isAlive(draft.contestants[playerId] as Contestant)) return [];
  const told = news.map(({ who, what, reason }): GameEvent => ({
    type: 'companion',
    contestantId: playerId,
    otherId: who,
    what,
    text: word(HAPPENINGS[what], draft, who, null, reason),
  }));
  return [...told, ...companionsWithWarnings(draft).map(({ who, inquiry }) => warnPlayer(draft, who, inquiry))];
}

/** A companion tells the player at once that someone was asking about them, and all there is to say about it. */
function warnPlayer(draft: DraftState, who: ContestantId, inquiry: number): GameEvent {
  const news = giveWarning(draft, who, inquiry);
  admit(draft, news.warning);
  const talk = { ...newTalk('companion'), news };
  const says = [WARNINGS, ...(draft.warnings[news.warning]?.admitted ? [ADMISSIONS] : [])].map((options) => word(options, draft, who, talk));
  const text = `${word(TAKES_ASIDE, draft, who, null)} "${says.join(' ')}"`;
  return { type: 'companion', contestantId: draft.playerId, otherId: who, what: 'warned', text };
}
