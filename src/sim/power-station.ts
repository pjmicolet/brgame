import { CONFIG } from './config.ts';
import { LARGE_FURNITURE } from './plan-parts.ts';
import { POWER_STATION } from './power-station-plan.ts';
import { POWER_STATION_TEXTS } from './power-station-texts.ts';
import type { LargePlace } from './types.ts';

const RULES = CONFIG.powerStation;

export const POWER_STATION_PLACE: LargePlace = {
  look: 'power-station',
  terrain: ['field'],
  plan: POWER_STATION,
  backDoorPercent: RULES.backDoorPercent,
  furniture: LARGE_FURNITURE,
  passages: ['turbine-hall'],
  locks: { rooms: ['tool-store'], openedByLooters: ['tool-store'], darkRooms: [] },
  escapeItems: ['collar-tool', 'boat-battery'],
  loot: RULES.loot,
  texts: { ...RULES.texts, all: POWER_STATION_TEXTS, alwaysTells: ['collar', 'other-place'], alwaysFrom: ['islander', 'staff', 'escapee'] },
};
