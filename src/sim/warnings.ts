import { appearanceOf, conditionOf } from './appearance.ts';
import { hasDeparted, isAlive } from './condition.ts';
import { CONFIG } from './config.ts';
import { hoursToTicks } from './clock.ts';
import { fromFeelings, isAsleep, npcOf, readiness, type Npc } from './factors.ts';
import { feelingToward, isFondOf } from './feelings.ts';
import { areCompanions, companionsInSight, updateMind } from './groups.ts';
import { fromTrait, judge, traitOf } from './judge.ts';
import { distance } from './map.ts';
import { isBelievedAlive } from './memories.ts';
import { buildingOf } from './places.ts';
import { isNamed, isReadOut } from './player-goals.ts';
import { weighAnswering } from './talking.ts';
import type {
  AccuserView,
  Admission,
  Contestant,
  ContestantId,
  DraftState,
  EncounterView,
  GameState,
  HunterEnding,
  Inquiry,
  Position,
  Reason,
  Testimony,
  TalkOutcome,
  Ticks,
  Warning,
  WarningView,
} from './types.ts';
import { lastSighting } from './sightings.ts';
import { isAtBase, weaponSeenOn } from './violence.ts';

/**
 * What people tell the player about someone who was asking about them, and what the player makes of
 * it. Everything comes from `GameState.inquiries`, and `GameState.warnings` holds what was said.
 */

const someone = (state: GameState, id: ContestantId): Contestant => state.contestants[id] as Contestant;

/** Whether someone was there when a person asked about someone else. */
const wasThere = ({ asked, heardBy }: Inquiry, id: ContestantId): boolean => asked === id || heardBy.includes(id);

/** Whether someone has no reason to shield the person who was asking, and nothing to fear for the player from them. */
function wouldTell(state: GameState, id: ContestantId, { by, about }: Inquiry): boolean {
  const mind = npcOf(state, id)?.mind;
  // Nobody gives away someone they care about, and those who travel with the player are no danger.
  if (!mind || by === id || areCompanions(state, id, by) || areCompanions(state, about, by) || isFondOf(mind, by, state.time)) return false;
  return isBelievedAlive(mind, by);
}

/** The latest time that someone heard a person ask about the player, unless they have told the player. Null if they never did, or keep it to themselves. */
export function warningFrom(state: GameState, id: ContestantId): number | null {
  const { playerId, inquiries, warnings, rumours } = state;
  const index = inquiries.findLastIndex((one, i) =>
    one.about === playerId && (wasThere(one, id) || rumours.some(({ to, inquiry }) => to === id && inquiry === i)) && wouldTell(state, id, one));
  const inquiry = inquiries[index];
  if (!inquiry) return null;
  return warnings.some((one) => one.from === id && one.who === inquiry.by && one.inquiry >= index) ? null : index;
}

/** Someone tells the player. Each warning is given once. Returns what they say. */
export function giveWarning(draft: DraftState, id: ContestantId, index: number): Extract<Testimony, { kind: 'hunter' }> {
  const inquiry = draft.inquiries[index] as Inquiry;
  const { by, looks, position, time } = inquiry;
  const isHearsay = !wasThere(inquiry, id);
  // The one who was there may have known the name, and said so.
  const source = isHearsay ? (draft.rumours.find((one) => one.to === id && one.inquiry === index)?.from ?? id) : id;
  const { condition, weapon, sex, apparentAge } = looks;
  const isKnown = someone(draft, source).ties.some((tie) => tie.with === by);
  const told: Warning['told'] = {
    sex,
    apparentAge,
    name: isKnown ? someone(draft, by).name.given : null,
    condition: condition === 'unhurt' ? null : condition,
    weapon,
    position,
    time,
  };
  draft.warnings = [...draft.warnings, { inquiry: index, who: by, from: id, ...(isHearsay && { isHearsay }), toldAt: draft.time, told, admitted: null }];
  return testimonyOf(draft, draft.warnings.length - 1);
}

/** A warning that the player was given, as something they were told. */
export function testimonyOf({ warnings }: GameState, warning: number): Extract<Testimony, { kind: 'hunter' }> {
  return { kind: 'hunter', warning, ...(warnings[warning] as Warning).told };
}

/**
 * Whether someone calls out to the player, or comes over, to warn them without being asked: which
 * warning, and why. Null if not. What others have warned the player of already is no news.
 */
export function wantsToWarn(state: GameState, id: ContestantId): { inquiry: number; reasons: readonly Reason[] } | null {
  const { playerId, time } = state;
  const me = npcOf(state, id);
  const player = someone(state, playerId);
  if (!me || player.mind || isAsleep(me)) return null;
  const inquiry = warningFrom(state, id);
  if (inquiry === null || state.warnings.some((one) => one.inquiry === inquiry)) return null;
  const { affection, fear } = feelingToward(me.mind, playerId, time);
  const rules = CONFIG.revenge.warn;
  if (affection <= rules.dislikedBelow || fear >= rules.fearedFrom) return null;
  if (state.fights.some(({ between, sides }) => [id, playerId].every((one) => between.includes(one) || sides?.flat().includes(one)))) return null;
  const { value } = me.mind;
  const { isYes, reasons } = judge([
    ...fromFeelings(me, [player], time),
    readiness(rules.ready, playerId),
    fromTrait(me.mind, 'honest', rules.honestPercent),
    fromTrait(me.mind, 'generous', rules.generousPercent),
    fromTrait(me.mind, 'trusting', rules.trustingPercent),
    { points: rules.values[value], reason: { type: 'value', value } },
  ]);
  return isYes ? { inquiry, reasons } : null;
}

/** Whether someone sees the player from some way off, out in the open. */
function seesPlayer(state: GameState, id: ContestantId): boolean {
  const [me, player] = [someone(state, id), someone(state, state.playerId)];
  if (!isAlive(player) || !hasDeparted(player, state.time) || isAtBase(state, player.position)) return false;
  return distance(me.position, player.position) <= CONFIG.revenge.sightSteps && [me, player].every((one) => buildingOf(state, one) === null);
}

/**
 * Where someone goes to warn the player: to them, if they are in sight, and else to where they last
 * saw them, for those who like the player. Null if they stay where they are.
 */
export function placeToWarn(state: GameState, id: ContestantId): Position | null {
  const { playerId, time, inquiries } = state;
  if (inquiries.length === 0) return null;
  const wish = wantsToWarn(state, id);
  if (!wish) return null;
  if (seesPlayer(state, id)) return someone(state, playerId).position;
  const { seekFrom, seekHours } = CONFIG.revenge.warn;
  if (time - (inquiries[wish.inquiry] as Inquiry).time > hoursToTicks(seekHours)) return null;
  if (feelingToward((npcOf(state, id) as Npc).mind, playerId, time).affection < seekFrom) return null;
  return lastSighting(state, id, playerId)?.position ?? null;
}

/** Someone sees the player, whom they have something to tell. If they walked past each other before, they look again. */
export function lookOutForPlayer(draft: DraftState, id: ContestantId): void {
  const { playerId, inquiries } = draft;
  if (inquiries.length === 0 || !seesPlayer(draft, id) || !wantsToWarn(draft, id)) return;
  // Nothing else that they were on their way to matters as much.
  updateMind(draft, id, (mind) => ({ ...mind, route: '' }));
  draft.meetings = draft.meetings.filter(({ between }) => !between.includes(id) || !between.includes(playerId));
}

/** Someone who was there when a person asked about the player tells others whom they have met, and those with them. */
export function passOn(draft: DraftState, id: ContestantId, otherId: ContestantId): void {
  const { playerId, inquiries, time } = draft;
  const [me, other] = [npcOf(draft, id), npcOf(draft, otherId)];
  if (!me || !other || someone(draft, playerId).mind) return;
  const index = inquiries.findLastIndex((one) =>
    one.about === playerId && wasThere(one, id) && time - one.time <= hoursToTicks(CONFIG.revenge.rumourHours) && wouldTell(draft, id, one));
  const inquiry = inquiries[index];
  if (!inquiry || inquiry.by === otherId || !weighAnswering(me, other, 'seen', time).isYes) return;
  const isNews = (to: ContestantId) =>
    to !== inquiry.by && to !== playerId && !wasThere(inquiry, to) && !draft.rumours.some((one) => one.to === to && one.inquiry === index);
  const listeners = [other, ...companionsInSight(draft, otherId)].filter((one) => !isAsleep(one) && isNews(one.id));
  draft.rumours = [...draft.rumours, ...listeners.map((one) => ({ inquiry: index, to: one.id, from: id, time }))];
}

/** What someone who has warned the player would say that they had answered. Null if they would rather not. */
export function admissionOf(state: GameState, { inquiry, from, isHearsay }: Warning): Admission | null {
  const { asked, answer, hasTold } = state.inquiries[inquiry] as Inquiry;
  if (isHearsay) return null;
  if (asked !== from) return hasTold ? 'other-told' : 'other-did-not';
  if (answer === 'refused') return 'kept-quiet';
  if (!hasTold) return 'knew-nothing';
  const warner = npcOf(state, from);
  return warner && traitOf(warner.mind, 'honest') >= CONFIG.revenge.admitFromHonest ? 'told' : null;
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
  isNamed(state, id) ? someone(state, id).name.given : null;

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

/** How the player knows that someone is dead. Null if they do not, or only that some stranger is. */
export function knownEnding(state: GameState, id: ContestantId, isNameKnown: boolean): HunterEnding | null {
  const { playerId, seenDead, fights, time } = state;
  const { death } = someone(state, id);
  if (!death) return null;
  if (death.by === playerId) return 'killed';
  const isSeen = seenDead.includes(id) || fights.some(({ time: at, dead, sides, fled }) =>
    at === death.time && dead?.includes(id) && sides?.flat().includes(playerId) && !fled?.includes(playerId));
  return isSeen || (isNameKnown && isReadOut(someone(state, id), time)) ? 'dead' : null;
}

/** How the player has settled it with someone since then. */
function settledSince({ talks, fights, playerId }: GameState, id: ContestantId, since: Ticks): 'peace' | 'gave-up' | null {
  const hasEnded = (how: TalkOutcome) => talks.some(({ with: other, outcome, time }) => other === id && outcome === how && time >= since);
  const isTruce = fights.some(({ between, end, time }) => end === 'truce' && between.includes(id) && between.includes(playerId) && time >= since);
  if (isTruce || hasEnded('peace')) return 'peace';
  return hasEnded('gives-up') ? 'gave-up' : null;
}

/** Everything that the player was told about people who asked after them, oldest first. */
export function warningsView(state: GameState): WarningView[] {
  return state.warnings.map((warning, id) => {
    const { who, from, told, toldAt, admitted, isHearsay } = warning;
    const teller = someone(state, from);
    const person = personOf(state, warning);
    // Given names are all different, so the one they were told is enough to know them by at dawn. But not
    // to know that it was them, if the player meets or kills someone.
    const isHeard = told.name !== null && isReadOut(someone(state, who), state.time);
    const ending: HunterEnding | null =
      (person !== null ? (knownEnding(state, person, nameKnown(state, person) !== null) ?? settledSince(state, person, told.time)) : null) ??
      (isHeard ? 'dead' : null);
    return {
      id,
      ...told,
      from: { id: from, ...appearanceOf(teller), name: nameKnown(state, from) },
      ...(isHearsay && { isHearsay }),
      toldAt,
      admitted,
      person,
      isOver: ending !== null,
      ...(ending && { ending }),
    };
  });
}

/** Whom a warning was about, if the player can be certain. */
function personOf(state: GameState, warning: Warning): ContestantId | null {
  const fits = state.acquaintances.map(({ id }) => someone(state, id)).filter((one) => matches(state, warning, one, { condition: null, weapon: null }) === 'sure');
  // With two of them, there is no telling.
  return fits.length === 1 ? (fits[0] as Contestant).id : null;
}

/** The player sees how someone who has accused them is now. */
export function noteLooks(draft: DraftState, id: ContestantId): void {
  const last = draft.accusations.findLastIndex(({ by }) => by === id);
  const one = someone(draft, id);
  if (last < 0 || !isAlive(one)) return;
  const { condition, weapon } = looksNow(draft, one);
  const seen = { condition: condition === 'unhurt' ? null : condition, weapon, position: someone(draft, draft.playerId).position, time: draft.time };
  draft.accusations = draft.accusations.map((accusation, i) => (i === last ? { ...accusation, seen } : accusation));
}

/** Everyone who has told the player to their face what they hold against them, by when they first did. */
export function accusersView(state: GameState): AccuserView[] {
  const { accusations, acquaintances, warnings, playerId } = state;
  return [...new Set(accusations.map(({ by }) => by))].flatMap((person): AccuserView[] => {
    const mine = accusations.filter(({ by }) => by === person);
    const [first, last] = [mine[0], mine.at(-1)];
    const seen = mine.findLast((one) => one.seen)?.seen;
    if (!first || !last || !seen) return [];
    const isNamed = acquaintances.some(({ id, isNamed }) => id === person && isNamed);
    // Someone who travels with the player now is not after them, whatever was said before.
    const isWithPlayer = areCompanions(state, person, playerId);
    const ending = knownEnding(state, person, isNamed) ?? (isWithPlayer ? 'peace' : settledSince(state, person, last.time));
    return [{
      person,
      ...appearanceOf(someone(state, person)),
      name: isNamed ? someone(state, person).name : null,
      ...seen,
      wrong: last.wrong,
      said: {
        victim: mine.findLast((one) => one.said?.victim)?.said?.victim ?? null,
        place: mine.findLast((one) => one.said?.place)?.said?.place ?? null,
        wasTold: mine.some((one) => one.said?.wasTold),
      },
      accusedAt: first.time,
      lastAccusedAt: last.time,
      warningIds: warnings.flatMap((warning, id) => (personOf(state, warning) === person ? [id] : [])),
      isOver: ending !== null,
      ending,
    }];
  });
}

/** As the player would see them, so that they can be known by it from what others say. */
export const looksNow = (state: GameState, one: Contestant): Inquiry['looks'] =>
  ({ ...appearanceOf(one), condition: conditionOf(one), weapon: weaponSeenOn(someone(state, state.playerId), one) });
