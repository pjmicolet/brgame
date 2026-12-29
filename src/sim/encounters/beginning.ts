import { interrupt } from '../actions.ts';
import { isStarving } from '../condition.ts';
import { foodOf, isAsleep, npcOf, type Npc } from '../factors.ts';
import { accusationOf, calledBy, detailsOf } from '../facts.ts';
import { record } from '../groups.ts';
import { deed } from '../melee.ts';
import { accuse } from '../revenge.ts';
import { fighterIn, matesOf, sideOf } from '../sides.ts';
import { impress, keepAway, weighJoining } from '../social.ts';
import type { Contestant, ContestantId, DraftState, EncounterStart, Fight, GameEvent, GameState } from '../types.ts';
import { giveWarning, noteLooks, wantsToWarn } from '../warnings.ts';
import { change, encounterIn, playerIn, tell } from './basics.ts';

/** How an encounter or a fight begins, and what the other person says to start with. */

interface Greeting {
  text?: string;
  /** Index into `GameState.warnings`. */
  warning?: number;
}

/** Put someone in front of the player, who has to stop what they are doing. */
export function begin(draft: DraftState, otherId: ContestantId, how: EncounterStart, isUnseen = false): GameEvent[] {
  const events = interruptPlayer(draft);
  const cameToTalk = how === 'they-approached';
  draft.encounter = { other: otherId, stage: 'spotted', isWatched: false, cameToTalk, asked: [], fight: null };
  if (how !== 'you-noticed') face(draft);
  const asksForFood = cameToTalk && isBegging(npcOf(draft, otherId) as Npc, draft);
  const isQuiet = how === 'you-noticed' || how === 'they-attacked' || how === 'you-caught-up';
  const greeting = isQuiet ? {} : greet(draft, otherId);
  return [...events, tell(draft, otherId, { type: 'encounter', how, asksForFood, ...greeting, ...(isUnseen && { isUnseen }) })];
}

function interruptPlayer(draft: DraftState): GameEvent[] {
  const player = playerIn(draft);
  if (!player.activity) return [];
  const { contestant, ...gain } = interrupt(player, draft.time);
  draft.contestants[player.id] = contestant;
  return [{ type: 'interrupted', contestantId: player.id, action: player.activity.action.type, ...gain }];
}

/** From here on both of them know of each other, and the other one has stopped as well. */
export function face(draft: DraftState): void {
  const { other } = encounterIn(draft);
  const { playerId } = draft;
  draft.meetings = draft.meetings.map((meeting) =>
    meeting.between.includes(playerId) && meeting.between.includes(other)
      ? { ...meeting, aware: meeting.between }
      : meeting,
  );
  stopForPlayer(draft, other);
  change(draft, { stage: 'face-off' });
}

/** Someone takes in who the player is, and leaves off what they were doing. */
export function stopForPlayer(draft: DraftState, id: ContestantId): void {
  impress(draft, id, draft.playerId);
  draft.contestants[id] = interrupt(draft.contestants[id] as Contestant, draft.time).contestant;
}

const isBegging = (me: Npc, { time }: GameState): boolean => foodOf(me) === 0 && isStarving(me, time);

/** Someone has noticed the player, who has no idea. They may come over, or keep to themselves. */
export function considerPlayer(draft: DraftState, id: ContestantId): GameEvent[] {
  const me = npcOf(draft, id) as Npc;
  const player = playerIn(draft);
  if (isAsleep(player)) return [];
  const needsFood = isBegging(me, draft);
  const wish = weighJoining(me, [player], draft.time);
  if (!wish.isYes && !needsFood) {
    keepAway(draft, id, player.id, wish.reasons);
    return [];
  }
  record(draft, id, 'approached', [player.id], needsFood ? [{ type: 'need', need: 'no-food' }] : wish.reasons);
  return begin(draft, id, 'they-approached');
}

/** What someone says who does not attack: an accusation, or else a warning. Those who are still too weak for revenge do not accuse. */
export function greet(draft: DraftState, id: ContestantId): Greeting {
  const isReady = npcOf(draft, id)?.mind.revenge?.stage !== 'recovering';
  const words = isReady ? speakUp(draft, id) : {};
  return words.text === undefined ? callOut(draft, id) : words;
}

/** Someone who is after the player says so to their face, if they have not only just done so. */
export function speakUp(draft: DraftState, id: ContestantId): Greeting {
  if (!accuse(draft, id)) return {};
  const said = detailsOf(draft, id);
  // The accusation that was added just now.
  draft.accusations = draft.accusations.map((one, i, all) => (i === all.length - 1 ? { ...one, said } : one));
  noteLooks(draft, id);
  const text = accusationOf(draft, id);
  return text === null ? {} : { text };
}

/** Someone warns the player as they meet, without being asked. The player can talk to them after that, or go. */
function callOut(draft: DraftState, id: ContestantId): Greeting {
  const wish = wantsToWarn(draft, id);
  if (!wish) return {};
  const { warning } = giveWarning(draft, id, wish.inquiry);
  record(draft, id, 'warned', [draft.playerId], wish.reasons);
  change(draft, { called: warning, cameToTalk: true });
  return { warning, text: calledBy(draft, id, warning) };
}

/** What there is to tell at the start of a fight. */
export function opening(draft: DraftState, otherId: ContestantId, fight: Fight, words: Greeting = {}): GameEvent[] {
  const { playerId } = draft;
  const { between, isSurprise } = fight;
  const by = sideOf(fight, playerId) === 0 ? 'you' : 'them';
  const objecting = [playerId, ...matesOf(fight, playerId)].filter((id) => fighterIn(fight, id)?.isAgainst);
  return [
    tell(draft, otherId, { type: 'fight-started', by, isSurprise, ...words, ...(fight.melee && { between }) }),
    ...objecting.map((id) => deed(draft, fight, id, { deed: 'objects', target: between[0] })),
  ];
}
