import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { companionsOf } from './groups.ts';
import { distance } from './map.ts';
import { buildingOf, isInOtherRoom } from './places.ts';
import type { Contestant, ContestantId, Fight, Fighter, GameState, ItemType, Melee, Stance } from './types.ts';

/** Who is in a fight, on which side, and who is next. The same for two people and for more. */

type Side = 0 | 1;

export const fighterIn = ({ melee }: Fight, id: ContestantId): Fighter | undefined =>
  melee?.people.find((one) => one.id === id);

export const sideOf = (fight: Fight, id: ContestantId): Side =>
  fighterIn(fight, id)?.side ?? (fight.between[0] === id ? 0 : 1);

/** Whether someone is part of the fight, and has not fallen or run. */
export const isIn = (fight: Fight, id: ContestantId): boolean =>
  fight.melee ? fighterIn(fight, id)?.out === null : fight.between.includes(id);

export const handOf = (fight: Fight, id: ContestantId): ItemType | null => {
  const fighter = fighterIn(fight, id);
  return fighter ? fighter.inHand : fight.inHand[sideOf(fight, id)];
};

/** Whether someone has asked the other side to stop. */
export const hasPleaded = (fight: Fight, id: ContestantId): boolean =>
  fighterIn(fight, id)?.hasPleaded ?? fight.hasPleaded[sideOf(fight, id)];

/** The other one of the two it began with. */
export const opponentOf = ({ between: [a, b] }: Fight, id: ContestantId): ContestantId => (a === id ? b : a);

export const isPrincipal = ({ between }: Fight, id: ContestantId): boolean => between.includes(id);

const presentOn = (fight: Fight, side: Side): ContestantId[] => {
  const ids = fight.melee ? fight.melee.people.map(({ id }) => id) : [...fight.between];
  return ids.filter((id) => sideOf(fight, id) === side && isIn(fight, id));
};

/** Those who are still there on the other side, and on their own apart from themselves. */
export const foesOf = (fight: Fight, id: ContestantId): ContestantId[] =>
  presentOn(fight, sideOf(fight, id) === 0 ? 1 : 0);
export const matesOf = (fight: Fight, id: ContestantId): ContestantId[] =>
  presentOn(fight, sideOf(fight, id)).filter((one) => one !== id);

/** Whom someone faces if they choose nobody: whoever it began with, or else the next one still there. */
export function frontOf(fight: Fight, id: ContestantId): ContestantId {
  const foes = foesOf(fight, id);
  return (foes.find((foe) => isPrincipal(fight, foe)) ?? foes[0]) as ContestantId;
}

/** Everyone who was in it at any time on this side. */
export const partyIn = (fight: Fight, side: Side): ContestantId[] =>
  fight.melee?.people.filter((one) => one.side === side).map(({ id }) => id) ?? [fight.between[side]];

const ACTIVE: ReadonlySet<Stance | null> = new Set(['strikes', 'protects', 'runs', null]);
/** Whether someone is still there and has not stepped back. */
export const isActive = (fight: Fight, id: ContestantId): boolean =>
  isIn(fight, id) && ACTIVE.has(fighterIn(fight, id)?.stance ?? null);

export function patchFighter(fight: Fight, id: ContestantId, changes: Partial<Fighter>): Fight {
  const melee = fight.melee as Melee;
  const people = melee.people.map((one) => (one.id === id ? { ...one, ...changes } : one));
  return { ...fight, melee: { ...melee, people } };
}

export function takeInHand(fight: Fight, id: ContestantId, weapon: ItemType | null): Fight {
  if (fight.melee) return patchFighter(fight, id, { inHand: weapon });
  const [first, second] = fight.inHand;
  return { ...fight, inHand: sideOf(fight, id) === 0 ? [weapon, second] : [first, weapon] };
}

/** Who has cost whom how much health, with another blow added. */
export function addHarm({ harm = [] }: Fight, by: ContestantId, to: ContestantId, health: number): Pick<Fight, 'harm'> {
  if (health === 0) return harm.length > 0 ? { harm } : {};
  const before = harm.find((one) => one.by === by && one.to === to);
  return { harm: [...harm.filter((one) => one !== before), { by, to, health: (before?.health ?? 0) + health }] };
}

export const addFailedRun = ({ failedRuns = [] }: Fight, id: ContestantId): Pick<Fight, 'failedRuns'> => ({ failedRuns: [...failedRuns, id] });

/** Whose turn it is after someone's, and the fight with its rounds counted. */
export function passTurn(fight: Fight, id: ContestantId): { fight: Fight; next: ContestantId } {
  const { melee } = fight;
  if (!melee) return { fight, next: opponentOf(fight, id) };
  const { people } = melee;
  const start = people.findIndex((one) => one.id === id);
  const later = people.slice(start + 1).find(({ out }) => out === null);
  if (later) return { fight, next: later.id };
  const first = people.find(({ out }) => out === null) as Fighter;
  return { fight: { ...fight, melee: { ...melee, round: melee.round + 1 } }, next: first.id };
}

/** Whether someone in the player's encounter has no eyes for anyone else. */
export const isFacingPlayer = ({ encounter }: GameState, id: ContestantId): boolean =>
  encounter !== null && (encounter.other === id || isInMelee(encounter.fight, id));

export const isInMelee = (fight: Fight | null, id: ContestantId): boolean =>
  fight !== null && fighterIn(fight, id) !== undefined;

/** Whether two people have only just been in a fight of several, so that it does not start all over. */
export const haveJustFought = ({ fights, time }: GameState, a: ContestantId, b: ContestantId): boolean =>
  fights.some((fight) => fight.time === time && fight.sides?.flat().includes(a) && fight.sides.flat().includes(b));

/** Companions who are near enough to take part if someone gets into a fight. Those asleep are woken by it. */
export function matesNearby(state: GameState, id: ContestantId): Contestant[] {
  const me = state.contestants[id] as Contestant;
  return companionsOf(state, id).filter(
    (one) =>
      isAlive(one) &&
      distance(one.position, me.position) <= CONFIG.fighting.joinRange &&
      buildingOf(state, one) === buildingOf(state, me) &&
      // A large place keeps those in other rooms out of it.
      !isInOtherRoom(state, one, me),
  );
}

/** Companions of both who take part. None if it stays between the two. */
export function muster(state: GameState, between: readonly [ContestantId, ContestantId]): [ContestantId[], ContestantId[]] {
  const { encounter, playerId } = state;
  // The player may be busy with someone else at this moment.
  const isElsewhere = (id: ContestantId) =>
    encounter !== null && !between.includes(encounter.other) && (id === playerId || id === encounter.other);
  const [mine, theirs] = between.map((id) =>
    matesNearby(state, id).map((one) => one.id).filter((one) => !isElsewhere(one) && (one === playerId || state.contestants[one]?.mind)),
  ) as [ContestantId[], ContestantId[]];
  return [mine, theirs];
}
