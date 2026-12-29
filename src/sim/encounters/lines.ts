import { askToJoin, effectOf, insist, lineFor, moveFeelings, nodeOf, treeOf, weighEnough, weighLettingGo } from '../conversation.ts';
import { INTRODUCTIONS, PRESENTATIONS } from '../dialogue/remarks.ts';
import type { Join, Line, Says } from '../dialogue/types.ts';
import { npcOf, type Npc } from '../factors.ts';
import { bestFit, factsOf, fill, insistenceWith, knowledgeOf, preyOf, word, type Whereabouts } from '../facts.ts';
import { actOnGoal, pointTo } from '../goals.ts';
import { partyOf, record } from '../groups.ts';
import { undergo } from '../lives.ts';
import { answerHunter, askPlayer, wantsToAsk } from '../revenge.ts';
import type { Contestant, ContestantId, DraftState, Feeling, GameEvent, GameState, Reason, Talk, TalkOutcome } from '../types.ts';
import { admit, giveWarning, warningFrom } from '../warnings.ts';
import { ask, askMissing } from './answers.ts';
import { change, conversationIn, encounterIn, tell } from './basics.ts';
import { giveFood, giveWeapon } from './sharing.ts';
import { finishTalk } from './talk.ts';

/** What the player says in a conversation, what that does, and where it leads. The texts are in `dialogue/`. */

/** The player says one of the lines on offer, and the other person answers. */
export function say(draft: DraftState, lineId: string): GameEvent[] {
  const { other, talk: before } = conversationIn(draft);
  const line = lineFor(draft, lineId) as Line;
  const text = fill(line.text, draft, other, before);
  const by = effectOf(draft, other, line, before);
  moveFeelings(draft, other, by);
  change(draft, { talk: { ...before, said: [...before.said, line.id], moved: sumOf(before.moved, by) } });
  const happened = doAsSaid(draft, line);

  const { ending, ...reaction } = react(draft, line, by);
  const talk = { ...conversationIn(draft).talk, ...reaction };
  change(draft, { talk });
  const says = word(nodeOf(talk).says, draft, other, talk);
  // They take in a death once they have answered.
  if (line.does === 'tell-death') hearOfDeath(draft, other);
  const after = ending ? bringToEnd(draft, ending) : [];
  const names = after.flatMap((event) => (event.type === 'told-name' ? [introduce(draft, other, event.otherId)] : []));
  const reply = [says, ...names].join(' ');
  return [tell(draft, other, { type: 'said', line: line.id, text, reply }), ...happened, ...after];
}

const sumOf = (a: Feeling, b: Feeling): Feeling => ({
  affection: a.affection + b.affection,
  trust: a.trust + b.trust,
  fear: a.fear + b.fear,
});

// What a line does

/** What the player does by saying a line, apart from how it makes the other person feel. */
function doAsSaid(draft: DraftState, { id: lineId, does }: Line): GameEvent[] {
  const { other, talk } = conversationIn(draft);
  switch (does) {
    case undefined:
    case 'tell-death': // See `say`.
      return [];
    case 'ask-name':
    case 'ask-seen':
      return [ask(draft, does)];
    case 'ask-missing':
      return [tell(draft, other, askMissing(draft, npcOf(draft, other) as Npc))];
    case 'give-food':
      return [giveFood(draft, other)];
    case 'give-weapon':
      return [giveWeapon(draft, other)];
    case 'ask-answer':
      if (talk.news && talk.news !== 'refused' && talk.news.kind === 'hunter') admit(draft, talk.news.warning);
      return [];
    case 'deny-prey':
      answerHunter(draft, other, 'not-seen');
      return [];
    case 'keep-prey':
      answerHunter(draft, other, null);
      return [];
    case 'tell-prey':
      tellPrey(draft, other);
      return [];
    case 'tell-sighting':
      tellSighting(draft, other, lineId);
      return [];
    default: {
      const { goal, events } = actOnGoal(draft, other, does);
      change(draft, { talk: { ...conversationIn(draft).talk, goal } });
      return events;
    }
  }
}

/** The player has told someone who is after another where that person is or was. */
function tellPrey(draft: DraftState, id: ContestantId): void {
  const prey = preyOf(npcOf(draft, id) as Npc, draft.playerId) as ContestantId;
  const { how, position, time } = knowledgeOf(draft, prey) as Whereabouts;
  if (how !== 'with-you') answerHunter(draft, id, { how, position, time, isDead: how === 'killed' });
}

/** The player has told them where the person they are seeking is or was. */
function tellSighting(draft: DraftState, id: ContestantId, line: string): void {
  const { target } = (npcOf(draft, id) as Npc).mind.goal;
  const known = target === null ? null : knowledgeOf(draft, target);
  // The same news a second time is no news.
  if (target === null || !known || draft.talks.some((one) => one.with === id && one.said.includes(line))) return;
  record(draft, draft.playerId, 'brought-word', [id, target], [], { news: known.how });
  pointTo(draft, id, known.position);
}

/** The player has told them that the person they are seeking is dead. */
function hearOfDeath(draft: DraftState, id: ContestantId): void {
  const { target } = (npcOf(draft, id) as Npc).mind.goal;
  if (target !== null) undergo(draft, id, 'death', target);
}

// Where a line leads

interface Reaction extends Pick<Talk, 'node' | 'obstacle' | 'insisted'>, Partial<Pick<Talk, 'moved' | 'news'>> {
  /** Null if the conversation goes on. */
  ending: TalkEnding | null;
}

/** What is left to do once they have answered. */
interface TalkEnding {
  outcome: TalkOutcome;
  reasons?: readonly Reason[];
  /** Makes them one group. Only there if they join. */
  join?: (() => void) | null;
}

/** Where a line leads, now that it has been said. */
function react(draft: DraftState, { to }: Line, by: Feeling): Reaction {
  const { other, talk } = conversationIn(draft);
  const me = npcOf(draft, other) as Npc;
  if (typeof to !== 'string') {
    if ('joins' in to) return askAlong(draft, to);
    const ending = weighLettingGo(draft, me, talk);
    return { node: to[ending.outcome], obstacle: null, ending };
  }
  const enough = weighEnough(draft, me, talk, by);
  if (enough) return { node: treeOf(talk)[enough.outcome] as string, obstacle: null, ending: enough };
  const detour = bringUp(draft, to);
  if (detour) return { ...detour, obstacle: null, ending: null };
  const next = nodeOf({ ...talk, node: to });
  return { node: to, obstacle: null, ending: 'end' in next ? { outcome: next.end } : null };
}

/** The player has asked them to come along, for the first time in a while or not. */
function askAlong(draft: DraftState, to: Join): Reaction {
  const { other, talk } = conversationIn(draft);
  if (!insistenceWith(draft, other).isInsisting) {
    const { outcome, obstacle, join } = askToJoin(draft, other, talk);
    return { node: to[outcome], obstacle, ending: { outcome, join } };
  }
  const { outcome, obstacle, join, insisted, by, reasons } = insist(draft, other, talk);
  const node = outcome === 'joins' || outcome === 'refuses' ? to[outcome] : (treeOf(talk)[outcome] as string);
  return { node, obstacle, insisted, moved: sumOf(talk.moved, by), ending: { outcome, reasons, join } };
}

/** Something that they would rather talk about than what the player has just said, which leads to `to`. */
function bringUp(draft: DraftState, to: string): Pick<Reaction, 'node' | 'news'> | null {
  const { other, asked, talk } = conversationIn(draft);
  const { news } = talk;
  const ways = treeOf(talk).detours?.[to];
  if (!ways) return null;
  // They were asked, and this is the answer.
  if (asked.includes('ask-seen') && news && news !== 'refused' && news.kind === 'hunter') return { node: ways.warning };
  const { manner, likes } = factsOf(draft, other, talk);
  const warning = manner === 'friendly' || likes === 'high' ? warningFrom(draft, other) : null;
  if (warning !== null) return { node: ways.warning, news: giveWarning(draft, other, warning) };
  if (ways.asks === undefined || !wantsToAsk(draft, other, draft.playerId)) return null;
  askPlayer(draft, other);
  return { node: ways.asks };
}

// Joining, and the end

function bringToEnd(draft: DraftState, { outcome, reasons, join }: TalkEnding): GameEvent[] {
  const names = join ? comeAlong(draft, encounterIn(draft).other, join) : [];
  return [...names, ...finishTalk(draft, outcome, reasons)];
}

/** Make them one group. Those whose names the player did not know give them, the one who was asked first. */
function comeAlong(draft: DraftState, id: ContestantId, join: () => void): GameEvent[] {
  const { playerId, acquaintances } = draft;
  join();
  const isNew = (one: ContestantId) => one !== playerId && !acquaintances.some((known) => known.id === one && known.isNamed);
  return partyOf(draft, playerId)
    .filter(isNew)
    .sort((a, b) => Number(b === id) - Number(a === id))
    .map((one) => tell(draft, one, { type: 'told-name', name: (draft.contestants[one] as Contestant).name }));
}

/** How someone who joins the player gives their own name, or that of a companion. */
function introduce(state: GameState, speaker: ContestantId, who: ContestantId): string {
  const { text } = bestFit(speaker === who ? INTRODUCTIONS : PRESENTATIONS, factsOf(state, speaker, null)) as Says;
  return fill(text, state, who, null);
}
