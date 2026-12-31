import type { PlaceKind, RoomKind, Scene, ThingKind } from '../sim/index.ts';
import { LARGE_WORDS, largeWords, perLargeKind } from './largeWords.ts';
import type { LargeKind, LargeRoomKind } from '../sim/index.ts';

/** Names for places and what is in them, and what it is like to go through each thing. */

const ROOMS: Readonly<Record<Exclude<RoomKind, 'outdoors'>, string>> = {
  'living-room': 'Living room',
  kitchen: 'Kitchen',
  bedroom: 'Bedroom',
  'shop-floor': 'Shop',
  storeroom: 'Storeroom',
  'waiting-room': 'Waiting room',
  ward: 'Ward',
  office: 'Office',
  workshop: 'Workshop',
  'entrance-hall': 'Entrance hall',
  'front-corridor': 'Corridor',
  pharmacy: 'Pharmacy',
  'back-corridor': 'Back corridor',
  'x-ray-room': 'X-ray room',
  'operating-theatre': 'Operating theatre',
  records: 'Records',
  stairs: 'Stairs',
  'basement-corridor': 'Basement',
  mortuary: 'Mortuary',
  'mine-entrance': 'Mine entrance',
  gallery: 'Gallery',
  'lift-cage': 'Lift cage',
  'changing-room': 'Changing room',
  'explosives-store': 'Explosives store',
  'old-workings': 'Old workings',
  gatehouse: 'Gatehouse',
  'turbine-hall': 'Turbine hall',
  'boiler-room': 'Boiler room',
  'control-room': 'Control room',
  'testing-room': 'Testing room',
  'tool-store': 'Tool store',
  porch: 'Porch',
  'keepers-kitchen': "Keeper's kitchen",
  'keepers-bedroom': "Keeper's bedroom",
  'watch-room': 'Watch room',
  'lamp-room': 'Lamp room',
  'oil-store': 'Oil store',
  dunes: 'Dunes',
  'harbour-gate': 'Gate',
  'harbour-yard': 'Yard',
  'harbour-store': 'Store',
  'boat-shed': 'Boat shed',
  barracks: 'Barracks',
  quay: 'Quay',
};

/** For the map, and for outdoor places, which have no rooms. */
const PLACES: Readonly<Record<PlaceKind, string>> = {
  house: 'House',
  shop: 'Shop',
  clinic: 'Clinic',
  workshop: 'Workshop',
  farmhouse: 'Farmhouse',
  ...perLargeKind((kind) => LARGE_WORDS[kind].name),
  cache: 'Hidden cache',
  'food-source': 'Fruit trees',
  forest: 'In the woods',
  field: 'In a field',
  beach: 'On the beach',
  hill: 'On a hillside',
};

/** What the player sees as they come in. */
const ARRIVALS: Readonly<Record<Exclude<RoomKind, 'outdoors'> | Exclude<PlaceKind, keyof typeof INDOOR | LargeKind>, string>> = {
  'living-room': 'A living room. There is dust on everything.',
  kitchen: 'A kitchen. The tap drips.',
  bedroom: 'A bedroom. The air is stale.',
  'shop-floor': 'A small shop. The lights are off.',
  storeroom: 'A storeroom. It smells of dust.',
  'waiting-room': 'A waiting room. It still smells of disinfectant.',
  ward: 'A ward. The tiles are cold underfoot.',
  office: 'An office. The clock has stopped.',
  workshop: 'A workshop. There is oil on the floor.',
  'entrance-hall': 'An entrance hall.',
  'front-corridor': 'A corridor, with doors on both sides.',
  pharmacy: 'A pharmacy.',
  'back-corridor': 'Another corridor, further in.',
  'x-ray-room': 'An X-ray room.',
  'operating-theatre': 'An operating theatre.',
  records: 'A room full of old records.',
  stairs: 'A staircase. It goes down.',
  'basement-corridor': 'A low corridor underground.',
  mortuary: 'A mortuary.',
  'mine-entrance': 'The way into the rock.',
  gallery: 'A long tunnel, held up by timber.',
  'lift-cage': 'The lift cage. The cable hangs slack.',
  'changing-room': 'A changing room. It smells of old sweat.',
  'explosives-store': 'An explosives store.',
  'old-workings': 'Old workings. Water drips from the roof.',
  gatehouse: 'A gatehouse.',
  'turbine-hall': 'A turbine hall. Your steps echo.',
  'boiler-room': 'A boiler room. The pipes are cold.',
  'control-room': 'A control room. The dials are at zero.',
  'testing-room': 'A testing room.',
  'tool-store': 'A tool store. It smells of grease.',
  porch: 'A porch.',
  'keepers-kitchen': 'A small kitchen. The stove is cold.',
  'keepers-bedroom': 'A narrow bedroom.',
  'watch-room': 'A watch room. The window faces the sea.',
  'lamp-room': 'The lamp room. The great lamp is dark.',
  'oil-store': 'An oil store. It reeks of paraffin.',
  dunes: 'A hollow in the dunes.',
  'harbour-gate': 'The gate of the harbour.',
  'harbour-yard': 'A wide yard. There is little cover.',
  'harbour-store': 'A store, full of crates.',
  'boat-shed': 'A boat shed. It smells of tar.',
  barracks: 'The barracks. The beds are still warm.',
  quay: 'The quay. A boat lies here.',
  cache: 'Someone hid things here, under the branches.',
  'food-source': 'Fruit trees, long untended.',
  forest: 'You push in between the trees and look closer.',
  field: 'You crouch down in the grass and look closer.',
  beach: 'You look along the tide line.',
  hill: 'You look among the rocks.',
};
const INDOOR = { house: 1, shop: 1, clinic: 1, workshop: 1, farmhouse: 1 } as const;

const THINGS: Readonly<Record<ThingKind, readonly [label: string, searching: string]>> = {
  window: ['Window', 'You try the window.'],
  'back-door': ['Back door', 'You try the back door.'],
  papers: ['Papers', 'You leaf through the papers.'],
  cupboard: ['Cupboard', 'You empty the cupboard.'],
  shelf: ['Shelves', 'You clear the shelves.'],
  fridge: ['Fridge', 'You open the fridge and hold your breath.'],
  drawers: ['Drawers', 'You pull out the drawers.'],
  sink: ['Sink', 'You look under the sink.'],
  table: ['Table', 'You go over the table.'],
  bed: ['Bed', 'You turn over the bed.'],
  wardrobe: ['Wardrobe', 'You push the clothes aside.'],
  sofa: ['Sofa', 'You pull up the cushions.'],
  cabinet: ['Cabinet', 'You go through the cabinet.'],
  desk: ['Desk', 'You go through the desk.'],
  counter: ['Counter', 'You look behind the counter.'],
  crate: ['Crate', 'You force the lid off the crate.'],
  sacks: ['Sacks', 'You cut the sacks open.'],
  toolbox: ['Toolbox', 'You tip out the toolbox.'],
  workbench: ['Workbench', 'You clear the workbench.'],
  curtain: ['Curtain', 'You draw the curtain back.'],
  bush: ['Bush', 'You part the branches.'],
  'fallen-log': ['Fallen log', 'You roll the log over.'],
  tracks: ['Tracks', 'You follow the tracks a little way.'],
  'disturbed-earth': ['Loose earth', 'You dig with your hands.'],
  'hollow-tree': ['Hollow tree', 'You reach into the hollow.'],
  undergrowth: ['Undergrowth', 'You trample the undergrowth down.'],
  'tall-grass': ['Tall grass', 'You feel through the tall grass.'],
  'stone-pile': ['Stones', 'You pull the stones apart.'],
  ditch: ['Ditch', 'You climb down into the ditch.'],
  scarecrow: ['Scarecrow', 'You go through its clothes.'],
  'fruit-tree': ['Fruit tree', 'You shake the lower branches.'],
  driftwood: ['Driftwood', 'You lift the driftwood.'],
  'rock-pool': ['Rock pool', 'You feel around in the pool.'],
  seaweed: ['Seaweed', 'You kick the seaweed apart.'],
  boulder: ['Boulder', 'You dig around the boulder.'],
  burrow: ['Burrow', 'You reach into the burrow.'],
};

export const thingName = (kind: ThingKind): string => THINGS[kind][0];
export const describeSearching = (kind: ThingKind): string => THINGS[kind][1];
export const placeName = (kind: PlaceKind): string => PLACES[kind];
export const roomName = (kind: Exclude<RoomKind, 'outdoors'>): string => ROOMS[kind];

/** For the middle of a sentence, such as "the ward" or "the X-ray room". */
export const theRoom = (kind: Exclude<RoomKind, 'outdoors'>): string => {
  if (kind === 'records') return 'the records room';
  const name = ROOMS[kind];
  return `the ${name.charAt(1) === '-' ? name : name.toLowerCase()}`;
};

type Where = Pick<Scene, 'placeKind' | 'roomKind'>;

/** Where the player is, in a word or two. */
export const sceneName = ({ placeKind, roomKind }: Where): string =>
  roomKind === 'outdoors' ? PLACES[placeKind] : ROOMS[roomKind];

export const describeArrival = ({ placeKind, roomKind }: Where): string =>
  (roomKind !== 'outdoors' && largeWords(placeKind)?.arrivals[roomKind as LargeRoomKind]) ||
  ARRIVALS[roomKind === 'outdoors' ? (placeKind as Exclude<PlaceKind, keyof typeof INDOOR | LargeKind>) : roomKind];
