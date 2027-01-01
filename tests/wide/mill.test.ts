import { generateIsland } from '../../src/sim/island.ts';
import { checkIslandsWithMill } from '../sim/every-seed/mill.ts';
import { seedsBelow } from '../sim/games.ts';
import { addMill } from '../sim/mill.ts';

const withoutMill = seedsBelow(100).map(generateIsland);
addMill();
checkIslandsWithMill(withoutMill);
