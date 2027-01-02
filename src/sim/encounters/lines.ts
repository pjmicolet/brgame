import { required } from '../assert.ts';
import { addFeelings, askToJoin, effectOf, insist, lineFor, moveFeelings, nodeOf, treeOf, weighEnough, weighLettingGo } from '../conversation.ts';
import { targetOf } from '../own-goals.ts';
import { INTRODUCTIONS, PRESENTATIONS } from '../dialogue/remarks.ts';
import type { Join, Line } from '../dialogue/types.ts';
import { bestFit, factsOf, fill, insistenceWith, knowledgeOf, preyOf, word } from '../facts.ts';
import { actOnGoal, pointTo } from '../goals.ts';
import { partyOf, record } from '../groups.ts';
import { undergo } from '../lives.ts';
import { personIn } from '../player-goals.ts';
import { askWhatIsWrong } from '../plotting.ts';
import { answerHunter, askPlayer, wantsToAsk } from '../revenge/asking.ts';
import type { ContestantId, DraftState, Feeling, GameEvent, GameState, Reason, Talk, TalkOutcome } from '../types.ts';
import { admit, giveWarning, warningFrom } from '../warnings.ts';
import { ask, askMissing } from './answers.ts';
import { change, conversationIn, encounterIn, npcIn, tell } from './basics.ts';
import { giveFood, giveWeapon } from './sharing.ts';
import { finishTalk } from './talk.ts';

export function say(draft: DraftState, lineId: string): GameEvent[] {
  const { other, talk: before } = conversationIn(draft);
  const line = required(lineFor(draft, lineId), `The player cannot say '${lineId}' to ${other}`);
  const text = fill(line.text, draft, other, before);
  const by = effectOf(draft, other, line, before);
  moveFeelings(draft, other, by);
  change(draft, { talk: { ...before, said: [...before.said, line.id], moved: addFeelings(before.moved, by) } });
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

// What a line does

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
      return [tell(draft, other, askMissing(draft, npcIn(draft, other)))];
    case 'give-food':
      return [giveFood(draft, other)];
    case 'give-weapon':
      return [giveWeapon(draft, other)];
    case 'ask-what-is-wrong':
      askWhatIsWrong(draft, other);
      return [];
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

function tellPrey(draft: DraftState, id: ContestantId): void {
  const prey = required(preyOf(npcIn(draft, id), draft.playerId), `Contestant ${id} is after nobody else`);
  const { how, position, time } = required(knowledgeOf(draft, prey), `The player knows nothing of ${prey}, whom ${id} is after`);
  if (how !== 'with-you') answerHunter(draft, id, { how, position, time, isDead: how === 'killed' });
}

function tellSighting(draft: DraftState, id: ContestantId, line: string): void {
  const target = targetOf(npcIn(draft, id).mind);
  const known = target === null ? null : knowledgeOf(draft, target);
  // The same news a second time is no news.
  if (target === null || !known || draft.talks.some((one) => one.with === id && one.said.includes(line))) return;
  record(draft, draft.playerId, 'brought-word', [id, target], [], { news: known.how });
  pointTo(draft, id, known.position);
}

function hearOfDeath(draft: DraftState, id: ContestantId): void {
  const target = targetOf(npcIn(draft, id).mind);
  if (target !== null) undergo(draft, id, 'death', target, { how: 'told' });
}

// Where a line leads

interface Reaction extends Pick<Talk, 'node' | 'obstacle' | 'insisted'>, Partial<Pick<Talk, 'moved' | 'news'>> {
  /** Null if the conversation goes on. */
  ending: TalkEnding | null;
}

interface TalkEnding {
  outcome: TalkOutcome;
  reasons?: readonly Reason[];
  /** Makes them one group. Only there if they join. */
  join?: (() => void) | null;
}

function react(draft: DraftState, { to }: Line, by: Feeling): Reaction {
  const { other, talk } = conversationIn(draft);
  const me = npcIn(draft, other);
  if (typeof to !== 'string') {
    if ('joins' in to) return askAlong(draft, to);
    const ending = weighLettingGo(draft, me, talk);
    const nodes: Partial<Record<TalkOutcome, string>> = to;
    return { node: required(nodes[ending.outcome], `No words for ${ending.outcome} in the ${talk.tree} dialogue`), obstacle: null, ending };
  }
  const enough = weighEnough(draft, me, talk, by);
  if (enough) return { node: nodeFor(talk, enough.outcome), obstacle: null, ending: enough };
  const detour = bringUp(draft, to);
  if (detour) return { ...detour, obstacle: null, ending: null };
  const next = nodeOf({ ...talk, node: to });
  return { node: to, obstacle: null, ending: 'end' in next ? { outcome: next.end } : null };
}

const nodeFor = (talk: Talk, outcome: 'attacks' | 'leaves'): string =>
  required(treeOf(talk)[outcome], `Nobody ${outcome} in the ${talk.tree} dialogue`);

function askAlong(draft: DraftState, to: Join): Reaction {
  const { other, talk } = conversationIn(draft);
  if (!insistenceWith(draft, other).isInsisting) {
    const { outcome, obstacle, join } = askToJoin(draft, other, talk);
    return { node: to[outcome], obstacle, ending: { outcome, join } };
  }
  const { outcome, obstacle, join, insisted, by, reasons } = insist(draft, other, talk);
  const node = outcome === 'joins' || outcome === 'refuses' ? to[outcome] : nodeFor(talk, outcome);
  return { node, obstacle, insisted, moved: addFeelings(talk.moved, by), ending: { outcome, reasons, join } };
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

/** Those whose names the player did not know give them, the one who was asked first. */
function comeAlong(draft: DraftState, id: ContestantId, join: () => void): GameEvent[] {
  const { playerId, acquaintances } = draft;
  join();
  const isNew = (one: ContestantId) => one !== playerId && !acquaintances.some((known) => known.id === one && known.isNamed);
  return partyOf(draft, playerId)
    .filter(isNew)
    .sort((a, b) => Number(b === id) - Number(a === id))
    .map((one) => tell(draft, one, { type: 'told-name', name: personIn(draft, one).name }));
}

function introduce(state: GameState, speaker: ContestantId, who: ContestantId): string {
  const says = bestFit(speaker === who ? INTRODUCTIONS : PRESENTATIONS, factsOf(state, speaker, null));
  return fill(required(says, `Contestant ${speaker} has no words to introduce ${who}`).text, state, who, null);
}
