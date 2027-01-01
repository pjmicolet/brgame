import type { Seeds } from '../games.ts';
import { checkEndings } from './endings.ts';
import { checkFights } from './fights.ts';
import { checkHistories } from './histories.ts';
import { playWholeGames } from './play.ts';
import { checkRevenge } from './revenge.ts';
import { checkVisits } from './visits.ts';

export function checkWholeGames(seeds: Seeds): void {
  const games = playWholeGames(seeds);
  checkEndings(games);
  checkHistories(games);
  checkFights(games);
  checkRevenge(games);
  checkVisits(games);
}
