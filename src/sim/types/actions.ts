import type { ContestantId, GunType, ItemType, MedicineType, Position, Ticks } from './world.ts';

export type Direction = 'north' | 'east' | 'south' | 'west';

/** From where someone is facing. */
export type StepWay = 'forward' | 'right' | 'back' | 'left';

export type Action =
  /** Walk one tile. */
  | { type: 'move'; direction: Direction }
  /** Go into the place on this tile, to search it: a building, or a spot outdoors. */
  | { type: 'enter' }
  /** Look through one thing in this room. See `visibleScene`. */
  | { type: 'inspect'; thing: number }
  /**
   * For the player outdoors: `inspect` all that nobody has opened, one thing after another, until something
   * happens. `actionCost` is that of each thing. See `searchAroundView`.
   */
  | { type: 'search-around' }
  /** Go through a door to another room. Not for the player in a large place, who takes steps. */
  | { type: 'go'; room: number }
  | OpenDoorAction
  /** For the player in a large place: walk one tile, through a door or out of the building if there is one. See `walkView`. */
  | { type: 'step'; way: StepWay }
  /** For the player in a large place: look another way. Takes no time. */
  | { type: 'turn'; facing: Direction }
  /** Back out onto the map. In a large place, only from a room with a way out, and not for the player. */
  | { type: 'leave' }
  /** Look for hidden sites from a distance. */
  | { type: 'scan' }
  | { type: 'rest' }
  /** Use up one item of food. */
  | { type: 'eat' }
  /** Heals when it ends, and only then is the medicine used up. */
  | { type: 'use-medicine'; medicine: MedicineType }
  /** Fill a gun up with ammunition. Nothing is used up until it ends. See `ammunitionView`. */
  | { type: 'load-gun'; gun: GunType }
  /** `hours` is how long it would take at full health. */
  | { type: 'sleep'; hours: number }
  /** Speak to someone who travels with the player and is close by. See `companionsView`. */
  | { type: 'talk-to'; companion: ContestantId }
  /** Wake every companion who sleeps as near as for `talk-to`. */
  | { type: 'wake-companions' }
  /** Mean to go on without the companions who sleep nearby. Takes no time and moves nobody. See `sleepersLeftBehind`. */
  | { type: 'leave-asleep' }
  /**
   * Turn on them, awake or asleep, when they are as near as for `talk-to`. The player leaves the group if anyone sees it.
   * `weapon` is one of `weaponChoices`, and their best weapon if it is left out.
   */
  | { type: 'attack-companion'; companion: ContestantId; weapon?: ItemType | null }
  /** Try a code of four digits on the player's own collar, or on that of a companion as near as for `talk-to`. See `collarView`. */
  | { type: 'open-collar'; wearer: ContestantId; code: string }
  /** For the player in the dunes of the harbour: see where the soldiers go. */
  | { type: 'watch-soldiers' }
  /** Strike or shoot at a soldier in the same room, with every companion there. See `harbourView`. Those who are left shoot back. */
  | { type: 'attack-soldier'; soldier: number }
  /** Go out to sea from the quay of the harbour with these companions. Whoever stays is left behind. See `boatView`. */
  | { type: 'leave-by-boat'; with: readonly ContestantId[] }
  /** Stop pursuing one of the player's goals, by its id in `goalsView`. Takes no time. */
  | { type: 'drop-goal'; goalId: number }
  | EncounterAction
  | SayAction;

/** Unlocking always works. The other ways can fail and be tried again, and are heard. */
export type DoorWay = 'unlock' | 'pry' | 'break';

/** Try to open a locked door from beside it, or for the player from right in front of it. See `lockedDoorView`. */
export interface OpenDoorAction {
  type: 'open-door';
  /** The room behind it. */
  room: number;
  way: DoorWay;
  /** Null is bare hands. */
  tool: ItemType | null;
}

/** In a conversation: say one of the lines of `conversationView`. */
export interface SayAction {
  type: 'say';
  /** The id of the line, which stays the same when its text is rewritten. */
  line: string;
}

/** What the player can do about someone. See `encounterChoices` for what is possible when. */
export type EncounterAction =
  /** Take a few minutes to make out more about them. */
  | { type: 'watch' }
  /** Stay out of sight until they are gone. */
  | { type: 'hide' }
  /** Get away before they notice. As for `flee`, the player in a large place then has to walk. */
  | { type: 'slip-away'; room?: Door }
  /** Go on past them, before they notice. Outdoors that is straight ahead, and in a large place the player walks on. */
  | { type: 'sneak-past' }
  /** Walk up to them openly. That startles those who are unaware more than a `talk` from a distance. */
  | { type: 'approach' }
  /**
   * Turn and go, although they have seen you. Out of a fight, this can fail. In a large place NPCs
   * run through a door, which is `room`. The player is free to walk, and that is up to them.
   */
  | { type: 'flee'; room?: Door }
  /** Someone is running from the player in a large place: go after them, or do not. */
  | { type: 'chase' }
  | { type: 'let-go' }
  /** Speak to them, from a distance if they are unaware. In a fight: ask them to stop. */
  | { type: 'talk' }
  /** Start a fight, or strike a blow in one. In a fight: at `target`, or else at whoever is in front. */
  | { type: 'attack'; target?: ContestantId }
  /** In a fight with companions: step in the way of blows meant for one of them. */
  | { type: 'protect'; companion: ContestantId }
  /** In a fight with companions: stay out of it for now. */
  | { type: 'hold-back' }
  /** Take a weapon you carry in hand, which costs a turn. Null is bare hands. */
  | { type: 'use-weapon'; weapon: ItemType | null }
  /** Stop fighting, as they have asked. */
  | { type: 'accept-truce' }
  /** Take one thing from someone you killed, by its index in `EncounterView.spoils`. */
  | { type: 'take'; item: number }
  | { type: 'ask-name' }
  /** Ask what they have seen. */
  | { type: 'ask-seen' }
  /** In a fight: to get them to stop. They only get it if they do. `target` as for `attack`. */
  | { type: 'give-food'; target?: ContestantId }
  | { type: 'ask-food' }
  /** Face to face with someone who is not a companion: hand it over, or else. */
  | { type: 'demand-food' }
  | { type: 'demand-weapon' }
  /** They say the gun is not loaded. Firing a round uses up a shot, and an empty gun only clicks. */
  | { type: 'fire-round' }
  | { type: 'back-down' }
  /** Someone threatens the player: give them what they demand. For weapons, that is the best one they can see. */
  | { type: 'hand-over' }
  /** The player has nothing of what they demand, and says so. */
  | { type: 'have-nothing' }
  | { type: 'refuse' }
  /** Say that their gun is not loaded. */
  | { type: 'call-bluff' }
  /** Take a close look at them instead of answering. See `EncounterView.threat`. They put up with it less each time. */
  | { type: 'analyse' }
  /** End the conversation, or leave the body. */
  | { type: 'walk-away' };

/** A way out of a room in a large place: into another room, by its number as for `go`, or out of the building. */
export type Door = number | 'outside';

/** What a contestant is busy with. Its effects apply when it ends, so it can be interrupted. */
export interface Activity {
  action: Action;
  startedAt: Ticks;
  endsAt: Ticks;
  /** Where getting away from someone takes them. */
  to?: Position;
}
