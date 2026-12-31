import { createAmmunition } from '../ammunition.ts';
import { CONFIG } from '../config.ts';
import { ROOMS } from '../furniture.ts';
import { roomKindsOf } from '../building.ts';
import { HOSPITAL_ROOMS } from '../hospital.ts';
import { createItem } from '../items.ts';
import { largePlaceOf } from '../large-places.ts';
import { createKeys } from '../locks.ts';
import { arm, change, playerIn } from '../staging/basics.ts';
import { standAmongGraves } from '../staging/graves.ts';
import { buildUntilThereIs, readCodePart, restockHospital, standAtCodePart, standAtLargePlace, standAtPharmacy, standByItem, standInRoom, standOutside } from '../staging/places.ts';
import type { BuildingRoomKind, DraftState, HospitalRoomKind, Item, LargeKind, LargeRoomKind, LootState, PlaceId } from '../types.ts';
import type { Scenario } from './scenario.ts';

const RULES = CONFIG.scenarios;

const roomScenarios = Object.fromEntries(
  (Object.keys(ROOMS) as BuildingRoomKind[]).map((kind): [string, Scenario] => [
    `room-${kind}`,
    {
      label: `Room: ${kind.replace('-', ' ')}`,
      hours: RULES.dayHours,
      prepare: (draft, rng) => buildUntilThereIs(draft, rng, kind),
      set: (draft, rng) => {
        standInRoom(draft, rng, kind);
        return draft;
      },
    },
  ]),
) as Record<`room-${BuildingRoomKind}`, Scenario>;

const atLargePlace = (label: string, large: LargeKind, room: LargeRoomKind | null): Scenario => ({
  label,
  hours: RULES.dayHours,
  set: (draft, rng) => {
    standAtLargePlace(draft, rng, large, room);
    return draft;
  },
});

const atHospital = (where: string, kind: HospitalRoomKind | null): Scenario => atLargePlace(`Hospital: ${where}`, 'hospital', kind);

const inFirstRoom = (label: string, large: LargeKind): Scenario => atLargePlace(label, large, roomKindsOf(largePlaceOf(large).plan)[0] ?? null);

/** Those whose whole name is too long for the menu. */
const SHORT: Partial<Record<HospitalRoomKind, string>> = {
  'operating-theatre': 'theatre',
  'basement-corridor': 'basement',
};

const atHospitalWith = (label: string, loot: LootState): Scenario => ({
  ...atHospital(label, 'entrance-hall'),
  prepare: (draft) => restockHospital(draft, loot),
});

/** In front of the locked pharmacy with this, and no weapon besides. */
const atPharmacyWith = (what: string, createTool: (place: PlaceId) => Item | null): Scenario => ({
  label: `Pharmacy: ${what}`,
  hours: RULES.dayHours,
  prepare: (draft) => restockHospital(draft, 'full'),
  set: (draft, rng) => {
    standAtPharmacy(draft, rng);
    const { items, location } = playerIn(draft);
    const tool = location && createTool(location.place);
    const others = items.filter(({ kind }) => kind !== 'weapon');
    change(draft, draft.playerId, { items: tool ? [...others, tool] : others });
    return draft;
  },
});

const hospitalScenarios = {
  'hospital-outside': atHospital('outside', null),
  ...(Object.fromEntries(
    HOSPITAL_ROOMS.map((kind) => [`hospital-${kind}`, atHospital(SHORT[kind] ?? kind.replaceAll('-', ' '), kind)]),
  ) as Record<`hospital-${HospitalRoomKind}`, Scenario>),
  'hospital-full': atHospitalWith('full', 'full'),
  'hospital-partly': atHospitalWith('partly emptied', 'partly-emptied'),
  'hospital-stripped': atHospitalWith('stripped', 'stripped'),
  'pharmacy-axe': atPharmacyWith('axe', () => createItem('axe')),
  'pharmacy-knife': atPharmacyWith('knife', () => createItem('knife')),
  'pharmacy-hands': atPharmacyWith('empty hands', () => null),
  'pharmacy-keys': atPharmacyWith('keys', createKeys),
};

/** In front of the thing with one part of the code, having read those of other places. */
const atCodePart = (label: string, large: LargeKind, read: readonly LargeKind[] = []): Scenario => ({
  label,
  hours: RULES.dayHours,
  set: (draft, rng) => {
    for (const other of read) readCodePart(draft, other);
    standAtCodePart(draft, rng, large);
    return draft;
  },
});

/** Hurt the player, and give them one of each kind of medicine. */
function hurtWithMedicine(draft: DraftState): void {
  const { maxHealth, items } = playerIn(draft);
  change(draft, draft.playerId, {
    health: Math.round((maxHealth * RULES.woundedPercent) / 100),
    items: [...items, createItem('bandages'), createItem('medicine-kit')],
  });
}

export const PLACES = {
  ...roomScenarios,
  ...hospitalScenarios,
  mine: inFirstRoom('Mine', 'mine'),
  'power-station': inFirstRoom('Power station', 'power-station'),
  lighthouse: inFirstRoom('Lighthouse', 'lighthouse'),
  'code-hospital': atCodePart('Code: hospital', 'hospital'),
  'code-mine': atCodePart('Code: mine', 'mine'),
  'code-power-station': atCodePart('Code: power station', 'power-station'),
  'code-lighthouse': atCodePart('Code: lighthouse', 'lighthouse'),
  'code-all-but-one': atCodePart('Code: the last part', 'lighthouse', ['hospital', 'mine', 'power-station']),
  medicine: {
    label: 'Hurt, with medicine',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      hurtWithMedicine(draft);
      standOutside(draft, rng);
      return draft;
    },
  },
  'hospital-hurt': {
    label: 'Hospital: hurt',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      hurtWithMedicine(draft);
      standAtLargePlace(draft, rng, 'hospital', 'ward');
      return draft;
    },
  },
  radar: {
    label: 'Radar',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      standByItem(draft, rng, createItem('radar'));
      return draft;
    },
  },
  'ammunition-found': {
    label: 'Ammunition found',
    hours: RULES.dayHours,
    set: (draft, rng) => {
      arm(draft, { ...createItem('pistol'), shots: 0 });
      standByItem(draft, rng, createAmmunition(CONFIG.sites.ammunition.rounds.max));
      return draft;
    },
  },
  graves: { label: 'Graves', hours: RULES.dayHours, needs: 6, set: standAmongGraves },
} satisfies Record<string, Scenario>;
