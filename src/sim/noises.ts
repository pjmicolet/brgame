import { effortOf } from './break-in.ts';
import { interrupt } from './actions.ts';
import { hoursToTicks } from './clock.ts';
import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { areCompanions, companionsOf, groupOf, record, updateMind } from './groups.ts';
import { because, fromTrait, judge, type Verdict } from './judge.ts';
import { describePlace, type Place } from './places.ts';
import { isFacingPlayer } from './sides.ts';
import type { Contestant, ContestantId, DraftState, GameEvent, HeardNoise, Location, OpenDoorAction } from './types.ts';

/** Who hears someone breaking in, and what they make of it. */

const RULES = CONFIG.locks.heard;

/** Let everyone near enough hear a try at a door that has just ended like this. */
export function soundBreakIn(draft: DraftState, makerId: ContestantId, action: OpenDoorAction, outcome: readonly GameEvent[]): GameEvent[] {
  const tried = outcome.find((event) => event.type === 'tried-door');
  const maker = draft.contestants[makerId] as Contestant;
  if (!maker.location || action.way === 'unlock' || !tried || tried.outcome === 'open-already') return [];
  const { room } = maker.location;
  const place = describePlace(draft, maker.location.place);
  const reached = roomsWithin(place, room, effortOf(action).rooms);
  const events: GameEvent[] = [];
  for (const one of draft.contestants) {
    const from = one.location?.place === place.id ? reached.get(one.location.room) : undefined;
    if (!from || one.id === makerId || !isAlive(one) || isAsleep(one)) continue;
    if (one.id === draft.playerId) {
      events.push({ type: 'heard-break-in', contestantId: one.id, through: from.through, isNear: from.away <= CONFIG.locks.nearRooms, way: action.way, gaveWay: tried.outcome === 'opened' });
    } else if (!areCompanions(draft, one.id, makerId) && !isTakenUp(draft, one.id)) {
      react(draft, one.id, maker.location);
    }
  }
  return events;
}

/** Rooms so many doors away or fewer, locked or not, and which way a noise reaches them. */
function roomsWithin({ rooms }: Place, from: number, most: number): Map<number, { away: number; through: number }> {
  const reached = new Map([[from, { away: 0, through: from }]]);
  // Maps iterate over entries added during the loop, so this visits every room, nearest first.
  for (const [room, { away }] of reached) {
    if (away === most) break;
    for (const next of [...(rooms[room]?.doors ?? []), ...(rooms[room]?.lockedDoors ?? [])]) {
      if (!reached.has(next)) reached.set(next, { away: away + 1, through: room });
    }
  }
  return reached;
}

/** Dealing with the player, following someone, or running from someone or after them. */
const isTakenUp = (draft: DraftState, id: ContestantId): boolean =>
  isFacingPlayer(draft, id) ||
  (groupOf(draft, id)?.leader ?? id) !== id ||
  (draft.flights?.some(({ runner, pursuer }) => runner === id || pursuer === id) ?? false);

/** They make up their mind once, and further noise only keeps them to it. */
function react(draft: DraftState, id: ContestantId, { place, room }: Location): void {
  const npc = npcOf(draft, id);
  if (!npc) return;
  const until = draft.time + hoursToTicks(RULES.hours);
  const known = npc.mind.noise;
  if (known && known.place === place && known.until > draft.time) {
    updateMind(draft, id, (mind) => ({ ...mind, noise: { ...known, room, until } }));
    return;
  }
  const { response, reasons } = weighNoise(npc, companionsOf(draft, id).length > 0);
  updateMind(draft, id, (mind) => ({ ...mind, noise: { place, room, response, lookedIn: [], until } }));
  record(draft, id, response, [], reasons);
  if (response !== 'kept-clear' && npc.activity?.action.type === 'rest') {
    draft.contestants[id] = interrupt(draft.contestants[id] as Contestant, draft.time).contestant;
  }
}

function weighNoise(npc: Npc, hasCompany: boolean): { response: HeardNoise['response']; reasons: Verdict['reasons'] } {
  const { look, leave } = RULES;
  const { mind, health, maxHealth, items } = npc;
  const missingPercent = ((maxHealth - health) * 100) / maxHealth;
  const isArmed = items.some(({ kind }) => kind === 'weapon');
  const visit = mind.visit?.stage === 'inside' ? mind.visit.kind : null;
  const looking = judge([
    { points: look.danger, reason: because('heard-break-in') },
    fromTrait(mind, 'bold', look.boldPercent),
    { points: visit === 'ambush' ? look.ambush : 0, reason: because('others-will-come') },
    { points: npc.isKiller ? look.killer : 0, reason: because('out-to-kill') },
    { points: isArmed ? look.armed : 0, reason: because('well-armed') },
    { points: hasCompany ? look.company : 0, reason: because('strength-in-numbers') },
    { points: missingPercent * look.perMissingPercent, reason: { type: 'need', need: 'healing' } },
  ]);
  if (looking.isYes) return { response: 'went-to-look', reasons: looking.reasons };
  const leaving = judge(
    [
      { points: leave.danger, reason: because('heard-break-in') },
      fromTrait(mind, 'bold', leave.boldPercent),
      { points: isArmed ? leave.armed : 0, reason: because('well-armed') },
      { points: visit === 'medicine' ? leave.needsMedicine : 0, reason: { type: 'need', need: 'healing' } },
    ],
    leave.threshold,
  );
  return leaving.isYes ? { response: 'made-off', reasons: leaving.reasons } : { response: 'kept-clear', reasons: looking.reasons };
}
