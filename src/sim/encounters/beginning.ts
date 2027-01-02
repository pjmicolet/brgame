import { interrupt } from '../actions.ts';
import { isStarving } from '../condition.ts';
import { foodOf, isAsleep, npcOf, type Npc } from '../factors.ts';
import { accusationOf, calledBy, detailsOf } from '../facts.ts';
import { record } from '../groups.ts';
import { deed } from '../melee.ts';
import { personIn } from '../player-goals.ts';
import { accuse } from '../revenge/words.ts';
import { impress } from '../social/impressions.ts';
import { keepAway, weighJoining } from '../social/joining.ts';
import { fighterIn, matesOf, sideOf } from '../sides.ts';
import type { ContestantId, Direction, DraftState, EncounterStart, Fight, GameEvent, GameState } from '../types.ts';
import { giveWarning, noteLooks, wantsToWarn } from '../warnings.ts';
import { change, encounterIn, npcIn, playerIn, tell } from './basics.ts';

interface Greeting {
  text?: string;
  /** Index into `GameState.warnings`. */
  warning?: number;
}

export function begin(draft: DraftState, otherId: ContestantId, how: EncounterStart, isUnseen = false): GameEvent[] {
  const heading = headingOf(draft);
  const events = interruptPlayer(draft);
  const cameToTalk = how === 'they-approached';
  draft.encounter = { other: otherId, stage: 'spotted', isWatched: false, cameToTalk, asked: [], fight: null, ...(heading && { heading }) };
  if (how !== 'you-noticed') face(draft);
  const asksForFood = cameToTalk && isBegging(npcIn(draft, otherId), draft);
  const isQuiet = how === 'you-noticed' || how === 'they-attacked' || how === 'you-caught-up' || how === 'they-threatened';
  const greeting = isQuiet ? {} : greet(draft, otherId);
  return [...events, tell(draft, otherId, { type: 'encounter', how, asksForFood, ...greeting, ...(isUnseen && { isUnseen }) })];
}

/** The way the player is walking outdoors, or was until this moment. */
function headingOf(state: DraftState): Direction | undefined {
  const action = playerIn(state).activity?.action;
  if (action) return action.type === 'move' ? action.direction : undefined;
  return state.heading?.time === state.time ? state.heading.direction : undefined;
}

export function interruptPlayer(draft: DraftState): GameEvent[] {
  const player = playerIn(draft);
  if (!player.activity) return [];
  const { contestant, ...gain } = interrupt(player, draft.time);
  draft.contestants[player.id] = contestant;
  return [{ type: 'interrupted', contestantId: player.id, action: player.activity.action.type, ...gain }];
}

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

export function stopForPlayer(draft: DraftState, id: ContestantId): void {
  impress(draft, id, draft.playerId);
  draft.contestants[id] = interrupt(personIn(draft, id), draft.time).contestant;
}

const isBegging = (me: Npc, { time }: GameState): boolean => foodOf(me) === 0 && isStarving(me, time);

/** Someone has noticed the player, who has no idea. */
export function considerPlayer(draft: DraftState, id: ContestantId): GameEvent[] {
  const me = npcIn(draft, id);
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

/** Those who are still too weak for revenge do not accuse. */
export function greet(draft: DraftState, id: ContestantId): Greeting {
  const isReady = npcOf(draft, id)?.mind.revenge?.stage !== 'recovering';
  const words = isReady ? speakUp(draft, id) : {};
  return words.text === undefined ? callOut(draft, id) : words;
}

export function speakUp(draft: DraftState, id: ContestantId): Greeting {
  if (!accuse(draft, id)) return {};
  const said = detailsOf(draft, id);
  const text = accusationOf(draft, id);
  if (text === null) return {};
  // The accusation that was added just now.
  draft.accusations = draft.accusations.map((one, i, all) => (i === all.length - 1 ? { ...one, text, said } : one));
  noteLooks(draft, id);
  return { text };
}

function callOut(draft: DraftState, id: ContestantId): Greeting {
  const wish = wantsToWarn(draft, id);
  if (!wish) return {};
  const { warning } = giveWarning(draft, id, wish.inquiry);
  record(draft, id, 'warned', [draft.playerId], wish.reasons);
  change(draft, { called: warning, cameToTalk: true });
  return { warning, text: calledBy(draft, id, warning) };
}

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
