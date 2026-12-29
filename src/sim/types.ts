import type { Rng } from './rng.ts';

/** Index into `GameState.contestants`. */
export type ContestantId = number;

/** Whole ticks since the start of day 1. See `CONFIG.time.ticksPerHour`. */
export type Ticks = number;

/** Tile coordinates across the whole island. `y` grows southwards. */
export interface Position {
  x: number;
  y: number;
}

export type Terrain = 'sea' | 'beach' | 'field' | 'forest' | 'hill' | 'mountain';

/** Fixed after generation. Read it with `terrainAt`. */
export interface IslandMap {
  width: number;
  height: number;
  /** One string per row, one character per tile. */
  rows: readonly string[];
}

export type ItemKind = 'food' | 'weapon' | 'tool';

export type ItemType =
  | 'bread'
  | 'tinned-food'
  | 'fruit'
  | 'wild-plants'
  | 'gun'
  | 'crossbow'
  | 'axe'
  | 'sickle'
  | 'knife'
  | 'bat'
  | 'frying-pan'
  | 'fork'
  | 'pot-lid'
  | 'binoculars'
  | 'torch'
  | 'rope'
  | 'whistle';

/** All food is worth the same. Weapons matter in a fight. Tools have no effect yet. */
export interface Item {
  kind: ItemKind;
  type: ItemType;
  /** How often it can still be fired. Only guns and crossbows have this. */
  shots?: number;
  /** Whose starting bag this came from. Null for things found on the island. */
  owner: ContestantId | null;
}

/** The base is the locked building where everyone starts. There is exactly one, and one hospital. */
export type SiteKind = 'lot' | 'cache' | 'food' | 'base' | 'hospital';

/** A tile that was given contents at generation. */
export interface Site {
  /** Index into `GameState.sites`. */
  id: number;
  kind: SiteKind;
  position: Position;
  /** What was there at the start. `GameState.traces` says what has been taken since. */
  items: readonly Item[];
}

/** Identifies a place that can be entered: a site, or an ordinary tile. */
export type PlaceId = string;

export type PlaceKind =
  | 'house'
  | 'shop'
  | 'clinic'
  | 'workshop'
  | 'farmhouse'
  | 'hospital'
  | 'cache'
  | 'food-source'
  | 'forest'
  | 'field'
  | 'beach'
  | 'hill';

export type RoomKind = BuildingRoomKind | HospitalRoomKind | 'outdoors';

/** Rooms of ordinary buildings. */
export type BuildingRoomKind =
  | 'living-room'
  | 'kitchen'
  | 'bedroom'
  | 'shop-floor'
  | 'storeroom'
  | 'waiting-room'
  | 'ward'
  | 'office'
  | 'workshop';

/** Rooms of the hospital, which has exactly one of each. */
export type HospitalRoomKind =
  | 'entrance-hall'
  | 'front-corridor'
  | 'waiting-room'
  | 'ward'
  | 'pharmacy'
  | 'back-corridor'
  | 'x-ray-room'
  | 'operating-theatre'
  | 'records'
  | 'stairs'
  | 'basement-corridor'
  | 'mortuary';

export type ThingKind =
  | 'window'
  | 'back-door'
  | 'papers'
  | 'cupboard'
  | 'shelf'
  | 'fridge'
  | 'drawers'
  | 'sink'
  | 'table'
  | 'bed'
  | 'wardrobe'
  | 'sofa'
  | 'cabinet'
  | 'desk'
  | 'counter'
  | 'crate'
  | 'sacks'
  | 'toolbox'
  | 'workbench'
  | 'curtain'
  | 'bush'
  | 'fallen-log'
  | 'tracks'
  | 'disturbed-earth'
  | 'hollow-tree'
  | 'undergrowth'
  | 'tall-grass'
  | 'stone-pile'
  | 'ditch'
  | 'scarecrow'
  | 'fruit-tree'
  | 'driftwood'
  | 'rock-pool'
  | 'seaweed'
  | 'boulder'
  | 'burrow';

/** Roughly where something is in a scene, as seen on coming in. No two in a room share a spot. */
export interface Spot {
  side: 'left' | 'middle' | 'right';
  depth: 'near' | 'far';
  surface: 'wall' | 'floor';
}

/** Which place a contestant is in, and which of its rooms. */
export interface Location {
  place: PlaceId;
  room: number;
  /** In a large place: the room they came from, and when. Not there for whoever has only just come in. */
  cameFrom?: { room: number; at: Ticks };
}

/** What people have done to a place. Not for the UI, which has `visibleScene`. */
export interface Trace {
  /** Ids of things that were opened. */
  opened: readonly number[];
  /** Which of the items were taken, as indexes. */
  taken: readonly number[];
  /** When the first thing was opened. Open ground recovers some time after. */
  since: Ticks;
}

export interface VisibleThing {
  /** Stays the same on every visit. For the `inspect` action. */
  id: number;
  kind: ThingKind;
  spot: Spot;
  /** Someone has been through it, perhaps this contestant. It can still be inspected again. */
  isOpened: boolean;
  /** Could be hidden in or behind. No effect yet. */
  canHide: boolean;
}

/** What a contestant can see of the place they are in: one room, but not what is inside things. */
export interface Scene {
  place: PlaceId;
  placeKind: PlaceKind;
  /** Room 0 is the one people come in by. */
  room: number;
  roomKind: RoomKind;
  /** Rooms that can be reached from this one with the `go` action. */
  doors: readonly number[];
  /** Another way out of the building, also among the things. No effect yet. */
  secondExit: 'window' | 'back-door' | null;
  /** Whether the `leave` action works from this room. */
  canLeave: boolean;
  /** Where this room is on the floor plan. Null for places too small to have one. */
  floorPlan: PlanRoom | null;
  things: readonly VisibleThing[];
}

/**
 * One room on the floor plan of a large place. Lengths are in units of the plan, and positions can
 * be halves. `y` grows towards the front of the building. All floors use the same coordinates.
 */
export interface PlanRoom {
  /** 0 is the ground floor and -1 the basement. */
  floor: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** In the same order as `Scene.doors`. */
  doors: readonly PlanDoor[];
  /** The door to the outside, if this room has one. */
  exit: Position | null;
}

export interface PlanDoor {
  /** For the `go` action. */
  room: number;
  /** In the middle of the wall the rooms share, or on the stairs. */
  position: Position;
  /** Whether it leads to another floor. */
  stairs: 'up' | 'down' | null;
}

/** What a contestant can know about a site from the outside. */
export type VisibleSite = Pick<Site, 'id' | 'kind' | 'position'>;

/** Ground near here has no food to forage until it recovers. */
export interface ForagedSpot {
  position: Position;
  recoversAt: Ticks;
}

export type Direction = 'north' | 'east' | 'south' | 'west';

export type Action =
  /** Walk one tile. */
  | { type: 'move'; direction: Direction }
  /** Go into the place on this tile, to search it: a building, or a spot outdoors. */
  | { type: 'enter' }
  /** Look through one thing in this room. See `visibleScene`. */
  | { type: 'inspect'; thing: number }
  /** Go through a door to another room. */
  | { type: 'go'; room: number }
  /** Back out onto the map. In a large place, only from a room with a way out: see `Scene.canLeave`. */
  | { type: 'leave' }
  /** Look for hidden sites from a distance. */
  | { type: 'scan' }
  | { type: 'rest' }
  /** Use up one item of food. */
  | { type: 'eat' }
  /** `hours` is how long it would take at full health. */
  | { type: 'sleep'; hours: number }
  /** Speak to someone who travels with the player and is close by. See `companionsView`. */
  | { type: 'talk-to'; companion: ContestantId }
  /** Stop pursuing one of the player's goals, by its id in `goalsView`. Takes no time. */
  | { type: 'drop-goal'; goalId: number }
  | EncounterAction
  | SayAction;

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
  /** Get away before they notice. `room` as for `flee`. */
  | { type: 'slip-away'; room?: Door }
  /** Walk up to them openly. */
  | { type: 'approach' }
  /**
   * Turn and go, although they have seen you. Out of a fight, this can fail. In a large place there
   * is one choice for each door, with `room`, and it is not there anywhere else.
   */
  | { type: 'flee'; room?: Door }
  /** Someone is running from the player in a large place: go after them, or do not. */
  | { type: 'chase' }
  | { type: 'let-go' }
  /** In a fight: ask them to stop. */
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

export interface Stats {
  conversation: number;
  fighting: number;
  survival: number;
}

/** A disarmed collar is not affected by kill zones or by the detonation at the end. */
export type Collar = 'live' | 'disarmed';

export type DeathCause = 'kill-zone' | 'detonation' | 'hunger' | 'killed';

export interface Death {
  cause: DeathCause;
  time: Ticks;
  /** For `killed`: by whom, and with what. Null is bare hands. */
  by?: ContestantId;
  weapon?: ItemType | null;
}

export type Sex = 'female' | 'male';

export interface Name {
  given: string;
  family: string;
}

export type TieKind = 'family' | 'partner' | 'ex' | 'friend' | 'coworker' | 'rival';

/** A relation to another contestant, who always has the same tie back. */
export interface Tie {
  kind: TieKind;
  with: ContestantId;
}

/** How an NPC tends to act, from their personality. See `CONFIG.npc.temperaments`. */
export type Temperament = 'cautious' | 'bold' | 'restless';

/** Personality. Each runs from 0 to 100, where 50 is ordinary. */
export type Trait = 'loyal' | 'generous' | 'bold' | 'calm' | 'trusting' | 'honest';
export type Traits = Readonly<Record<Trait, number>>;

/** What someone will not easily betray. */
export type Value = 'family' | 'fairness' | 'no-killing' | 'own-life';

export type GoalKind =
  /** Live, whatever it costs others. */
  | 'survive'
  /** Get back to someone who is waiting at home. */
  | 'home'
  /** Refuse to play: hide and hurt nobody. */
  | 'refuse'
  /** Find `target` and see them through this. */
  | 'protect'
  /** Not to spend the last days alone. */
  | 'company'
  /** Get off the island. */
  | 'escape'
  /** Find out who is behind this. */
  | 'truth'
  /** Settle a score with `target`. */
  | 'score';

export interface Goal {
  kind: GoalKind;
  target: ContestantId | null;
}

/** How someone feels about another. The other may feel quite differently. */
export interface Feeling {
  /** From -100 to 100. */
  affection: number;
  /** From -100 to 100. */
  trust: number;
  /** From 0 to 100. */
  fear: number;
}

/**
 * What someone was before all this, for the story. Every text except `job` is written to follow
 * their name, such as "lives above a bakery".
 */
export interface Past {
  job: string;
  home: string;
  /** Behind the goal they came with, which can change later. */
  reason: string;
  /** Behind their value. */
  belief: string;
}

/** What became of someone who lost hope. `steady` for everyone else. */
export type Outlook =
  | 'steady'
  /** Wants people around, even those they would have refused before. */
  | 'seek-company'
  /** No longer looks for anything. */
  | 'give-up'
  /** No longer careful about anything. */
  | 'take-risks';

/** Something someone went through by themselves. */
export type SoloKind =
  /** Hunger began to cost them health. */
  | 'starving'
  /** Found food when they were starving. */
  | 'saved-by-food'
  /** Got out of an area shortly before it closed. */
  | 'close-call'
  /** Came to search a building and found it had been gone through. */
  | 'already-searched'
  /** Woke up to find that someone had taken their food. They do not know who. */
  | 'robbed'
  /** Days without company, for someone who minds, or who does not. */
  | 'lonely'
  | 'at-peace'
  | 'found-weapon'
  /** Has as much food as they wanted. */
  | 'stocked-up'
  /** Things they did for their goal: hiding, looking for someone, for a way off, or for answers. */
  | 'holed-up'
  | 'searched-for'
  | 'scouted-coast'
  | 'watched-base';

/** What `who` did for or to the one remembering. For `death`, `who` died. */
export type SocialKind =
  /** Spent a day at their side. */
  | 'stood-by'
  | 'shared-food'
  /** Gave them their last food. */
  | 'gave-last-food'
  | 'refused-food'
  | 'argued'
  | 'turned-away'
  /** Left openly. */
  | 'parted'
  /** Left while they slept. */
  | 'slipped-away'
  | 'stole-food'
  | 'attacked'
  /** Attacked someone who was with them, or killed them. */
  | 'attacked-companion'
  | 'killed-companion'
  /** Killed someone they cared about who was not with them. They saw it, or were told by someone who did. */
  | 'killed-dear'
  /** Fought on their side, shielded them or spoke up for them. */
  | 'stood-up-for'
  /** The one remembering did that for them. */
  | 'fought-beside'
  /** Stayed out of it, or ran, while they were fighting. */
  | 'left-alone'
  /** Was left behind like that by the one remembering. */
  | 'left-them'
  /** Attacked someone for no reason that they accept, or someone they care about. */
  | 'needless-attack'
  | 'attacked-dear'
  /** Kept everything that they had won together. */
  | 'left-with-nothing'
  /** Stopped fighting them when they could have gone on. */
  | 'made-peace'
  /** Did what they said they would: looked for someone for them, or brought someone to them. */
  | 'helped'
  /** Said they would look for someone, and did not, or not well enough. */
  | 'let-down'
  /** Led someone to them whom they had not wanted to see. */
  | 'gave-away'
  /** `who` is dead. */
  | 'death';

export type MemoryKind = SocialKind | SoloKind;

export interface Memory {
  kind: MemoryKind;
  /** Null for what they went through by themselves. */
  who: ContestantId | null;
  /** The last time it happened. */
  time: Ticks;
  /** How often it has. */
  count: number;
}

/** One thing that weighed in a decision, and was true when it was made. */
export type Reason =
  | { type: 'trait'; trait: Trait; isHigh: boolean }
  | { type: 'value'; value: Value }
  | { type: 'goal'; goal: GoalKind; target: ContestantId | null }
  | { type: 'feeling'; feeling: keyof Feeling; isHigh: boolean; toward: ContestantId }
  | { type: 'memory'; memory: MemoryKind; of: ContestantId | null; time: Ticks }
  | { type: 'need'; need: 'hungry' | 'no-food' | 'last-food' | 'plenty-of-food' }
  | { type: 'outlook'; outlook: Outlook }
  | { type: 'situation'; situation: Situation; about: ContestantId | null };

export type Situation =
  /** Only one can live, and there are few days left. */
  | 'days-running-out'
  | 'stranger'
  /** `about` is someone they knew before all this. */
  | 'familiar-face'
  | 'used-to-company'
  /** `about` is a companion whose partner or relative it is, so they decide. */
  | 'up-to-companion'
  /** `about` is an ex or a rival. */
  | 'bad-blood'
  /** `about` is badly hurt and slows them down. */
  | 'slowed-down'
  /** `about` has more food than they do, which tempts those who would steal. */
  | 'has-more-food'
  /** `about` led them away from somewhere they wanted to search. */
  | 'wanted-to-search'
  /** `about` made them come out of hiding. */
  | 'wanted-to-hide'
  /** `about` was not looking for the person they want to find. */
  | 'wanted-to-look'
  /** They want to go after `about`, to get even. */
  | 'wanted-to-hunt'
  /** Nothing about them, or about `about`, spoke against it. */
  | 'no-harm-in-it'
  /** `about` is weaker, by the look of them, or stronger. */
  | 'easy-target'
  | 'outmatched'
  /** `about` is asleep. */
  | 'asleep'
  /** Badly hurt in a fight with `about`. */
  | 'badly-hurt'
  /** Never wanted this fight. */
  | 'was-attacked'
  /** `about` is a companion who was attacked, is badly off, or is out of the fight already. */
  | 'companion-attacked'
  | 'companion-in-danger'
  | 'companion-down'
  /** There are more of them on their own side of a fight, or on the other. */
  | 'strength-in-numbers'
  | 'outnumbered'
  /** `about` is a companion who attacked without a reason that they accept. */
  | 'not-their-quarrel'
  /** `about` is on the other side, and dear to them. */
  | 'cares-about'
  /** `about` asked them to stop, and offered food or not. */
  | 'talked-round'
  | 'offered-food'
  /** What `about`, the player, said to them. */
  | 'what-was-said'
  /** `about`, the player, asked a stranger to come along. */
  | 'asked-by-stranger'
  /** `about`, the player, ended the conversation, or their time together. */
  | 'they-ended-it'
  /** There would be too many of them. */
  | 'no-room'
  /** They and `about` were looking for each other, or one of them for the other, and they know it. */
  | 'looked-for'
  /** `about`, the player, asked them to come along again and again. */
  | 'kept-asking'
  /** The player told them where `about` is, or was. */
  | 'told-where'
  /** What came of the search that the player took on for them. `about` is the person sought. */
  | 'good-news'
  | 'bad-news'
  /** The player gave up looking for `about`. */
  | 'given-up'
  /** `about` is running from them, and is slower or faster than they are, by the look of it. */
  | 'easy-to-catch'
  | 'hard-to-catch'
  /** They have been running after `about` for some time. */
  | 'long-chase'
  /** Someone else came between them and `about`. */
  | 'someone-else-there'
  /** The area closes soon. */
  | 'area-closing'
  /** They attacked `about` themselves, and got the worst of it. */
  | 'started-it'
  /** `about` was killed, and was their partner or family, or someone else they were fond of. */
  | 'lost-kin'
  | 'lost-a-friend'
  /** They are fit again after what `about` did to them, or were never badly hurt. */
  | 'fit-again'
  | 'fit-enough'
  /** They have a real weapon by now, or have looked for one long enough. */
  | 'well-armed'
  | 'no-weapon-found'
  /** `about` has told them where the person they are after was seen, or who did it. */
  | 'told-by'
  /** They have seen `about`, the person they are after, from a distance. */
  | 'seen-far-off'
  /** They came across `about` while going through the area. */
  | 'searched-area'
  /** They have not heard or seen anything of `about` for a long time, or have been after them for too long. */
  | 'no-lead'
  | 'long-hunt'
  /** They never got well enough to go after `about`. */
  | 'never-recovered'
  /** They have told `about` to their face what they did. */
  | 'had-it-out';

export type Clash = Extract<Situation, `wanted-${string}`>;

/** What someone decided or what became of a group, for the story after the run. */
export interface HistoryEntry {
  time: Ticks;
  /** Where `who` was. */
  at: Position;
  who: ContestantId;
  type: DecisionKind | HappeningKind;
  /** Who else it concerns. Can be empty for what they did or went through by themselves. */
  with: readonly ContestantId[];
  /** Most important first. At least one for a decision, none for a happening. */
  reasons: readonly Reason[];
  /** For `changed-goal`: the new one. Its target is in `with`, unless `with` is who they lost. */
  goal?: Goal;
  /** For the steps of revenge: what was done to them. */
  wrong?: WrongKind;
  /** For `lost-hope`: what they turned to. */
  outlook?: Outlook;
  /** For `brought-word`, `took-well` and `took-badly`. */
  news?: GoalNews | 'given-up';
  /** For `found-weapon`, and `killed` unless it was with bare hands. */
  item?: ItemType;
}

export type DecisionKind =
  | 'joined'
  /** Turned down someone who wanted to join. */
  | 'refused'
  /** Did not want to join someone they noticed. Only noted when the main reason is a new one. */
  | 'kept-away'
  /** Weighed the group and stayed. */
  | 'stayed'
  /** Not ready to leave, but said what they think. */
  | 'argued'
  | 'parted'
  /** Made up their mind to leave without telling. `slipped-away` or `stole-food` follows, or not. */
  | 'planned-to-leave'
  | 'slipped-away'
  /** Slipped away with the food of `with`. */
  | 'stole-food'
  | 'shared-food'
  | 'gave-last-food'
  /** Would not give food to `with`, who had none. */
  | 'refused-food'
  | 'changed-goal'
  /** Noticed `with` and got out of their way. */
  | 'hid'
  /** Took the food of `with`, a sleeping stranger. `robbed` follows when they wake up. */
  | 'robbed-sleeper'
  | 'lost-hope'
  | 'found-hope'
  /** Walked up to `with`, the player, to talk or to ask for food. */
  | 'approached'
  /** Would not talk to `with`, the player, and left. */
  | 'refused-talk'
  /** Told `with`, the player, that they may join later. `refused` and `joined` are the other answers. */
  | 'put-off'
  /** Had enough of a conversation with `with`, the player, and left. */
  | 'walked-off'
  /** Had a conversation with `with`, the player, that came to a peaceful end. */
  | 'talked'
  /** Would not answer a question of `with`, the player or someone on a hunt. */
  | 'kept-quiet'
  | 'attacked'
  /** What they did about a fight of a companion: strike at `with`, shield `with`, or stay out of it. */
  | 'joined-fight'
  | 'protected'
  | 'held-back'
  /** Did not agree with a companion attacking someone. `with` is the companion, and whom they attacked. */
  | 'disapproved'
  /** Fought beside `with`, who kept everything. */
  | 'felt-cheated'
  /** Handed `with` a weapon, to be left in peace. */
  | 'gave-weapon'
  /** Called out to `with`, the player, that someone was asking about them. */
  | 'warned'
  /** Ran from a fight with `with`. */
  | 'fled'
  /** Asked `with` to stop fighting. */
  | 'offered-peace'
  /** Agreed to that. */
  | 'made-peace'
  /** Went after `with`, who ran from them in a large place, or did not. */
  | 'gave-chase'
  | 'let-go'
  /** Gave up on it on the way. */
  | 'stopped-chasing'
  /** Asked the player to look for someone. `with` is the player and whom they seek, as in the next four. */
  | 'asked-to-look'
  /** Said they would stay around for word from the player, or that they could not. */
  | 'agreed-to-wait'
  | 'would-not-wait'
  /** How they took what the player came to say about it. */
  | 'took-well'
  | 'took-badly'
  /** Was told by the player that someone is looking for them. `with` is who that is, and the player. */
  | 'glad-to-be-sought'
  | 'would-not-be-found'
  /** Was told by the first of `with` that the second has killed the third. */
  | 'learned-who'
  /**
   * The steps of revenge. `with` is the person they are after, and for `took-up-revenge` also whom
   * that person killed, if that is why. A `changed-goal` comes with the first and the last.
   */
  | 'took-up-revenge'
  /** Went looking for them, fit and prepared enough. */
  | 'set-out'
  /** Asked the first of `with` whether they have seen the second. */
  | 'asked-about'
  /** Learned where `with` was seen. */
  | 'got-lead'
  /** Has noticed them. What comes of it follows. */
  | 'found-target'
  /** Someone who refuses to kill told them to their face what they did. */
  | 'confronted'
  /** It is over between them: `with` is dead, they made peace, or they have had it out. */
  | 'settled-score'
  | 'gave-up-revenge';

export type HappeningKind =
  /** Lost track of the group. */
  | 'lost'
  /** Died as part of a group. */
  | 'died'
  | 'killed'
  /** Fought `with` until neither could go on. */
  | 'broke-off'
  /** How it ended when they chased `with`, unless they gave up. `got-out` is about the one who ran. */
  | 'caught-up'
  | 'lost-them'
  | 'got-out'
  /** How they behaved towards companions `with` in a fight, looking back. */
  | 'stood-up-for'
  | 'left-alone'
  /** Heard at dawn that `with`, whom they knew, is dead. */
  | 'heard-death'
  /** Things the player did for a goal. `with` is who asked, and whom they seek. No reasons are known. */
  | 'promised-to-look'
  | 'brought-word'
  | 'gave-up-looking'
  /** Found `with`, the person they sought, and the player was there. */
  | 'found-each-other'
  | SoloKind;

/** People who travel together. */
export interface Group {
  /** In order of id. At least two. */
  members: readonly ContestantId[];
  leader: ContestantId;
}

/** Why someone would think again about the company they keep. */
export type Concern = 'new-day' | 'food-short' | 'slowed-down' | 'clash' | 'death';

export type Deed =
  | { type: 'hid'; who: ContestantId; reasons: readonly Reason[] }
  | { type: 'holed-up' };

export type WrongKind =
  | 'stole-food'
  /** Hurt them badly in a fight. */
  | 'hurt'
  /** Killed someone who travelled with them or whom they were fond of, or their partner or family. */
  | 'killed-companion'
  | 'killed-kin';

/** What someone did that calls for revenge. */
export interface Wrong {
  kind: WrongKind;
  /** Who was killed, if that is what it was. */
  victim: ContestantId | null;
  /** How much of their full health it cost them, in percent. Zero unless they were hurt. */
  harm: number;
  /** They were hurt in a fight that they had not started. */
  wasAttacked: boolean;
  time: Ticks;
  position: Position;
  /** Who told them who did it. Null if they know it for themselves. */
  toldBy: ContestantId | null;
}

/** One of only four, and never more exact than that. */
export type Bearing = 'north' | 'east' | 'south' | 'west';

/** Where someone they are after has really been seen. */
export interface Lead {
  position: Position;
  time: Ticks;
  /** Who told them. Null if they saw it themselves. */
  from: ContestantId | null;
  /** They have been there since. */
  isChecked: boolean;
}

/** How far someone has got with their revenge on the target of their goal. See revenge.ts. */
export interface Revenge {
  wrong: Wrong;
  since: Ticks;
  /** First getting fit again, then looking for a weapon, then for the person. */
  stage: 'recovering' | 'arming' | 'hunting';
  /** When they stop looking for a weapon. */
  armUntil: Ticks | null;
  setOutAt: Ticks | null;
  /** Which way to go, while the person is far off. Null close by, where they have to ask and search. */
  heading: Bearing | null;
  /** Which way they last knew the other to be, for as long as they have nothing better to go by. */
  cameBy: Bearing | null;
  /** The last time they had a new lead or knew which way to go. */
  newsAt: Ticks;
  /** The latest one. */
  lead: Lead | null;
  /** Quadrants they have gone through and spots they have looked at, oldest first. They forget in time. */
  areas: readonly Position[];
  spots: readonly Position[];
  /** When they last noticed the person. */
  foundAt: Ticks | null;
  /** They are having it out with the player at this moment. */
  isConfronting: boolean;
}

/** Someone out for revenge has asked after the person they are looking for. */
export interface Inquiry {
  by: ContestantId;
  about: ContestantId;
  asked: ContestantId;
  time: Ticks;
  answer: 'lead' | 'dead' | 'nothing' | 'refused';
  /** Where that was. */
  position: Position;
  /** They said where they had seen the person, even if it was no news. */
  hasTold: boolean;
  /** How the one who asked looked at that moment. */
  looks: Appearance & { condition: NonNullable<EncounterView['condition']>; weapon: ItemType | null };
  /** Who was with the one they asked, and heard it all. */
  heardBy: readonly ContestantId[];
}

/** Someone was told that a person was asking about the player, by one who was there. It goes no further, but for the player. */
export interface Rumour {
  /** Index into `GameState.inquiries`. */
  inquiry: number;
  to: ContestantId;
  from: ContestantId;
  time: Ticks;
}

/** Someone told the player that a person was asking about them. It holds what was said and nothing else, but for `who`. */
export interface Warning {
  /** Index into `GameState.inquiries`. */
  inquiry: number;
  /** Who was asking. The player must not be told, unless they find out: see `WarningView.person`. */
  who: ContestantId;
  from: ContestantId;
  /** Only there if they were not asked themselves, but heard of it from someone who was. */
  isHearsay?: true;
  toldAt: Ticks;
  told: WarningLooks & { position: Position; time: Ticks };
  /** What they said that they, or whoever was with them, had answered. Null if they have not said. */
  admitted: Admission | null;
}

export interface WarningLooks extends Appearance {
  /** Given name. Null if they did not know it. */
  name: string | null;
  /** Null if there was nothing to say about it. */
  condition: Exclude<NonNullable<EncounterView['condition']>, 'unhurt'> | null;
  weapon: ItemType | null;
}

export type Admission =
  /** They said where they had seen the player. */
  | 'told'
  | 'kept-quiet'
  /** They had not seen the player. */
  | 'knew-nothing'
  /** It was not they who were asked, but someone with them, who said where the player had been, or did not. */
  | 'other-told'
  | 'other-did-not';

/** What the player was told about someone who was asking about them. */
export interface WarningView extends WarningLooks {
  /** Stays the same. */
  id: number;
  /** Where and when that person was asking. */
  position: Position;
  time: Ticks;
  /** Who said so. */
  from: Appearance & { id: ContestantId; name: string | null };
  /** They had it from someone else, and said so. */
  isHearsay?: true;
  toldAt: Ticks;
  admitted: Admission | null;
  /** Whom it was about, once the player can be certain: they gave that name, or fit and have said what they want. */
  person: ContestantId | null;
  /** The player has made peace with that person, or killed them, or knows that they are dead. */
  isOver: boolean;
  /** Only there if it is over. */
  ending?: HunterEnding;
}

/** Someone told the player to their face what they hold against them. */
export interface Accusation {
  by: ContestantId;
  wrong: WrongKind;
  time: Ticks;
  /** The details that they gave. */
  said?: AccusationDetails;
  /** What the player saw of them, up to the end of the last encounter with them. */
  seen?: Pick<WarningLooks, 'condition' | 'weapon'> & { position: Position; time: Ticks };
}

export interface AccusationDetails {
  /** Given name of whom the player killed, if they said it. */
  victim: string | null;
  /** Where and when it was done, if they said so. */
  place: { position: Position; time: Ticks } | null;
  /** They were told that it was the player. */
  wasTold: boolean;
}

/** How it ended with someone who was after the player: peace, killed by the player, or dead some other way that the player knows of. */
export type HunterEnding = 'peace' | 'killed' | 'dead';

/** Someone who has told the player to their face what they hold against them, as far as the player saw and heard. */
export interface AccuserView extends Appearance {
  person: ContestantId;
  /** Null until they give it. */
  name: Name | null;
  /** How they were when last seen, and where and when that was. */
  condition: WarningLooks['condition'];
  weapon: ItemType | null;
  position: Position;
  time: Ticks;
  /** What they said was done, and when they first and last said so. `victim` is a given name. */
  wrong: WrongKind;
  said: AccusationDetails;
  accusedAt: Ticks;
  lastAccusedAt: Ticks;
  /** Ids of the warnings that were certainly about them. */
  warningIds: readonly number[];
  /** Whether the player knows that they are no longer after them. If they only gave up, the player cannot tell. */
  isOver: boolean;
  ending: HunterEnding | null;
}

/** One person killed another, and who knows that. */
export interface Killing {
  victim: ContestantId;
  by: ContestantId;
  time: Ticks;
  position: Position;
  /** The killer, those who saw it, and those who were told since. */
  knownTo: readonly ContestantId[];
}

/** Who an NPC is, and what they remember and intend. Sim internal, and never for the UI. */
export interface Mind {
  /** What happens to them can shift these a little. See `CONFIG.lives.shifts`. */
  traits: Traits;
  value: Value;
  goal: Goal;
  /** Only while their goal is a `score` that they have taken up during the run. */
  revenge: Revenge | null;
  past: Past;
  outlook: Outlook;
  /** How they felt about people to begin with. Memories come on top: see `feelingToward`. */
  feelings: readonly (Feeling & { toward: ContestantId })[];
  memories: readonly Memory[];
  /** Has decided to leave the group as soon as the others sleep. */
  plan: { type: 'slipped-away' | 'stole-food'; reasons: readonly Reason[] } | null;
  /** The last day on which each concern made them think again. */
  weighed: Readonly<Partial<Record<Concern, number>>>;
  /** What they disagree with the leader about, until they have weighed it. */
  clash: Clash | null;
  /** Why they last kept away from someone. */
  keptAwayFor: Reason | null;
  /** When they last asked for food. */
  askedAt: Ticks | null;
  /** The same, if it was the player they asked and it is still open whether they get any. */
  askedPlayerAt: Ticks | null;
  /** Stays around here for word from the player. */
  waiting: Waiting | null;
  /** Since when they have had no company, or since they last felt it. */
  aloneSince: Ticks;
  /** Has lost health to hunger and not eaten since. */
  isStarving: boolean;
  /** Their food was taken in their sleep, and they have yet to find out. */
  isRobbed: boolean;
  /** Was in an area about to close when they were last free. */
  inClosingArea: boolean;
  /** Something they just did for the first time or in a new place, until it is recorded. */
  deed: Deed | null;
  /** Places they have gone into, and areas where they did something for their goal. */
  entered: readonly PlaceId[];
  pursued: readonly Position[];
  /** The last day whose dawn announcement they have taken in. */
  newsDay: number;
  /** Quadrants where they have looked for the person they want to find. */
  looked: readonly Position[];
  /** Steps left to where they are going, one letter each: n, e, s or w. */
  route: string;
  /** Whether they missed which areas close next, and the dawn until which that holds. */
  announcement: { isMissed: boolean; until: Ticks };
  /** How long to wait outside the base for someone. Null before leaving it. */
  lingerUntil: Ticks | null;
  /** Whether they have left the surroundings of the base in a direction of their own. */
  hasScattered: boolean;
  /** How the search they just finished went. Null after anything else. */
  searched: { found: boolean; pickedClean: boolean } | null;
  /** Rooms of the place they are in that they are done with. */
  finishedRooms: readonly number[];
  /** The last few areas that they foraged and will not go back to, oldest first. */
  foraged: readonly { position: Position; range: number }[];
  /** Ids of sites they have given up on. */
  finishedSites: readonly number[];
  /** Where to look for a companion who is out of sight. */
  companionSeenAt: Position | null;
  /** Since when no companion has been in sight. Null while one is. */
  outOfSightSince: Ticks | null;
}

export interface Waiting {
  position: Position;
  until: Ticks;
}

/** Someone on the run inside a large place, from room to room. */
export interface Flight {
  runner: ContestantId;
  /** Whom they ran from. */
  from: ContestantId;
  /**
   * Who is after them, always one room behind while the runner is in a room. Null if nobody is. The
   * player must not be told.
   */
  pursuer: ContestantId | null;
  /** How many rooms they have run into. */
  rooms: number;
  /** Why the pursuer went after them. */
  reasons: readonly Reason[];
}

/** Two contestants coming within `CONFIG.contact.distance`. One approach is recorded once. */
export interface Contact {
  /** Lowest id first. */
  between: readonly [ContestantId, ContestantId];
  /** Who noticed the other. If nobody did, it was a near miss and not a meeting. */
  noticedBy: readonly ContestantId[];
  /** Where the one who arrived was standing. */
  position: Position;
  time: Ticks;
}

/** Two contestants who came close and have not been well apart since. */
export interface Meeting {
  /** Lowest id first. */
  between: readonly [ContestantId, ContestantId];
  /** Who knows that the other is there. */
  aware: readonly ContestantId[];
  /** False while there have only been walls between them. */
  hasLooked: boolean;
}

/**
 * Someone the player has to deal with before doing anything else. The clock stands still, except
 * while they watch. For the UI there is `encounterView`, as this says more than the player knows.
 */
export interface Encounter {
  other: ContestantId;
  stage: EncounterStage;
  /** The player has taken the time to watch them. */
  isWatched: boolean;
  /** They walked up to the player, so they will not refuse to talk. */
  cameToTalk: boolean;
  /** Questions that have been asked. */
  asked: readonly Question[];
  /** What they called out as they met, if that was a warning: index into `GameState.warnings`. */
  called?: number;
  /** Null unless they are fighting. */
  fight: Fight | null;
  /** Only there while they talk. For the UI there is `conversationView`. */
  talk?: Talk;
  /** Only there after a fight won with companions: the dead still to come, whose things are up for grabs. */
  spoils?: Spoils;
}

export interface Spoils {
  /** Everyone who died there, and which of them comes next after the present one. */
  dead: readonly ContestantId[];
  next: number;
  /** The player has taken something. */
  hasTaken: boolean;
  /** Those of the dead who were on the player's side. */
  companions: readonly ContestantId[];
  /** Companions who fought and are still there. */
  helpers: readonly ContestantId[];
}

/** How a conversation went, for the person the player talked to. */
export type TalkOutcome =
  /** They join the player. */
  | 'joins'
  /** They may, if asked again later. */
  | 'not-yet'
  | 'refuses'
  /** They had enough, and left. */
  | 'leaves'
  | 'attacks'
  /** Someone who was after the player lets go of it. */
  | 'peace'
  /** A peaceful end, without an answer to anything. */
  | 'parted'
  /** With a companion: they go on together, or not. */
  | 'stays'
  | 'parts';

/** A conversation that is going on. It refers to the texts in `dialogue/` by id, and never holds any. */
export interface Talk {
  /** `hunter` is for those who are after the player for something they did. */
  tree: 'stranger' | 'companion' | 'hunter';
  node: string;
  /** Ids of the lines said so far. */
  said: readonly string[];
  /** What these did to their feelings, all together. */
  moved: Feeling;
  /** What they told when asked what they have seen. */
  news: Testimony | 'refused' | null;
  /** What stood in the way of them joining, apart from their own wishes. */
  obstacle: 'no-room' | 'their-companion' | 'your-companion' | null;
  /**
   * The player asked them to join although they had only just said no. Only there if so. `warned`:
   * they told the player to stop. `again`: that was not the first time. `gave-in`: they said yes.
   */
  insisted?: 'warned' | 'again' | 'gave-in';
  /** Which of the player's goals it is about. Only there once one has come up. */
  goal?: number;
}

/**
 * Something the player took on for someone in a conversation. For now only finding a person. Another
 * kind would share the first few properties and the ending. For the UI there is `goalsView`, as this
 * says more than the player knows.
 */
export interface PlayerGoal {
  /** Index into `GameState.goals`. */
  id: number;
  kind: 'find';
  /** Who asked. */
  asker: ContestantId;
  takenAt: Ticks;
  /** Where that was. */
  position: Position;
  /** Null while it is open. */
  ending: GoalEnding | null;

  /** Whom to find. */
  target: ContestantId;
  /** What the player was told about them, besides their name and how the two know each other. */
  told: Appearance & { lastSeen: { position: Position; time: Ticks } | null };
  /** Where the one who asked said they would wait. */
  waits: Waiting | null;
  /** What the player has found out, oldest first. */
  clues: readonly GoalClue[];
  /** People who fit, but turned out to be someone else. */
  ruledOut: readonly ContestantId[];
  /** Up to where contacts and `GameState.heard` have been gone through. */
  followed: { time: Ticks; heard: number };
  /** The two have met again, and it is not settled yet who goes with whom. */
  isReunion: boolean;
}

/** `isTold` is whether the player has passed it on to the one who asked. */
export type GoalClue = { isTold: boolean; position: Position; time: Ticks } & (
  /** Noticed someone who fits what they were told. It can be anyone. */
  | { type: 'fits'; who: ContestantId }
  /** Heard from someone else of a person who fits. */
  | { type: 'heard' }
  /** Killed someone who fits, without knowing who it was. */
  | { type: 'killed-someone'; who: ContestantId }
  /** Was with the person sought, and knows it was them. */
  | { type: 'met' }
  /** Told them who is looking for them. */
  | { type: 'answer'; answer: 'glad' | 'unwilling' }
  /** They are dead: read out at dawn, seen to die, killed by the player, or so the one who asked said. */
  | { type: 'dead'; how: 'announced' | 'seen' | 'killed' | 'told' }
);

/** The most important thing the player can tell the one who asked, and has not yet. */
export type GoalNews =
  | 'nothing'
  | 'seen'
  | 'heard'
  | 'killed-someone'
  | 'met'
  | 'glad'
  | 'unwilling'
  | 'with-you'
  | 'dead'
  | 'killed';

export interface GoalEnding {
  status: Exclude<GoalStatus, 'open'>;
  how: GoalEndingKind;
  time: Ticks;
  /** How the one who asked took it, once they know. */
  reaction: 'well' | 'badly' | null;
}

export type GoalStatus = 'open' | 'fulfilled' | 'failed' | 'dropped';

export type GoalEndingKind =
  /** Fulfilled: the two have met again, with the player there. */
  | 'reunited'
  /** Fulfilled: the player told the one who asked where the other is, or that they will not be found. */
  | 'told-alive'
  | 'told-unwilling'
  /** Fulfilled: the player brought the news of the death. */
  | 'told-dead'
  /** Failed: they had to say that they killed them. */
  | 'confessed'
  /** Failed: they were dead before they were found, and the one who asked knew. */
  | 'died-first'
  /** Failed: the one who asked is dead. */
  | 'asker-died'
  /** Fulfilled, though not by the player, who only heard of it. */
  | 'found-alone'
  /** Dropped by the player. */
  | 'dropped';

/** A goal of the player, in words and in parts, with only what the player knows. */
export interface GoalView {
  /** Stays the same. For `drop-goal`, and in `goal` events. */
  id: number;
  kind: 'find';
  status: GoalStatus;
  /** Such as "Find Omar". */
  title: string;
  /** Who asked. They gave their name. */
  asker: Appearance & { id: ContestantId; name: string; isWithYou: boolean };
  /** Whom to find. `id` and `isWithYou` tell nothing until the player knows who it is. */
  sought: Appearance & { id: ContestantId | null; name: string; relation: string; isWithYou: boolean };
  takenAt: Ticks;
  /** What the player was told, in one to three sentences. */
  told: readonly string[];
  /** What they have found out since, oldest first. */
  known: readonly { time: Ticks; text: string }[];
  /** Null while it is open. */
  ending: { how: GoalEndingKind; time: Ticks; text: string } | null;
}

/** A conversation that is over. */
export interface TalkRecord extends Pick<Talk, 'said' | 'moved'> {
  with: ContestantId;
  time: Ticks;
  outcome: TalkOutcome;
  /** As in `Talk`. */
  insisted?: Talk['insisted'];
  /** How they were when they said no, to tell later whether anything has changed. Only there if they did. */
  then?: {
    condition: NonNullable<EncounterView['condition']>;
    isHungry: boolean;
    /** How many people there were on both sides, if it was one of the others who stood in the way. */
    crowd: number | null;
  };
}

/** Something the player noticed about a companion, until it is told. */
export interface CompanionNews {
  who: ContestantId;
  what: Exclude<CompanionHappening, 'warned'>;
  /** The main reason, if they gave one. */
  reason: Reason | null;
}

export type CompanionHappening =
  /** Said what they think of how things are going. */
  | 'argued'
  /** Left openly. */
  | 'parted'
  /** Was not there any more when the player woke up or came back. */
  | 'gone'
  /** The same, with the player's food. */
  | 'stole-food'
  /** The two have lost each other. */
  | 'lost'
  | 'died'
  /** Is fighting someone else, close by. */
  | 'fought'
  /** Asked the player for food. */
  | 'hungry'
  /** Partner or family of a companion, who comes along from now on. */
  | 'brought'
  /** Told the player that someone was asking about them. */
  | 'warned';

/** The conversation the player is in, ready to show. */
export interface ConversationView {
  otherId: ContestantId;
  isCompanion: boolean;
  /** What they say now. */
  says: string;
  /** How they are taking it, as far as the player can tell. It depends on Conversation. */
  hint: string;
  /** Two to four things to say. Pass the id to `step` as `{ type: 'say', line: id }`. */
  lines: readonly { id: string; text: string }[];
  /** How many lines the player has said. */
  exchanges: number;
  /**
   * The person that they are asking the player about. Only there while they do. `known` is everyone
   * the player has met who fits what they said, whether it is them or not.
   */
  asksAbout?: Appearance & { known: readonly { id: ContestantId; name: Name | null; isCompanion: boolean }[] };
}

/** Someone who travels with the player, as far as the player can tell. */
export interface CompanionView extends Appearance {
  id: ContestantId;
  /** Null until they give it. */
  name: Name | null;
  /** The rest is null while they are out of sight. */
  condition: EncounterView['condition'];
  weapon: EncounterView['weapon'];
  doing: Exclude<EncounterView['doing'], 'facing-you' | 'running-away'> | null;
  /** Null also if they are on the same tile. */
  direction: Compass | null;
  distance: number | null;
  /** Whether `talk-to` is possible. */
  canTalk: boolean;
}

/** A fight. The two it started with take turns, attacker first in every pair, and so do any companions who were near. */
export interface Fight {
  between: readonly [ContestantId, ContestantId];
  /** The attacker strikes the first blow, because the other did not see it coming. */
  isSurprise: boolean;
  /** Turns taken so far, by either. */
  turns: number;
  inHand: readonly [ItemType | null, ItemType | null];
  /** Who has asked the other to stop already. NPCs only ask once. */
  hasPleaded: readonly [boolean, boolean];
  /** Who has cost whom how much health so far. Only there if anyone has. */
  harm?: readonly { by: ContestantId; to: ContestantId; health: number }[];
  /** What the player has been offered to stop, until they do something else. */
  offer: 'words' | 'food' | null;
  /**
   * Only there if companions were near when it began. Everyone's weapon and whether they have asked
   * are then in here, and the pairs above only say how it started.
   */
  melee?: Melee;
}

/** What makes a fight one of several people. */
export interface Melee {
  /** In the order of their turns, with the one who was attacked first. Nobody is ever taken off. */
  people: readonly Fighter[];
  /** From 1. It goes up when everyone has had their turn. */
  round: number;
  /** Turns since anyone last struck. If nobody does for a whole round, it is over. */
  quiet: number;
  /** Whether each side has struck yet, attackers first. */
  hasStruck: readonly [boolean, boolean];
  /** Who made the offer, and whether they speak for everyone on their side. */
  offeredBy: { id: ContestantId; isForAll: boolean } | null;
}

/** What someone in a fight of several people means to do. */
export type Stance =
  | 'strikes'
  /** Takes the blows meant for a companion. */
  | 'protects'
  /** Asked the others to stop. */
  | 'pleads'
  /** Tried to get away, and has not managed yet. */
  | 'runs'
  | 'holds-back'
  /** Agreed to stop, while others went on. */
  | 'stopped';

export interface Fighter {
  id: ContestantId;
  /** 0 for those with the attacker. */
  side: 0 | 1;
  inHand: ItemType | null;
  hasPleaded: boolean;
  /** Null until they have had a turn, or if they have to make up their mind again. */
  stance: Stance | null;
  /** Whom they last struck at or protect. */
  about: ContestantId | null;
  hasHadTurn: boolean;
  /** Has struck, protected or spoken up for their side. */
  hasHelped: boolean;
  /** Does not agree with the attack that their side made. */
  isAgainst: boolean;
  /** Dead, or got away, after so many turns. */
  out: { how: 'died' | 'fled'; at: number } | null;
}

export type FightEnd =
  /** `by` killed the other, or the last of the others. */
  | 'death'
  /** `by` got away, and nobody was left on their side. */
  | 'flight'
  /** `by` asked, and the other agreed. */
  | 'truce'
  /** Neither could go on. */
  | 'broke-off';

/** A fight that is over, between NPCs or with the player. */
export interface FightRecord {
  between: readonly [ContestantId, ContestantId];
  position: Position;
  time: Ticks;
  isSurprise: boolean;
  turns: number;
  end: FightEnd;
  by: ContestantId;
  /** Only there if companions took part: everyone who was there, attackers first, and who died or ran. */
  sides?: readonly [readonly ContestantId[], readonly ContestantId[]];
  dead?: readonly ContestantId[];
  fled?: readonly ContestantId[];
}

export type EncounterStage =
  /** The player has seen them, and does not seem to have been seen. */
  | 'spotted'
  /** Both know of each other. */
  | 'face-off'
  | 'talk'
  | 'fight'
  /** They are running from the player, who can go after them. See `EncounterView.runsTo`. */
  | 'chase'
  /** They are dead, and the player can take what they carried. */
  | 'spoils';

export type Question = Extract<EncounterAction['type'], `ask-${string}`>;

/** Someone the player has had an encounter with before. */
export interface Acquaintance {
  id: ContestantId;
  /** They have told the player their name. */
  isNamed: boolean;
}

export type Compass =
  | 'north'
  | 'north-east'
  | 'east'
  | 'south-east'
  | 'south'
  | 'south-west'
  | 'west'
  | 'north-west';

/** What anyone looks like at first sight. The age is a guess, to the nearest ten years. */
export interface Appearance {
  sex: Sex;
  apparentAge: number;
}

/** What the player can make out about the person in front of them. */
export interface EncounterView extends Appearance {
  stage: EncounterStage;
  otherId: ContestantId;
  /** Null until they give it. */
  name: Name | null;
  /** The player has had an encounter with them before. */
  hasMet: boolean;
  /** Null until the player has watched them or stands in front of them. */
  condition: 'unhurt' | 'hurt' | 'badly-hurt' | 'barely-standing' | null;
  /** Null as for `condition`. */
  weapon: ItemType | 'none' | null;
  doing: 'walking' | 'searching' | 'resting' | 'eating' | 'sleeping' | 'facing-you' | 'running-away' | 'dead';
  /** The room they are running into. Only there in the `chase` stage. */
  runsTo?: number;
  /** They have told the player to their face what they hold against them. */
  hasAccused: boolean;
  /** What they said, if it was in this encounter and is still true. */
  accusation: string | null;
  /** The warning that they called out as they met. `id` as in `warningsView`. */
  calledOut?: { id: number; text: string };
  /** What the player was told that may be about this person, by the `id` of `warningsView`. */
  warnedOf: readonly {
    id: number;
    /** Certain. If not, they only fit the description, and it had more to it than sex and age. */
    isSure: boolean;
  }[];
  /** Who is with them, as far as the player can see. */
  companions: readonly Appearance[];
  /** Null if they are on the same tile, or in the same room. */
  direction: Compass | null;
  /** Steps away. */
  distance: number;
  /** Null unless they are fighting. Their weapon is in `weapon`. */
  fight: {
    /** From 1. */
    round: number;
    /** What the player has in hand. Null is bare hands. */
    inHand: ItemType | null;
    /** How often it can still be fired. Null for weapons that are not fired. */
    shots: number | null;
    /** They have asked the player to stop, with or without food in return. */
    offer: 'words' | 'food' | null;
    /** Who asked, and whether that would end it for everyone or only for them. Null without an offer. */
    offeredBy: { id: ContestantId; isForAll: boolean } | null;
    /** Everyone in it, the player included and also those who fell or ran, in the order of their turns. */
    people: readonly FighterView[];
    /** Whose turn it is. Always the player's when the UI gets to see it. */
    turn: ContestantId;
  } | null;
  /** What the dead person carried. Empty before then. */
  spoils: readonly Item[];
  /** Only there while the player is at a body. */
  body?: {
    /** They were on the player's side. */
    isCompanion: boolean;
    /** How many more bodies with anything on them come after this one. */
    left: number;
  };
}

/** Someone in a fight, as far as the player can tell. */
export interface FighterView extends Appearance {
  id: ContestantId;
  isYou: boolean;
  side: 'yours' | 'theirs';
  /** Null until they give it. */
  name: Name | null;
  /** Null for the dead. */
  condition: EncounterView['condition'];
  /** What they have in hand. */
  weapon: ItemType | 'none';
  /** `ready` before they have done anything, or if someone struck them while they stood aside. */
  doing: 'ready' | 'striking' | 'trying-to-run' | 'protecting' | 'asking-to-stop' | 'holding-back' | 'stopped' | 'fled' | 'dead';
  /** Whom they last struck at, or are protecting. */
  about: ContestantId | null;
}

/** What someone tells the player they have seen. Always true as far as they know. */
export type Testimony =
  /** Someone who attacked them or whoever was with them, and may have killed. */
  | ({ kind: 'attacker'; hasKilled: boolean; time: Ticks } & Appearance)
  /** Someone they noticed, and where and when. */
  | ({ kind: 'person'; position: Position; time: Ticks } & Appearance)
  /** Someone was asking about the player. `warning` is the `id` of `warningsView`. */
  | ({ kind: 'hunter'; warning: number; position: Position; time: Ticks } & WarningLooks)
  /** A building that they have been through. */
  | { kind: 'searched-building'; site: number; position: Position }
  /** A hidden place that they have not searched. It is on the player's map from now on. */
  | { kind: 'hidden-place'; site: number; siteKind: SiteKind; position: Position }
  | { kind: 'nothing' };

/** The player and NPCs are the same type. `GameState.playerId` says which one is the player. */
export interface Contestant {
  id: ContestantId;
  name: Name;
  age: number;
  sex: Sex;
  /**
   * The UI must not show these, or anything worked out from them. The player has to learn of a tie
   * by inspecting people, which is not possible yet.
   */
  ties: readonly Tie[];
  /**
   * Null for the player, and for anyone whose turns are taken from outside. Holds personality, goal,
   * feelings and memories. Like ties, the UI must not show any of it or let it be worked out.
   */
  mind: Mind | null;
  /** When they are sent out of the base. Until then they cannot act or be met. */
  departsAt: Ticks;
  position: Position;
  /** Integer. Zero is dead. */
  health: number;
  maxHealth: number;
  stats: Stats;
  items: readonly Item[];
  /** The place they are in, or null out on the map. */
  location: Location | null;
  /** Ids of the hidden sites this contestant has found. See `visibleSites`. */
  discovered: readonly number[];
  /** Ticks spent awake that sleep has not yet made up for. */
  fatigue: Ticks;
  /** When hunger starts to cost health. */
  nourishedUntil: Ticks;
  /** Null when free to act now. */
  activity: Activity | null;
  collar: Collar;
  /** Null while alive. */
  death: Death | null;
}

/** Quadrants, as columns and rows from the north-west like `quadrantAt`. Changes at every dawn. */
export interface Zones {
  /** Deadly now, until the next dawn. */
  active: readonly Position[];
  /** Deadly from the next dawn, for one day. */
  announced: readonly Position[];
}

/** How the run ended for the player. */
export type Outcome =
  /** See `death` on the player for the cause. */
  | 'died'
  | 'sole-survivor'
  /** The last day ended with the player and someone else alive. Needs a disarmed collar. */
  | 'time-up';

/** Plain JSON data: no classes, functions, undefined or non-finite numbers. Never mutated. */
export interface GameState {
  seed: number;
  rng: Rng;
  time: Ticks;
  playerId: ContestantId;
  map: IslandMap;
  sites: readonly Site[];
  foraged: readonly ForagedSpot[];
  /** What has been opened and taken, for places where anything has. */
  traces: Readonly<Record<PlaceId, Trace>>;
  contestants: readonly Contestant[];
  zones: Zones;
  /** Every contact so far, oldest first. Not for the UI, which has the `contact` event. */
  contacts: readonly Contact[];
  /** Every fight that is over, oldest first. Not for the UI before the run is over. */
  fights: readonly FightRecord[];
  /** Not for the UI: it tells who noticed the player. */
  meetings: readonly Meeting[];
  /** Those on the run inside a large place. Only there if there are any. Not for the UI: it tells who is after the player. */
  flights?: readonly Flight[];
  /** Null while the player is free to go about their business. For the UI there is `encounterView`. */
  encounter: Encounter | null;
  /** Others the player has noticed and still has to deal with, in order. */
  sightings: readonly ContestantId[];
  acquaintances: readonly Acquaintance[];
  /** Conversations of the player that are over, oldest first. */
  talks: readonly TalkRecord[];
  /** Where and when others have told the player they saw someone. Not for the UI: it tells who. */
  heard: readonly { who: ContestantId; from: ContestantId; position: Position; time: Ticks }[];
  /** What the player has taken on for others, open or not, oldest first. For the UI there is `goalsView`. */
  goals: readonly PlayerGoal[];
  /** Who was asked after whom, oldest first. Not for the UI: it tells who is after whom. */
  inquiries: readonly Inquiry[];
  /** What the player was told about people who asked after them, oldest first. For the UI there is `warningsView`. */
  warnings: readonly Warning[];
  /** Who has told the player to their face what they did, oldest first. Not for the UI. */
  accusations: readonly Accusation[];
  /** Who has heard that someone was asking about the player, without having been there. */
  rumours: readonly Rumour[];
  /** Who died in front of the player. */
  seenDead: readonly ContestantId[];
  /** Who killed whom. Not for the UI: it tells more than the player knows. */
  killings: readonly Killing[];
  /** Empty whenever it is the player's turn, as they have been told by then. */
  companionNews: readonly CompanionNews[];
  /** Not for the UI, which has `companionsView` for the player's own companions. */
  groups: readonly Group[];
  /** What people decided and why, oldest first. Not for the UI before the run is over. */
  history: readonly HistoryEntry[];
  /** Keep going after the player dies, until one contestant is left or time runs out. */
  outlivesPlayer: boolean;
  /** Null while the run is going. Once set, nothing in the state changes any more. */
  outcome: Outcome | null;
}

/** A working copy of the state that is safe to change while a turn resolves. Sim internal. */
export interface DraftState extends GameState {
  sites: Site[];
  contestants: Contestant[];
  contacts: Contact[];
  fights: FightRecord[];
  history: HistoryEntry[];
  traces: Record<PlaceId, Trace>;
}

export type RejectionReason =
  /** Not a well-formed action. */
  | 'invalid-action'
  | 'unknown-contestant'
  /** The run has ended. See `GameState.outcome`. */
  | 'run-over'
  | 'dead'
  /** Not sent out of the base yet. */
  | 'inside'
  /** Busy, or another contestant is due to act first. */
  | 'not-your-turn'
  /** The way is sea, mountain or off the map. */
  | 'blocked'
  /** The base cannot be entered. */
  | 'locked'
  /** Not possible inside a place. Leave it first. */
  | 'in-location'
  /** Only possible inside a place. */
  | 'not-in-location'
  /** This room has no way out of the building. See `Scene.canLeave`. */
  | 'no-way-out'
  /** There is no such thing in this room, no such door, or no such goal that is open. */
  | 'out-of-reach'
  | 'no-food'
  /** There is someone to deal with first. See `encounterChoices`. */
  | 'in-encounter'
  /** There is nobody there. */
  | 'no-encounter'
  /** Not one of the choices at this point of the encounter. */
  | 'not-a-choice';

/** What an hour of rest does for someone's health. Tiredness never builds up meanwhile. */
export interface RestEffect {
  /** Points of health gained. */
  healed: number;
  /** Why it healed nothing, or null if it did. */
  blockedBy: 'starving' | 'full-health' | null;
}

/** What a sleep does for someone's health, up to the moment they wake. */
export interface SleepEffect {
  /** Points of health gained while they were not starving. What hunger cost them meanwhile is not taken off. */
  healed: number;
  /** Why it healed nothing, or null if it did. `too-short` if they woke before gaining a single point. */
  blockedBy: 'starving' | 'full-health' | 'too-short' | null;
  /** They are starving when they wake. If it healed them all the same, it stopped doing so along the way. */
  endsStarving: boolean;
}

export interface SleepForecast extends SleepEffect {
  /** They would starve to death before they wake. */
  diesOfHunger: boolean;
}

/** Something that happened to one contestant. */
export type ContestantEvent = { contestantId: ContestantId } & (
  /** Sent out of the base. Not sent for whoever leaves at the very start of the run. */
  | { type: 'departed' }
  | { type: 'moved'; from: Position; to: Position }
  | { type: 'entered'; place: PlaceId; placeKind: PlaceKind }
  | { type: 'changed-room'; room: number }
  | { type: 'left' }
  | {
      type: 'inspected';
      thing: number;
      thingKind: ThingKind;
      /** Null if nothing turned up, even if something well hidden is still in there. */
      found: Item | null;
      /** It had been opened before, by anyone. */
      wasOpened: boolean;
      /** Ids of hidden sites close by that came to light. Only outdoors. */
      discovered: readonly number[];
      /** There is no wild food here because someone foraged nearby recently. */
      pickedClean: boolean;
    }
  | { type: 'scanned'; discovered: readonly number[] }
  | ({ type: 'rested' } & RestEffect)
  | { type: 'ate'; food: Item }
  /** Fell asleep from exhaustion. `slept` or `woken` follows, as with any other sleep. */
  | { type: 'collapsed' }
  | ({ type: 'slept' } & SleepEffect)
  /** Sleep cut short because the dawn announcement named the quadrant they are in. */
  | ({ type: 'woken'; cause: 'zone-announced' } & SleepEffect)
  /** `by` and `weapon` as in `Death`. */
  | { type: 'died'; cause: DeathCause; by?: ContestantId; weapon?: ItemType | null }
  /**
   * The player noticed someone close by. Nothing tells the player when only the other did. Away
   * from the base an `encounter` follows, now or after the one that is going on.
   */
  | { type: 'contact'; otherId: ContestantId; position: Position }
  /** Someone cut short what the player was doing. Only the hours of a rest or sleep still count. */
  | {
      type: 'interrupted';
      action: Action['type'];
      healed: number;
      /** Only there if a rest or sleep healed nothing: why. */
      blockedBy?: NonNullable<SleepEffect['blockedBy']>;
    }
  /** Someone fired a gun, out of sight. Null for the same tile. */
  | { type: 'heard-shots'; direction: Compass | null; isNear: boolean }
  /** Someone is running after the player, who has just come from `room`. Hearing nothing does not mean that nobody is. */
  | { type: 'heard-footsteps'; room: number }
  | EncounterEvent
  | ConversationEvent
  /**
   * One of the player's goals was taken on, moved on or ended. `text` says how. It can come between
   * other events of a conversation, or after everything else.
   */
  | { type: 'goal'; goalId: number; what: 'taken' | 'progress' | Exclude<GoalStatus, 'open'>; text: string }
);

/** What was said between the player and `otherId`, or what the player noticed about a companion. */
export type ConversationEvent = { otherId: ContestantId } & (
  /** The player said a line, and this is the answer. What it led to follows. */
  | { type: 'said'; line: string; text: string; reply: string }
  /** How a conversation ended. An `encounter-over` follows, or a `fight-started`. */
  | {
      type: 'talk-over';
      outcome: TalkOutcome;
      /** Only there if a refusal is a warning, as the player keeps asking. Next time may go worse. */
      isWarning?: true;
    }
  /** Comes after everything else that happened in the step. */
  | { type: 'companion'; what: CompanionHappening; text: string }
);

type Side = 'you' | 'them';

/** What happened between the player and `otherId`. */
export type EncounterEvent = { otherId: ContestantId } & (
  /**
   * `text` is what someone says who is after the player for something, or who calls out a warning. For
   * a warning, `warning` is its id in `warningsView`, and `isUnseen` says that the player had not
   * noticed them until they called.
   */
  | { type: 'encounter'; how: EncounterStart; asksForFood: boolean; text?: string; warning?: number; isUnseen?: true }
  /** The player got a better look, without being noticed. */
  | { type: 'watched' }
  | { type: 'agreed-to-talk' }
  /** They would rather not, and leave. `text` is what they say, and is not there if they say nothing. */
  | { type: 'would-not-talk'; text?: string }
  | { type: 'told-name'; name: Name }
  | { type: 'told-seen'; seen: Testimony }
  | { type: 'would-not-say'; question: Question }
  | { type: 'gave-food'; food: Item }
  /** The player handed over a weapon, to be left in peace. */
  | { type: 'gave-weapon'; item: Item }
  | { type: 'got-food'; food: Item }
  | { type: 'no-food-given'; why: 'has-none' | 'will-not-share' }
  /**
   * With surprise on their side, whoever attacked has struck already, and a `struck` follows. Only when
   * the player has caught up with someone (`you-caught-up`) is that first move still up to them.
   */
  | {
      type: 'fight-started';
      /** The side of the attacker. With companions, that need not be the player or `otherId` themselves. */
      by: Side;
      isSurprise: boolean;
      /** What they say as they attack, if they are after the player for something. */
      text?: string;
      /** Only there in a fight with companions: who attacked whom. */
      between?: readonly [ContestantId, ContestantId];
    }
  | {
      type: 'struck';
      by: Side;
      weapon: ItemType | null;
      result: 'missed' | 'light' | 'solid' | 'heavy';
      /** Health lost. Null if it was not the player's. */
      damage: number | null;
      /** That was the last shot. */
      isEmpty: boolean;
      /** Only there if whoever was hit stepped in the way: whom the blow was meant for. */
      meantFor?: ContestantId;
    }
  | { type: 'changed-weapon'; by: Side; weapon: ItemType | null }
  | { type: 'flee-failed'; by: Side }
  /** Someone asked the other to stop. The player answers with `accept-truce`, or anything else to refuse. */
  | { type: 'truce-offered'; by: Side; withFood: boolean }
  /** They would not stop. */
  | { type: 'truce-refused' }
  /** `companion` has talked the others into stopping, and the player has the last word, as after a `truce-offered`. */
  | { type: 'talked-round'; companion: ContestantId }
  /** The player has accepted peace with this one, who gave them the food if it was offered. The others fight on. */
  | { type: 'made-peace'; food: Item | null }
  /** The player killed the last of them. While others fight on, or if a companion did it, it is a `deed`. */
  | { type: 'you-killed'; weapon: ItemType | null }
  /** In a fight with companions: what someone did, if it was not between the player and an opponent. */
  | ({ type: 'deed'; by: ContestantId } & Deeds)
  | { type: 'took'; item: Item }
  /** They are running from the player into `room`. The choices are `chase` and `let-go`. Again after every room. */
  | { type: 'ran-off'; room: number }
  /** The player can go on. Unless it was the player who left, the other person is still close. */
  | { type: 'encounter-over'; how: EncounterEnd }
);

/** Whoever does it is `by`. `otherId` is that person too, or if it is the player, whom it is about. */
export type Deeds =
  | {
      deed: 'struck';
      target: ContestantId;
      weapon: ItemType | null;
      result: 'missed' | 'light' | 'solid' | 'heavy';
      isEmpty: boolean;
      /** As in `struck`. */
      meantFor?: ContestantId;
    }
  | { deed: 'killed'; target: ContestantId; weapon: ItemType | null }
  /** From now on takes the blows meant for `target`. */
  | { deed: 'protects'; target: ContestantId }
  | { deed: 'holds-back' }
  /** Before anything else: does not like it that `target`, a companion, attacked. */
  | { deed: 'objects'; target: ContestantId }
  | { deed: 'changed-weapon'; weapon: ItemType | null }
  | { deed: 'asked-to-stop'; withFood: boolean }
  /** Agreed to stop, or not. If all of them do, `encounter-over` or a `truce-offered` follows. */
  | { deed: 'agreed-to-stop' }
  | { deed: 'would-not-stop' }
  | { deed: 'fled' }
  | { deed: 'flee-failed' }
  /** After the fight: a companion took something for themselves, or minds that nothing was left. */
  | { deed: 'took'; item: Item }
  | { deed: 'felt-cheated' };

export type EncounterStart =
  /** A `fight-started` follows. It can be a companion they attacked, or who attacked them. */
  | 'they-attacked'
  | 'you-noticed'
  | 'both-noticed'
  /** They walked up to the player, who had not noticed them. */
  | 'they-approached'
  | 'you-approached'
  /** They noticed the player, who was trying to stay unseen. */
  | 'they-noticed-you'
  /** The player ran after them and has got hold of them. A `fight-started` follows, and the player has the first move. */
  | 'you-caught-up';

export type EncounterEnd =
  /** The player hid, and was not found. */
  | 'hidden'
  | 'slipped-away'
  /** The player turned and went. */
  | 'left'
  /** They moved on while the player was watching. */
  | 'lost-sight'
  /** They turned and went. */
  | 'they-left'
  /** The end of a conversation. */
  | 'parted'
  /** The player got out of a fight, or they did. */
  | 'fled'
  | 'they-fled'
  /** The player did not go after them, or stopped doing so. */
  | 'let-go'
  /** The player went after them, but there is no telling where they went. */
  | 'lost-them'
  /** The player went after them, but they are out of the building. */
  | 'they-got-out'
  | 'truce'
  /** Neither could go on fighting. */
  | 'broke-off'
  /** The player has killed them, and is done with the body. */
  | 'killed'
  | 'they-died';

/** Something that happened during a step, for the UI to describe. In the order it happened. */
export type GameEvent =
  | ContestantEvent
  /** Sent at the start of day 2 and later. Read day 1's announcement from `GameState.zones`. */
  | {
      type: 'dawn';
      /** The day that is starting. */
      day: number;
      active: readonly Position[];
      announced: readonly Position[];
      /** Everyone who died since the last dawn. Those killed by this dawn's zones come tomorrow. */
      dead: readonly ContestantId[];
      /** How many are left once `dead` is taken off, so it also counts this dawn's victims. */
      remaining: number;
    }
  | { type: 'ended'; outcome: Outcome };

export type StepResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  /** `state` is the same object that was passed in. */
  | { ok: false; state: GameState; reason: RejectionReason };
