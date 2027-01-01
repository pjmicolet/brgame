import { required } from '../assert.ts';
import { beside, spotKey } from '../building.ts';
import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { DIRECTIONS, turned } from '../directions.ts';
import { tilesWhere, toPosition } from '../grid.ts';
import { HOSPITAL_ROOMS } from '../hospital.ts';
import { canHoldRadar, stock } from '../island.ts';
import { learnOf, seeSoldiersAt } from '../knowledge.ts';
import { earlierTraces, stockLargePlace } from '../large-loot.ts';
import { unlockFor } from '../locks.ts';
import { distance, isWalkable, siteAt, terrainAt } from '../map.ts';
import { explore } from '../paths.ts';
import { describePlace, hoardsIn, placeOfSite, traceOf } from '../places.ts';
import { placeTexts, readText } from '../readings.ts';
import { nextInt, type Rng } from '../rng.ts';
import { inspect } from '../search.ts';
import type {
  BuildingRoomKind,
  Contestant,
  ContestantId,
  DraftState,
  GameState,
  Item,
  LargeKind,
  LargeRoomKind,
  Location,
  LootState,
  Position,
  Site,
} from '../types.ts';
import { isAtBase } from '../violence.ts';
import { lockedDoorAhead, playerInRoom, thingAhead } from '../walking.ts';
import { isInAnnouncedZone } from '../in-zone.ts';
import { bring, change, playerIn } from './basics.ts';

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

/** Tiles without a site that the player can walk to in so many steps, nearest first, around closed and closing areas. */
export function groundWithin(draft: DraftState, steps: number): { tile: Position; steps: number }[] {
  const { map, sites, zones } = draft;
  const { position } = playerIn(draft);
  const reach = explore(map, position, [...zones.active, ...zones.announced], steps);
  return Array.from({ length: reach.size }, (_, i) => ({ tile: reach.tile(i), steps: reach.steps(i) })).filter(
    ({ tile }) => siteAt(sites, tile) === null,
  );
}

/** Whether nobody alive is so close to a tile, whoever is about to be put there aside. */
export const isClear = (draft: DraftState, tile: Position, within: number, forWhom?: ContestantId): boolean =>
  draft.contestants.every((one) => one.id === forWhom || !isAlive(one) || distance(one.position, tile) > within);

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

/** Put the player in a room of a large place, or on its doorstep for null, with nobody else there. */
export function standAtLargePlace(draft: DraftState, rng: Rng, large: LargeKind, kind: LargeRoomKind | null): void {
  const site = draft.sites.find((one) => one.kind === large) as Site;
  const place = placeOfSite(site);
  const room = describePlace(draft, place).rooms.findIndex((one) => one.kind === kind);
  unlockFor(draft, site, room);
  standAlone(draft, rng, site.position, kind && playerInRoom(draft, describePlace(draft, place), room));
  learnOf(draft, draft.playerId, site);
  seeSoldiersAt(draft, draft.playerId, site);
}

/** Put the player outdoors, so many tiles away from a large place, without telling them about it. */
export function standNearLargePlace(draft: DraftState, rng: Rng, large: LargeKind, away: number): void {
  const { position } = required(draft.sites.find(({ kind }) => kind === large), `There is no ${large}`);
  change(draft, draft.playerId, { position, location: null });
  const tiles = groundWithin(draft, away).filter(({ steps }) => steps === away);
  standAlone(draft, rng, quietest(draft, rng, tiles.map(({ tile }) => tile)), null);
}

function codePartIn(draft: DraftState, large: LargeKind) {
  const site = required(draft.sites.find(({ kind }) => kind === large), `There is no ${large}`);
  const place = describePlace(draft, placeOfSite(site));
  const [thing] = required([...placeTexts(draft.seed, large, place.things)].find(([, { tells }]) => tells === 'code-part'), `No part in the ${large}`);
  return { site, place, thing };
}

/** Put the player right in front of the thing with the part of the code, where they can get to on foot. */
export function standAtCodePart(draft: DraftState, rng: Rng, large: LargeKind): void {
  const { place, thing } = codePartIn(draft, large);
  const { room, at } = required(place.things[thing], `There is no thing ${thing}`);
  const spot = required(at, `Thing ${thing} is on no tile`);
  standAtLargePlace(draft, rng, large, place.rooms[room]?.kind as LargeRoomKind);
  const building = required(place.building, `The ${large} has no tiles`);
  const reached = building.walkFrom(building.plan.start);
  const stances = DIRECTIONS.map((facing) => ({ ...beside(spot, turned(facing, 2)), facing }));
  const stance = required(stances.find((one) => reached.has(spotKey(one)) && thingAhead(place, one) === thing), `Thing ${thing} is out of reach`);
  const location = required(playerIn(draft).location, `The player is not in the ${large}`);
  change(draft, draft.playerId, { location: { ...location, stance } });
}

/** The player has been there, and has read the part of the code. */
export function readCodePart(draft: DraftState, large: LargeKind): void {
  const { site, place, thing } = codePartIn(draft, large);
  learnOf(draft, draft.playerId, site);
  const { found } = inspect(draft, playerIn(draft), place.id, thing);
  change(draft, draft.playerId, { items: [...playerIn(draft).items, ...found] });
  readText(draft, place.id, thing);
}

/** Put the player right in front of the locked door of the pharmacy. */
export function standAtPharmacy(draft: DraftState, rng: Rng): void {
  standAtLargePlace(draft, rng, 'hospital', 'front-corridor');
  const location = required(playerIn(draft).location, 'The player is not in the hospital');
  const place = describePlace(draft, location.place);
  const stances = place.building?.locked.map(({ level, x, y, side }) => ({ level, x, y, facing: side })) ?? [];
  const pharmacy = HOSPITAL_ROOMS.indexOf('pharmacy');
  const stance = required(stances.find((one) => lockedDoorAhead(place, one) === pharmacy), 'The pharmacy is not locked');
  change(draft, draft.playerId, { location: { ...location, stance } });
}

/** Before anyone sets out, change how much medicine there is in the hospital. */
export function restockHospital(draft: DraftState, loot: LootState): void {
  draft.sites = draft.sites.map((site) => (site.kind === 'hospital' ? { ...site, ...stockLargePlace(draft.seed, 'hospital', loot) } : site));
  draft.traces = earlierTraces(draft);
}

/** Add an item to a building that nobody has touched, and put the player in that room. */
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
      return room === undefined ? [] : [{ site, location: { place: place.id, room } }];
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
