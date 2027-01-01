import type { Cause, FormerTrait, ModifierKind, Quality } from './character.ts';
import type { GoalNews } from './goals.ts';
import type { MemoryKind, Outlook, SoloKind } from './memories.ts';
import type { Feeling, Goal, GoalKind, Value } from './people.ts';
import type { WrongKind } from './revenge.ts';
import type { ContestantId, ItemType, Position, Ticks } from './world.ts';

/** One thing that weighed in a decision, and was true when it was made. */
export type Reason =
  | { type: 'trait'; trait: Quality | FormerTrait; isHigh: boolean }
  | { type: 'value'; value: Value }
  | { type: 'refuses-to-kill' }
  | { type: 'goal'; goal: GoalKind; target: ContestantId | null }
  | { type: 'feeling'; feeling: keyof Feeling; isHigh: boolean; toward: ContestantId }
  | { type: 'memory'; memory: MemoryKind; of: ContestantId | null; time: Ticks }
  | { type: 'need'; need: 'hungry' | 'no-food' | 'last-food' | 'plenty-of-food' | 'healing' }
  | { type: 'outlook'; outlook: Outlook }
  | { type: 'situation'; situation: Situation; about: ContestantId | null };

export type Situation =
  /** Only one can live, and there are few days left. */
  | 'days-running-out'
  /** They have been attacked, robbed or threatened too often, or lost companions to violence. */
  | 'hardened'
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
  /** `about` is one of the killers. */
  | 'known-killer'
  /** They are one of the killers themselves. */
  | 'out-to-kill'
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
  /** `about` spoke to them out of nowhere, or from right behind them. */
  | 'startled'
  | 'startled-close-by'
  /** `about` has a weapon. */
  | 'armed'
  /** They have told `about` to their face what they did. */
  | 'had-it-out'
  /** About a large place: others will come there, for good or ill. */
  | 'others-will-come'
  /** They have searched everything around them. */
  | 'nowhere-else'
  | 'far-away'
  /** They have the medicine they came for, or there is none left as far as they can tell. */
  | 'found-enough'
  | 'nothing-left'
  /** A door stayed locked to them, whether or not they tried to break in. */
  | 'door-held'
  /** Someone was breaking into a room. */
  | 'heard-break-in'
  /** Nothing came of it in all the time they wanted to give it. */
  | 'stayed-long-enough'
  /** Someone was there whom they did not want to be near. */
  | 'not-alone-there'
  /** `about` was there when a companion was killed or went missing, along with others or as the only one. */
  | 'was-there'
  | 'only-one-there'
  /** `about` threatens them, or for a companion: was threatened by the player. */
  | 'was-threatened'
  | 'stands-ground'
  | 'not-impressed'
  | 'known-to-kill'
  /** `about` has threatened them before. */
  | 'asked-again'
  /** They do not believe that the gun of `about` is loaded, have seen that it is, or that it is not. */
  | 'doubts-the-gun'
  | 'proved-loaded'
  | 'gun-not-loaded'
  /** They have no real weapon themselves. */
  | 'badly-armed'
  /** `about` was threatened by them and refused, doubted the gun, looked at them for too long, or ran. */
  | 'was-refused'
  | 'was-doubted'
  | 'kept-waiting'
  | 'ran-from-them'
  /** `about` said they had nothing, which they do not believe, or do. */
  | 'not-believed'
  | 'has-nothing'
  | 'got-what-they-wanted'
  /** `about` might come after them. */
  | 'might-follow'
  /** Not many people are alive any more. */
  | 'few-left'
  /** They do not travel with `about` any more, or `about` is dead. */
  | 'no-longer-together'
  /** `about` leads them, and went somewhere else. */
  | 'went-with-leader';

/** What someone goes to a large place for. Medicine only takes them where there may be some. */
export type VisitKind = 'medicine' | 'ambush' | 'look-around';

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
  /** For `headed-for-large-place` and `left-large-place`, with the id of the place. */
  visit?: VisitKind;
  site?: number;
  /** For `used-medicine`, `found-weapon`, and `killed` unless it was with bare hands. */
  item?: ItemType;
  /** For `gained-modifier` and `lost-modifier`. If someone else caused it, they are in `with`. */
  modifier?: ModifierKind;
  cause?: Cause;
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
  /** Handed something over to `with`, the player, who threatened them, or did not. */
  | 'gave-in'
  | 'stood-firm'
  /** Told `with`, the player, that the gun was not loaded. */
  | 'called-bluff'
  /** Demanded something from `with` by threat, and fired to prove that they meant it. */
  | 'threatened'
  | 'fired-warning'
  /** Hurt `with`, who had given in to them. */
  | 'hurt-anyway'
  | 'changed-goal'
  /** Began to see to their wounds. */
  | 'used-medicine'
  | 'headed-for-large-place'
  | 'left-large-place'
  /** Heard someone breaking into a room: went there, stayed where they were, or left. */
  | 'went-to-look'
  | 'kept-clear'
  | 'made-off'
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
  /** What they did when `with` spoke to them and they had not noticed them. Among NPCs, `calmed-down` is not noted. */
  | 'calmed-down'
  | 'backed-off'
  | 'took-fright'
  | 'raised-weapon'
  /** Told `with`, the player, that they may join later. `refused` and `joined` are the other answers. */
  | 'put-off'
  /** Had enough of a conversation with `with`, the player, and left. */
  | 'walked-off'
  /** Had a conversation with `with`, the player, that came to a peaceful end. */
  | 'talked'
  /** Would not answer a question of `with`, the player or someone on a hunt. */
  | 'kept-quiet'
  | 'attacked'
  /** Went along with a companion who turned on another. `with` is the companion, and whom they attacked. */
  | 'sided-with'
  /** Made up their mind to kill `with`, a companion, in their sleep. `attacked` or `gave-up-plan` follows, or not. */
  | 'planned-to-kill'
  /** Will not kill `with` after all. */
  | 'gave-up-plan'
  /** Suspects a companion of having killed another. `with` is the suspect, and the victim. */
  | 'suspected'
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
  /** Let the player, in `with`, see or hear something of their plan to kill a companion. */
  | 'gave-hint'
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
  /** Woke up to find the body of `with`, a companion, or found that they were not there any more. */
  | 'found-body'
  | 'missed-someone'
  /** Woke up to find that `with`, a companion, had gone on without them. */
  | 'woke-alone'
  /** Heard at dawn that `with`, whom they knew, is dead. */
  | 'heard-death'
  /** Things the player did for a goal. `with` is who asked, and whom they seek. No reasons are known. */
  | 'promised-to-look'
  | 'brought-word'
  | 'gave-up-looking'
  /** Things the player did to threaten `with`. No reasons are known. */
  | 'demanded-food'
  | 'demanded-weapon'
  | 'backed-down'
  /** Found `with`, the person they sought, and the player was there. */
  | 'found-each-other'
  /** Something has changed them, or no longer does. */
  | 'gained-modifier'
  | 'lost-modifier'
  | SoloKind;
