import { CONFIG } from './config.ts';
import { COMPANION } from './dialogue/companion.ts';
import { CLEAR_HINTS, NO_HINT, VAGUE_HINTS, type Mood } from './dialogue/remarks.ts';
import { STRANGER } from './dialogue/stranger.ts';
import type { Facts, Line, Node, Tree } from './dialogue/types.ts';
import { weighTalking } from './encounters.ts';
import { isAsleep, npcOf, type Npc } from './factors.ts';
import { applies, bestFit, factsOf, fill, word } from './facts.ts';
import { partyOf, record, updateMind } from './groups.ts';
import { because, type Factor, type Verdict } from './judge.ts';
import { impress, joinUp, kinAmong, leave, weighJoining, weighStaying } from './social.ts';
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
} from './types.ts';
import { weighAttacking } from './violence.ts';

/**
 * Conversations: where the player is in a tree of dialogue, and what the other person makes of it.
 * The texts are in `dialogue/`. What a conversation leads to is in encounters.ts.
 */

const RULES = CONFIG.encounters.conversation;
const TREES: Readonly<Record<Talk['tree'], Tree>> = { stranger: STRANGER, companion: COMPANION };
const UNMOVED: Feeling = { affection: 0, trust: 0, fear: 0 };

export const treeOf = ({ tree }: Talk): Tree => TREES[tree];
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
  lines.filter((line) => applies(line.if, facts) && (typeof line.to === 'string' || facts.askable));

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
  };
}

// What it does to them

const sum = ({ affection, trust, fear }: Feeling): number => affection + trust - fear;
const add = (a: Feeling, b: Feeling, percent = 100): Feeling => ({
  affection: a.affection + (b.affection * percent) / 100,
  trust: a.trust + (b.trust * percent) / 100,
  fear: a.fear + (b.fear * percent) / 100,
});
const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** How a line lands. Saying the same thing to someone again, in another conversation, does nothing. */
export function effectOf(state: GameState, id: ContestantId, line: Line, talk: Talk): Feeling {
  if (state.talks.some((one) => one.with === id && one.said.includes(line.id))) return UNMOVED;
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
      const { affection, trust, fear } = add(feeling, by);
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
  return earlier.reduce((total, { moved }) => add(total, moved, RULES.earlierPercent), talk.moved);
}

/** Whether to join a stranger who asks. What was said counts for a lot. */
export function weighAsking(state: GameState, me: Npc, talk: Talk): Verdict {
  const { playerId } = state;
  const party = partyOf(state, playerId).map((id) => state.contestants[id] as Contestant);
  return weighJoining(me, party, state.time, [
    { points: RULES.askedByStranger, reason: because('asked-by-stranger', playerId) },
    { points: (sum(saidTo(state, me.id, talk)) * RULES.saidPercent) / 100, reason: because('what-was-said', playerId) },
  ]);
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
export function askToJoin(draft: DraftState, id: ContestantId, talk: Talk): Answer {
  const { playerId } = draft;
  const mine = partyOf(draft, playerId);
  let theirs = partyOf(draft, id);
  for (const other of mine) if (other !== playerId) impress(draft, id, other);
  const { isYes, score, reasons } = weighAsking(draft, npcOf(draft, id) as Npc, talk);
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

// Reading them

function moodOf(state: GameState, me: Npc, talk: Talk): Mood {
  if (talk.tree === 'companion') {
    if (me.mind.plan) return 'going';
    const others = partyOf(state, me.id).filter((id) => id !== me.id);
    const { isYes } = weighStaying(me, others.map((id) => state.contestants[id] as Contestant), state.time);
    return isYes ? 'open' : 'torn';
  }
  if (weighTurningOn(state, me, talk).score >= RULES.looksHostileFrom) return 'hostile';
  const { score } = weighAsking(state, me, talk);
  if (score >= 0) return 'open';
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
