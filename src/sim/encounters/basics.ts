import { required } from '../assert.ts';
import { npcOf, type Npc } from '../factors.ts';
import { personIn } from '../player-goals.ts';
import type {
  Contestant,
  ContestantId,
  ConversationEvent,
  DraftState,
  Encounter,
  EncounterEvent,
  GameEvent,
  GameState,
  Talk,
} from '../types.ts';

/** Whether there is someone at the controls. */
export const isInteractive = ({ contestants, playerId }: GameState): boolean =>
  contestants[playerId]?.mind === null;

export const playerIn = (draft: DraftState): Contestant => personIn(draft, draft.playerId);

export const npcIn = (draft: DraftState, id: ContestantId): Npc => required(npcOf(draft, id), `Contestant ${id} is no NPC`);

export const encounterIn = ({ encounter, playerId }: DraftState): Encounter =>
  required(encounter, `Player ${playerId} is in no encounter`);

export function conversationIn(draft: DraftState): Encounter & { talk: Talk } {
  const encounter = encounterIn(draft);
  return { ...encounter, talk: required(encounter.talk, `Player ${draft.playerId} is not talking to ${encounter.other}`) };
}

export const change = (draft: DraftState, changes: Partial<Encounter>): void => {
  draft.encounter = { ...encounterIn(draft), ...changes };
};

export const IN_FIGHT = { isWatched: true, cameToTalk: false, asked: [] } as const;

/** An event without the two people it is about. */
export type Told<T = EncounterEvent | ConversationEvent> = T extends EncounterEvent | ConversationEvent ? Omit<T, 'otherId'> : never;

export const tell = ({ playerId }: DraftState, otherId: ContestantId, told: Told): GameEvent =>
  ({ contestantId: playerId, otherId, ...told }) as GameEvent;
