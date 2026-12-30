import { required } from './assert.ts';
import { roomKindsOf } from './building.ts';
import { isLarge, LARGE_PLACES, largeKinds, largeRng } from './large-places.ts';
import { describePlace, type Thing } from './places.ts';
import { between, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type { DraftState, GameState, LargeKind, LargePlaceText, LargePlaceTexts, LargeRoomKind, PlaceId, Reading, ReadingView } from './types.ts';

/** The things to read in large places: where they are, and what the player has read. */

const roomOf = (kind: LargeKind, { room }: Thing): LargeRoomKind =>
  required(roomKindsOf(LARGE_PLACES[kind].plan)[room], `The ${kind} has no room ${room}`);

export const fits = ({ rooms, things }: LargePlaceText, kind: LargeKind, thing: Thing): boolean =>
  rooms.includes(roomOf(kind, thing)) && (things?.includes(thing.kind) ?? true);

/** Texts by the id of the thing they are in. Worked out from the seed, so that the state never holds one that was not found. */
export function placeTexts(seed: number, kind: LargeKind, things: readonly Thing[]): ReadonlyMap<number, LargePlaceText> {
  const { texts } = LARGE_PLACES[kind];
  const rng = largeRng(seed, RNG_STREAM.largeTexts, kind);
  const unused = [...texts.all];
  shuffle(rng, unused);
  const placed = new Map<number, LargePlaceText>();
  const roomsUsed = new Set<number>();
  for (const isWanted of drawWanted(rng, texts)) {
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

type Wanted = (text: LargePlaceText) => boolean;

/** What each text of a run has to be, the hardest to place first. */
function drawWanted(rng: Rng, { alwaysTells, alwaysFrom, total, useful }: LargePlaceTexts): Wanted[] {
  const isUseful: Wanted = ({ tells }) => tells !== 'nothing-useful';
  const others = alwaysFrom.map((one): Wanted => (text) => !isUseful(text) && text.voice === one);
  const wanted = alwaysTells.map((one): Wanted => ({ tells }) => tells === one);
  const usefulCount = between(rng, useful.min, useful.max);
  while (wanted.length < usefulCount) wanted.push(isUseful);
  wanted.push(...others);
  const count = between(rng, total.min, total.max);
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
  const earlier = draft.readings ?? [];
  if (!earlier.some((one) => one.text === text.id)) draft.readings = [...earlier, reading];
  return viewOf(reading);
}

function viewOf({ text: id, room }: Reading): ReadingView {
  const texts = largeKinds().flatMap((placeKind) => LARGE_PLACES[placeKind].texts.all.map((one) => ({ ...one, placeKind })));
  const { voice, source, text, placeKind } = required(texts.find((one) => one.id === id), `There is no text ${id}`);
  return { id, voice, source, text, placeKind, room };
}

/** Everything the player has read, in the order they read it. */
export const readingsView = ({ readings = [] }: GameState): ReadingView[] => readings.map(viewOf);
