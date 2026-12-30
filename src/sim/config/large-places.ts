/** Placeholder: what is in each large place but the hospital, as `LargePlaceLoot` and `LargePlaceTexts` describe it. */

const states = [
  { type: 'full', weight: 1 },
  { type: 'partly-emptied', weight: 1 },
] as const;

const searchedPercent = { full: 0, 'partly-emptied': 50, stripped: 100 } as const;

const texts = { total: { min: 5, max: 6 }, useful: { min: 1, max: 2 }, fewestRooms: 4 } as const;

export const mine = {
  loot: {
    types: ['tinned-food', 'torch', 'axe'],
    states,
    stock: {
      full: { 'tinned-food': { min: 2, max: 3 }, torch: { min: 1, max: 1 }, axe: { min: 0, max: 1 } },
      'partly-emptied': { 'tinned-food': { min: 1, max: 1 }, torch: { min: 0, max: 1 }, axe: { min: 0, max: 0 } },
      stripped: {},
    },
    searchedPercent,
    weights: {
      'tinned-food': { 'old-workings': 5, 'lift-cage': 2, 'changing-room': 1, 'mine-entrance': 1 },
      torch: { 'changing-room': 3, 'explosives-store': 1 },
      axe: { 'explosives-store': 4, 'old-workings': 1, 'lift-cage': 1 },
    },
  },
  texts,
} as const;

export const powerStation = {
  /** It always has a second way in, for whoever is chased. */
  backDoorPercent: 100,
  loot: {
    types: ['rope', 'torch', 'axe', 'knife'],
    states,
    stock: {
      full: { rope: { min: 1, max: 1 }, torch: { min: 1, max: 1 }, axe: { min: 1, max: 1 }, knife: { min: 0, max: 1 } },
      'partly-emptied': { rope: { min: 1, max: 1 }, torch: { min: 0, max: 1 }, axe: { min: 0, max: 1 }, knife: { min: 0, max: 0 } },
      stripped: {},
    },
    searchedPercent,
    weights: {
      rope: { 'tool-store': 5, 'testing-room': 1 },
      torch: { 'tool-store': 3, 'control-room': 2 },
      axe: { 'tool-store': 5, 'turbine-hall': 1, 'boiler-room': 1 },
      knife: { 'tool-store': 3, 'testing-room': 1 },
    },
  },
  texts: { ...texts, useful: { min: 2, max: 2 } },
} as const;

export const lighthouse = {
  loot: {
    types: ['binoculars', 'tinned-food', 'whistle'],
    states,
    stock: {
      full: { binoculars: { min: 1, max: 1 }, 'tinned-food': { min: 1, max: 2 }, whistle: { min: 0, max: 1 } },
      'partly-emptied': { binoculars: { min: 0, max: 1 }, 'tinned-food': { min: 1, max: 1 }, whistle: { min: 0, max: 0 } },
      stripped: {},
    },
    searchedPercent,
    weights: {
      binoculars: { 'watch-room': 5, 'lamp-room': 2 },
      'tinned-food': { 'keepers-kitchen': 5, 'oil-store': 1, porch: 1 },
      whistle: { 'keepers-bedroom': 2, 'watch-room': 1 },
    },
  },
  texts,
} as const;
