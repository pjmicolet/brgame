import type { HarbourRoomKind } from '../types/world.ts';

/** Where a soldier stands by day, and the rooms of his round by night with the minutes in each. Each is next to the one before. */
interface Duty {
  post: HarbourRoomKind;
  round: readonly (readonly [room: HarbourRoomKind, minutes: number])[];
}

const duties: readonly Duty[] = [
  { post: 'harbour-gate', round: [['harbour-gate', 20], ['harbour-yard', 10]] },
  { post: 'harbour-yard', round: [['barracks', 35], ['harbour-yard', 6], ['quay', 14]] },
  { post: 'harbour-store', round: [['harbour-yard', 12], ['harbour-store', 8], ['boat-shed', 6], ['quay', 10]] },
  { post: 'quay', round: [['barracks', 25], ['quay', 12], ['boat-shed', 6], ['harbour-store', 6], ['harbour-yard', 9]] },
];

const NOTHING = { min: 0, max: 0 } as const;

/** Placeholder: what is in the harbour, and the soldiers who hold it. */
export const harbour = {
  loot: {
    types: ['tinned-food'],
    states: [{ type: 'full', weight: 1 }],
    stock: { full: { 'tinned-food': { min: 2, max: 3 } }, 'partly-emptied': {}, stripped: {} },
    searchedPercent: { full: 0, 'partly-emptied': 0, stripped: 0 },
    weights: { 'tinned-food': { barracks: 1 } },
  },
  texts: { total: NOTHING, useful: NOTHING, fewestRooms: 0 },
  /** One for each soldier. */
  duties,
  /** For an alarm, and for the change of guard at dusk and dawn. */
  secondsPerRoom: 30,
  watchMinutes: 10,
  /** How long soldiers take between two looks at someone who stays in their room. Each step or action gets one anyway. */
  secondsBetweenLooks: 60,
  /** Chance at each look that a soldier notices someone who is walking. See `contact.conspicuousPercent` for the rest. */
  noticePercent: { day: 70, night: 14 },
  /** Since the group was last seen. */
  alarmMinutes: 10,
  rifle: { hitPercent: { moving: 24, still: 50 }, damage: 38 },
  soldier: { health: 120, fighting: 6 },
  /** Seats include the player's. The minutes are for making it ready and getting away from the quay. */
  boat: { seats: 3, minutes: 10 },
} as const;
