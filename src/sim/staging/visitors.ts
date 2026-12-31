import { hoursToTicks } from '../clock.ts';
import { CONFIG } from '../config.ts';
import { separate, updateMind } from '../groups.ts';
import { HOSPITAL_ROOMS } from '../hospital.ts';
import { createItem, type PlainItemType } from '../items.ts';
import { learnOf } from '../knowledge.ts';
import { signsFor } from '../large-loot.ts';
import { unlockFor } from '../locks.ts';
import { describePlace, placeOfSite } from '../places.ts';
import type { Rng } from '../rng.ts';
import type { Contestant, ContestantId, DraftState, HospitalRoomKind, Site, VisitKind } from '../types.ts';
import { bring, change, drawPeople, giveCharacter, type Persona } from './basics.ts';
import { standAtLargePlace } from './places.ts';

export interface Visitor {
  kind: VisitKind;
  character: Persona;
  room: HospitalRoomKind;
  healthPercent: number;
  /** Their only one. What they had to begin with if left out. */
  weapon?: PlainItemType;
}

/** Put the player in the entrance hall of the hospital, with others in rooms further on. */
export function enterAmongVisitors(draft: DraftState, rng: Rng, visitors: readonly Visitor[]): DraftState {
  standAtLargePlace(draft, rng, 'hospital', 'entrance-hall');
  const people = drawPeople(draft, rng);
  if (people.length < visitors.length) throw new Error(`Seed ${draft.seed}: too few people are left to visit the hospital`);
  visitors.forEach((visitor, i) => placeVisitor(draft, people[i] as ContestantId, visitor));
  return draft;
}

function placeVisitor(draft: DraftState, id: ContestantId, { kind, character, room, healthPercent, weapon }: Visitor): void {
  const site = draft.sites.find((one) => one.kind === 'hospital') as Site;
  unlockFor(draft, site, HOSPITAL_ROOMS.indexOf(room));
  const place = describePlace(draft, placeOfSite(site));
  separate(draft, id);
  bring(draft, id, site.position);
  giveCharacter(draft, id, character);
  learnOf(draft, id, site);
  const { maxHealth, items } = draft.contestants[id] as Contestant;
  change(draft, id, {
    health: Math.round((maxHealth * healthPercent) / 100),
    items: [...items.filter((item) => item.kind !== 'medicine' && !(weapon && item.kind === 'weapon')), ...(weapon ? [createItem(weapon)] : [])],
    nourishedUntil: draft.time + hoursToTicks(CONFIG.hunger.fullHours),
    location: { place: place.id, room: HOSPITAL_ROOMS.indexOf(room), signs: signsFor(draft, id, place) },
  });
  const visit = { kind, site: site.id, stage: 'inside', since: draft.time, ending: null } as const;
  updateMind(draft, id, (mind) => ({ ...mind, visit, revenge: null, plan: null, finishedRooms: [], hasScattered: true }));
}
