import type { EventCategory, ExperienceKind, Feeling, LivedModifier, MemoryKind, UnfeltKind } from '../types.ts';

/** Which of the kinds of events that change people it is, and how much of what those change at most it gives, in percent. */
type LastingEffect =
  | { readonly category: EventCategory; readonly weight: number }
  | { readonly category: null };

/** What it does to feelings towards whoever it is about and to hope, and how long until half is left. */
interface FadingEffect extends Readonly<Feeling> {
  readonly hope: number;
  readonly halfLifeHours: number;
  /** For what people go through by themselves: how long until the same is worth remembering again. */
  readonly againAfterHours?: number;
}

type Kinds = Readonly<Record<MemoryKind, FadingEffect & LastingEffect> & Record<UnfeltKind, LastingEffect>>;

/** Placeholder: everything that each kind of experience does to someone. */
const kinds: Kinds = {
  'stood-by': { affection: 5, trust: 6, fear: -2, hope: 2, halfLifeHours: 96, category: null },
  'shared-food': { affection: 12, trust: 10, fear: 0, hope: 12, halfLifeHours: 72, category: 'kindness', weight: 35 },
  attacked: { affection: -50, trust: -70, fear: 30, hope: -14, halfLifeHours: 120, category: 'violence-suffered', weight: 60 },
  'attacked-companion': { affection: -30, trust: -40, fear: 20, hope: -6, halfLifeHours: 96, category: null },
  'killed-companion': { affection: -80, trust: -90, fear: 40, hope: -16, halfLifeHours: 300, category: 'loss', weight: 70 },
  suspected: { affection: -14, trust: -22, fear: 14, hope: -4, halfLifeHours: 200, category: null },
  'killed-dear': { affection: -80, trust: -90, fear: 25, hope: -10, halfLifeHours: 300, category: 'loss', weight: 70 },
  helped: { affection: 28, trust: 32, fear: -8, hope: 14, halfLifeHours: 200, category: 'kindness', weight: 35 },
  'let-down': { affection: -16, trust: -26, fear: 0, hope: -8, halfLifeHours: 120, category: 'betrayal', weight: 35 },
  'gave-away': { affection: -20, trust: -32, fear: 6, hope: -4, halfLifeHours: 120, category: 'betrayal', weight: 35 },
  'stood-up-for': { affection: 14, trust: 18, fear: 0, hope: 8, halfLifeHours: 150, category: 'kindness', weight: 40 },
  'fought-beside': { affection: 6, trust: 6, fear: 0, hope: 4, halfLifeHours: 120, category: 'good-deed', weight: 50 },
  'left-alone': { affection: -16, trust: -28, fear: 0, hope: -8, halfLifeHours: 150, category: 'betrayal', weight: 35 },
  'left-them': { affection: -4, trust: -5, fear: 0, hope: -6, halfLifeHours: 72, category: 'bad-deed', weight: 50 },
  'needless-attack': { affection: -8, trust: -18, fear: 10, hope: -6, halfLifeHours: 150, category: null },
  'attacked-dear': { affection: -35, trust: -50, fear: 15, hope: -10, halfLifeHours: 200, category: null },
  'left-with-nothing': { affection: -8, trust: -10, fear: 0, hope: -3, halfLifeHours: 72, category: 'betrayal', weight: 25 },
  'made-peace': { affection: 15, trust: 15, fear: -10, hope: 6, halfLifeHours: 96, category: 'kindness', weight: 25 },
  'gave-last-food': { affection: 30, trust: 25, fear: -5, hope: 24, halfLifeHours: 200, category: 'kindness', weight: 70 },
  'refused-food': { affection: -15, trust: -15, fear: 0, hope: -8, halfLifeHours: 48, category: null },
  argued: { affection: -10, trust: -6, fear: 3, hope: -4, halfLifeHours: 24, category: null },
  'turned-away': { affection: -8, trust: -8, fear: 0, hope: -4, halfLifeHours: 48, category: null },
  parted: { affection: -8, trust: -8, fear: 0, hope: -8, halfLifeHours: 72, category: null },
  'slipped-away': { affection: -25, trust: -45, fear: 0, hope: -16, halfLifeHours: 120, category: 'betrayal', weight: 50 },
  'left-asleep': { affection: -20, trust: -35, fear: 0, hope: -12, halfLifeHours: 120, category: 'betrayal', weight: 50 },
  threatened: { affection: -14, trust: -26, fear: 14, hope: -3, halfLifeHours: 48, category: 'violence-suffered', weight: 30 },
  'robbed-by': { affection: -30, trust: -45, fear: 12, hope: -14, halfLifeHours: 150, category: 'violence-suffered', weight: 45 },
  'backed-down': { affection: 0, trust: 0, fear: -15, hope: 0, halfLifeHours: 72, category: null },
  'saw-empty': { affection: 0, trust: 0, fear: -10, hope: 0, halfLifeHours: 200, category: null },
  'threatened-someone': { affection: -7, trust: -10, fear: 4, hope: -2, halfLifeHours: 72, category: null },
  'stole-food': { affection: -50, trust: -80, fear: 15, hope: -22, halfLifeHours: 200, category: 'betrayal', weight: 90 },
  /** Takes hope by how much they cared. See `lives.hope.deathPercent`. */
  death: { affection: 0, trust: 0, fear: 0, hope: 0, halfLifeHours: 96, category: 'loss', weight: 70 },
  starving: { affection: 0, trust: 0, fear: 0, hope: -14, halfLifeHours: 36, againAfterHours: 36, category: 'hardship', weight: 100 },
  'saved-by-food': { affection: 0, trust: 0, fear: 0, hope: 30, halfLifeHours: 48, category: null },
  'close-call': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 36, category: null },
  'already-searched': { affection: 0, trust: 0, fear: 0, hope: -5, halfLifeHours: 24, againAfterHours: 48, category: null },
  robbed: { affection: 0, trust: 0, fear: 0, hope: -22, halfLifeHours: 72, category: 'violence-suffered', weight: 45 },
  lonely: { affection: 0, trust: 0, fear: 0, hope: -10, halfLifeHours: 72, category: 'hardship', weight: 50 },
  'at-peace': { affection: 0, trust: 0, fear: 0, hope: 10, halfLifeHours: 72, category: null },
  'found-weapon': { affection: 0, trust: 0, fear: 0, hope: 8, halfLifeHours: 48, againAfterHours: 72, category: null },
  'stocked-up': { affection: 0, trust: 0, fear: 0, hope: 12, halfLifeHours: 36, againAfterHours: 48, category: null },
  'holed-up': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24, againAfterHours: 36, category: null },
  'searched-for': { affection: 0, trust: 0, fear: 0, hope: -8, halfLifeHours: 48, category: null },
  'scouted-coast': { affection: 0, trust: 0, fear: 0, hope: 5, halfLifeHours: 24, againAfterHours: 30, category: null },
  'watched-base': { affection: 0, trust: 0, fear: 0, hope: -4, halfLifeHours: 24, againAfterHours: 30, category: null },
  'found-companion-killed': { category: 'loss', weight: 70 },
  'attacked-someone': { category: 'bad-deed', weight: 35 },
  'killed-someone': { category: 'bad-deed', weight: 50 },
  'stole-from': { category: 'bad-deed', weight: 50 },
  'shared-with': { category: 'good-deed', weight: 25 },
  'spared-someone': { category: 'good-deed', weight: 40 },
  'watched-attack': { category: 'violence-seen', weight: 40 },
  'watched-killing': { category: 'violence-seen', weight: 40 },
  'found-body': { category: 'violence-seen', weight: 40 },
  'fired-after-all': { category: null },
  'knows-alive': { category: null },
  'talked-with': { category: null },
};

/** What the events of a category can give, depending on how they ended. Together they give at most 100 percent. */
const gives: Readonly<Record<EventCategory, readonly LivedModifier[]>> = {
  'violence-suffered': ['violence-fought-off', 'violence-given-in-to'],
  'violence-seen': ['violence-seen-together', 'violence-seen-alone'],
  loss: ['loss-blamed', 'loss-grieved'],
  betrayal: ['betrayal'],
  kindness: ['kindness'],
  hardship: ['hardship'],
  'good-deed': ['good-deed'],
  'bad-deed': ['bad-deed'],
};

const comforting: readonly ExperienceKind[] = ['shared-food', 'gave-last-food', 'talked-with'];

export const experiences = {
  kinds,
  gives,
  /** What turns blame for a loss into grief, unless it comes from whoever did it. */
  comforting,
  /** Memories that someone keeps. The history itself has no limit. */
  most: 20,
  /** Something that keeps happening counts up to this many times. */
  mostTimes: 4,
  /** How close someone has to come to a body to find it. */
  bodySeenSteps: 3,
  changing: {
    /** How much less an event changes the most determined. */
    determinismPercent: 60,
    /** How much more the next of its category changes ordinary people, once they have all of that modifier. */
    growthPercent: 100,
    /** How long it changes anyone but ordinary people. Hardship lasts as long as the state for everyone. */
    lastsHours: 48,
  },
} as const;
