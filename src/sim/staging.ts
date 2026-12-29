import { actionCost, interrupt } from './actions.ts';
import { required } from './assert.ts';
import { hoursToTicks } from './clock.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { DIRECTIONS, nextTile } from './directions.ts';
import { CONFIG } from './config.ts';
import { askToJoin, newTalk, rememberTalk } from './conversation.ts';
import { updateContacts } from './contacts.ts';
import type { Character } from './character.ts';
import { npcOf, type Npc } from './factors.ts';
import { neighbours, tilesWhere, toPosition } from './grid.ts';
import { groupOf, record, separate, unite, updateMind } from './groups.ts';
import { undergo } from './lives.ts';
import { followGoals, meetSought, takeOn } from './goals.ts';
import { canHoldRadar, stock } from './island.ts';
import { takeLooks } from './looks.ts';
import { because } from './judge.ts';
import { createItem, type PlainItemType } from './items.ts';
import { makeKiller } from './killers.ts';
import { earlierTraces, stockHospital } from './hospital-loot.ts';
import { learnOf } from './knowledge.ts';
import { distance, isWalkable, siteAt, terrainAt } from './map.ts';
import { explore } from './paths.ts';
import { createPasts } from './pasts.ts';
import { describePlace, hoardsIn, placeOfSite, traceOf } from './places.ts';
import { deriveRng, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import { kill } from './run.ts';
import { bearingTo, exchangeNews, pursueRevenge, takeStock } from './revenge.ts';
import { warningFrom } from './warnings.ts';
import { impress, joinUp } from './social.ts';
import { copyState, playNpcs } from './step.ts';
import type {
  Action,
  BuildingRoomKind,
  Contestant,
  ContestantId,
  Direction,
  DraftState,
  GameState,
  HospitalRoomKind,
  Item,
  Location,
  LootState,
  Past,
  Position,
  Site,
  TieKind,
} from './types.ts';
import { playerInRoom } from './walking.ts';
import { isInAnnouncedZone } from './zones.ts';
import { isAtBase } from './violence.ts';

/**
 * Tools to set up the situations in scenarios.ts. They only decide who is where, in what shape and
 * of what character. Everything that then happens between people follows from the ordinary rules.
 */

const RULES = CONFIG.scenarios;

export const playerIn = (state: GameState): Contestant => state.contestants[state.playerId] as Contestant;

export const change = (draft: DraftState, id: ContestantId, changes: Partial<Contestant>): void => {
  draft.contestants[id] = { ...(draft.contestants[id] as Contestant), ...changes };
};

/**
 * Let everyone else live through the first hours of the run. The player sits them out in a corner
 * of the sea, where nobody can meet them, and has eaten when an NPC would have. Only for day 1.
 */
export function letTimePass(start: GameState, hours: number, awakeHours: number): DraftState {
  const until = hoursToTicks(hours);
  const waiting = copyState(start);
  const { departsAt } = playerIn(start);
  change(waiting, start.playerId, {
    departsAt: Math.min(departsAt, until),
    position: { x: 0, y: 0 },
    activity: { action: { type: 'rest' }, startedAt: 0, endsAt: until },
  });
  const draft = copyState(playNpcs(waiting).state);

  const { items, nourishedUntil } = playerIn(draft);
  const isFed = nourishedUntil - until > hoursToTicks(CONFIG.npc.eatWhenHoursLeft);
  const eaten = isFed ? -1 : items.findIndex(({ kind }) => kind === 'food');
  change(draft, draft.playerId, {
    fatigue: hoursToTicks(awakeHours),
    items: items.filter((_, i) => i !== eaten),
    nourishedUntil: eaten < 0 ? nourishedUntil : nourishedUntil + hoursToTicks(CONFIG.hunger.hoursPerFood),
  });
  return draft;
}

/** Put the player outdoors, away from everyone. */
export function standOutside(draft: DraftState, rng: Rng): void {
  change(draft, draft.playerId, { position: quietest(draft, rng, openGround(draft)) });
}

const openGround = ({ map, sites }: GameState): Position[] =>
  tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))))
    .map(toPosition)
    .filter((position) => siteAt(sites, position) === null);

/** One of these positions with nobody around, or else the one furthest from anyone. Never where it is about to close. */
function quietest(draft: DraftState, rng: Rng, positions: readonly Position[]): Position {
  const others = draft.contestants.filter((one) => one.id !== draft.playerId && isAlive(one));
  // Beyond a certain distance it makes no difference.
  const roomAround = (position: Position) =>
    Math.min(CONFIG.contact.endDistance + 1, ...others.map((other) => distance(other.position, position)));
  const safe = positions
    .filter((position) => !isInAnnouncedZone(draft, position) && !isAtBase(draft, position))
    .map((position) => ({ position, room: roomAround(position) }));
  const most = Math.max(...safe.map(({ room }) => room));
  const best = safe.filter(({ room }) => room === most);
  return (best[nextInt(rng, best.length)] as { position: Position }).position;
}

const roomOf = (state: GameState, site: Site, kind: BuildingRoomKind): number =>
  site.kind === 'lot' ? describePlace(state, placeOfSite(site)).rooms.findIndex((room) => room.kind === kind) : -1;

const buildingsWith = (state: GameState, kind: BuildingRoomKind): Site[] =>
  state.sites.filter((site) => roomOf(state, site, kind) >= 0 && !isInAnnouncedZone(state, site.position));

/** Not every island has every room. Before anyone sets out, add buildings until one of them has it. */
export function buildUntilThereIs(draft: DraftState, rng: Rng, kind: BuildingRoomKind): void {
  while (buildingsWith(draft, kind).length === 0) {
    const position = quietest(draft, rng, openGround(draft));
    draft.sites.push({ id: draft.sites.length, kind: 'lot', position, items: stock(rng, 'lot') });
  }
}

/** Put the player in a room of this kind, with the building to themselves. */
export function standInRoom(draft: DraftState, rng: Rng, kind: BuildingRoomKind): void {
  const buildings = buildingsWith(draft, kind);
  const position = quietest(draft, rng, buildings.map((site) => site.position));
  const site = siteAt(buildings, position) as Site;
  standAlone(draft, rng, position, { place: placeOfSite(site), room: roomOf(draft, site, kind) });
}

/** Put the player in a room of the hospital, or on its doorstep for null, with nobody else there. */
export function standAtHospital(draft: DraftState, rng: Rng, kind: HospitalRoomKind | null): void {
  const site = draft.sites.find((one) => one.kind === 'hospital') as Site;
  const place = placeOfSite(site);
  const room = describePlace(draft, place).rooms.findIndex((one) => one.kind === kind);
  standAlone(draft, rng, site.position, kind && playerInRoom(draft, describePlace(draft, place), room));
  learnOf(draft, draft.playerId, site);
}

/** Before anyone sets out, change how much medicine there is in the hospital. */
export function restockHospital(draft: DraftState, loot: LootState): void {
  draft.sites = draft.sites.map((site) => (site.kind === 'hospital' ? { ...site, ...stockHospital(draft.seed, loot) } : site));
  draft.traces = earlierTraces(draft);
}

/** Hurt the player, and give them one of each kind of medicine. */
export function hurtWithMedicine(draft: DraftState): void {
  const { maxHealth, items } = playerIn(draft);
  change(draft, draft.playerId, {
    health: Math.round((maxHealth * RULES.woundedPercent) / 100),
    items: [...items, createItem('bandages'), createItem('medicine-kit')],
  });
}

/** Add an item to a building that nobody has touched, where it is not well hidden, and put the player in that room. */
export function standByItem(draft: DraftState, rng: Rng, item: Item): void {
  // Bandages and ammunition make way, as there may be few buildings to choose from.
  const choices = draft.sites
    .map((site) => (site.kind === 'lot' ? { ...site, items: site.items.filter(({ kind, type }) => kind !== 'medicine' && type !== 'ammunition') } : site))
    .filter((site) => site.kind === 'lot' && canHoldRadar(site) && traceOf(draft, placeOfSite(site)) === null && !isInAnnouncedZone(draft, site.position))
    .flatMap((lot) => {
      const site = { ...lot, items: [...lot.items, item] };
      const place = describePlace(draft, placeOfSite(site));
      const hoard = hoardsIn(draft, { ...place, site }).at(-1);
      const room = hoard && place.things[hoard.thing]?.room;
      return room === undefined || hoard?.isWellHidden ? [] : [{ site, location: { place: place.id, room } }];
    });
  const position = quietest(draft, rng, choices.map(({ site }) => site.position));
  const { site, location } = required(choices.find((one) => one.site.position === position), `No building for ${item.type}`);
  draft.sites[site.id] = site;
  standAlone(draft, rng, position, location);
}

/** Put the player somewhere, and whoever is in the way somewhere else. */
function standAlone(draft: DraftState, rng: Rng, position: Position, location: Location | null): void {
  change(draft, draft.playerId, { position, location });

  const isInTheWay = (one: Contestant) =>
    one.id !== draft.playerId && isAlive(one) && distance(one.position, position) <= CONFIG.contact.distance;
  const crowd = draft.contestants.filter(isInTheWay);
  if (crowd.length === 0) return;
  const elsewhere = quietest(draft, rng, openGround(draft));
  for (const { id } of crowd) bring(draft, id, elsewhere);
}

/** Move an NPC, who stops what they were doing. */
export function bring(draft: DraftState, id: ContestantId, position: Position): void {
  const { contestant } = interrupt(draft.contestants[id] as Contestant, draft.time);
  const mind = contestant.mind && { ...contestant.mind, route: '', inClosingArea: false };
  draft.contestants[id] = { ...contestant, mind, position, location: null };
  draft.meetings = draft.meetings.filter(({ between: [a, b] }) => {
    if (a !== id && b !== id) return true;
    const other = draft.contestants[a === id ? b : a] as Contestant;
    return distance(other.position, position) <= CONFIG.contact.endDistance;
  });
}

export interface Meeting {
  /** Whether someone is right for it, standing next to the player and with a first impression of them. */
  suits: (state: GameState, stranger: Npc) => boolean;
  /** If nobody is, someone gets the first of these characters that makes them so. */
  characters: readonly Pick<Character, 'traits' | 'value' | 'goal'>[];
  /** What the encounter has to look like. Chance decides who notices whom, so it may take a few tries. */
  isRight: (state: GameState) => boolean;
  /** Health of the stranger, as a percentage. As it is if left out. */
  healthPercent?: number;
  /** Given to the player, unless they have one. */
  playerNeeds?: PlainItemType;
  /** Given to the stranger, unless they have something of the same kind. */
  strangerNeeds?: PlainItemType;
  isKiller?: true;
  /** What the stranger is in the middle of, in which case it is the player who comes along. */
  strangerDoes?: Action;
  /** How long the player has been asleep. */
  sleptHours?: number;
  /** The stranger was with someone they cared about, who has just been killed. */
  isMourning?: true;
  /**
   * The stranger is looking for someone they know, who is so many steps from the player. `null` if
   * that person has been killed beside the player, who had promised to find them.
   */
  seeks?: { min: number; max: number } | null;
  /** The player asked the stranger to come along a while ago, and they said no. */
  hasRefused?: true;
  /** The player attacked and hurt the stranger some hours ago, who got away and has been after them since. */
  hasGrudge?: true;
  /** Someone who is after the player has just asked the stranger about them, who had seen the player pass by. */
  wasAsked?: true;
  /** The stranger is after someone else who is close by, and whom the player has seen. */
  isAfterOther?: true;
  /** The room of the hospital that they are both in. Outdoors if left out. */
  room?: HospitalRoomKind;
  /** Who travels with the player and with the stranger. They are unhurt, armed and close by. */
  company?: { player: Meeting['characters']; stranger: Meeting['characters'] };
}

/** Bring the player and a stranger together. Returns the state as they meet. */
export function meetStranger(draft: DraftState, rng: Rng, meeting: Meeting): DraftState {
  const { playerId } = draft;
  if (meeting.room) standAtHospital(draft, rng, meeting.room);
  else standOutside(draft, rng);
  const { playerNeeds } = meeting;
  if (playerNeeds) provide(draft, playerId, playerNeeds, ({ type }) => type === playerNeeds);
  if (meeting.sleptHours !== undefined) {
    const action = { type: 'sleep', hours: CONFIG.sleep.collapseHours } as const;
    begin(draft, playerId, action, hoursToTicks(meeting.sleptHours));
  }
  const { staged, id } = castStranger(draft, rng, meeting);
  const arriving = meeting.strangerDoes ? playerId : id;
  if (arriving === playerId && !meeting.room) staged.heading = { direction: directionTo(staged, id), time: staged.time };
  for (let i = 0; i < RULES.attempts; i++) {
    const attempt = copyState(staged);
    attempt.rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 1, i);
    updateContacts(attempt, arriving);
    lookNow(attempt);
    const { encounter, sightings } = attempt;
    if (encounter?.other === id && sightings.length === 0 && meeting.isRight(attempt)) return attempt;
  }
  throw new Error(`Seed ${draft.seed}: the player and contestant ${id} never met as they should`);
}

/** The way the player walks who comes up to someone on the next tile. */
function directionTo(state: GameState, id: ContestantId): Direction {
  const { x, y } = (state.contestants[id] as Contestant).position;
  const isThere = (direction: Direction) => {
    const next = nextTile(playerIn(state).position, direction);
    return next.x === x && next.y === y;
  };
  return required(DIRECTIONS.find(isThere), `Contestant ${id} is not beside the player`);
}

/** In a large place, people would otherwise take a while to look up. */
function lookNow(draft: DraftState): void {
  draft.meetings = draft.meetings.map((one) => (one.hasLooked ? one : { ...one, looksAt: draft.time }));
  takeLooks(draft, 'walking');
}

/** Find someone who suits, or else make someone suit. */
function castStranger(draft: DraftState, rng: Rng, meeting: Meeting): { staged: DraftState; id: ContestantId } {
  const people = draft.contestants
    .filter((one) => one.mind && isAlive(one) && hasDeparted(one, draft.time))
    .map(({ id }) => id);
  shuffle(rng, people);
  // Better not to take anyone away from their company.
  people.sort((a, b) => Number(groupOf(draft, a) !== null) - Number(groupOf(draft, b) !== null));
  if (meeting.isMourning || meeting.seeks !== undefined) {
    const isClose = (id: ContestantId) => draft.contestants[id]?.ties.some(({ kind }) => CLOSE.has(kind));
    people.sort((a, b) => Number(isClose(b)) - Number(isClose(a)));
  }
  const { position: here, location } = playerIn(draft);
  const { x, y } = here;
  const beside = neighbours(y * draft.map.width + x)
    .map(toPosition)
    .filter((position) => isWalkable(terrainAt(draft.map, position)));
  const position = location ? here : (beside[nextInt(rng, beside.length)] as Position);

  for (const character of [null, ...meeting.characters]) {
    for (const id of people) {
      const staged = copyState(draft);
      if (character) giveCharacter(staged, id, character);
      if (meeting.isKiller) staged.contestants[id] = makeKiller(npcOf(staged, id) as Npc, rng);
      placeStranger(staged, id, position, meeting);
      if (location) change(staged, id, { location: { place: location.place, room: location.room } });
      if (meeting.hasGrudge && !holdGrudge(staged, id, position)) continue;
      if (meeting.isAfterOther && !hunt(staged, id, people, rng)) continue;
      if (meeting.wasAsked && !beAsked(staged, id, people, rng)) continue;
      if (meeting.isMourning) bereave(staged, id);
      if (meeting.company && !accompany(staged, id, people, meeting.company)) continue;
      const { seeks } = meeting;
      if (seeks !== undefined && !separateFromSomeone(staged, id, seeks, rng)) continue;
      // What they make of the player depends on who they are, so this comes last.
      impress(staged, id, draft.playerId);
      if (meeting.hasRefused && !isTurnedDown(staged, id)) continue;
      if (meeting.suits(staged, npcOf(staged, id) as Npc)) return { staged, id };
    }
  }
  throw new Error(`Seed ${draft.seed}: nobody can be made to suit the scenario`);
}

/** Give the player and the stranger their companions. False if there are not enough people who will do. */
function accompany(
  draft: DraftState,
  strangerId: ContestantId,
  people: readonly ContestantId[],
  company: NonNullable<Meeting['company']>,
): boolean {
  const chosen = [draft.playerId, strangerId];
  for (const [leaderId, characters] of [[draft.playerId, company.player], [strangerId, company.stranger]] as const) {
    const ids: ContestantId[] = [];
    for (const character of characters) {
      const isFree = (id: ContestantId) =>
        !chosen.includes(id) && !draft.contestants[id]?.ties.some((tie) => chosen.includes(tie.with));
      const id = people.find(isFree);
      if (id === undefined) return false;
      chosen.push(id);
      ids.push(id);
      giveCharacter(draft, id, character);
      separate(draft, id);
      const { position } = draft.contestants[leaderId] as Contestant;
      bring(draft, id, position);
      change(draft, id, { health: (draft.contestants[id] as Contestant).maxHealth });
      provide(draft, id, 'bat', ({ kind }) => kind === 'weapon');
    }
    travelTogether(draft, leaderId, ids);
  }
  return true;
}

/** Make these people the companions of someone, as if they had been together for some time. */
export function travelTogether(draft: DraftState, leaderId: ContestantId, ids: readonly ContestantId[]): void {
  const members = [leaderId, ...ids];
  for (const id of members) {
    const feelings = members.filter((one) => one !== id).map((toward) => ({ toward, ...RULES.companionship }));
    updateMind(draft, id, (mind) => ({
      ...mind,
      feelings: [...mind.feelings.filter(({ toward }) => !members.includes(toward)), ...feelings],
    }));
  }
  if (ids.length > 0) joinUp(draft, [leaderId], ids, new Map(ids.map((id) => [id, [because('no-harm-in-it', leaderId)]])));
}

/** Ties to someone who would be mourned. */
const CLOSE: ReadonlySet<TieKind> = new Set(['family', 'partner', 'friend']);

/** Have someone be killed at their side: their partner or family if they are here, or else a friend. */
function bereave(draft: DraftState, id: ContestantId): void {
  const { ties } = draft.contestants[id] as Contestant;
  const isThere = (one: ContestantId) => {
    const other = draft.contestants[one] as Contestant;
    return one !== id && one !== draft.playerId && isAlive(other) && hasDeparted(other, draft.time);
  };
  const close = ties.filter(({ kind }) => CLOSE.has(kind));
  const strangers = draft.contestants.map((one) => one.id).filter((one) => !ties.some((tie) => tie.with === one));
  const lost = [...close.map((tie) => tie.with), ...strangers].find(isThere);
  if (lost === undefined) return;
  separate(draft, id);
  separate(draft, lost);
  bring(draft, lost, (draft.contestants[id] as Contestant).position);
  updateMind(draft, id, (mind) => ({
    ...mind,
    feelings: [...mind.feelings.filter(({ toward }) => toward !== lost), { toward: lost, affection: 70, trust: 60, fear: 0 }],
  }));
  unite(draft, [id, lost]);
  // The killer got away. Nobody else needs to have a part in this.
  kill(draft, lost, 'killed');
}

/** Have someone look for a person they know: one they have a tie to if there is, or else a friend. */
function separateFromSomeone(draft: DraftState, id: ContestantId, steps: Meeting['seeks'], rng: Rng): boolean {
  const isThere = (one: ContestantId) => {
    const other = draft.contestants[one] as Contestant;
    return one !== id && one !== draft.playerId && isAlive(other) && hasDeparted(other, draft.time);
  };
  const me = npcOf(draft, id) as Npc;
  const isFree = ({ ties }: Contestant) => ties.length === 0;
  const target =
    me.ties.filter(({ kind }) => CLOSE.has(kind)).map((tie) => tie.with).find(isThere) ??
    (isFree(me) ? draft.contestants.find((one) => isThere(one.id) && isFree(one))?.id : undefined);
  if (target === undefined) return false;
  const befriend = (one: ContestantId, other: ContestantId) => {
    const { ties, mind } = npcOf(draft, one) as Npc;
    if (ties.some((tie) => tie.with === other)) return;
    change(draft, one, { ties: [...ties, { kind: 'friend', with: other }] });
    const feelings = [...(mind.feelings.filter(({ toward }) => toward !== other)), { toward: other, affection: 60, trust: 55, fear: 0 }];
    updateMind(draft, one, (current) => ({ ...current, feelings }));
  };
  befriend(id, target);
  befriend(target, id);
  updateMind(draft, id, (mind) => ({ ...mind, goal: { kind: 'protect', target }, looked: [], pursued: [] }));
  separate(draft, target);

  const { position } = playerIn(draft);
  if (!steps) {
    promiseAndLose(draft, id, target);
    return true;
  }
  const { active, announced } = draft.zones;
  const reach = explore(draft.map, position, [...active, ...announced], steps.max);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i)).filter((tile) => {
    const isClear = draft.contestants.every(
      (one) => one.id === target || !isAlive(one) || distance(one.position, tile) > CONFIG.contact.distance,
    );
    return isClear && distance(tile, position) >= steps.min && siteAt(draft.sites, tile) === null;
  });
  if (tiles.length === 0) return false;
  bring(draft, target, tiles[nextInt(rng, tiles.length)] as Position);
  begin(draft, target, { type: 'rest' }, 0);
  return true;
}

/** Have the player ask someone to come along, a while ago. False if they would have said yes. */
function isTurnedDown(draft: DraftState, id: ContestantId): boolean {
  const { time } = draft;
  draft.time = time - hoursToTicks(RULES.refusedHoursAgo);
  const talk = { ...newTalk('stranger'), said: ['ask-now'] };
  const { outcome, obstacle } = askToJoin(draft, id, talk);
  rememberTalk(draft, id, { ...talk, obstacle }, outcome);
  if (!draft.acquaintances.some((one) => one.id === id)) draft.acquaintances = [...draft.acquaintances, { id, isNamed: false }];
  draft.time = time;
  return outcome !== 'joins';
}

/**
 * Have the player have attacked someone a while ago, who was hurt badly and got away. They have
 * recovered and set out since. False if they would not want revenge.
 */
function holdGrudge(draft: DraftState, id: ContestantId, position: Position, culprit: ContestantId = draft.playerId): boolean {
  const { playerId, time } = draft;
  const { hoursAgo, harmPercent } = RULES.grudge;
  const then = time - hoursToTicks(hoursAgo);
  const isLater = (one: { time: number }) => one.time > then;
  const later = { history: draft.history.filter(isLater), contacts: draft.contacts.filter(isLater), fights: draft.fights.filter(isLater) };
  draft.time = then;
  draft.history = draft.history.filter((one) => !isLater(one));
  draft.contacts = draft.contacts.filter((one) => !isLater(one));
  draft.fights = draft.fights.filter((one) => !isLater(one));

  const between = [culprit, id] as const;
  const { maxHealth } = draft.contestants[id] as Contestant;
  change(draft, id, { health: maxHealth });
  impress(draft, id, culprit);
  draft.contacts.push({ between: [Math.min(culprit, id), Math.max(culprit, id)], noticedBy: [...between].sort((a, b) => a - b), position, time: then });
  record(draft, culprit, 'attacked', [id], culprit === playerId ? [] : [because('easy-target', id)]);
  undergo(draft, id, 'attacked', culprit);
  record(draft, id, 'fled', [culprit], [because('badly-hurt', culprit)]);
  const turns = 6;
  draft.fights.push({ between, position, time: then, isSurprise: false, turns, end: 'flight', by: id });
  const harm = [{ by: culprit, to: id, health: Math.ceil((maxHealth * harmPercent) / 100) }];
  takeStock(draft, { between, isSurprise: false, turns, inHand: [null, null], hasPleaded: [false, false], offer: null, harm });

  draft.time = time;
  draft.history.push(...later.history);
  draft.contacts.push(...later.contacts);
  draft.fights.push(...later.fights);
  if (culprit === playerId && !draft.acquaintances.some((one) => one.id === id)) draft.acquaintances = [...draft.acquaintances, { id, isNamed: false }];
  const { goal, revenge } = (npcOf(draft, id) as Npc).mind;
  if (!revenge || goal.target !== culprit) return false;
  change(draft, id, { health: Math.ceil((maxHealth * CONFIG.revenge.fitPercent) / 100) });
  provide(draft, id, 'knife', ({ kind }) => kind === 'weapon');
  provide(draft, id, 'bread', ({ kind }) => kind === 'food');
  pursueRevenge(draft, id);
  // Someone with nothing but a fork would still be looking for something better.
  if ((npcOf(draft, id) as Npc).mind.revenge?.stage === 'arming') {
    change(draft, id, { items: [...(draft.contestants[id] as Contestant).items, createItem('knife')] });
    pursueRevenge(draft, id);
  }
  return true;
}

/** Put the player outdoors, with someone out for revenge so many steps away. */
export function setHunter(draft: DraftState, rng: Rng, how: 'far' | 'near', characters: Meeting['characters']): DraftState {
  const { playerId } = draft;
  const { min, max } = how === 'far' ? RULES.huntedFar : RULES.huntedNear;
  const people = draft.contestants.filter((one) => one.mind && isAlive(one) && hasDeparted(one, draft.time)).map(({ id }) => id);
  shuffle(rng, people);
  people.sort((a, b) => Number(groupOf(draft, a) !== null) - Number(groupOf(draft, b) !== null));
  for (let i = 0; i < RULES.attempts; i++) {
    const attempt = copyState(draft);
    standOutside(attempt, rng);
    const { position } = playerIn(attempt);
    const { active, announced } = attempt.zones;
    const reach = explore(attempt.map, position, [...active, ...announced], max);
    const tiles = Array.from({ length: reach.size }, (_, index) => reach.tile(index)).filter(
      (tile, index) =>
        reach.steps(index) >= min &&
        (bearingTo(tile, position) !== null) === (how === 'far') &&
        siteAt(attempt.sites, tile) === null &&
        attempt.contestants.every((one) => !isAlive(one) || distance(one.position, tile) > CONFIG.contact.endDistance),
    );
    if (tiles.length === 0) continue;
    const there = tiles[nextInt(rng, tiles.length)] as Position;
    for (const character of [null, ...characters]) {
      for (const id of people) {
        const staged = copyState(attempt);
        if (character) giveCharacter(staged, id, character);
        separate(staged, id);
        bring(staged, id, there);
        if (holdGrudge(staged, id, position)) return staged;
      }
    }
  }
  throw new Error(`Seed ${draft.seed}: nobody can be ${how} from contestant ${playerId} and after them`);
}

const BOLD = { traits: { loyal: 40, generous: 20, bold: 90, calm: 45, trusting: 25, honest: 30 }, value: 'own-life', goal: { kind: 'survive', target: null } } as const;

/** People whom neither the player nor the stranger knows. */
const others = (draft: DraftState, id: ContestantId, people: readonly ContestantId[]): ContestantId[] =>
  people.filter((one) => one !== id && !draft.contestants[one]?.ties.some((tie) => tie.with === id || tie.with === draft.playerId));

/** Put someone out of sight of the player, but close by. */
function sendAway(draft: DraftState, id: ContestantId, rng: Rng): boolean {
  const { position } = playerIn(draft);
  const { min, max } = RULES.huntedNear;
  const { active, announced } = draft.zones;
  const reach = explore(draft.map, position, [...active, ...announced], max);
  const tiles = Array.from({ length: reach.size }, (_, i) => reach.tile(i)).filter(
    (tile, i) =>
      reach.steps(i) >= min && bearingTo(tile, position) === null && siteAt(draft.sites, tile) === null &&
      draft.contestants.every((one) => one.id === id || !isAlive(one) || distance(one.position, tile) > CONFIG.contact.endDistance),
  );
  if (tiles.length === 0) return false;
  bring(draft, id, tiles[nextInt(rng, tiles.length)] as Position);
  return true;
}

/** Someone noticed another person here, some time ago. */
function haveSeen(draft: DraftState, id: ContestantId, other: ContestantId, position: Position): void {
  const time = draft.time - hoursToTicks(RULES.sightingHoursAgo);
  const next = draft.contacts.findIndex((one) => one.time > time);
  const contact = { between: [Math.min(id, other), Math.max(id, other)] as const, noticedBy: [id], position, time };
  draft.contacts.splice(next < 0 ? draft.contacts.length : next, 0, contact);
}

/** Have someone be after a third person, who is close by. */
function hunt(draft: DraftState, id: ContestantId, people: readonly ContestantId[], rng: Rng): boolean {
  const { position } = draft.contestants[id] as Contestant;
  const [prey] = others(draft, id, people);
  if (prey === undefined) return false;
  separate(draft, prey);
  if (!sendAway(draft, prey, rng) || !holdGrudge(draft, id, position, prey)) return false;
  haveSeen(draft, draft.playerId, prey, position);
  return true;
}

/** Have someone who is after the player ask this person about them, and go on. */
function beAsked(draft: DraftState, id: ContestantId, people: readonly ContestantId[], rng: Rng): boolean {
  const { position } = draft.contestants[id] as Contestant;
  const [hunter] = others(draft, id, people);
  if (hunter === undefined) return false;
  giveCharacter(draft, hunter, BOLD);
  separate(draft, hunter);
  bring(draft, hunter, position);
  if (!holdGrudge(draft, hunter, position)) return false;
  haveSeen(draft, id, draft.playerId, position);
  impress(draft, id, hunter);
  exchangeNews(draft, hunter, id);
  return warningFrom(draft, id) !== null && sendAway(draft, hunter, rng);
}

/** The player has promised to look for someone, and was there when that person was killed. */
function promiseAndLose(draft: DraftState, id: ContestantId, target: ContestantId): void {
  const { playerId, time } = draft;
  draft.time = time - hoursToTicks(RULES.promisedHoursAgo);
  takeOn(draft, id);
  draft.time = time;
  bring(draft, target, playerIn(draft).position);
  meetSought(draft, 0, target);
  // Whoever did it got away.
  unite(draft, [playerId, target]);
  const events = kill(draft, target, 'killed');
  draft.companionNews = [];
  followGoals(draft, [...events, { type: 'companion', contestantId: playerId, otherId: target, what: 'died', text: '' }]);
}

function placeStranger(draft: DraftState, id: ContestantId, position: Position, meeting: Meeting): void {
  const { healthPercent, strangerNeeds, strangerDoes } = meeting;
  separate(draft, id);
  bring(draft, id, position);
  if (healthPercent !== undefined) {
    const { maxHealth } = draft.contestants[id] as Contestant;
    change(draft, id, { health: Math.max(1, Math.round((maxHealth * healthPercent) / 100)) });
  }
  if (strangerNeeds) {
    const { kind } = createItem(strangerNeeds);
    provide(draft, id, strangerNeeds, (item) => item.kind === kind);
  }
  if (strangerDoes) begin(draft, id, strangerDoes, hoursToTicks(RULES.busyMinutes / 60));
}

/** Have someone be in the middle of something for a while already. */
export function begin(draft: DraftState, id: ContestantId, action: Action, since: number): void {
  const startedAt = draft.time - since;
  const endsAt = startedAt + actionCost(draft.contestants[id] as Contestant, action);
  change(draft, id, { activity: { action, startedAt, endsAt } });
}

export function provide(draft: DraftState, id: ContestantId, type: PlainItemType, isEnough: (item: Item) => boolean): void {
  const { items } = draft.contestants[id] as Contestant;
  if (!items.some(isEnough)) change(draft, id, { items: [...items, createItem(type)] });
}

/** Make someone a different person, with a past to match. */
export function giveCharacter(draft: DraftState, id: ContestantId, character: Meeting['characters'][number]): void {
  const npc = npcOf(draft, id) as Npc;
  const rng = deriveRng(draft.seed, RNG_STREAM.scenarios, 2, id);
  const [past] = createPasts(rng, [{ ...npc, ties: [] }], [{ ...character, feelings: [] }]) as [Past];
  const { job, home } = npc.mind.past;
  change(draft, id, { mind: { ...npc.mind, ...character, past: { ...past, job, home } } });
}
