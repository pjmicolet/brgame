import { roomKindsOf } from './building.ts';
import { CONFIG } from './config.ts';
import { HOSPITAL } from './hospital-plan.ts';
import { HOSPITAL_TEXTS } from './hospital-texts.ts';
import { LARGE_FURNITURE } from './plan-parts.ts';
import type { LargePlace } from './types.ts';

const RULES = CONFIG.hospital;

export const HOSPITAL_PLACE: LargePlace = {
  look: 'hospital',
  terrain: 'any',
  plan: HOSPITAL,
  backDoorPercent: RULES.backDoorPercent,
  furniture: LARGE_FURNITURE,
  passages: ['front-corridor', 'back-corridor'],
  locks: {
    rooms: ['pharmacy', 'records'],
    openedByLooters: ['pharmacy'],
    darkRooms: ['operating-theatre', 'mortuary'],
  },
  loot: {
    types: ['medicine-kit', 'bandages'],
    states: RULES.loot,
    stock: RULES.stock,
    searchedPercent: RULES.searchedPercent,
    weights: RULES.medicineWeights,
  },
  texts: {
    ...RULES.texts,
    all: HOSPITAL_TEXTS,
    alwaysTells: ['collar', 'other-place'],
    alwaysFrom: ['islander', 'staff', 'escapee'],
  },
};

/** By number, starting with the one people come in by. */
export const HOSPITAL_ROOMS = roomKindsOf(HOSPITAL);
