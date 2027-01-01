import { seedsBelow } from './games.ts';
import { checkWholeGames } from './whole-games/all.ts';

checkWholeGames(seedsBelow(10));
