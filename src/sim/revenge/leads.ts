import { hoursToTicks } from '../clock.ts';
import { isAlive } from '../condition.ts';
import { CONFIG } from '../config.ts';
import { type Npc, npcOf, someone } from '../factors.ts';
import { record, updateMind } from '../groups.ts';
import { because } from '../judge.ts';
import { distance, quadrantAt } from '../map.ts';
import { notices, showing } from '../noticing.ts';
import { targetOf } from '../own-goals.ts';
import { buildingOf } from '../places.ts';
import { nextInt } from '../rng.ts';
import type { Bearing, ContestantId, DraftState, Lead, Position } from '../types.ts';
import { grudgeOf, updateRevenge } from './grudge.ts';

const RULES = CONFIG.revenge;

/** Which way someone far off is, as one of four directions. Null if they are not that far. */
export function bearingTo(from: Position, to: Position): Bearing | null {
  const [here, there] = [quadrantAt(from), quadrantAt(to)];
  const [dx, dy] = [there.x - here.x, there.y - here.y];
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= RULES.nearQuadrants) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

/** The only place where a hunter gets to know anything about where the other is, apart from what others tell them. */
export function lookForThem(draft: DraftState, id: ContestantId): void {
  const { position, mind } = npcOf(draft, id) as Npc;
  const target = targetOf(mind);
  if (!mind.revenge || target === null) return;
  const heading = bearingTo(position, someone(draft, target).position);
  if (heading !== mind.revenge.heading) {
    // The way round something may lead through where they are far off again, so they finish that first.
    if (heading === null) updateMind(draft, id, (current) => ({ ...current, route: '' }));
    // Which way they are now is worth more than where they were some time ago.
    const { lead, cameBy } = mind.revenge;
    updateRevenge(draft, id, { heading, cameBy: heading ?? cameBy, lead: lead && { ...lead, isChecked: true } });
  }
  if (heading !== null) return updateRevenge(draft, id, { newsAt: draft.time });
  spot(draft, id, target);
}

/** Someone out in the open can be seen from some way off, by whoever is looking for them. Draws whether they are. */
export function seesFromAfar(draft: DraftState, id: ContestantId, target: ContestantId): boolean {
  const [me, other] = [someone(draft, id), someone(draft, target)];
  const isInOpen = [me, other].every((one) => buildingOf(draft, one) === null);
  if (!isInOpen || !isAlive(other) || distance(me.position, other.position) > RULES.sightSteps) return false;
  const isBetween = ({ between }: { between: readonly ContestantId[] }) => between.includes(id) && between.includes(target);
  const isAware = draft.meetings.some((meeting) => isBetween(meeting) && meeting.aware.includes(id));
  if (isAware || nextInt(draft.rng, 100) >= RULES.sightPercent || !notices(draft, me, other, showing(other))) return false;
  // If they walked past each other before, they get another chance to notice each other from close by.
  draft.meetings = draft.meetings.filter((meeting) => !isBetween(meeting));
  return true;
}

export function spot(draft: DraftState, id: ContestantId, target: ContestantId): void {
  if (!seesFromAfar(draft, id, target)) return;
  see(draft, id, { position: someone(draft, target).position, time: draft.time, from: null, isChecked: false });
}

/** Take in where the other was seen, if that is news. True if it is. */
export function see(draft: DraftState, id: ContestantId, lead: Lead): boolean {
  const { mind } = npcOf(draft, id) as Npc;
  const { revenge } = mind;
  const target = targetOf(mind);
  if (!revenge || (revenge.lead && revenge.lead.time >= lead.time && !lead.isChecked)) return false;
  const area = quadrantAt(lead.position);
  const areas = revenge.areas.filter((one) => distance(one, area) > 0);
  const spots = revenge.spots.filter((one) => distance(quadrantAt(one), area) > 0);
  updateMind(draft, id, (current) => ({ ...current, route: '' }));
  updateRevenge(draft, id, { lead, areas, spots, cameBy: null, newsAt: draft.time });
  if (lead.isChecked) return true;
  // Someone they keep in view is not news every time.
  const before = revenge.lead;
  const isSame = lead.from === null && before?.from === null && lead.time - before.time < hoursToTicks(1);
  const reason = lead.from === null ? because('seen-far-off', target) : because('told-by', lead.from);
  if (!isSame) record(draft, id, 'got-lead', [target as ContestantId], [reason]);
  return true;
}

/** A hunter has noticed the person they are after. */
export function noteFound(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const me = npcOf(draft, id);
  const revenge = me?.mind.revenge;
  if (!me || !revenge || revenge.setOutAt === null || targetOf(me.mind) !== otherId) return;
  const { lead } = revenge;
  const isLed = lead !== null && lead.time > revenge.wrong.time;
  const reason = !isLed ? because('searched-area', otherId) : lead.from === null ? because('seen-far-off', otherId) : because('told-by', lead.from);
  record(draft, id, 'found-target', [otherId], [reason, grudgeOf(me)]);
  updateRevenge(draft, id, { foundAt: draft.time, newsAt: draft.time, lead: { position: me.position, time: draft.time, from: null, isChecked: true } });
}
