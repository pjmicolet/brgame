import type { ContestantId, HarbourRoomKind, ItemType, Ticks } from './world.ts';

/** Which of the soldiers of the harbour, from 0. They are not contestants. */
export type SoldierId = number;

export interface HarbourState {
  /** Health each has lost. Nothing for those who are unhurt. */
  wounds: Readonly<Record<SoldierId, number>>;
  /** The last one, over or not. */
  alarm: Alarm | null;
}

export interface Alarm {
  /** Where the player's group was last seen, and since when the soldiers are on their way there. */
  room: number;
  since: Ticks;
  /** Where each soldier was at `since`. */
  from: readonly number[];
  until: Ticks;
}

export interface HarbourView {
  isAlarm: boolean;
  /** Whether `watch-soldiers` is possible. */
  canWatch: boolean;
  /** Those the player can see: all from the dunes, elsewhere only those in the same room. */
  soldiers: readonly { id: SoldierId; room: number; roomKind: HarbourRoomKind; isHurt: boolean }[];
}

export interface BoatView {
  hasFuel: boolean;
  hasBattery: boolean;
  /** The player's included. */
  seats: number;
  /** The player's own collar is live, which kills them at sea. */
  isFatal: boolean;
  companions: readonly BoatCompanion[];
}

export type BoatCompanion = { id: ContestantId } & (
  | { canCome: true }
  | { canCome: false; whyNot: 'far' | 'asleep' | 'live-collar' }
);

export interface SoldierMove {
  soldier: SoldierId;
  from: HarbourRoomKind;
  to: HarbourRoomKind;
  time: Ticks;
}

/** What the player goes through with soldiers. `who`, `target` and `by` are the player or a companion. */
export type HarbourEvent =
  | { type: 'watched-soldiers'; moves: readonly SoldierMove[] }
  | { type: 'soldier-noticed'; soldier: SoldierId; who: ContestantId }
  /** Missed if the damage is null. `died` or `companion` follows if it was deadly. */
  | { type: 'soldier-shot'; soldier: SoldierId; target: ContestantId; damage: number | null }
  | {
      type: 'soldier-struck';
      soldier: SoldierId;
      by: ContestantId;
      weapon: ItemType | null;
      result: 'missed' | 'light' | 'solid' | 'heavy';
      isEmpty: boolean;
    }
  | { type: 'soldier-killed'; soldier: SoldierId; by: ContestantId }
  | { type: 'alarm-over' }
  /** `ended` follows, after `died` if the player's collar was live. */
  | { type: 'left-by-boat'; with: readonly ContestantId[] };
