import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import type { Npc } from './factors.ts';
import { companionsOf } from './groups.ts';
import { accusationOf, calledBy } from './facts.ts';
import { distance } from './map.ts';
import { canSee } from './noticing.ts';
import { isNamed } from './player-goals.ts';
import { fighterIn, foesOf, handOf, matesOf, sideOf } from './sides.ts';
import { canSneakPast } from './sneaking.ts';
import { impressionOn } from './threats.ts';
import { bestWeapon, itemInHand, weaponChoices } from './violence.ts';
import { recognise } from './warnings.ts';
import type {
  Appearance,
  Compass,
  Contestant,
  Encounter,
  EncounterAction,
  EncounterView,
  Fight,
  FighterView,
  GameState,
  Position,
} from './types.ts';

/** What the player knows about the encounter they are in, and what they can do. */

/** Ages are only ever a guess. */
export const appearanceOf = ({ sex, age, isKiller }: Contestant): Appearance => ({
  sex,
  apparentAge: Math.round(age / 10) * 10,
  ...(isKiller && { isKiller }),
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
  const [mine, theirs] = fight ? [handOf(fight, playerId), handOf(fight, other.id)] : [];
  const isInSight = (one: Contestant) =>
    isAlive(one) &&
    distance(one.position, me.position) <= CONFIG.encounters.companionRange &&
    (one.location === null || canSee(state, me, one));
  const seen: Pick<EncounterView, 'condition' | 'weapon'> = {
    condition: isClear ? conditionOf(other) : null,
    weapon: isClear ? ((theirs === undefined ? bestWeapon(other) : theirs) ?? 'none') : null,
  };
  return {
    stage: encounter.stage,
    otherId: other.id,
    ...appearanceOf(other),
    name: isNamed(state, other.id) ? other.name : null,
    hasMet: known !== undefined,
    ...seen,
    ...recognise(state, other, seen),
    ...(isThreatenable(state) && { impression: impressionOn(state, other as Npc) }),
    accusation: isAlive(other) ? accusationOf(state, other.id) : null,
    ...(encounter.called !== undefined && isAlive(other) && { calledOut: { id: encounter.called, text: calledBy(state, other.id, encounter.called) } }),
    doing: !isAlive(other) ? 'dead' : encounter.stage === 'spotted' ? doingOf(other) : encounter.stage === 'chase' ? 'running-away' : 'facing-you',
    attention: encounter.stage === 'spotted' ? ATTENTION[doingOf(other)] : null,
    ...(encounter.startled && { startled: encounter.startled }),
    ...(encounter.stage === 'chase' && { runsTo: roomAhead(other) as number }),
    companions: companionsOf(state, other.id).filter((one) => one.id !== playerId && isInSight(one)).map(appearanceOf),
    direction: compassTo(me.position, other.position),
    distance: distance(me.position, other.position),
    fight: fight && {
      round: fight.melee?.round ?? Math.floor(fight.turns / 2) + 1,
      inHand: mine ?? null,
      shots: itemInHand(me.items, mine ?? null)?.shots ?? null,
      offer: fight.offer,
      offeredBy: fight.melee ? fight.melee.offeredBy : fight.offer && { id: other.id, isForAll: true },
      people: viewFighters(state, fight),
      turn: playerId,
    },
    spoils: encounter.stage === 'spoils' ? other.items : [],
    ...(encounter.stage === 'spoils' && { body: bodyOf(state, encounter) }),
  };
}

function bodyOf({ contestants }: GameState, { other, spoils }: Encounter): NonNullable<EncounterView['body']> {
  const waiting = spoils?.dead.slice(spoils.next) ?? [];
  return {
    isCompanion: spoils?.companions.includes(other) ?? false,
    left: waiting.filter((id) => (contestants[id] as Contestant).items.length > 0).length,
  };
}

const DOING = {
  strikes: 'striking',
  protects: 'protecting',
  pleads: 'asking-to-stop',
  runs: 'trying-to-run',
  'holds-back': 'holding-back',
  stopped: 'stopped',
} as const;

/** Everyone in a fight, in the order of their turns. */
function viewFighters(state: GameState, fight: Fight): FighterView[] {
  const { playerId } = state;
  const [attacker, victim] = fight.between;
  const ids = fight.melee?.people.map(({ id }) => id) ?? [victim, attacker];
  return ids.map((id) => {
    const one = state.contestants[id] as Contestant;
    const fighter = fighterIn(fight, id);
    const isYou = id === playerId;
    const isKnown = isYou || isNamed(state, id);
    const usual = fight.turns === 0 ? 'ready' : 'striking';
    const stance = fighter ? (fighter.stance ? DOING[fighter.stance] : 'ready') : usual;
    return {
      id,
      ...appearanceOf(one),
      isYou,
      side: sideOf(fight, id) === sideOf(fight, playerId) ? 'yours' : 'theirs',
      name: isKnown ? one.name : null,
      condition: isAlive(one) ? conditionOf(one) : null,
      weapon: handOf(fight, id) ?? 'none',
      doing: fighter?.out ? (fighter.out.how === 'died' ? 'dead' : 'fled') : stance,
      about: fighter?.about ?? null,
    };
  });
}

export function conditionOf({ health, maxHealth }: Contestant): NonNullable<EncounterView['condition']> {
  const { unhurtFrom, hurtFrom, badlyHurtFrom } = CONFIG.encounters.looks;
  const percent = (100 * health) / maxHealth;
  if (percent >= unhurtFrom) return 'unhurt';
  if (percent >= hurtFrom) return 'hurt';
  return percent >= badlyHurtFrom ? 'badly-hurt' : 'barely-standing';
}

const ATTENTION = {
  walking: 'turned-away',
  resting: 'turned-away',
  searching: 'busy',
  eating: 'busy',
  sleeping: 'asleep',
  dead: null,
} as const satisfies Record<ReturnType<typeof doingOf>, EncounterView['attention']>;

export function doingOf({ activity }: Contestant): Exclude<EncounterView['doing'], 'facing-you' | 'running-away'> {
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
    case 'use-medicine':
    case 'load-gun':
    case 'scan':
    case 'hide':
      return 'resting';
    case 'eat':
      return 'eating';
    case 'sleep':
      return 'sleeping';
    default:
      return 'walking';
  }
}

/** The room that someone on the run is about to come into, or null if they are not going into one. */
export function roomAhead({ activity }: Contestant): number | null {
  const action = activity?.action;
  if (action?.type === 'go') return action.room;
  return (action?.type === 'flee' || action?.type === 'slip-away') && typeof action.room === 'number' ? action.room : null;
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
        ...(canSneakPast(state) ? [{ type: 'sneak-past' } as const] : []),
        { type: 'approach' },
        { type: 'talk' },
        { type: 'attack' },
      ];
    case 'face-off':
      return [{ type: 'talk' }, ...demandsOf(state), { type: 'attack' }, { type: 'flee' }];
    case 'bluff':
      return [{ type: 'fire-round' }, { type: 'back-down' }, { type: 'attack' }];
    case 'chase':
      return [{ type: 'chase' }, { type: 'let-go' }];
    case 'talk':
      return [
        ...(['ask-name', 'ask-seen'] as const).filter((type) => !asked.includes(type)).map((type) => ({ type })),
        ...(hasFood ? [{ type: 'give-food' } as const] : []),
        ...(asked.includes('ask-food') ? [] : [{ type: 'ask-food' } as const]),
        ...demandsOf(state),
        { type: 'walk-away' },
      ];
    case 'fight': {
      const inHand = fight && handOf(fight, playerId);
      return [
        { type: 'attack' },
        ...weaponChoices(me)
          .filter((weapon) => weapon !== inHand)
          .map((weapon) => ({ type: 'use-weapon', weapon }) as const),
        ...(hasFood ? [{ type: 'give-food' } as const] : []),
        { type: 'talk' },
        { type: 'flee' },
        ...(fight?.offer ? [{ type: 'accept-truce' } as const] : []),
        ...(fight?.melee ? [{ type: 'hold-back' } as const] : []),
      ];
    }
    case 'spoils': {
      const { items } = state.contestants[encounter.other] as Contestant;
      return [...items.map((_, item) => ({ type: 'take', item }) as const), { type: 'walk-away' }];
    }
  }
}

/** They are face to face, and it is no companion. */
function isThreatenable({ encounter, contestants }: GameState): boolean {
  if (!encounter || !contestants[encounter.other]?.mind) return false;
  return encounter.stage === 'face-off' || (encounter.stage === 'talk' && encounter.talk?.tree !== 'companion');
}

/** They may turn out to have no food, but a weapon can be seen. */
function demandsOf(state: GameState): EncounterAction[] {
  if (!isThreatenable(state)) return [];
  const other = state.contestants[state.encounter?.other ?? -1] as Contestant;
  return [{ type: 'demand-food' }, ...(bestWeapon(other) === null ? [] : [{ type: 'demand-weapon' } as const])];
}

/**
 * The same as `encounterChoices` during a fight, but with every target there is: whom to strike at,
 * offer food to or protect. Empty outside of a fight. Without a target, the person in front is meant.
 */
export function fightChoices(state: GameState): EncounterAction[] {
  const { encounter, playerId } = state;
  const fight = encounter?.fight;
  if (!fight) return [];
  const targets = foesOf(fight, playerId);
  return encounterChoices(state).flatMap((choice): EncounterAction[] => {
    if (choice.type === 'attack' || choice.type === 'give-food') return targets.map((target) => ({ type: choice.type, target }));
    if (choice.type !== 'hold-back') return [choice];
    const wards = matesOf(fight, playerId);
    return [...wards.map((companion) => ({ type: 'protect', companion }) as const), choice];
  });
}
