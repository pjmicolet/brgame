import { required } from './assert.ts';
import { hoursToTicks, startOfDay } from './clock.ts';
import { CONFIG } from './config.ts';
import { tilesWhere, toPosition } from './grid.ts';
import { stock } from './island.ts';
import { updateContacts } from './contacts.ts';
import { createItem } from './items.ts';
import { stockLargePlace } from './large-loot.ts';
import { isLarge } from './large-places.ts';
import { isSameQuadrant, isWalkable, quadrantAt, siteAt, terrainAt } from './map.ts';
import { createState, PLAYER_ID } from './new-run.ts';
import { nextInt } from './rng.ts';
import { endIfDecided } from './run.ts';
import { createMap, onMap, thingsOf } from './small-scene-land.ts';
import { createSceneCast } from './small-scene-people.ts';
import { sceneRng } from './small-scene-rng.ts';
import { copyState, playNpcs } from './step.ts';
import type {
  Contestant, ContestantId, GameState, IslandMap, PlaceInScene, Position, SceneStage, Site, SmallScene, ThingInScene, Ticks,
} from './types.ts';

/** Starts a run in a small scene. What the scene leaves open is drawn from the seed. */

/** `scene` has passed `readSmallScene`. */
export function startSmallScene(seed: number, scene: SmallScene): GameState {
  const map = createMap(scene);
  const { sites, inSight } = createSites(seed, scene);
  const stage = CONFIG.smallScene.stages[stageOf(scene)];
  const day = scene.day ?? stage.day;
  const time = timeOf(day, scene.hour);
  const contestants = createSceneCast(seed, scene, time).map((one, id): Contestant => ({
    ...one,
    position: placeOf(seed, scene, map, id),
    discovered: inSight,
    departsAt: time,
    nourishedUntil: time + hoursToTicks(CONFIG.hunger.fullHours),
    // As if they got up at dawn.
    fatigue: time - startOfDay(day),
  }));
  const zones = zonesOf(scene);
  const state = createState(seed, {
    time, map, sites, contestants, zones,
    ...(zones.announced.length === 0 && { hasNoNewZones: true }),
    aliveElsewhere: Math.max(0, stage.alive - contestants.length),
  });
  return playNpcs(lookAround(state)).state;
}

/** Those who start side by side may notice each other at once. Random, like any other meeting. */
function lookAround(state: GameState): GameState {
  const draft = copyState(state);
  const events = draft.contestants.flatMap(({ id }) => updateContacts(draft, id));
  endIfDecided(draft, events);
  return draft;
}

function stageOf({ stage, day = 1 }: SmallScene): SceneStage {
  const { middle, end } = CONFIG.smallScene.stages;
  if (stage) return stage;
  if (day >= end.fromDay) return 'end';
  return day >= middle.fromDay ? 'middle' : 'start';
}

function timeOf(day: number, hour: number = CONFIG.time.dawnHour): Ticks {
  const { dawnHour, hoursPerDay } = CONFIG.time;
  return startOfDay(day) + hoursToTicks((hour - dawnHour + hoursPerDay) % hoursPerDay);
}

function zonesOf(scene: SmallScene): GameState['zones'] {
  const areasOf = (places: readonly PlaceInScene[]): Position[] => {
    const tiles = places.map((at) => onMap(scene, at));
    return tiles.filter((tile, i) => tiles.findIndex((other) => isSameQuadrant(tile, other)) === i).map(quadrantAt);
  };
  const { active = [], announced = [] } = scene.zones ?? {};
  // What is closed stays closed, and only what is announced is closed from the next dawn on.
  return { active: areasOf(active), announced: areasOf([...active, ...announced]) };
}

// Things

/** `inSight` are the ids of crates that everyone knows of. */
function createSites(seed: number, scene: SmallScene): { sites: Site[]; inSight: number[] } {
  const things = thingsOf(scene);
  const sites = things.filter((thing) => 'site' in thing).map((thing, id): Site =>
    ({ id, kind: thing.site, position: onMap(scene, thing.at), ...contentsOf(seed, thing, id) }));
  const inSight: number[] = [];
  for (const thing of things) {
    if (!('item' in thing)) continue;
    const position = onMap(scene, thing.at);
    const item = createItem(thing.item);
    const site = siteAt(sites, position);
    if (site) {
      sites[site.id] = { ...site, items: [...site.items, item] };
    } else {
      inSight.push(sites.length);
      sites.push({ id: sites.length, kind: 'cache', position, items: [item] });
    }
  }
  return { sites, inSight };
}

function contentsOf(seed: number, thing: Extract<ThingInScene, { site: unknown }>, id: number): Pick<Site, 'items' | 'loot'> {
  const { site } = thing;
  if (isLarge(site)) return stockLargePlace(seed, site);
  const named = 'items' in thing ? thing.items : undefined;
  return { items: named?.map((type) => createItem(type)) ?? stock(sceneRng(seed, 'sites', id), site) };
}

/** Where the scene puts someone, or anywhere on its land. */
function placeOf(seed: number, scene: SmallScene, map: IslandMap, id: ContestantId): Position {
  const at = (id === PLAYER_ID ? scene.player : scene.people[id - 1])?.at;
  if (at) return onMap(scene, at);
  const land = tilesWhere((tile) => isWalkable(terrainAt(map, toPosition(tile))));
  return toPosition(required(land[nextInt(sceneRng(seed, 'places', id), land.length)], 'A scene has land'));
}
