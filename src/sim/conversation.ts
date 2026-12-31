import { appearanceOf } from './appearance.ts';
import { CONFIG } from './config.ts';
import { COMPANION } from './dialogue/companion.ts';
import { HUNTER } from './dialogue/hunter.ts';
import { HUNTER_AGAIN } from './dialogue/hunter-again.ts';
import { CLEAR_HINTS, NO_HINT, VAGUE_HINTS, type Mood } from './dialogue/remarks.ts';
import { STRANGER } from './dialogue/stranger.ts';
import type { Facts, Line, Node, Tree } from './dialogue/types.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { applies, bestFit, factsOf, fill, insistenceWith, mannerOf, preyOf, stateOf, word } from './facts.ts';
import { areCompanions, partyOf, record, updateMind } from './groups.ts';
import { because, fromTrait, type Factor, type Verdict } from './judge.ts';
import { answerOf, goalAbout, isNamed } from './player-goals.ts';
import { nextInt } from './rng.ts';
import { recentDeath } from './feelings.ts';
import { weighFighting, weighPeace } from './revenge/words.ts';
import { impress } from './social/impressions.ts';
import { joinUp, kinAmong, weighJoining } from './social/joining.ts';
import { leave, weighStaying } from './social/leaving.ts';
import { weighTalking } from './talking.ts';
import type {
  Contestant,
  ContestantId,
  ConversationView,
  DraftState,
  Encounter,
  Feeling,
  GameState,
  Reason,
  Talk,
  TalkOutcome,
} from './types.ts';
import { weighAttacking } from './violence.ts';

/**
 * Conversations: where the player is in a tree of dialogue, and what the other person makes of it.
 * The texts are in `dialogue/`. What a line does and where it leads is in
 * encounters/lines.ts, and how a conversation ends in encounters/talk.ts.
 */

const RULES = CONFIG.encounters.conversation;
const TREES: Readonly<Record<Talk['tree'], Tree>> = { stranger: STRANGER, companion: COMPANION, hunter: HUNTER, 'hunter-again': HUNTER_AGAIN };
const UNMOVED: Feeling = { affection: 0, trust: 0, fear: 0 };

export const treeOf = ({ tree }: Talk): Tree => TREES[tree];
export const isAboutRevenge = ({ tree }: Talk): boolean => tree === 'hunter' || tree === 'hunter-again';
export const nodeOf = (talk: Talk): Node => treeOf(talk).nodes[talk.node] as Node;

export const newTalk = (tree: Talk['tree']): Talk => ({
  tree,
  node: TREES[tree].start,
  said: [],
  moved: UNMOVED,
  news: null,
  obstacle: null,
});

/** Every line that the player could say now. Not all of them may be shown. */
function linesFor(state: GameState, { other, talk }: Encounter): readonly Line[] {
  if (!talk) return [];
  const node = nodeOf(talk);
  if (!('lines' in node)) return [];
  const facts = factsOf(state, other, talk);
  return linesThatApply(node.lines, facts);
}

export const linesThatApply = (lines: readonly Line[], facts: Facts): readonly Line[] =>
  lines.filter((line) => applies(line.if, facts));

/** Null if there is no such line, or it does not apply. */
export function lineFor(state: GameState, id: unknown): Line | null {
  return (state.encounter && linesFor(state, state.encounter).find((line) => line.id === id)) ?? null;
}

export const canSay = (state: GameState, id: unknown): boolean => lineFor(state, id) !== null;

/** Null unless the player is talking to someone. */
export function conversationView(state: GameState): ConversationView | null {
  const { encounter } = state;
  if (!encounter?.talk) return null;
  const { other, talk } = encounter;
  return {
    otherId: other,
    isCompanion: talk.tree === 'companion',
    says: word(nodeOf(talk).says, state, other, talk),
    hint: hintFor(state, other, talk),
    lines: linesFor(state, encounter)
      .slice(0, RULES.mostLines)
      .map(({ id, text }) => ({ id, text: fill(text, state, other, talk) })),
    exchanges: talk.said.length,
    ...(talk.tree === 'stranger' && talk.node === 'asks' && askedAbout(state, other)),
  };
}

/** Whom someone asks the player about, by what they say of them, and whom the player knows that it might be. */
function askedAbout(state: GameState, asker: ContestantId): Pick<ConversationView, 'asksAbout'> {
  const { playerId, contestants, acquaintances } = state;
  const prey = preyOf(npcOf(state, asker) as Npc, playerId);
  if (prey === null) return {};
  const looks = appearanceOf(contestants[prey] as Contestant);
  const known = acquaintances.flatMap(({ id }) => {
    const one = contestants[id] as Contestant;
    const { sex, apparentAge } = appearanceOf(one);
    const isFitting = id !== asker && sex === looks.sex && apparentAge === looks.apparentAge;
    return isFitting ? [{ id, name: isNamed(state, id) ? one.name : null, isCompanion: areCompanions(state, id, playerId) }] : [];
  });
  return { asksAbout: { ...looks, known } };
}

// What it does to them

const sum = ({ affection, trust, fear }: Feeling): number => affection + trust - fear;
export const addFeelings = (a: Feeling, b: Feeling, percent = 100): Feeling => ({
  affection: a.affection + (b.affection * percent) / 100,
  trust: a.trust + (b.trust * percent) / 100,
  fear: a.fear + (b.fear * percent) / 100,
});
const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** How a line lands. Saying the same thing to someone again, in another conversation, does nothing, unless it `countsAgain`. */
export function effectOf(state: GameState, id: ContestantId, line: Line, talk: Talk): Feeling {
  if (!line.countsAgain && state.talks.some((one) => one.with === id && one.said.includes(line.id))) return UNMOVED;
  const options = line.feels === undefined ? [] : 'length' in line.feels ? line.feels : [line.feels];
  const { affection = 0, trust = 0, fear = 0 } = bestFit(options, factsOf(state, id, talk)) ?? {};
  return { affection, trust, fear };
}

/** Change how someone feels about the player for good. */
export function moveFeelings(draft: DraftState, id: ContestantId, by: Feeling): void {
  updateMind(draft, id, (mind) => ({
    ...mind,
    feelings: mind.feelings.map((feeling) => {
      if (feeling.toward !== draft.playerId) return feeling;
      const { affection, trust, fear } = addFeelings(feeling, by);
      return {
        ...feeling,
        affection: within(affection, -100, 100),
        trust: within(trust, -100, 100),
        fear: within(fear, 0, 100),
      };
    }),
  }));
}

/** Everything the player has said to them, which counts for less once it is a while ago. */
function saidTo(state: GameState, id: ContestantId, talk: Talk): Feeling {
  const earlier = state.talks.filter((one) => one.with === id);
  return earlier.reduce((total, { moved }) => addFeelings(total, moved, RULES.earlierPercent), talk.moved);
}

/** Whether to join a stranger who asks. What was said counts for a lot. */
export function weighAsking(state: GameState, me: Npc, talk: Talk, more: readonly Factor[] = []): Verdict {
  const { playerId } = state;
  const party = partyOf(state, playerId).map((id) => state.contestants[id] as Contestant);
  return weighJoining(me, party, state.time, [
    ...more,
    { points: RULES.askedByStranger, reason: because('asked-by-stranger', playerId) },
    { points: (sum(saidTo(state, me.id, talk)) * RULES.saidPercent) / 100, reason: because('what-was-said', playerId) },
    ...fromBeingSought(state, me, talk),
  ]);
}

/** The player can help them get to someone who is looking for them, and whom they want to see. */
function fromBeingSought(state: GameState, me: Npc, talk: Talk): Factor[] {
  const goal = goalAbout(state, me.id, talk);
  if (!goal || goal.target !== me.id || answerOf(goal) !== 'glad') return [];
  return [{ points: CONFIG.goals.toTheirOwn, reason: because('looked-for', goal.asker) }];
}

/** How much worse things have got since they began to talk. Below zero is better. */
const provocation = ({ moved }: Talk): number =>
  within((-sum(moved) * RULES.provokedPercent) / 100, -RULES.mostProvoked, RULES.mostProvoked);

const weighTurningOn = (state: GameState, me: Npc, talk: Talk): Verdict => {
  const { playerId } = state;
  const more: Factor = { points: provocation(talk), reason: because('what-was-said', playerId) };
  return weighAttacking(state, me, state.contestants[playerId] as Contestant, [more]);
};

function weighGoingOn(state: GameState, me: Npc, talk: Talk): Verdict {
  const { playerId, encounter, time } = state;
  const came = encounter?.cameToTalk ? RULES.cameToTalk : 0;
  return weighTalking(me, state.contestants[playerId] as Contestant, time, [
    { points: came, reason: because('no-harm-in-it', playerId) },
    { points: -provocation(talk), reason: because('what-was-said', playerId) },
  ]);
}

/** Whether someone who is after the player lets go of it, and what they do if not. */
export function weighLettingGo(
  state: GameState,
  me: Npc,
  talk: Talk,
): { outcome: 'peace' | 'attacks' | 'leaves' | 'gives-up'; reasons: readonly Reason[] } {
  const said = saidTo(state, me.id, talk);
  const peace = weighPeace(state, me, said);
  if (peace.isYes) return { outcome: 'peace', reasons: peace.reasons };
  if (talk.tree === 'hunter-again') {
    const fight = weighFighting(state, me, said);
    return { outcome: fight.isYes ? 'attacks' : 'gives-up', reasons: fight.reasons };
  }
  const { isYes, reasons } = weighTurningOn(state, me, talk);
  return isYes ? { outcome: 'attacks', reasons } : { outcome: 'leaves', reasons: peace.reasons };
}

/** Whether someone has had enough after a line that went down badly. Null if they go on talking. */
export function weighEnough(
  state: GameState,
  me: Npc,
  talk: Talk,
  by: Feeling,
): { outcome: 'attacks' | 'leaves'; reasons: readonly Reason[] } | null {
  const { attacks, leaves } = treeOf(talk);
  if (sum(by) >= 0) return null;
  if (attacks !== undefined) {
    const { isYes, reasons } = weighTurningOn(state, me, talk);
    if (isYes) return { outcome: 'attacks', reasons };
  }
  if (leaves !== undefined) {
    const { isYes, reasons } = weighGoingOn(state, me, talk);
    if (!isYes) return { outcome: 'leaves', reasons };
  }
  return null;
}

// Asking them to join

export interface Answer {
  outcome: 'joins' | 'not-yet' | 'refuses';
  reasons: readonly Reason[];
  obstacle: Talk['obstacle'];
  /** Makes them one group. Null if it came to nothing. */
  join: (() => void) | null;
}

/** Ask someone to join the player. It takes their own consent, and that of everyone concerned. */
export function askToJoin(draft: DraftState, id: ContestantId, talk: Talk, more: readonly Factor[] = []): Answer {
  const { playerId } = draft;
  const mine = partyOf(draft, playerId);
  let theirs = partyOf(draft, id);
  for (const other of mine) if (other !== playerId) impress(draft, id, other);
  const { isYes, score, reasons } = weighAsking(draft, npcOf(draft, id) as Npc, talk, more);
  if (!isYes) {
    const outcome = score >= RULES.notYetFrom ? 'not-yet' : 'refuses';
    record(draft, id, outcome === 'refuses' ? 'refused' : 'put-off', [playerId], reasons);
    return { outcome, reasons, obstacle: null, join: null };
  }
  const refuse = (obstacle: Talk['obstacle'], reason: Reason): Answer => {
    record(draft, id, 'refused', [playerId], [reason]);
    return { outcome: 'refuses', reasons: [reason], obstacle, join: null };
  };
  const { maxGroup } = CONFIG.social;
  if (mine.length + theirs.length > maxGroup) {
    // As among others, some leave their group for a partner or relative.
    if (mine.length >= maxGroup || !kinAmong(draft, id, playerId)?.includes(id)) return refuse('no-room', because('no-room', playerId));
    theirs = [id];
  }

  const why = new Map([[id, reasons]]);
  for (const [side, newcomers, obstacle] of [
    [theirs, mine, 'their-companion'],
    [mine, theirs, 'your-companion'],
  ] as const) {
    const isKin = (one: ContestantId) =>
      (draft.contestants[one] as Contestant).ties.some(
        (tie) => (tie.kind === 'family' || tie.kind === 'partner') && newcomers.includes(tie.with),
      );
    // Nobody can turn away the partner or family of someone on their own side.
    const decider = side.find((one) => isKin(one));
    for (const member of side) {
      const npc = npcOf(draft, member);
      if (!npc || member === id || isAsleep(npc)) continue;
      for (const newcomer of newcomers) impress(draft, member, newcomer);
      if (decider !== undefined && !isKin(member)) {
        why.set(member, [because('up-to-companion', decider)]);
        continue;
      }
      const others = newcomers.map((one) => draft.contestants[one] as Contestant);
      const verdict = weighJoining(npcOf(draft, member) as Npc, others, draft.time);
      if (!verdict.isYes) {
        record(draft, member, 'refused', newcomers, verdict.reasons);
        return refuse(obstacle, because('up-to-companion', member));
      }
      why.set(member, verdict.reasons);
    }
  }
  const join = () => {
    if (theirs.length === 1) leave(draft, id, 'parted', reasons);
    joinUp(draft, mine, theirs, why);
  };
  return { outcome: 'joins', reasons, obstacle: null, join };
}

// Insisting

/** After a warning, whether being asked yet again is enough for them to attack. */
function weighLashingOut(state: GameState, me: Npc, talk: Talk): Verdict {
  const { playerId } = state;
  const { attack, attackBoldPercent } = RULES.insisting;
  return weighAttacking(state, me, state.contestants[playerId] as Contestant, [
    { points: provocation(talk), reason: because('what-was-said', playerId) },
    { points: attack[mannerOf(me, state.time)], reason: because('kept-asking', playerId) },
    fromTrait(me.mind, 'bold', attackBoldPercent),
  ]);
}

/** Whether they stay where they are all the same, and only have nothing more to say. */
function weighBearingIt(state: GameState, me: Npc, talk: Talk): Verdict {
  const { playerId, time } = state;
  const { leave: urge, grieving } = RULES.insisting;
  const loss = recentDeath(me.mind, time);
  const grief: Reason = loss ? { type: 'memory', memory: 'death', of: loss.who, time: loss.time } : { type: 'outlook', outlook: me.mind.outlook };
  return weighTalking(me, state.contestants[playerId] as Contestant, time, [
    { points: urge, reason: because('kept-asking', playerId) },
    { points: -provocation(talk), reason: because('what-was-said', playerId) },
    ...(mannerOf(me, time) === 'grieving' ? [{ points: grieving, reason: grief }] : []),
  ]);
}

/** Being asked yet again is what set it off, even if other things weigh more. */
const dueToAsking = (reasons: readonly Reason[], playerId: ContestantId): readonly Reason[] => {
  const isTrigger = (reason: Reason) => reason.type === 'situation' && reason.situation === 'kept-asking';
  return reasons.some(isTrigger) ? reasons : [because('kept-asking', playerId), ...reasons.slice(0, -1)];
};

export interface Insistence extends Omit<Answer, 'outcome'> {
  outcome: 'joins' | 'refuses' | 'leaves' | 'attacks';
  insisted: NonNullable<Talk['insisted']>;
  /** What it did to how they feel about the player. */
  by: Feeling;
}

/**
 * Ask someone to join who has only just said no. The first time they warn the player, and after
 * that what they do depends on who they are. Now and then it wears someone down who was close to yes.
 */
export function insist(draft: DraftState, id: ContestantId, talk: Talk): Insistence {
  const { playerId } = draft;
  const { wornDownPercent, wornDown, feels, frightenedFeels } = RULES.insisting;
  const { isWarned } = insistenceWith(draft, id);
  const isWornDown = nextInt(draft.rng, 100) < wornDownPercent;
  const answer = askToJoin(draft, id, talk, isWornDown ? [{ points: wornDown, reason: because('kept-asking', playerId) }] : []);
  if (answer.outcome === 'joins') return { ...answer, outcome: 'joins', insisted: 'gave-in', by: UNMOVED };

  const by = mannerOf(npcOf(draft, id) as Npc, draft.time) === 'frightened' ? frightenedFeels : feels;
  moveFeelings(draft, id, by);
  if (!isWarned) return { ...answer, outcome: 'refuses', insisted: 'warned', by };
  const me = npcOf(draft, id) as Npc;
  const after = { ...talk, moved: addFeelings(talk.moved, by) };
  const attack = weighLashingOut(draft, me, after);
  if (attack.isYes) return { ...answer, outcome: 'attacks', reasons: dueToAsking(attack.reasons, playerId), insisted: 'again', by };
  const { isYes, reasons } = weighBearingIt(draft, me, after);
  return { ...answer, outcome: isYes ? 'refuses' : 'leaves', reasons: dueToAsking(reasons, playerId), insisted: 'again', by };
}

/** Keep how a conversation went. */
export function rememberTalk(draft: DraftState, id: ContestantId, talk: Talk, outcome: TalkOutcome): void {
  const { said, moved, insisted, obstacle } = talk;
  const revenge = isAboutRevenge(talk) ? npcOf(draft, id)?.mind.revenge : null;
  const isNo = outcome === 'not-yet' || outcome === 'refuses' || (insisted !== undefined && outcome !== 'joins');
  draft.talks = [
    ...draft.talks,
    {
      with: id, time: draft.time, outcome, said, moved,
      ...(revenge && { about: { since: revenge.since, kind: revenge.wrong.kind } }),
      ...('end' in nodeOf(talk) && { hadClosing: true as const }),
      ...(insisted !== undefined && { insisted }),
      ...(isNo && { then: stateOf(draft, id, obstacle !== null) }),
    },
  ];
}

// Reading them

/** Whether they look as if they might attack the player any moment. */
export function looksHostile(state: GameState, me: Npc, talk: Talk): boolean {
  if (talk.tree === 'companion') return false;
  if (isAboutRevenge(talk)) {
    return !isNearPeace(state, me, talk) && weighLettingGo(state, me, talk).outcome === 'attacks';
  }
  if (weighTurningOn(state, me, talk).score >= RULES.looksHostileFrom) return true;
  return insistenceWith(state, me.id).isWarned && weighLashingOut(state, me, talk).isYes;
}

const isNearPeace = (state: GameState, me: Npc, talk: Talk): boolean =>
  weighPeace(state, me, saidTo(state, me.id, talk)).score >= CONFIG.revenge.peace.tornFrom;

function moodOf(state: GameState, me: Npc, talk: Talk): Mood {
  if (looksHostile(state, me, talk)) return 'hostile';
  if (talk.tree === 'companion') {
    if (me.mind.plan) return 'going';
    const others = partyOf(state, me.id).filter((id) => id !== me.id);
    const { isYes } = weighStaying(me, others.map((id) => state.contestants[id] as Contestant), state.time);
    return isYes ? 'open' : 'torn';
  }
  if (isAboutRevenge(talk)) {
    if (!isNearPeace(state, me, talk)) return 'closed';
    return weighPeace(state, me, saidTo(state, me.id, talk)).isYes ? 'open' : 'torn';
  }
  const { isInsisting } = insistenceWith(state, me.id);
  const { score } = weighAsking(state, me, talk);
  if (score >= 0) return 'open';
  if (isInsisting) return factsOf(state, me.id, talk).fears === 'high' ? 'afraid' : 'closed';
  if (weighGoingOn(state, me, talk).score < RULES.looksAwayBelow) return 'going';
  if (factsOf(state, me.id, talk).fears === 'high') return 'afraid';
  return score >= RULES.notYetFrom ? 'torn' : 'closed';
}

const VAGUELY: Readonly<Record<Mood, keyof typeof VAGUE_HINTS>> = {
  open: 'well',
  torn: 'unsure',
  closed: 'unsure',
  afraid: 'badly',
  going: 'badly',
  hostile: 'badly',
};

function hintFor(state: GameState, id: ContestantId, talk: Talk): string {
  const { conversation } = (state.contestants[state.playerId] as Contestant).stats;
  if (conversation < RULES.vagueHintsFrom) return fill(NO_HINT, state, id, talk);
  const mood = moodOf(state, npcOf(state, id) as Npc, talk);
  const hints = conversation >= RULES.clearHintsFrom ? CLEAR_HINTS[mood] : VAGUE_HINTS[VAGUELY[mood]];
  return word(hints, state, id, talk);
}
