import { required } from './assert.ts';
import { roomKindsOf } from './building.ts';
import { collarCode } from './collar-code.ts';
import { isLarge, LARGE_PLACES, largeKinds, largeRng } from './large-places.ts';
import { describePlace, type Thing } from './places.ts';
import { HOLDS_TEXTS } from './plan-parts.ts';
import { between, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type {
  DraftState,
  GameState,
  LargeKind,
  LargePlaceText,
  LargePlaceTexts,
  LargeRoomKind,
  PlaceId,
  Reading,
  ReadingView,
  TrailView,
} from './types.ts';

/** The things to read in large places: where they are, and what the player has read. */

const roomOf = (kind: LargeKind, { room }: Thing): LargeRoomKind =>
  required(roomKindsOf(LARGE_PLACES[kind].plan)[room], `The ${kind} has no room ${room}`);

export const fits = ({ rooms, things }: LargePlaceText, kind: LargeKind, thing: Thing): boolean =>
  HOLDS_TEXTS.has(thing.furniture) && rooms.includes(roomOf(kind, thing)) && (things?.includes(thing.kind) ?? true);

/** Texts by the id of the thing they are in. Worked out from the seed, so that the state never holds one that was not found. */
export function placeTexts(seed: number, kind: LargeKind, things: readonly Thing[]): ReadonlyMap<number, LargePlaceText> {
  const { texts } = LARGE_PLACES[kind];
  const rng = largeRng(seed, RNG_STREAM.largeTexts, kind);
  const unused = texts.all.filter((text) => !isCodePart(text));
  shuffle(rng, unused);
  const placed = drawCodePart(seed, kind, things);
  const roomsUsed = new Set([...placed.keys()].map((id) => things[id]?.room));
  for (const isWanted of drawWanted(rng, texts, placed.size)) {
    const needsNewRoom = roomsUsed.size < texts.fewestRooms;
    const free = [...things.entries()].filter(([id, { room }]) => !placed.has(id) && !(needsNewRoom && roomsUsed.has(room)));
    const index = unused.findIndex((text) => isWanted(text) && free.some(([, thing]) => fits(text, kind, thing)));
    const text = required(unused[index], `No text of the ${kind} fits what is left`);
    const suitable = free.filter(([, thing]) => fits(text, kind, thing));
    const [id, { room }] = required(suitable[nextInt(rng, suitable.length)], `Nothing holds ${text.id}`);
    unused.splice(index, 1);
    placed.set(id, text);
    roomsUsed.add(room);
  }
  return placed;
}

const isCodePart = ({ tells }: LargePlaceText): boolean => tells === 'code-part';

/** The text with the part of the code by the id of its thing, or nothing if the place has no part. */
function drawCodePart(seed: number, kind: LargeKind, things: readonly Thing[]): Map<number, LargePlaceText> {
  const parts = LARGE_PLACES[kind].texts.all.filter(isCodePart);
  if (parts.length === 0) return new Map();
  const rng = largeRng(seed, RNG_STREAM.codePartTexts, kind);
  const text = required(parts[nextInt(rng, parts.length)], `The ${kind} has no part of the code`);
  const suitable = [...things.keys()].filter((id) => fits(text, kind, things[id] as Thing));
  return new Map([[required(suitable[nextInt(rng, suitable.length)], `Nothing holds ${text.id}`), text]]);
}

type Wanted = (text: LargePlaceText) => boolean;

/** What each text of a run has to be besides the useful ones already placed, the hardest to place first. */
function drawWanted(rng: Rng, { alwaysTells, alwaysFrom, total, useful }: LargePlaceTexts, placedCount: number): Wanted[] {
  const isUseful: Wanted = ({ tells }) => tells !== 'nothing-useful';
  const others = alwaysFrom.map((one): Wanted => (text) => !isUseful(text) && text.voice === one);
  const wanted = alwaysTells.map((one): Wanted => ({ tells }) => tells === one);
  const usefulCount = between(rng, useful.min, useful.max) - placedCount;
  while (wanted.length < usefulCount) wanted.push(isUseful);
  wanted.push(...others);
  const count = between(rng, total.min, total.max) - placedCount;
  while (wanted.length < count) wanted.push((text) => !isUseful(text));
  return wanted;
}

/** The player reads what is in this thing, if anything, and it is added to what they have read. */
export function readText(draft: DraftState, placeId: PlaceId, thingId: number): ReadingView | null {
  const { kind, things } = describePlace(draft, placeId);
  const thing = things[thingId];
  if (!isLarge(kind) || !thing) return null;
  const text = placeTexts(draft.seed, kind, things).get(thingId);
  if (!text) return null;
  const reading: Reading = { text: text.id, room: roomOf(kind, thing) };
  draft.readings = [...(draft.readings ?? []), reading];
  return viewOf(draft.seed, reading);
}

const POSITIONS = ['first', 'second', 'third', 'fourth'] as const;

function viewOf(seed: number, { text: id, room }: Reading): ReadingView {
  const found = textWithId(id);
  const { voice, source, placeKind } = found;
  return { id, voice, source, text: isCodePart(found) ? withPart(found.text, seed, placeKind) : found.text, placeKind, room };
}

function withPart(text: string, seed: number, kind: LargeKind): string {
  const { position, digit } = required(collarCode(seed).find(({ place }) => place === kind), `The ${kind} has no part of the code`);
  return text.replace('<digit>', String(digit)).replace('<position>', required(POSITIONS[position - 1], `No word for position ${position}`));
}

function textWithId(id: string): LargePlaceText & { placeKind: LargeKind } {
  const texts = largeKinds().flatMap((placeKind) => LARGE_PLACES[placeKind].texts.all.map((one) => ({ ...one, placeKind })));
  return required(texts.find((one) => one.id === id), `There is no text ${id}`);
}

/** Everything the player has read, in the order they read it. */
export const readingsView = ({ seed, readings = [] }: GameState): ReadingView[] => readings.map((reading) => viewOf(seed, reading));

/** The parts of the code that the player has read, those they have not, and the places they have read of. */
export function trailView({ seed, readings = [] }: GameState): TrailView {
  const texts = readings.map(({ text }) => textWithId(text));
  const code = collarCode(seed);
  const placesRead = texts.filter(isCodePart).map(({ placeKind }) => placeKind);
  return {
    parts: placesRead.flatMap((kind) => code.filter(({ place }) => place === kind)),
    // Not in the order of the code, which would give the positions away.
    missing: largeKinds().filter((kind) => !placesRead.includes(kind) && code.some(({ place }) => place === kind)),
    leads: [...new Set(texts.flatMap((text) => (text.tells === 'other-place' ? text.leadsTo : [])))],
  };
}
