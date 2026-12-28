import { actionCost, interrupt } from './actions.ts';
import { hoursToTicks } from './clock.ts';
import { isAlive, isStarving } from './condition.ts';
import { CONFIG } from './config.ts';
import { appearanceOf } from './encounter-view.ts';
import { foodOf, fromFeelings, fromPressure, isAsleep, npcOf, readiness, type Npc } from './factors.ts';
import { areCompanions, record } from './groups.ts';
import { fromTrait, judge, type Factor, type Verdict } from './judge.ts';
import { isVisibleTo } from './knowledge.ts';
import { undergo } from './lives.ts';
import { distance } from './map.ts';
import { canSee, notices, type Showing } from './noticing.ts';
import { explore } from './paths.ts';
import { nextInt } from './rng.ts';
import { impress, keepAway, weighJoining, weighSharing } from './social.ts';
import { isInAnnouncedZone } from './zones.ts';
import type {
  Contestant,
  ContestantId,
  DraftState,
  Encounter,
  EncounterAction,
  EncounterEnd,
  EncounterEvent,
  EncounterStart,
  GameEvent,
  GameState,
  Item,
  Position,
  Question,
  Testimony,
} from './types.ts';

/**
 * Encounters of the player. NPCs settle things among themselves at once, in social.ts, but the
 * player has to be asked. Until they have answered, the encounter waits in the state.
 */

const RULES = CONFIG.encounters;

/** Whether there is someone at the controls. */
export const isInteractive = ({ contestants, playerId }: GameState): boolean =>
  contestants[playerId]?.mind === null;

const playerIn = (draft: DraftState): Contestant => draft.contestants[draft.playerId] as Contestant;

type Told<T = EncounterEvent> = T extends EncounterEvent ? Omit<T, 'otherId'> : never;

/** Wrap what happened between the player and someone as an event. */
const tell = ({ playerId }: DraftState, otherId: ContestantId, told: Told): GameEvent =>
  ({ contestantId: playerId, otherId, ...told }) as GameEvent;

/** The player and someone else have come close, and at least one of them has noticed the other. */
export function meetPlayer(draft: DraftState, otherId: ContestantId): GameEvent[] {
  const { playerId } = draft;
  const other = npcOf(draft, otherId);
  if (!other) return [];
  const seesPlayer = isAware(draft, otherId, playerId);
  const isSeen = isAware(draft, playerId, otherId);
  if (seesPlayer) impress(draft, otherId, playerId);
  if (isAtBase(draft)) return [];
  if (draft.encounter) {
    if (isSeen) draft.sightings = [...draft.sightings, otherId];
    return [];
  }
  if (isSeen) return begin(draft, otherId, seesPlayer ? 'both-noticed' : 'you-noticed');
  return considerPlayer(draft, otherId);
}

const isAware = ({ meetings }: DraftState, id: ContestantId, of: ContestantId): boolean =>
  meetings.some(({ between, aware }) => between.includes(id) && between.includes(of) && aware.includes(id));

function isAtBase(draft: DraftState): boolean {
  const base = draft.sites.find(({ kind }) => kind === 'base');
  return base !== undefined && distance(base.position, playerIn(draft).position) <= RULES.baseRange;
}

/** Someone has noticed the player, who has no idea. They may come over, or keep to themselves. */
function considerPlayer(draft: DraftState, id: ContestantId): GameEvent[] {
  const me = npcOf(draft, id) as Npc;
  const player = playerIn(draft);
  if (isAsleep(player)) return [];
  const needsFood = isBegging(me, draft);
  const wish = weighJoining(me, [player], draft.time);
  if (!wish.isYes && !needsFood) {
    keepAway(draft, id, player.id, wish.reasons);
    return [];
  }
  const need = { type: 'need', need: 'no-food' } as const;
  record(draft, id, 'approached', [player.id], needsFood ? [need] : wish.reasons);
  return begin(draft, id, 'they-approached');
}

const isBegging = (me: Npc, { time }: GameState): boolean => foodOf(me) === 0 && isStarving(me, time);

/** Put someone in front of the player, who has to stop what they are doing. */
function begin(draft: DraftState, otherId: ContestantId, how: EncounterStart): GameEvent[] {
  const events: GameEvent[] = [];
  const player = playerIn(draft);
  if (player.activity) {
    const { contestant, healed } = interrupt(player, draft.time);
    draft.contestants[player.id] = contestant;
    events.push({ type: 'interrupted', contestantId: player.id, action: player.activity.action.type, healed });
  }
  const cameToTalk = how === 'they-approached';
  draft.encounter = { other: otherId, stage: 'spotted', isWatched: false, cameToTalk, asked: [] };
  if (how !== 'you-noticed') face(draft);
  const other = npcOf(draft, otherId) as Npc;
  const asksForFood = cameToTalk && isBegging(other, draft);
  return [...events, tell(draft, otherId, { type: 'encounter', how, asksForFood })];
}

const change = (draft: DraftState, changes: Partial<Encounter>): void => {
  draft.encounter = { ...(draft.encounter as Encounter), ...changes };
};

/** From here on both of them know of each other, and the other one has stopped as well. */
function face(draft: DraftState): void {
  const { other } = draft.encounter as Encounter;
  const { playerId } = draft;
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(playerId) && meeting.between.includes(other)
      ? { ...meeting, aware: meeting.between }
      : meeting,
  );
  impress(draft, other, playerId);
  draft.contestants[other] = interrupt(draft.contestants[other] as Contestant, draft.time).contestant;
  change(draft, { stage: 'face-off' });
}

function end(draft: DraftState, how: EncounterEnd): GameEvent[] {
  const { other } = draft.encounter as Encounter;
  draft.encounter = null;
  if (!draft.acquaintances.some(({ id }) => id === other)) {
    draft.acquaintances = [...draft.acquaintances, { id: other, isNamed: false }];
  }
  const events = [tell(draft, other, { type: 'encounter-over', how })];
  const waiting = draft.sightings;
  draft.sightings = [];
  // Someone on their way out does not stop for others, and companions have been met along with them.
  if (playerIn(draft).activity) return events;
  const next = waiting.filter((id) => {
    const one = draft.contestants[id] as Contestant;
    return id !== other && isAlive(one) && canSee(draft, playerIn(draft), one) && !areCompanions(draft, id, other);
  });
  for (const id of next) events.push(...meetPlayer(draft, id));
  return events;
}

/** Let the player do something about whoever is there. It must be one of the choices. */
export function respond(draft: DraftState, action: EncounterAction): GameEvent[] {
  const { other: otherId, asked } = draft.encounter as Encounter;
  const { playerId } = draft;
  switch (action.type) {
    case 'watch':
      startActivity(draft, playerId, action);
      return [];
    case 'hide':
      if (isFoundOut(draft, 'hiding')) return discovered(draft);
      startActivity(draft, playerId, action);
      return end(draft, 'hidden');
    case 'slip-away':
      if (isFoundOut(draft, 'slippingAway')) return discovered(draft);
      getAway(draft, playerId, otherId, 'slip-away');
      return end(draft, 'slipped-away');
    case 'approach':
      face(draft);
      return [tell(draft, otherId, { type: 'encounter', how: 'you-approached', asksForFood: false })];
    case 'flee':
      getAway(draft, playerId, otherId, 'flee');
      return end(draft, 'left');
    case 'talk':
      return startTalking(draft);
    case 'ask-name':
    case 'ask-seen':
    case 'ask-food':
      change(draft, { asked: [...asked, action.type] });
      return [tell(draft, otherId, answer(draft, npcOf(draft, otherId) as Npc, action.type))];
    case 'give-food':
      return [giveFood(draft, otherId)];
    case 'walk-away':
      return end(draft, 'parted');
  }
}

function startActivity(draft: DraftState, id: ContestantId, action: EncounterAction, to?: Position): void {
  const contestant = draft.contestants[id] as Contestant;
  const endsAt = draft.time + actionCost(contestant, action);
  // Wherever they were heading, that way no longer starts here.
  const mind = to && contestant.mind ? { ...contestant.mind, route: '' } : contestant.mind;
  const activity = { action: { ...action }, startedAt: draft.time, endsAt, ...(to && { to }) };
  draft.contestants[id] = { ...contestant, mind, activity };
}

/** Start off for a place out of the way of someone, and out of danger if possible. */
export function getAway(
  draft: DraftState,
  id: ContestantId,
  from: ContestantId,
  type: 'slip-away' | 'flee',
): void {
  const { position } = draft.contestants[id] as Contestant;
  const { position: threat } = draft.contestants[from] as Contestant;
  const { active, announced } = draft.zones;
  const closed = isInAnnouncedZone(draft, position) ? active : [...active, ...announced];
  const reach = explore(draft.map, position, closed, RULES.getAwaySteps);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i));
  const furthest = Math.max(...tiles.map((tile) => distance(tile, threat)));
  const best = tiles.filter((tile) => distance(tile, threat) === furthest);
  startActivity(draft, id, { type }, best[nextInt(draft.rng, best.length)] as Position);
}

const isFoundOut = (draft: DraftState, seen: Showing): boolean =>
  notices(draft, npcOf(draft, (draft.encounter as Encounter).other) as Npc, playerIn(draft), seen);

/** The other person has noticed the player after all. */
function discovered(draft: DraftState): GameEvent[] {
  const { other } = draft.encounter as Encounter;
  face(draft);
  return [tell(draft, other, { type: 'encounter', how: 'they-noticed-you', asksForFood: false })];
}

/** The player has watched someone for a while, who may have gone or noticed them by now. */
export function finishWatching(draft: DraftState): GameEvent[] {
  if (!draft.encounter) return [];
  const { other } = draft.encounter;
  if (!canSee(draft, playerIn(draft), draft.contestants[other] as Contestant)) return end(draft, 'lost-sight');
  if (isFoundOut(draft, 'watching')) return discovered(draft);
  change(draft, { isWatched: true });
  return [tell(draft, other, { type: 'watched' })];
}

function startTalking(draft: DraftState): GameEvent[] {
  const { other: otherId, cameToTalk } = draft.encounter as Encounter;
  const other = npcOf(draft, otherId) as Npc;
  const verdict = weighTalking(other, playerIn(draft), draft.time);
  if (cameToTalk || verdict.isYes) {
    change(draft, { stage: 'talk' });
    return [tell(draft, otherId, { type: 'agreed-to-talk' })];
  }
  record(draft, otherId, 'refused-talk', [draft.playerId], verdict.reasons);
  getAway(draft, otherId, draft.playerId, 'flee');
  return [tell(draft, otherId, { type: 'would-not-talk' }), ...end(draft, 'they-left')];
}

const inTalk = (me: Npc, player: Contestant, now: number): Factor[] => [
  ...fromFeelings(me, [player], now),
  fromTrait(me.mind, 'trusting', RULES.talk.trustingPercent),
  {
    points: RULES.talk.goals[me.mind.goal.kind],
    reason: { type: 'goal', goal: me.mind.goal.kind, target: me.mind.goal.target },
  },
];

/** Whether to talk to the player at all. */
export function weighTalking(me: Npc, player: Contestant, now: number): Verdict {
  const { willing, noFood } = RULES.talk;
  return judge([
    ...inTalk(me, player, now),
    readiness(willing, player.id),
    fromPressure(me, now),
    ...(foodOf(me) === 0 ? [{ points: noFood, reason: { type: 'need', need: 'no-food' } } as const] : []),
  ]);
}

/** Whether to answer a question. */
export function weighAnswering(me: Npc, player: Contestant, question: 'name' | 'seen', now: number): Verdict {
  return judge([
    ...inTalk(me, player, now),
    readiness(RULES.talk[question], player.id),
    fromTrait(me.mind, 'honest', RULES.talk.honestPercent),
  ]);
}

function answer(draft: DraftState, me: Npc, question: Question): Told {
  const player = playerIn(draft);
  if (question === 'ask-food') return shareFood(draft, me);
  const verdict = weighAnswering(me, player, question === 'ask-name' ? 'name' : 'seen', draft.time);
  if (!verdict.isYes) {
    record(draft, me.id, 'kept-quiet', [player.id], verdict.reasons);
    return { type: 'would-not-say', question };
  }
  if (question === 'ask-seen') return { type: 'told-seen', seen: testify(draft, me) };
  const others = draft.acquaintances.filter(({ id }) => id !== me.id);
  draft.acquaintances = [...others, { id: me.id, isNamed: true }];
  return { type: 'told-name', name: me.name };
}

/** The most useful thing they know and are willing to tell. */
function testify(draft: DraftState, me: Npc): Testimony {
  const player = playerIn(draft);
  const { finishedSites } = me.mind;
  if (me.mind.traits.generous >= RULES.talk.placesFromGenerous) {
    const place = draft.sites.find(
      (site) =>
        me.discovered.includes(site.id) && !finishedSites.includes(site.id) && !isVisibleTo(player, site),
    );
    if (place) {
      draft.contestants[player.id] = { ...player, discovered: [...player.discovered, place.id] };
      return { kind: 'hidden-place', site: place.id, siteKind: place.kind, position: place.position };
    }
  }
  const since = draft.time - hoursToTicks(RULES.newsHours);
  const base = draft.sites.find(({ kind }) => kind === 'base')?.position;
  const seen = draft.contacts.findLast(
    ({ between, noticedBy, time, position }) =>
      noticedBy.includes(me.id) &&
      !between.includes(player.id) &&
      time >= since &&
      // Everyone saw everyone leave.
      (!base || distance(base, position) > RULES.baseRange),
  );
  if (seen) {
    const [a, b] = seen.between;
    const who = draft.contestants[a === me.id ? b : a] as Contestant;
    return { kind: 'person', ...appearanceOf(who), position: seen.position, time: seen.time };
  }
  const searched = draft.sites.find(({ id, kind }) => kind === 'lot' && id === finishedSites.at(-1));
  if (searched) return { kind: 'searched-building', site: searched.id, position: searched.position };
  return { kind: 'nothing' };
}

function shareFood(draft: DraftState, me: Npc): Told {
  const player = playerIn(draft);
  if (foodOf(me) === 0) return { type: 'no-food-given', why: 'has-none' };
  const verdict = weighSharing(me, player, draft.time, true);
  const kind = !verdict.isYes ? 'refused-food' : foodOf(me) === 1 ? 'gave-last-food' : 'shared-food';
  record(draft, me.id, kind, [player.id], verdict.reasons);
  if (!verdict.isYes) return { type: 'no-food-given', why: 'will-not-share' };
  return { type: 'got-food', food: handOver(draft, me.id, player.id) };
}

function giveFood(draft: DraftState, otherId: ContestantId): GameEvent {
  const kind = foodOf(playerIn(draft)) === 1 ? 'gave-last-food' : 'shared-food';
  const food = handOver(draft, draft.playerId, otherId);
  undergo(draft, otherId, kind, draft.playerId);
  record(draft, draft.playerId, kind, [otherId]);
  return tell(draft, otherId, { type: 'gave-food', food });
}

/** Move one item of food from one person to another. */
export function handOver(draft: DraftState, from: ContestantId, to: ContestantId): Item {
  const giver = draft.contestants[from] as Contestant;
  const taker = draft.contestants[to] as Contestant;
  const index = giver.items.findIndex(({ kind }) => kind === 'food');
  const food = giver.items[index] as Item;
  draft.contestants[from] = { ...giver, items: giver.items.filter((_, i) => i !== index) };
  draft.contestants[to] = { ...taker, items: [...taker.items, food] };
  return food;
}
