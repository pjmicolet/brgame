import { hoursToTicks, startOfDay } from '../clock.ts';
import { codePlaces } from '../collar-code.ts';
import { CONFIG } from '../config.ts';
import { isAlive } from '../condition.ts';
import { tilesWhere, toPosition } from '../grid.ts';
import { isInActiveZone } from '../in-zone.ts';
import { createItem } from '../items.ts';
import { distance, isWalkable, siteAt, terrainAt } from '../map.ts';
import { shuffle, type Rng } from '../rng.ts';
import { kill } from '../run.ts';
import { bring, change, drawPeople, playerIn } from '../staging/basics.ts';
import { readCodePart, standOutside } from '../staging/places.ts';
import { copyState } from '../step.ts';
import type { Contestant, DraftState, GameState, LargeKind, Position } from '../types.ts';
import { drawZones } from '../zones.ts';
import type { Scenario } from './scenario.ts';
import { TALKS } from './talks.ts';

/** Next to a companion, with the tool for the collars, having read the parts of the code in these places. */
const withCompanion = (label: string, read: readonly LargeKind[], changes: Partial<Contestant> = {}): Scenario => {
  const start = TALKS['with-companion'];
  return {
    ...start,
    label,
    then: (state: GameState) => {
      const draft = copyState(start.then(state));
      for (const large of read) readCodePart(draft, large);
      change(draft, draft.playerId, { items: [...playerIn(draft).items, createItem('collar-tool')], ...changes });
      return draft;
    },
  };
};

const allButOne = codePlaces().filter((kind) => kind !== 'lighthouse');

const { lastDay } = CONFIG.scenarios;

/** The last minutes of the last day: the player's collar is open, and a few others still wear one that works. */
function lastMinutes(draft: DraftState, rng: Rng): DraftState {
  const others = drawPeople(draft, rng).slice(0, lastDay.others);
  // It takes two for the collars to go off.
  if (others.length < 2) throw new Error(`Seed ${draft.seed}: too few people are left to wear collars`);

  // Everyone else died before the last day began.
  draft.time = startOfDay(CONFIG.run.days);
  for (const { id } of draft.contestants.filter(isAlive)) {
    if (id !== draft.playerId && !others.includes(id)) kill(draft, id, 'killed');
  }

  draft.time = startOfDay(CONFIG.run.days + 1) - hoursToTicks(lastDay.minutes / 60);
  const closed = drawZones(draft, [], CONFIG.run.days);
  // Nobody is placed where it is closed, nor where it is about to close.
  draft.zones = { active: closed, announced: closed };
  standOutside(draft, rng);
  const player = playerIn(draft);
  const fed = { nourishedUntil: draft.time + hoursToTicks(CONFIG.time.hoursPerDay) };
  change(draft, draft.playerId, { ...fed, activity: null, health: player.maxHealth, collar: 'disarmed', collarOpenedAt: startOfDay(CONFIG.run.days) });

  const ground = tilesWhere((tile) => isWalkable(terrainAt(draft.map, toPosition(tile))))
    .map(toPosition)
    .filter((position) => siteAt(draft.sites, position) === null && !isInActiveZone(draft, position))
    .filter((position) => distance(position, player.position) > CONFIG.contact.endDistance * 2);
  shuffle(rng, ground);
  others.forEach((id, i) => {
    bring(draft, id, ground[i % ground.length] as Position);
    change(draft, id, { ...fed, health: (draft.contestants[id] as Contestant).maxHealth });
  });
  draft.zones = { active: closed, announced: [] };
  return draft;
}

export const COLLARS = {
  'collar-whole-code': withCompanion('Collar: whole code', codePlaces()),
  'collar-one-missing': withCompanion('Collar: one part missing', allButOne),
  'collar-last-try': withCompanion('Collar: last try', allButOne, { wrongTries: CONFIG.collar.tries - 1 }),
  'collar-last-minutes': {
    label: 'Collar: last minutes',
    hours: CONFIG.scenarios.dayHours,
    awakeHours: CONFIG.scenarios.beforeDawnAwakeHours,
    set: lastMinutes,
    needs: 3,
  },
} satisfies Record<string, Scenario>;
