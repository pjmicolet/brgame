/**
 * Locked rooms of the hospital. Placeholders to tune, all of the numbers.
 *
 * `percent` is the chance that a try opens the door, for someone rested, and `rooms` how many rooms away
 * it is heard. `snapsPercent` is the chance that the tool breaks, whether or not the door opens.
 */
export const locks = {
  rooms: ['pharmacy', 'records'],
  /** Like locked rooms, these never have the keys. */
  darkRooms: ['operating-theatre', 'mortuary'],
  ways: {
    unlock: {
      keys: { percent: 100, minutes: 1, rooms: 0, snapsPercent: 0, tiringHours: 0 },
    },
    pry: {
      axe: { percent: 30, minutes: 20, rooms: 1, snapsPercent: 5, tiringHours: 0 },
      knife: { percent: 25, minutes: 20, rooms: 1, snapsPercent: 35, tiringHours: 0 },
      sickle: { percent: 20, minutes: 20, rooms: 1, snapsPercent: 30, tiringHours: 0 },
      fork: { percent: 8, minutes: 20, rooms: 1, snapsPercent: 50, tiringHours: 0 },
    },
    break: {
      axe: { percent: 45, minutes: 5, rooms: 4, snapsPercent: 8, tiringHours: 0 },
      bat: { percent: 20, minutes: 5, rooms: 4, snapsPercent: 15, tiringHours: 0 },
      sickle: { percent: 10, minutes: 5, rooms: 3, snapsPercent: 35, tiringHours: 0 },
      'frying-pan': { percent: 8, minutes: 5, rooms: 5, snapsPercent: 15, tiringHours: 0 },
      'pot-lid': { percent: 5, minutes: 5, rooms: 5, snapsPercent: 25, tiringHours: 0 },
      /** Every try tires as much as being awake for so much longer. */
      hands: { percent: 10, minutes: 5, rooms: 3, snapsPercent: 0, tiringHours: 2 },
    },
  },
  /** How much of the chance is lost at the point of collapse, and the least that is ever left. */
  tiredLossPercent: 60,
  leastPercent: 2,
  /** From which chance, and up to how many rooms away, each word is used. */
  chanceWords: { good: 40, fair: 20, poor: 10 },
  noiseWords: { quiet: 1, loud: 3 },
  /** Up to so many rooms away, the player hears a break-in as close by. */
  nearRooms: 1,
  /** How often someone who needs medicine tries a door before they give up on it. */
  npcTries: 5,
  /** What people do who hear someone breaking in. Points as in `social`: zero or more means yes, or `threshold` where there is one. */
  heard: {
    /** For so long they keep it in mind, and those who keep away stay where they are. */
    hours: 1,
    look: { danger: -20, boldPercent: 60, ambush: 40, killer: 40, armed: 15, company: 10, perMissingPercent: -0.5 },
    leave: { danger: 10, boldPercent: -60, armed: -10, needsMedicine: -20, threshold: 20 },
  },
} as const;
