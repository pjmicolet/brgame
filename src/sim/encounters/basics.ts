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

/** What everything about encounters of the player shares. */

/** Whether there is someone at the controls. */
export const isInteractive = ({ contestants, playerId }: GameState): boolean =>
  contestants[playerId]?.mind === null;

export const playerIn = (draft: DraftState): Contestant => draft.contestants[draft.playerId] as Contestant;

/** Only for when there is an encounter. */
export const encounterIn = (draft: DraftState): Encounter => draft.encounter as Encounter;

/** Only for when the player is talking to someone. */
export const conversationIn = (draft: DraftState) => draft.encounter as Encounter & { talk: Talk };

export const change = (draft: DraftState, changes: Partial<Encounter>): void => {
  draft.encounter = { ...encounterIn(draft), ...changes };
};

/** What an encounter is like once it has come to blows. */
export const IN_FIGHT = { isWatched: true, cameToTalk: false, asked: [] } as const;

/** An event without the two people it is about. */
export type Told<T = EncounterEvent | ConversationEvent> = T extends EncounterEvent | ConversationEvent ? Omit<T, 'otherId'> : never;

/** Wrap what happened between the player and someone as an event. */
export const tell = ({ playerId }: DraftState, otherId: ContestantId, told: Told): GameEvent =>
  ({ contestantId: playerId, otherId, ...told }) as GameEvent;
