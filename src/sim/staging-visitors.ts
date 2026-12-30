import { hoursToTicks } from './clock.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { groupOf, separate, updateMind } from './groups.ts';
import { HOSPITAL_ROOMS } from './hospital.ts';
import { signsFor } from './hospital-loot.ts';
import { learnOf } from './knowledge.ts';
import { describePlace, placeOfSite } from './places.ts';
import { shuffle, type Rng } from './rng.ts';
import { bring, change, giveCharacter, standAtHospital, type Meeting } from './staging.ts';
import type { Contestant, ContestantId, DraftState, HospitalRoomKind, Site, VisitKind } from './types.ts';

export interface Visitor {
  kind: VisitKind;
  character: Meeting['characters'][number];
  room: HospitalRoomKind;
  healthPercent: number;
}

/** Put the player in the entrance hall of the hospital, with others in rooms further on. */
export function enterAmongVisitors(draft: DraftState, rng: Rng, visitors: readonly Visitor[]): DraftState {
  standAtHospital(draft, rng, 'entrance-hall');
  const people = draft.contestants.filter((one) => one.mind && isAlive(one) && hasDeparted(one, draft.time)).map(({ id }) => id);
  shuffle(rng, people);
  // Better not to take anyone away from their company.
  people.sort((a, b) => Number(groupOf(draft, a) !== null) - Number(groupOf(draft, b) !== null));
  if (people.length < visitors.length) throw new Error(`Seed ${draft.seed}: too few people are left to visit the hospital`);
  visitors.forEach((visitor, i) => placeVisitor(draft, people[i] as ContestantId, visitor));
  return draft;
}

function placeVisitor(draft: DraftState, id: ContestantId, { kind, character, room, healthPercent }: Visitor): void {
  const site = draft.sites.find((one) => one.kind === 'hospital') as Site;
  const place = describePlace(draft, placeOfSite(site));
  separate(draft, id);
  bring(draft, id, site.position);
  giveCharacter(draft, id, character);
  learnOf(draft, id, site);
  const { maxHealth, items } = draft.contestants[id] as Contestant;
  change(draft, id, {
    health: Math.round((maxHealth * healthPercent) / 100),
    items: items.filter((item) => item.kind !== 'medicine'),
    nourishedUntil: draft.time + hoursToTicks(CONFIG.hunger.fullHours),
    location: { place: place.id, room: HOSPITAL_ROOMS.indexOf(room), signs: signsFor(draft, id, place) },
  });
  const visit = { kind, stage: 'inside', since: draft.time, ending: null } as const;
  updateMind(draft, id, (mind) => ({ ...mind, visit, revenge: null, plan: null, finishedRooms: [], hasScattered: true }));
}
