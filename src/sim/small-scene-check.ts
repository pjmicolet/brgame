import { CONFIG } from './config.ts';
import { SIZE } from './grid.ts';
import { isPlainItem } from './items.ts';
import { isLarge, largeKinds } from './large-places.ts';
import { isWalkable, TERRAIN_CODES } from './map.ts';
import { isObject, show } from './outside-data.ts';
import { needsTarget } from './own-goals.ts';
import { isJobModifier } from './pasts.ts';
import { landOf } from './small-scene-land.ts';
import type { OrdinarySite, PersonInScene, PlaceInScene, SmallScene, Terrain, ThingInScene } from './types.ts';

/** Checks on a scene, which may come from any file. */

export class BadScene extends Error {}

/** Throws a `BadScene` that names the field that is wrong. */
export function readSmallScene(data: unknown): SmallScene {
  checkFields(data, 'scene');
  const scene = data as SmallScene;
  checkLand(landOf(scene));
  checkPeople(scene.people);
  checkPlaces(scene);
  checkThings(scene.things ?? []);
  return scene;
}

function demand(condition: boolean, where: string, problem: string): asserts condition {
  if (!condition) throw new BadScene(`${where}: ${problem}`);
}

// Each field by itself

type Check = (value: unknown, where: string) => void;

const fields = (checks: Readonly<Record<string, Check>>, needed: readonly string[] = []): Check => (value, where) => {
  demand(isObject(value), where, `${show(value)} is not an object`);
  const missing = needed.find((name) => value[name] === undefined);
  demand(missing === undefined, where, `"${missing}" is missing`);
  for (const [name, field] of Object.entries(value)) {
    const check = Object.hasOwn(checks, name) ? checks[name] : undefined;
    demand(check !== undefined, where, `unknown field "${name}". There are: ${Object.keys(checks).join(', ')}`);
    check(field, where === 'scene' ? name : `${where}.${name}`);
  }
};

const listOf = (check: Check, most = Infinity): Check => (value, where) => {
  demand(Array.isArray(value), where, `${show(value)} is not a list`);
  demand(value.length <= most, where, `${value.length} are too many: at most ${most}`);
  value.forEach((entry, i) => check(entry, `${where}[${i}]`));
};

const number = (min: number, max: number): Check => (value, where) =>
  demand(Number.isInteger(value) && (value as number) >= min && (value as number) <= max, where, `${show(value)} is not a whole number from ${min} to ${max}`);

const oneOf = (what: string, names: readonly string[]): Check => (value, where) =>
  demand(names.includes(value as string), where, `unknown ${what} ${show(value)}. There are: ${names.join(', ')}`);

const text: Check = (value, where) => demand(typeof value === 'string' && value.trim() !== '', where, `${show(value)} is not a text`);

const item: Check = (value, where) => demand(isPlainItem(value), where, `unknown item ${show(value)}`);

const place: Check = (value, where) => {
  demand(Array.isArray(value) && value.length === 2 && value.every(Number.isInteger), where, `${show(value)} is not a place such as [2, 1]`);
};

const modifier: Check = (value, where) => {
  const { kinds, drawn } = CONFIG.modifiers;
  const names = Object.keys(kinds).filter((kind) => isJobModifier(kind) || Object.hasOwn(drawn, kind));
  const isLived = typeof value === 'string' && Object.hasOwn(kinds, value) && !names.includes(value);
  demand(!isLived, where, `${show(value)} only comes from what happens during the run`);
  oneOf('modifier', names)(value, where);
};

const ORDINARY_SITES: readonly OrdinarySite[] = ['lot', 'cache', 'food'];

const percent = number(0, 100);
const fromHateToLove = number(-100, 100);
const feeling = fields({ affection: fromHateToLove, trust: fromHateToLove, fear: percent });
const feelings: Check = (value, where) => {
  demand(isObject(value), where, `${show(value)} is not an object`);
  for (const [name, felt] of Object.entries(value)) feeling(felt, `${where}.${name}`);
};

const person = fields({
  name: text,
  sex: oneOf('sex', ['female', 'male']),
  base: oneOf('base', Object.keys(CONFIG.bases)),
  traits: fields({ empathy: percent, aggression: percent, determinism: percent, temptation: percent }),
  modifiers: listOf(modifier),
  goal: oneOf('goal', Object.keys(CONFIG.ownGoals.kinds)),
  target: text,
  strength: percent,
  items: listOf(item),
  at: place,
  feels: feelings,
} satisfies Record<keyof PersonInScene, Check>, ['name']);

const itemThing = fields({ item, at: place }, ['item', 'at']);
const siteThing = fields({ site: oneOf('site', [...ORDINARY_SITES, ...largeKinds()]), at: place, items: listOf(item) }, ['site', 'at']);
const thing: Check = (value, where) => {
  const isItem = isObject(value) && 'item' in value;
  demand(isItem || (isObject(value) && 'site' in value), where, 'needs an "item" or a "site"');
  (isItem ? itemThing : siteThing)(value, where);
};

const checkFields = fields({
  land: listOf(text),
  stage: oneOf('stage', Object.keys(CONFIG.smallScene.stages)),
  day: number(1, CONFIG.run.days),
  hour: number(0, CONFIG.time.hoursPerDay - 1),
  player: fields({ at: place, items: listOf(item) }),
  people: listOf(person, CONFIG.replay.maxContestants - 1),
  things: listOf(thing),
  zones: fields({ active: listOf(place), announced: listOf(place) }),
} satisfies Record<keyof SmallScene, Check>, ['people']);

// What has to fit together

function checkLand(land: readonly string[]): void {
  const most = SIZE - 2 * CONFIG.map.seaBorder;
  const [first = ''] = land;
  demand(land.length <= most && first.length <= most, 'land', `at most ${most} by ${most} tiles fit on the map`);
  for (const [y, row] of land.entries()) {
    demand(row.length === first.length, `land[${y}]`, `has ${row.length} tiles and the first row has ${first.length}`);
    const unknown = [...row].find((code) => terrainOf(code) === null);
    const codes = Object.entries(TERRAIN_CODES).map(([terrain, code]) => `${code} ${terrain}`).join(', ');
    demand(unknown === undefined, `land[${y}]`, `unknown terrain "${unknown}". There are: ${codes}`);
  }
  demand(land.some((row) => [...row].some(isLandCode)), 'land', 'there is nowhere to stand');
}

function terrainOf(code: string): Terrain | null {
  const found = Object.entries(TERRAIN_CODES).find(([, known]) => known === code);
  return found ? (found[0] as Terrain) : null;
}

function isLandCode(code: string): boolean {
  const terrain = terrainOf(code);
  return terrain !== null && isWalkable(terrain);
}

const givenName = (name: string): string => name.trim().split(/\s+/)[0] as string;

function checkPeople(people: readonly PersonInScene[]): void {
  const taken = new Set(['player', CONFIG.contestant.name.given]);
  const names = ['player', ...people.map(({ name }) => name)];
  for (const [i, { name, modifiers = [], base = 'ordinary', goal, target, strength, feels = {} }] of people.entries()) {
    const where = `people[${i}]`;
    demand(!taken.has(givenName(name)), `${where}.name`, `"${givenName(name)}" is someone else already`);
    taken.add(givenName(name));
    const isOther = (other: string) => other !== name && names.includes(other);
    demand(new Set(modifiers).size === modifiers.length, `${where}.modifiers`, 'has one of them twice');
    const mayHaveGoal = CONFIG.bases[base].goals !== null || (goal === undefined && strength === undefined);
    demand(mayHaveGoal, `${where}.base`, `a ${base} has no goal`);
    const isAboutSomeone = goal !== undefined && needsTarget(goal);
    demand(isAboutSomeone === (target !== undefined), `${where}.target`, isAboutSomeone ? `"${goal}" needs the name of whom it is about` : 'only goes with the goals find and kill');
    demand(target === undefined || isOther(target), `${where}.target`, `there is nobody else called ${show(target)}`);
    for (const other of Object.keys(feels)) demand(isOther(other), `${where}.feels`, `there is nobody else called ${show(other)}`);
  }
}

function checkPlaces(scene: SmallScene): void {
  const { player, people, things = [], zones } = scene;
  const land = landOf(scene);
  const check = (at: PlaceInScene | undefined, where: string): void => {
    if (at) demand(isLandCode(land[at[1]]?.[at[0]] ?? ''), where, `nobody can stand at ${show(at)}`);
  };
  check(player?.at, 'player.at');
  people.forEach(({ at }, i) => check(at, `people[${i}].at`));
  things.forEach(({ at }, i) => check(at, `things[${i}].at`));
  zones?.active?.forEach((at, i) => check(at, `zones.active[${i}]`));
  zones?.announced?.forEach((at, i) => check(at, `zones.announced[${i}]`));
}

function checkThings(things: readonly ThingInScene[]): void {
  const taken = new Map<string, string>();
  for (const [i, one] of things.entries()) {
    if (!('site' in one)) continue;
    const where = `things[${i}]`;
    demand(!taken.has(String(one.at)), `${where}.at`, `there is a ${taken.get(String(one.at))} already`);
    demand(!isLarge(one.site) || ![...taken.values()].includes(one.site), `${where}.site`, `there can be only one ${one.site}`);
    demand(!isLarge(one.site) || !('items' in one), `${where}.items`, `what is in a ${one.site} is drawn from the seed`);
    taken.set(String(one.at), one.site);
  }
  for (const [i, { at, ...one }] of things.entries()) {
    const site = taken.get(String(at));
    const isInLarge = 'item' in one && largeKinds().some((kind) => kind === site);
    demand(!isInLarge, `things[${i}].at`, `what is in a ${site} is drawn from the seed`);
  }
}
