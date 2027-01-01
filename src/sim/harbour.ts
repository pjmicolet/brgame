import { CONFIG } from './config.ts';
import { HARBOUR } from './harbour-plan.ts';
import { LARGE_FURNITURE } from './plan-parts.ts';
import type { LargePlace } from './types.ts';

const RULES = CONFIG.harbour;

export const HARBOUR_PLACE: LargePlace = {
  look: 'power-station',
  terrain: ['beach'],
  isOutlying: true,
  plan: HARBOUR,
  backDoorPercent: 0,
  furniture: LARGE_FURNITURE,
  passages: [],
  locks: { rooms: [], openedByLooters: [], darkRooms: [] },
  heldBySoldiers: true,
  escapeItems: ['boat-fuel'],
  loot: RULES.loot,
  texts: { ...RULES.texts, all: [], alwaysTells: [], alwaysFrom: [] },
};
