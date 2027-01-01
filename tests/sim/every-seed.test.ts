import { checkClosingIn } from './every-seed/closing-in.ts';
import { checkEscape } from './every-seed/escape.ts';
import { checkEscapingZones } from './every-seed/escaping-zones.ts';
import { checkFormerIslands } from './every-seed/former-islands.ts';
import { checkHarbour } from './every-seed/harbour.ts';
import { checkHiddenItems } from './every-seed/hidden-items.ts';
import { checkLargeSites } from './every-seed/large-sites.ts';
import { checkLocks } from './every-seed/locks.ts';
import { checkMedicine } from './every-seed/medicine.ts';
import { checkTerrain } from './every-seed/terrain.ts';
import { seedsBelow } from './games.ts';

// `npm run test:wide` checks the same on many more.
const SEEDS = seedsBelow(50);

checkTerrain(SEEDS);
checkFormerIslands(SEEDS);
checkLargeSites(SEEDS);
checkLocks(SEEDS);
checkMedicine(SEEDS);
checkHiddenItems(SEEDS);
checkEscape(SEEDS);
checkHarbour(SEEDS);
checkClosingIn(SEEDS);
checkEscapingZones(SEEDS);
