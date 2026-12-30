import { required } from './assert.ts';
import { CONFIG } from './config.ts';
import { HOSPITAL_ROOMS } from './hospital.ts';
import { HOSPITAL_TEXTS, type HospitalText } from './hospital-texts.ts';
import { describePlace, type Thing } from './places.ts';
import { between, createRng, nextInt, RNG_STREAM, shuffle, type Rng } from './rng.ts';
import type { DraftState, GameState, HospitalRoomKind, PlaceId, Reading, ReadingView } from './types.ts';

/** The things to read in the hospital: where they are, and what the player has read. */

const roomOf = ({ room }: Thing): HospitalRoomKind => required(HOSPITAL_ROOMS[room], `The hospital has no room ${room}`);

export const fits = ({ rooms, things }: HospitalText, thing: Thing): boolean =>
  rooms.includes(roomOf(thing)) && (things?.includes(thing.kind) ?? true);

/** Texts by the id of the thing they are in. Worked out from the seed, so that the state never holds one that was not found. */
export function placeTexts(seed: number, things: readonly Thing[]): ReadonlyMap<number, HospitalText> {
  const rng = createRng(seed, RNG_STREAM.hospitalTexts);
  const unused = [...HOSPITAL_TEXTS];
  shuffle(rng, unused);
  const placed = new Map<number, HospitalText>();
  const roomsUsed = new Set<number>();
  for (const isWanted of drawWanted(rng)) {
    const needsNewRoom = roomsUsed.size < CONFIG.hospital.texts.fewestRooms;
    const free = [...things.entries()].filter(([id, { room }]) => !placed.has(id) && !(needsNewRoom && roomsUsed.has(room)));
    const index = unused.findIndex((text) => isWanted(text) && free.some(([, thing]) => fits(text, thing)));
    const text = required(unused[index], 'No text of the hospital fits what is left');
    const suitable = free.filter(([, thing]) => fits(text, thing));
    const [id, { room }] = required(suitable[nextInt(rng, suitable.length)], `Nothing holds ${text.id}`);
    unused.splice(index, 1);
    placed.set(id, text);
    roomsUsed.add(room);
  }
  return placed;
}

type Wanted = (text: HospitalText) => boolean;

/** What each text of a run has to be, the hardest to place first. */
function drawWanted(rng: Rng): Wanted[] {
  const { total, useful } = CONFIG.hospital.texts;
  const isUseful: Wanted = ({ tells }) => tells !== 'nothing-useful';
  const others = (['islander', 'staff', 'escapee'] as const).map((one): Wanted => (text) => !isUseful(text) && text.voice === one);
  const wanted: Wanted[] = [({ tells }) => tells === 'collar', ({ tells }) => tells === 'other-place'];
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
  if (kind !== 'hospital' || !thing) return null;
  const text = placeTexts(draft.seed, things).get(thingId);
  if (!text) return null;
  const reading: Reading = { text: text.id, room: roomOf(thing) };
  const earlier = draft.readings ?? [];
  if (!earlier.some((one) => one.text === text.id)) draft.readings = [...earlier, reading];
  return viewOf(reading);
}

function viewOf({ text: id, room }: Reading): ReadingView {
  const { voice, source, text } = required(HOSPITAL_TEXTS.find((one) => one.id === id), `There is no text ${id}`);
  return { id, voice, source, text, room };
}

/** Everything the player has read, in the order they read it. */
export const readingsView = ({ readings = [] }: GameState): ReadingView[] => readings.map(viewOf);
