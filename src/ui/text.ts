import {
  type CompanionView,
  clockAt,
  CONFIG,
  type GameState,
  quadrantAt,
  type Item,
  type ItemType,
  type Position,
  type Ticks,
} from '../sim/index.ts';
import type { ZoneStatus } from './danger.ts';
import { textWidth } from './glyphs.ts';
import type { SeenNote } from './notes.ts';
import { placeName } from './placeText.ts';
import { LARGE_WORDS, perLargeKind } from './largeWords.ts';

/** Column letter and row number from the north-west, such as "C4". */
export function quadrantName(position: Position): string {
  const { x, y } = quadrantAt(position);
  return `${String.fromCharCode('A'.charCodeAt(0) + x)}${y + 1}`;
}

export const isSamePlace = (a: Position, b: Position): boolean => a.x === b.x && a.y === b.y;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

export function formatTime(time: Ticks): string {
  const { hour, minute } = clockAt(time);
  return `${twoDigits(hour)}:${twoDigits(minute)}`;
}

/** Such as "Day 2  14:05". */
export const clockLine = (time: Ticks): string => `Day ${clockAt(time).day}  ${formatTime(time)}`;

/** Such as "D2 14:05". */
export const formatDayAndTime = (time: Ticks): string =>
  `D${clockAt(time).day} ${formatTime(time)}`;

/** Such as "day 2, 14:05", for use in a sentence. */
export const clockAtText = (time: Ticks): string => `day ${clockAt(time).day}, ${formatTime(time)}`;

/** Such as "8 min", "1 h" or "1 h 30 min". */
export function formatDuration(ticks: Ticks): string {
  const minutes = Math.round((ticks * 60) / CONFIG.time.ticksPerHour);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Each kind of item on its own in a list, and in a sentence. */
export const ITEMS: Readonly<Record<string, readonly [label: string, phrase: string]>> = {
  bread: ['Bread', 'some bread'],
  'tinned-food': ['Tinned food', 'a tin of food'],
  fruit: ['Fruit', 'some fruit'],
  'wild-plants': ['Wild plants', 'some wild plants'],
  pistol: ['Pistol', 'a pistol'],
  automatic: ['Automatic', 'an automatic'],
  crossbow: ['Crossbow', 'a crossbow'],
  axe: ['Axe', 'an axe'],
  sickle: ['Sickle', 'a sickle'],
  knife: ['Knife', 'a knife'],
  bat: ['Bat', 'a bat'],
  'frying-pan': ['Frying pan', 'a frying pan'],
  fork: ['Fork', 'a fork'],
  'pot-lid': ['Pot lid', 'a pot lid'],
  binoculars: ['Binoculars', 'a pair of binoculars'],
  torch: ['Torch', 'a torch'],
  keys: ['Bunch of keys', 'a bunch of keys'],
  rope: ['Rope', 'a length of rope'],
  whistle: ['Whistle', 'a whistle'],
  radar: ['Radar', 'a radar'],
  'collar-tool': ['Narrow steel key', 'a narrow steel key'],
  'boat-battery': ['Heavy battery', 'a heavy battery'],
  'boat-fuel': ['Can of fuel', 'a can of fuel'],
  ammunition: ['Ammunition', 'some ammunition'],
  bandages: ['Bandages', 'some bandages'],
  'medicine-kit': ['Medicine kit', 'a medicine kit'],
};

export const itemName = (type: ItemType): string => ITEMS[type]?.[1] ?? 'something';
export const itemLabel = (type: ItemType | null): string => (type && ITEMS[type]?.[0]) ?? 'Something';

/** One line for each type of item carried, such as "Bread x2", in the order first picked up. */
export function listItems(items: readonly Item[]): string[] {
  const rounds = items.reduce((sum, item) => sum + (item.rounds ?? 0), 0);
  // A gun is listed by itself, with what is in it.
  const lines = countTypes(items.filter((item) => item.shots === undefined && item.rounds === undefined).map(({ type }) => type));
  const loaded = items.flatMap(({ type, shots }) =>
    shots === undefined ? [] : [`${itemLabel(type)}: ${shots === 0 ? 'empty' : countOf(shots, 'shot')}`]);
  return [...lines, ...loaded, ...(rounds > 0 ? [`Ammunition: ${countOf(rounds, 'round')}`] : [])];
}

export const countOf = (amount: number, unit: string): string => `${amount} ${unit}${amount === 1 ? '' : 's'}`;

export const countPeople = (amount: number): string => (amount === 1 ? '1 person' : `${amount} people`);

/** How many collars went off as the run ended. Not those that went off before, such as out at sea. */
export const diedAsTimeRanOut = ({ contestants, time }: GameState): number =>
  contestants.filter(({ death }) => death?.cause === 'detonation' && death.time === time).length;

/** "a, b and c". */
export const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** Something just found, in a sentence, with what is in it. */
export function foundName({ type, rounds, shots }: Item): string {
  if (rounds !== undefined) return `${countOf(rounds, 'round')} of ammunition`;
  if (shots === undefined) return itemName(type);
  return shots === 0 ? `${itemName(type)} with nothing in it` : `${itemName(type)} with ${countOf(shots, 'shot')}`;
}

function countTypes(types: readonly ItemType[]): string[] {
  const counts = new Map<ItemType, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([type, count]) => {
    const label = ITEMS[type]?.[0] ?? type;
    return count > 1 ? `${label} x${count}` : label;
  });
}

const PLACES: Readonly<Record<SeenNote['kind'], string>> = {
  lot: 'Building',
  cache: 'Hidden cache',
  food: 'Food supply',
  ground: 'Open ground',
  base: 'The base',
  ...perLargeKind((kind) => LARGE_WORDS[kind].name),
};

/** What the player remembers of a place, on one line: naming what they took if there is room. */
export function describeSeen({ kind, inside, taken, searched }: SeenNote, width: number): string {
  const name = inside && kind === 'lot' ? placeName(inside) : PLACES[kind];
  const outcome = PROGRESS[searched];
  if (taken.length === 0) return `${name}. ${outcome}`;
  const tell = (what: string) => `${name}. Took ${what}. ${outcome}`;
  const named = tell(countTypes(taken).join(', ').toLowerCase());
  if (textWidth(named) <= width) return named;
  return tell(taken.length === 1 ? 'something' : `${taken.length} things`);
}

const PROGRESS: Readonly<Record<SeenNote['searched'], string>> = {
  nothing: 'Not searched yet.',
  some: 'Not all searched.',
  everything: 'All searched.',
  'picked-clean': 'Picked clean.',
};

/** Shown wherever the player can see which area they are in. */
export const ZONE_WARNINGS: Readonly<Record<ZoneStatus, string | null>> = {
  open: null,
  announced: 'Danger at dawn',
  active: 'Danger zone',
  both: 'Danger zone',
};

/** Their given name, or such as "Man, 30". */
export const shortNameOf = ({ name, sex, apparentAge }: Pick<CompanionView, 'name' | 'sex' | 'apparentAge'>): string =>
  name?.given ?? `${sex === 'female' ? 'Woman' : 'Man'}, ${apparentAge}`;
