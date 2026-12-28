import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { companionsOf } from './groups.ts';
import { distance } from './map.ts';
import { canSee } from './noticing.ts';
import { bestWeapon, itemInHand } from './violence.ts';
import type {
  Appearance,
  Compass,
  Contestant,
  EncounterAction,
  EncounterView,
  GameState,
  Position,
} from './types.ts';

/** What the player knows about the encounter they are in, and what they can do. */

/** Ages are only ever a guess. */
export const appearanceOf = ({ sex, age }: Contestant): Appearance => ({
  sex,
  apparentAge: Math.round(age / 10) * 10,
});

/** Null if there is nobody to deal with. */
export function encounterView(state: GameState): EncounterView | null {
  const { encounter, playerId } = state;
  if (!encounter) return null;
  const me = state.contestants[playerId] as Contestant;
  const other = state.contestants[encounter.other] as Contestant;
  const known = state.acquaintances.find(({ id }) => id === other.id);
  const isClear = encounter.isWatched || encounter.stage !== 'spotted';
  const { fight } = encounter;
  const [mine, theirs] = fight?.between[0] === playerId ? fight.inHand : [fight?.inHand[1], fight?.inHand[0]];
  const isInSight = (one: Contestant) =>
    isAlive(one) &&
    distance(one.position, me.position) <= CONFIG.encounters.companionRange &&
    (one.location === null || canSee(state, me, one));
  return {
    stage: encounter.stage,
    otherId: other.id,
    ...appearanceOf(other),
    name: known?.isNamed ? other.name : null,
    hasMet: known !== undefined,
    condition: isClear ? conditionOf(other) : null,
    weapon: isClear ? ((theirs === undefined ? bestWeapon(other) : theirs) ?? 'none') : null,
    doing: !isAlive(other) ? 'dead' : encounter.stage === 'spotted' ? doingOf(other) : 'facing-you',
    companions: companionsOf(state, other.id).filter((one) => one.id !== playerId && isInSight(one)).map(appearanceOf),
    direction: compassTo(me.position, other.position),
    distance: distance(me.position, other.position),
    fight: fight && {
      round: Math.floor(fight.turns / 2) + 1,
      inHand: mine ?? null,
      shots: itemInHand(me.items, mine ?? null)?.shots ?? null,
      offer: fight.offer,
    },
    spoils: encounter.stage === 'spoils' ? other.items : [],
  };
}

export function conditionOf({ health, maxHealth }: Contestant): NonNullable<EncounterView['condition']> {
  const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;
  const percent = (100 * health) / maxHealth;
  if (percent >= unhurtFrom) return 'unhurt';
  if (percent >= hurtFrom) return 'hurt';
  return percent >= badlyHurtFrom ? 'badly-hurt' : 'barely-standing';
}

export function doingOf({ activity }: Contestant): Exclude<EncounterView['doing'], 'facing-you'> {
  switch (activity?.action.type) {
    case undefined:
      // They have only just arrived.
      return 'walking';
    case 'enter':
    case 'inspect':
    case 'go':
    case 'leave':
      return 'searching';
    case 'rest':
    case 'scan':
      return 'resting';
    case 'eat':
      return 'eating';
    case 'sleep':
      return 'sleeping';
    default:
      return 'walking';
  }
}

/** Null for the same tile. */
export function compassTo(from: Position, to: Position): Compass | null {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  // An offset counts as straight along one side if the other is less than about 22 degrees off.
  const eastWest = Math.abs(dx) > 0.4 * Math.abs(dy) ? (dx < 0 ? 'west' : 'east') : '';
  const northSouth = Math.abs(dy) > 0.4 * Math.abs(dx) ? (dy < 0 ? 'north' : 'south') : '';
  return ([northSouth, eastWest].filter(Boolean).join('-') || null) as Compass | null;
}

/**
 * Everything the player can do about the person in front of them, ready to be passed to `step`.
 * Empty while there is nobody to deal with. Nothing else is possible until the encounter is over.
 */
export function encounterChoices(state: GameState): EncounterAction[] {
  const { encounter, playerId } = state;
  if (!encounter) return [];
  const me = state.contestants[playerId] as Contestant;
  const { stage, isWatched, asked, fight } = encounter;
  const hasFood = me.items.some(({ kind }) => kind === 'food');
  switch (stage) {
    case 'spotted':
      return [
        ...(isWatched ? [] : [{ type: 'watch' } as const]),
        { type: 'hide' },
        { type: 'slip-away' },
        { type: 'approach' },
        { type: 'attack' },
      ];
    case 'face-off':
      return [{ type: 'talk' }, { type: 'attack' }, { type: 'flee' }];
    case 'talk':
      return [
        ...(['ask-name', 'ask-seen'] as const).filter((type) => !asked.includes(type)).map((type) => ({ type })),
        ...(hasFood ? [{ type: 'give-food' } as const] : []),
        ...(asked.includes('ask-food') ? [] : [{ type: 'ask-food' } as const]),
        { type: 'walk-away' },
      ];
    case 'fight': {
      const inHand = fight?.inHand[fight.between[0] === playerId ? 0 : 1] ?? null;
      const weapons = me.items.filter(({ kind }) => kind === 'weapon').map(({ type }) => type);
      return [
        { type: 'attack' },
        ...[...new Set([...weapons, null])]
          .filter((weapon) => weapon !== inHand)
          .map((weapon) => ({ type: 'use-weapon', weapon }) as const),
        ...(hasFood ? [{ type: 'give-food' } as const] : []),
        { type: 'talk' },
        { type: 'flee' },
        ...(fight?.offer ? [{ type: 'accept-truce' } as const] : []),
      ];
    }
    case 'spoils': {
      const { items } = state.contestants[encounter.other] as Contestant;
      return [...items.map((_, item) => ({ type: 'take', item }) as const), { type: 'walk-away' }];
    }
  }
}
