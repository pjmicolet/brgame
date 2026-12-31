import { SCENARIOS, type ScenarioId } from '../sim/index.ts';

/** How the debug menu sorts its scenarios. */

export const GROUPS = { action: 'By action', location: 'By location' } as const;

/** In the order of the menu, those of one group together. */
export const CATEGORIES = [
  { id: 'meet', group: 'action', label: 'Meet someone' },
  { id: 'fight', group: 'action', label: 'Fight' },
  { id: 'talk', group: 'action', label: 'Talk' },
  { id: 'threaten', group: 'action', label: 'Threaten' },
  { id: 'hunted', group: 'action', label: 'Hunted and warned' },
  { id: 'companions', group: 'action', label: 'Companions' },
  { id: 'sleep', group: 'action', label: 'Sleep and night' },
  { id: 'items', group: 'action', label: 'Items and finds' },
  { id: 'rooms', group: 'location', label: 'Rooms' },
  { id: 'hospital-rooms', group: 'location', label: 'Hospital: rooms' },
  { id: 'hospital-situations', group: 'location', label: 'Hospital: situations' },
  { id: 'other-places', group: 'location', label: 'Other large places' },
  { id: 'code', group: 'location', label: 'Parts of the code' },
] as const satisfies readonly { id: string; group: keyof typeof GROUPS; label: string }[];

export type CategoryId = (typeof CATEGORIES)[number]['id'];

/** A new scenario has to be given a place here, or the typecheck fails. */
export const CATEGORY_OF: Record<ScenarioId, CategoryId> = {
  'meet-friendly': 'meet',
  'meet-wary': 'meet',
  'meet-hostile': 'meet',
  'meet-unaware': 'meet',
  'meet-seeker': 'meet',
  'meet-refused': 'meet',
  'meet-with-news': 'meet',
  'seen-first-outdoors': 'meet',
  'seen-first-busy': 'meet',
  'seen-first-asleep': 'meet',
  'killer-seen-first': 'meet',

  ambushed: 'fight',
  'fight-unhurt': 'fight',
  'fight-hurt': 'fight',
  'fight-badly-hurt': 'fight',
  'fight-barely-standing': 'fight',
  'killer-met': 'fight',
  'fight-with-companion': 'fight',
  'fight-two-each': 'fight',
  'fight-three-each': 'fight',
  'fight-timid-companion': 'fight',

  'talk-frightened': 'talk',
  'talk-friendly': 'talk',
  'talk-hard': 'talk',
  'talk-grieving': 'talk',

  'threat-gun': 'threaten',
  'threat-empty-gun': 'threaten',
  'threat-group': 'threaten',
  'threat-from-loaded-gun': 'threaten',
  'threat-from-empty-gun': 'threaten',
  'threat-from-frightened': 'threaten',
  'threat-from-blade': 'threaten',
  'threat-from-ruthless': 'threaten',
  'threat-from-ruthless-gun': 'threaten',

  'hunted-far': 'hunted',
  'hunted-near': 'hunted',
  'hunted-met': 'hunted',
  'hunter-talks': 'hunted',
  'hunter-returns': 'hunted',
  'hunter-returns-harmless': 'hunted',
  'hunter-asks': 'hunted',
  'warned-stranger': 'hunted',
  'meet-warner': 'hunted',
  'warned-companion': 'hunted',

  'with-companion': 'companions',
  'with-seeker': 'companions',
  'companions-asleep': 'companions',
  'companion-plans-it': 'companions',
  'companion-strikes': 'companions',
  'companion-last': 'companions',

  'attacked-asleep': 'sleep',
  'attacked-guarded': 'sleep',
  night: 'sleep',
  'before-dawn': 'sleep',

  medicine: 'items',
  radar: 'items',
  'ammunition-found': 'items',
  graves: 'items',

  'room-living-room': 'rooms',
  'room-kitchen': 'rooms',
  'room-bedroom': 'rooms',
  'room-shop-floor': 'rooms',
  'room-storeroom': 'rooms',
  'room-waiting-room': 'rooms',
  'room-ward': 'rooms',
  'room-office': 'rooms',
  'room-workshop': 'rooms',

  'hospital-outside': 'hospital-rooms',
  'hospital-entrance-hall': 'hospital-rooms',
  'hospital-front-corridor': 'hospital-rooms',
  'hospital-waiting-room': 'hospital-rooms',
  'hospital-ward': 'hospital-rooms',
  'hospital-pharmacy': 'hospital-rooms',
  'hospital-back-corridor': 'hospital-rooms',
  'hospital-x-ray-room': 'hospital-rooms',
  'hospital-operating-theatre': 'hospital-rooms',
  'hospital-records': 'hospital-rooms',
  'hospital-stairs': 'hospital-rooms',
  'hospital-basement-corridor': 'hospital-rooms',
  'hospital-mortuary': 'hospital-rooms',

  'hospital-full': 'hospital-situations',
  'hospital-partly': 'hospital-situations',
  'hospital-stripped': 'hospital-situations',
  'seen-first-hospital': 'hospital-situations',
  'hospital-attacked': 'hospital-situations',
  'hospital-chased': 'hospital-situations',
  'hospital-companion': 'hospital-situations',
  'hospital-pursuit': 'hospital-situations',
  'hospital-visitors': 'hospital-situations',
  'code-hospital': 'code',
  'pharmacy-axe': 'hospital-situations',
  'pharmacy-knife': 'hospital-situations',
  'pharmacy-hands': 'hospital-situations',
  'pharmacy-keys': 'hospital-situations',
  'hospital-hurt': 'hospital-situations',
  'pharmacy-break-in': 'hospital-situations',

  mine: 'other-places',
  'power-station': 'other-places',
  lighthouse: 'other-places',
  'code-mine': 'code',
  'code-power-station': 'code',
  'code-lighthouse': 'code',
  'code-all-but-one': 'code',
  'collar-whole-code': 'code',
  'collar-one-missing': 'code',
  'collar-last-try': 'code',
};

export const scenariosIn = (category: CategoryId): typeof SCENARIOS =>
  SCENARIOS.filter(({ id }) => CATEGORY_OF[id] === category);
