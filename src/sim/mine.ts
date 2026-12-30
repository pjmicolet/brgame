import { CONFIG } from './config.ts';
import { MINE } from './mine-plan.ts';
import { MINE_TEXTS } from './mine-texts.ts';
import { LARGE_FURNITURE } from './plan-parts.ts';
import type { LargePlace } from './types.ts';

const RULES = CONFIG.mine;

export const MINE_PLACE: LargePlace = {
  look: 'hospital',
  terrain: ['hill'],
  plan: MINE,
  backDoorPercent: 0,
  furniture: LARGE_FURNITURE,
  passages: ['gallery'],
  locks: { rooms: ['explosives-store'], openedByLooters: ['explosives-store'], darkRooms: [] },
  loot: RULES.loot,
  texts: { ...RULES.texts, all: MINE_TEXTS, alwaysTells: ['other-place'], alwaysFrom: ['escapee', 'escapee', 'islander', 'staff'] },
};
