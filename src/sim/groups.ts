import { learnAlive } from './awareness.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { addExperience } from './experiences.ts';
import { qualityOf } from './qualities.ts';
import { distance } from './map.ts';
import type {
  CompanionHappening,
  Contestant,
  ContestantId,
  DraftState,
  GameState,
  Group,
  HistoryEntry,
  Mind,
  Reason,
} from './types.ts';

/** Who travels with whom. */

export const groupOf = ({ groups }: GameState, id: ContestantId): Group | null =>
  groups.find(({ members }) => members.includes(id)) ?? null;

/** Everyone in their group, or only themselves. */
export const partyOf = (state: GameState, id: ContestantId): readonly ContestantId[] =>
  groupOf(state, id)?.members ?? [id];

export function companionsOf(state: GameState, id: ContestantId): Contestant[] {
  return partyOf(state, id)
    .filter((other) => other !== id)
    .map((other) => state.contestants[other] as Contestant);
}

export const areCompanions = (state: GameState, a: ContestantId, b: ContestantId): boolean =>
  a !== b && partyOf(state, a).includes(b);

/** Companions close enough to keep an eye on. */
export function companionsInSight(state: GameState, id: ContestantId): Contestant[] {
  const me = state.contestants[id] as Contestant;
  return companionsOf(state, id).filter(
    (other) => distance(other.position, me.position) <= CONFIG.social.sight,
  );
}

/** Companions keep track together, so none of them goes back to where another has already been. */
export const spotsRemembered = (companions: number): number =>
  CONFIG.npc.spotsRemembered * (1 + companions);

export function updateMind(draft: DraftState, id: ContestantId, change: (mind: Mind) => Mind): void {
  const contestant = draft.contestants[id] as Contestant;
  if (contestant.mind) draft.contestants[id] = { ...contestant, mind: change(contestant.mind) };
}

/** The parts of an entry that only some kinds have. */
export type Details = Pick<HistoryEntry, 'goal' | 'outlook' | 'item' | 'news' | 'wrong' | 'visit' | 'site' | 'modifier' | 'cause'>;

export function record(
  draft: DraftState,
  who: ContestantId,
  type: HistoryEntry['type'],
  others: readonly ContestantId[],
  reasons: readonly Reason[] = [],
  details: Details = {},
): void {
  const at = (draft.contestants[who] as Contestant).position;
  draft.history.push({ time: draft.time, at, who, type, with: others, reasons, ...details });
}

/** The player leads, or else the most aggressive, or the first of them. */
function groupFrom(state: GameState, ids: readonly ContestantId[]): Group {
  const members = [...ids].sort((a, b) => a - b);
  const aggression = (id: ContestantId) => {
    const mind = state.contestants[id]?.mind;
    return mind ? qualityOf(mind, 'aggression') : Number.POSITIVE_INFINITY;
  };
  const [leader] = [...members].sort((a, b) => (aggression(b) > aggression(a) ? 1 : aggression(b) < aggression(a) ? -1 : a - b));
  return { members, leader: leader as ContestantId };
}

/** Make one group of all these people. They know of each other from here on. */
export function unite(draft: DraftState, ids: readonly ContestantId[]): void {
  const others = draft.groups.filter(({ members }) => !members.some((id) => ids.includes(id)));
  draft.groups = [...others, groupFrom(draft, ids)];
  draft.meetings = draft.meetings.filter(
    ({ between: [a, b] }) => !(ids.includes(a) && ids.includes(b)),
  );
  for (const id of ids) for (const other of ids) learnAlive(draft, id, other);
}

/** Take someone out of their group. `unaware` are those who do not see them go. */
export function separate(
  draft: DraftState,
  id: ContestantId,
  unaware: readonly ContestantId[] = [],
): void {
  const group = groupOf(draft, id);
  if (!group) return;
  const me = draft.contestants[id] as Contestant;
  const rest = group.members.filter((member) => member !== id);
  const others = draft.groups.filter((other) => other !== group);
  draft.groups = rest.length > 1 ? [...others, groupFrom(draft, rest)] : others;
  if (!isAlive(me)) return;
  for (const other of rest) {
    const { position } = draft.contestants[other] as Contestant;
    if (distance(position, me.position) > CONFIG.contact.endDistance) continue;
    const between = [Math.min(id, other), Math.max(id, other)] as const;
    const aware = between.filter((one) => !unaware.includes(one));
    draft.meetings = [...draft.meetings, { between, aware, hasLooked: true }];
  }
}

/**
 * Something happened to `who`, a companion of `others`. If the player is one of them, keep what they
 * can notice of it until it is their turn. Returns whether there is anything.
 */
export function tellPlayer(
  draft: DraftState,
  who: ContestantId,
  happened: Exclude<CompanionHappening, 'gone' | 'warned'> | 'slipped-away',
  others: readonly ContestantId[],
  reason: Reason | null = null,
): boolean {
  const player = draft.contestants[draft.playerId] as Contestant;
  if (player.mind || !isAlive(player) || !others.includes(player.id)) return false;
  // They are telling each other to their face.
  if (draft.encounter?.other === who) return false;
  const isNear = distance((draft.contestants[who] as Contestant).position, player.position) <= CONFIG.social.sight;
  const isSeen = isNear && player.activity?.action.type !== 'sleep';
  // A body beside them is there to see when they wake up.
  const isKnown = isSeen || (isNear && happened === 'died');
  const seen = happened === 'slipped-away' ? 'gone' : happened;
  const what = isKnown ? seen : UNSEEN[happened];
  if (what === null) return false;
  draft.companionNews = [...draft.companionNews, { who, what, reason: what === 'argued' || what === 'parted' ? reason : null }];
  return true;
}

/** What the player finds out later about what they did not see. */
const UNSEEN = {
  argued: null,
  fought: null,
  hungry: null,
  wary: null,
  parted: 'gone',
  'slipped-away': 'gone',
  'stole-food': 'stole-food',
  lost: 'lost',
  died: 'lost',
  brought: 'brought',
  'spoke-darkly': null,
  'sized-up': null,
  watched: null,
  'killed-sleeper': null,
} as const;

/** Someone in a group died. Those who were there know it at once, unless they slept through it. */
export function loseToDeath(draft: DraftState, id: ContestantId): void {
  const others = companionsOf(draft, id).map((companion) => companion.id);
  if (others.length === 0) return;
  for (const { id: witness, mind } of companionsInSight(draft, id)) {
    if (mind?.missed.some(({ victim }) => victim === id)) continue;
    updateMind(draft, witness, (mind) => addExperience(mind, { kind: 'death', who: id, how: 'saw', time: draft.time }));
  }
  tellPlayer(draft, id, 'died', others);
  separate(draft, id);
  record(draft, id, 'died', others);
}
