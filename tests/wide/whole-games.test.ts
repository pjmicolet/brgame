import { seedsBelow } from '../sim/games.ts';
import { checkWholeGames } from '../sim/whole-games/all.ts';

// `npm test` has the first ten.
checkWholeGames(seedsBelow(40).slice(10));
