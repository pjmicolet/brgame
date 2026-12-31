import { CONFIG } from './config.ts';
import { LIGHTHOUSE } from './lighthouse-plan.ts';
import { LIGHTHOUSE_TEXTS } from './lighthouse-texts.ts';
import { LARGE_FURNITURE } from './plan-parts.ts';
import type { LargePlace } from './types.ts';

const RULES = CONFIG.lighthouse;

export const LIGHTHOUSE_PLACE: LargePlace = {
  look: 'lighthouse',
  terrain: ['beach'],
  plan: LIGHTHOUSE,
  backDoorPercent: 0,
  furniture: LARGE_FURNITURE,
  passages: [],
  locks: { rooms: [], openedByLooters: [], darkRooms: [] },
  loot: RULES.loot,
  texts: { ...RULES.texts, all: LIGHTHOUSE_TEXTS, alwaysTells: ['other-place'], alwaysFrom: ['islander', 'staff', 'escapee'] },
};
