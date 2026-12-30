import { moveItem, someone } from './blows.ts';
import { foodOf, isAsleep, npcOf } from './factors.ts';
import { record } from './groups.ts';
import { isGun } from './items.ts';
import { undergo } from './lives.ts';
import type { Ending } from './moves.ts';
import { foesOf, isIn, isPrincipal, partyIn } from './sides.ts';
import { weighMinding } from './siding.ts';
import type { Contestant, ContestantId, DraftState, Fight, Fighter, Item, Melee, Spoils } from './types.ts';
import { bestWeapon, lossOf } from './violence.ts';

/** What is left to do once a fight of several people is over. */

export function concludeMelee(draft: DraftState, fight: Fight, { end, by }: Ending): void {
  const { between, isSurprise, turns } = fight;
  const { people } = fight.melee as Melee;
  const gone = (how: 'died' | 'fled') => people.filter(({ out }) => out?.how === how).map(({ id }) => id);
  const sides = [partyIn(fight, 0), partyIn(fight, 1)] as const;
  const { position } = someone(draft, by);
  draft.fights.push({ between, position, time: draft.time, isSurprise, turns, end, by, sides, dead: gone('died'), fled: gone('fled') });
  if (end === 'truce') {
    for (const foe of foesOf(fight, by)) {
      undergo(draft, by, 'made-peace', foe);
      undergo(draft, foe, 'made-peace', by);
    }
  }
  if (end === 'broke-off') {
    for (const { id } of people.filter(({ out }) => out === null)) record(draft, id, 'broke-off', foesOf(fight, id));
  }
  for (const side of [0, 1] as const) lookBack(draft, fight, people.filter((one) => one.side === side));
  for (const id of gone('died')) divide(draft, fight, id);
}

/** Companions remember who stood by them, and who did not. So do those who did not. */
function lookBack(draft: DraftState, fight: Fight, people: readonly Fighter[]): void {
  const leftAt = ({ out }: Fighter) => out?.at ?? Number.POSITIVE_INFINITY;
  const hasLeft = (one: Fighter, other: Fighter) => {
    if (!one.hasHelped) return one.hasHadTurn && one.out?.how !== 'died';
    // Nobody holds it against someone who was badly hurt that they ran in the end.
    return one.out?.how === 'fled' && leftAt(one) < leftAt(other) && lossOf(someone(draft, one.id)) === 0;
  };
  for (const one of people) {
    // Whoever did nothing themselves has nothing to hold against the others.
    const inNeed = people.filter((other) => other.id !== one.id && other.hasHelped && other.out?.how !== 'died');
    const left = inNeed.filter((other) => hasLeft(one, other) && !hasLeft(other, one)).map(({ id }) => id);
    // Those it began with had no choice.
    const hasJoined = one.hasHelped && !isPrincipal(fight, one.id);
    const helped = hasJoined ? inNeed.map(({ id }) => id).filter((id) => !left.includes(id)) : [];
    for (const id of helped) {
      undergo(draft, id, 'stood-up-for', one.id);
      undergo(draft, one.id, 'fought-beside', id);
    }
    for (const id of left) {
      undergo(draft, id, 'left-alone', one.id);
      undergo(draft, one.id, 'left-them', id);
    }
    if (helped.length > 0) record(draft, one.id, 'stood-up-for', helped);
    if (left.length > 0) record(draft, one.id, 'left-alone', left);
  }
}

/** Those who can have what the dead carried: whoever is left, or their own side if both are still there. */
function heirsOf(fight: Fight, dead: ContestantId): Fighter[] {
  const present = (fight.melee as Melee).people.filter(({ out }) => out === null);
  const { side } = (fight.melee as Melee).people.find(({ id }) => id === dead) as Fighter;
  const own = present.filter((one) => one.side === side);
  return own.length > 0 ? own : present;
}

/** Whether what someone carried is up to the player. */
export const isForPlayer = ({ playerId, contestants }: DraftState, fight: Fight, dead: ContestantId): boolean =>
  contestants[playerId]?.mind === null && isIn(fight, playerId) && heirsOf(fight, dead).some(({ id }) => id === playerId);

/** Share out what someone carried among those who fought, whoever killed them first. */
function divide(draft: DraftState, fight: Fight, dead: ContestantId): void {
  if (isForPlayer(draft, fight, dead)) return;
  const heirs = heirsOf(fight, dead);
  const fought = heirs.filter(({ hasHelped }) => hasHelped);
  const killer = someone(draft, dead).death?.by;
  const takers = (fought.length > 0 ? fought : heirs).map(({ id }) => id).sort((a, b) => Number(b === killer) - Number(a === killer));
  for (let i = 0; someone(draft, dead).items.length > 0; i++) moveItem(draft, dead, takers[i % takers.length] as ContestantId, 0);
}

export type Share = { by: ContestantId; took: Item | null };

/**
 * The player is done with the dead. Each companion who fought takes one thing they can use from
 * what is left. Null for those who found nothing, and mind it.
 */
export function shareSpoils(draft: DraftState, { dead, helpers, hasTaken }: Spoils): Share[] {
  const { playerId } = draft;
  return helpers.flatMap((id): Share[] => {
    const me = npcOf(draft, id);
    if (!me || me.health <= 0 || isAsleep(me)) return [];
    for (const from of dead) {
      const index = someone(draft, from).items.findIndex((item) => isUseful(me, item));
      if (index >= 0) return [{ by: id, took: moveItem(draft, from, id, index) }];
    }
    if (!hasTaken) return [];
    const { isYes, reasons } = weighMinding(draft, me, [someone(draft, playerId)]);
    if (!isYes) return [];
    record(draft, id, 'felt-cheated', [playerId], reasons);
    undergo(draft, id, 'left-with-nothing', playerId);
    return [{ by: id, took: null }];
  });
}

/** Food for those who are short of it, medicine for the hurt, ammunition for a gun, or a better weapon than they have. */
function isUseful(me: Contestant, item: Item): boolean {
  if (item.kind === 'food') return foodOf(me) < 2;
  if (item.kind === 'medicine') return me.health < me.maxHealth;
  if (item.type === 'ammunition') return me.items.some(({ type }) => isGun(type));
  return item.kind === 'weapon' && bestWeapon({ ...me, items: [...me.items, item] }) !== bestWeapon(me);
}
