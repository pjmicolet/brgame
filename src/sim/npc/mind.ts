import type { Character } from '../character.ts';
import { CONFIG } from '../config.ts';
import { fromJob } from '../pasts.ts';
import { spotsRemembered } from '../groups.ts';
import { quadrantAt, siteAt } from '../map.ts';
import type { HeardNoise, Location, Mind, Past, Position, Ticks } from '../types.ts';
import { isIn } from './tiles.ts';
import type { View } from './view.ts';

export function createMind(character: Character, past: Past, aloneSince: Ticks): Mind {
  return {
    ...character,
    modifiers: [...fromJob(past), ...character.modifiers],
    past,
    outlook: 'steady',
    aloneSince,
    isStarving: false,
    isRobbed: false,
    missed: [],
    inClosingArea: false,
    deed: null,
    entered: [],
    pursued: [],
    experiences: [],
    revenge: null,
    plan: null,
    weighed: {},
    visit: null,
    visitedAt: {},
    clash: null,
    keptAwayFor: null,
    askedAt: null,
    askedPlayerAt: null,
    waiting: null,
    newsDay: 1,
    looked: [],
    route: '',
    announcement: { isMissed: false, until: 0 },
    lingerUntil: null,
    hasScattered: false,
    searched: null,
    finishedRooms: [],
    foraged: [],
    finishedSites: [],
    companionSeenAt: null,
    outOfSightSince: null,
  };
}

/** Update the mind with where they are, how the last search went and where companions are. */
export function learn({ me, time, sites, companions, leader }: View, mind: Mind): Mind {
  const companion = companions.find(({ id }) => id === leader) ?? companions[0];
  const looked = isIn(mind.looked, me.position)
    ? mind.looked
    : [...mind.looked, quadrantAt(me.position)];
  const known = {
    ...mind,
    looked,
    companionSeenAt: companion?.position ?? mind.companionSeenAt,
    outOfSightSince: companion || !mind.companionSeenAt ? null : (mind.outOfSightSince ?? time),
    ...(mind.noise && me.location && { noise: arriveAt(mind.noise, me.location) }),
  };
  const { searched } = known;
  if (!searched) return known;

  const next = { ...known, searched: null };
  const isDone = searched.found.length > 0 || searched.pickedClean;
  if (siteAt(sites, me.position) || !isDone) return next;
  // Where someone else has been, they are likely to have picked over the surroundings as well.
  const range = searched.pickedClean ? CONFIG.npc.pickedCleanRange : CONFIG.forage.spotRange;
  return { ...next, foraged: remember(known, me.position, range, companions.length) };
}

const arriveAt = (noise: HeardNoise, { place, room }: Location): HeardNoise =>
  place !== noise.place || room !== noise.room || noise.lookedIn.includes(room) ? noise : { ...noise, lookedIn: [...noise.lookedIn, room] };

/** Add an area that is not worth going back to, forgetting the oldest. */
export const remember = (
  { foraged }: Mind,
  position: Position,
  range: number,
  companions: number,
): Mind['foraged'] => [...foraged, { position, range }].slice(-spotsRemembered(companions));
