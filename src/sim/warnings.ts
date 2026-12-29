import { isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { appearanceOf, conditionOf } from './encounter-view.ts';
import { isAsleep, npcOf } from './factors.ts';
import { isFondOf } from './feelings.ts';
import { areCompanions, companionsInSight } from './groups.ts';
import type {
  Admission,
  Contestant,
  ContestantId,
  DraftState,
  EncounterView,
  GameState,
  Inquiry,
  Testimony,
  Warning,
  WarningView,
} from './types.ts';
import { bestWeapon } from './violence.ts';

/**
 * What people tell the player about someone who was asking about them, and what the player makes of
 * it. Everything comes from `GameState.inquiries`, and `GameState.warnings` holds what was said.
 */

const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;

/** The latest time that someone heard a person ask about the player, unless they have told the player. Null if they never did, or keep it to themselves. */
export function warningFrom(state: GameState, id: ContestantId): number | null {
  const { playerId, inquiries, warnings, time } = state;
  const mind = npcOf(state, id)?.mind;
  if (!mind) return null;
  const index = inquiries.findLastIndex(({ by, about, asked, heardBy }) => {
    if (about !== playerId || by === id || (asked !== id && !heardBy.includes(id))) return false;
    // Nobody gives away someone they care about, and those who travel with the player are no danger.
    if (areCompanions(state, id, by) || areCompanions(state, playerId, by) || isFondOf(mind, by, time)) return false;
    return !mind.memories.some(({ kind, who }) => kind === 'death' && who === by);
  });
  const inquiry = inquiries[index];
  if (!inquiry) return null;
  return warnings.some((one) => one.from === id && one.who === inquiry.by && one.inquiry >= index) ? null : index;
}

/** Someone tells the player. Each warning is given once. Returns what they say. */
export function giveWarning(draft: DraftState, id: ContestantId, index: number): Extract<Testimony, { kind: 'hunter' }> {
  const { by, looks, position, time } = draft.inquiries[index] as Inquiry;
  const { condition, weapon, sex, apparentAge } = looks;
  const isKnown = someone(draft, id).ties.some((tie) => tie.with === by);
  const told: Warning['told'] = {
    sex,
    apparentAge,
    name: isKnown ? someone(draft, by).name.given : null,
    condition: condition === 'unhurt' ? null : condition,
    weapon,
    position,
    time,
  };
  draft.warnings = [...draft.warnings, { inquiry: index, who: by, from: id, toldAt: draft.time, told, admitted: null }];
  return { kind: 'hunter', warning: draft.warnings.length - 1, ...told };
}

/** What someone who has warned the player would say that they had answered. Null if they would rather not. */
export function admissionOf(state: GameState, { inquiry, from }: Warning): Admission | null {
  const { asked, answer, hasTold } = state.inquiries[inquiry] as Inquiry;
  if (asked !== from) return hasTold ? 'other-told' : 'other-did-not';
  if (answer === 'refused') return 'kept-quiet';
  if (!hasTold) return 'knew-nothing';
  return (npcOf(state, from)?.mind.traits.honest ?? 0) >= CONFIG.revenge.admitFromHonest ? 'told' : null;
}

export function admit(draft: DraftState, id: number): void {
  draft.warnings = draft.warnings.map((one, i) => (i === id ? { ...one, admitted: admissionOf(draft, one) } : one));
}

/** Companions close by who have something to tell the player, while there is time for it. */
export function companionsWithWarnings(state: GameState): { who: ContestantId; inquiry: number }[] {
  const { playerId, encounter, inquiries } = state;
  const player = someone(state, playerId);
  if (inquiries.length === 0 || player.mind || !isAlive(player) || isAsleep(player) || encounter) return [];
  return companionsInSight(state, playerId).flatMap((one) => {
    const inquiry = isAsleep(one) ? null : warningFrom(state, one.id);
    return inquiry === null ? [] : [{ who: one.id, inquiry }];
  });
}

// What the player makes of it

const nameKnown = (state: GameState, id: ContestantId): string | null =>
  state.acquaintances.some((one) => one.id === id && one.isNamed) ? someone(state, id).name.given : null;

const hasAccused = ({ accusations }: GameState, id: ContestantId): boolean => accusations.some(({ by }) => by === id);

/**
 * Whether a person is the one from a warning, as far as the player can tell. It goes by what was said
 * and what the player can see, and never by who it really was.
 */
function matches(state: GameState, { told }: Warning, other: Contestant, view: Pick<EncounterView, 'condition' | 'weapon'>): 'sure' | 'maybe' | null {
  const { sex, apparentAge } = appearanceOf(other);
  if (sex !== told.sex || apparentAge !== told.apparentAge) return null;
  const name = nameKnown(state, other.id);
  if (told.name !== null && name !== null) return told.name === name ? 'sure' : null;
  if (hasAccused(state, other.id)) return 'sure';
  // A wound can heal and a weapon can be lost, but one of them has to be there to go by.
  const isStriking = (told.weapon !== null && told.weapon === view.weapon) || (told.condition !== null && told.condition === view.condition);
  return isStriking ? 'maybe' : null;
}

/** For the encounter with this person. */
export function recognise(state: GameState, other: Contestant, view: Pick<EncounterView, 'condition' | 'weapon'>): Pick<EncounterView, 'hasAccused' | 'warnedOf'> {
  const warnedOf = state.warnings.flatMap((warning, id) => {
    const match = matches(state, warning, other, view);
    return match ? [{ id, isSure: match === 'sure' }] : [];
  });
  return { hasAccused: hasAccused(state, other.id), warnedOf };
}

/** Everything that the player was told about people who asked after them, oldest first. */
export function warningsView(state: GameState): WarningView[] {
  const { playerId, acquaintances } = state;
  return state.warnings.map((warning, id) => {
    const { from, told, toldAt, admitted } = warning;
    const teller = someone(state, from);
    const fits = acquaintances.map((one) => someone(state, one.id)).filter((one) => matches(state, warning, one, { condition: null, weapon: null }) === 'sure');
    // With two of them, there is no telling.
    const [person] = fits.length === 1 ? fits : [];
    const isPeace = person && (
      state.talks.some(({ with: other, outcome, time }) => other === person.id && outcome === 'peace' && time >= told.time) ||
      state.fights.some(({ between, end, time }) => end === 'truce' && between.includes(person.id) && between.includes(playerId) && time >= told.time)
    );
    return {
      id,
      ...told,
      from: { id: from, ...appearanceOf(teller), name: nameKnown(state, from) },
      toldAt,
      admitted,
      person: person?.id ?? null,
      isOver: person !== undefined && (isPeace || person.death?.by === playerId),
    };
  });
}

export const looksNow = (one: Contestant): Inquiry['looks'] => ({ ...appearanceOf(one), condition: conditionOf(one), weapon: bestWeapon(one) });
