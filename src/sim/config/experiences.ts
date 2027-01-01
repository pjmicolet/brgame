import type { Feeling, LivedModifier, MemoryKind, UnfeltKind } from '../types.ts';

interface LastingEffect {
  /** Changes someone for good, by so much of what the modifier does. */
  readonly shift?: { readonly modifier: LivedModifier; readonly percent: number };
  /** Towards attacking anyone at all, for each time that it happens. It never wears off. */
  readonly hardening?: number;
}

/** What it does to feelings towards whoever it is about and to hope, and how long until half is left. */
interface Effect extends Readonly<Feeling>, LastingEffect {
  readonly hope: number;
  readonly halfLifeHours: number;
  /** For what people go through by themselves: how long until the same is worth remembering again. */
  readonly againAfterHours?: number;
}

type Kinds = Readonly<Record<MemoryKind, Effect> & Record<UnfeltKind, LastingEffect>>;

/** About a third of what being attacked does. */
const HARDENED_BY_SEEING = 67;

/** Placeholder: everything that each kind of experience does to someone. */
const kinds: Kinds = {
  'stood-by': { affection: 5, trust: 6, fear: -2, hope: 2, halfLifeHours: 96 },
  'shared-food': { affection: 12, trust: 10, fear: 0, hope: 12, halfLifeHours: 72, shift: { modifier: 'treated-well', percent: 40 } },
  attacked: { affection: -50, trust: -70, fear: 30, hope: -14, halfLifeHours: 120, hardening: 200 },
  'attacked-companion': { affection: -30, trust: -40, fear: 20, hope: -6, halfLifeHours: 96 },
  'killed-companion': { affection: -80, trust: -90, fear: 40, hope: -16, halfLifeHours: 300, hardening: 200 },
  suspected: { affection: -14, trust: -22, fear: 14, hope: -4, halfLifeHours: 200 },
  'killed-dear': { affection: -80, trust: -90, fear: 25, hope: -10, halfLifeHours: 300 },
  helped: { affection: 28, trust: 32, fear: -8, hope: 14, halfLifeHours: 200 },
  'let-down': { affection: -16, trust: -26, fear: 0, hope: -8, halfLifeHours: 120 },
  'gave-away': { affection: -20, trust: -32, fear: 6, hope: -4, halfLifeHours: 120 },
  'stood-up-for': { affection: 14, trust: 18, fear: 0, hope: 8, halfLifeHours: 150 },
  'fought-beside': { affection: 6, trust: 6, fear: 0, hope: 4, halfLifeHours: 120 },
  'left-alone': { affection: -16, trust: -28, fear: 0, hope: -8, halfLifeHours: 150 },
  'left-them': { affection: -4, trust: -5, fear: 0, hope: -6, halfLifeHours: 72 },
  'needless-attack': { affection: -8, trust: -18, fear: 10, hope: -6, halfLifeHours: 150 },
  'attacked-dear': { affection: -35, trust: -50, fear: 15, hope: -10, halfLifeHours: 200 },
  'left-with-nothing': { affection: -8, trust: -10, fear: 0, hope: -3, halfLifeHours: 72 },
  'made-peace': { affection: 15, trust: 15, fear: -10, hope: 6, halfLifeHours: 96 },
  'gave-last-food': { affection: 30, trust: 25, fear: -5, hope: 24, halfLifeHours: 200, shift: { modifier: 'treated-well', percent: 80 } },
  'refused-food': { affection: -15, trust: -15, fear: 0, hope: -8, halfLifeHours: 48 },
  argued: { affection: -10, trust: -6, fear: 3, hope: -4, halfLifeHours: 24 },
  'turned-away': { affection: -8, trust: -8, fear: 0, hope: -4, halfLifeHours: 48 },
  parted: { affection: -8, trust: -8, fear: 0, hope: -8, halfLifeHours: 72 },
  'slipped-away': { affection: -25, trust: -45, fear: 0, hope: -16, halfLifeHours: 120, shift: { modifier: 'wronged', percent: 50 } },
  'left-asleep': { affection: -20, trust: -35, fear: 0, hope: -12, halfLifeHours: 120 },
  threatened: { affection: -14, trust: -26, fear: 14, hope: -3, halfLifeHours: 48, hardening: 70 },
  'robbed-by': { affection: -30, trust: -45, fear: 12, hope: -14, halfLifeHours: 150, hardening: 115 },
  'backed-down': { affection: 0, trust: 0, fear: -15, hope: 0, halfLifeHours: 72 },
  'saw-empty': { affection: 0, trust: 0, fear: -10, hope: 0, halfLifeHours: 200 },
  'threatened-someone': { affection: -7, trust: -10, fear: 4, hope: -2, halfLifeHours: 72 },
  'stole-food': { affection: -50, trust: -80, fear: 15, hope: -22, halfLifeHours: 200, shift: { modifier: 'wronged', percent: 120 }, hardening: 130 },
  /** Takes hope by how much they cared. See `lives.hope.deathPercent`. */
  death: { affection: 0, trust: 0, fear: 0, hope: 0, halfLifeHours: 96 },
  starving: { affection: 0, trust: 0, fear: 0, hope: -14, halfLifeHours: 36, againAfterHours: 36 },
  'saved-by-food': { affection: 0, trust: 0, fear: 0, hope: 30, halfLifeHours: 48, shift: { modifier: 'relieved', percent: 100 } },
  'close-call': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 36, shift: { modifier: 'rattled', percent: 100 } },
  'already-searched': { affection: 0, trust: 0, fear: 0, hope: -5, halfLifeHours: 24, againAfterHours: 48 },
  robbed: { affection: 0, trust: 0, fear: 0, hope: -22, halfLifeHours: 72, shift: { modifier: 'wronged', percent: 80 }, hardening: 115 },
  lonely: { affection: 0, trust: 0, fear: 0, hope: -10, halfLifeHours: 72 },
  'at-peace': { affection: 0, trust: 0, fear: 0, hope: 10, halfLifeHours: 72 },
  'found-weapon': { affection: 0, trust: 0, fear: 0, hope: 8, halfLifeHours: 48, againAfterHours: 72 },
  'stocked-up': { affection: 0, trust: 0, fear: 0, hope: 12, halfLifeHours: 36, againAfterHours: 48 },
  'holed-up': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24, againAfterHours: 36 },
  'searched-for': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 48 },
  'scouted-coast': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24, againAfterHours: 30 },
  'watched-base': { affection: 0, trust: 0, fear: 0, hope: -4, halfLifeHours: 24, againAfterHours: 30 },
  'found-companion-killed': { hardening: 200 },
  'watched-attack': { hardening: HARDENED_BY_SEEING },
  'watched-killing': { hardening: HARDENED_BY_SEEING },
  'found-body': { hardening: HARDENED_BY_SEEING },
  'violent-past': {},
  'fired-after-all': {},
  'knows-alive': {},
};

export const experiences = {
  kinds,
  /** Memories that someone keeps. The history itself has no limit. */
  most: 20,
  /** Something that keeps happening counts up to this many times. */
  mostTimes: 4,
  /** How close someone has to come to a body to find it. */
  bodySeenSteps: 3,
  hardening: {
    /** How long it takes to count in full, growing evenly from nothing. */
    sinksInHours: 72,
    /** For each point that these are above ordinary, taken together, this much less in percent. */
    gentle: ['generous', 'trusting', 'calm'],
    gentlePercent: 40,
  },
} as const;
