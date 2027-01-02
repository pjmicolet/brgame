import { CONFIG } from '../config.ts';
import { firstDayWith } from '../pressure.ts';
import type { MemoryKind, Reason } from '../types.ts';
import type { Says, VariedSays } from './types.ts';

/** Words outside the trees. They follow the same rules as `says` in stranger.ts. */

/** How someone is taking a conversation, for a player who is good at reading people. */
export type Mood = 'open' | 'torn' | 'closed' | 'afraid' | 'going' | 'hostile';

/** High Conversation: a clear sign for each mood. */
export const CLEAR_HINTS: Readonly<Record<Mood, readonly Says[]>> = {
  open: [
    { if: { manner: 'hard' }, text: '{Their} shoulders drop. {They} has stopped looking for a way out.' },
    { text: '{They} has come a step closer without noticing.' },
  ],
  torn: [{ text: '{They} starts to say something, then thinks better of it.' }],
  closed: [{ text: '{They} answers, but keeps {their} distance.' }],
  afraid: [{ text: '{They} keeps looking at your hands.' }],
  going: [{ text: '{They} glances over {their} shoulder, at the way out.' }],
  hostile: [{ text: '{They} has gone very still, and is watching your throat.' }],
};

/** Ordinary Conversation: only whether it is going well. */
export const VAGUE_HINTS: Readonly<Record<'well' | 'unsure' | 'badly', readonly Says[]>> = {
  well: [{ text: '{They} seems a little calmer.' }],
  unsure: [{ text: '{They} is hard to read.' }],
  badly: [{ text: '{They} looks tense.' }],
};

/** Low Conversation: nothing to go by. */
export const NO_HINT = "You can't tell what {they} is thinking.";

const LAST_DAYS = { from: firstDayWith(CONFIG.betrayal.lastResortFrom) } as const;

/** What the player notices about companions. `{who}` is their name, or such as "the woman". */
export const HAPPENINGS = {
  argued: [
    { if: { about: 'food' }, text: '{Who} stops. "We have nothing to eat. Is this your plan?"' },
    { if: { about: 'unequal' }, text: '{Who} stops. "Some of us have more than others. I can count, you know."' },
    { if: { about: 'days' }, text: '{Who} stops. "There are not many days left. You know what that means."' },
    { if: { about: 'threats' }, text: '{Who} stops. "Threatening people. Is that what we do now?"' },
    { if: { about: 'slow' }, text: '{Who} stops. "We are too slow like this. We will all pay for it."' },
    { text: '{Who} stops. "This isn\'t working. I want you to know that."' },
  ],
  parted: [
    { if: { about: 'someone' }, text: '"I found who I needed. I\'m going along. Thank you for everything."' },
    { if: { manner: 'hard' }, text: '"This is as far as I go." {Who} turns and walks off.' },
    { text: '"I\'m sorry. I have to go on alone." {Who} turns and leaves.' },
  ],
  gone: [{ text: '{Who} is gone. There was no goodbye.' }],
  'stole-food': [{ text: '{Who} is gone, and so is your food.' }],
  lost: [{ text: 'You have lost sight of {who}.' }],
  died: [{ text: '{Who} is dead.' }],
  fought: [{ text: '{Who} is in a fight with someone.' }],
  hungry: [{ text: '{Who} has nothing left to eat, and asks you for food.' }],
  wary: [
    { if: { manner: 'frightened' }, text: '{Who} backs away from you. "You were here. The whole time. You were here."' },
    { if: { manner: 'friendly' }, text: '{Who} looks at you for too long. "You were here... Did you hear nothing?"' },
    { if: { manner: 'hard' }, text: '{Who} looks at you, then at your hands. "You were here."' },
    { text: '{Who} looks at you. "You were here. You must have heard something."' },
  ],
  // These four are only used for someone who really has a plan to kill in the group, or has just done it.
  'spoke-darkly': [
    { if: { manner: 'frightened' }, text: '{Who} does not look at you. "Only one of us can live. I wish I could stop thinking it."', or: ['{Who} pulls at a sleeve. "What would you do? To be the one who lives?"'] },
    { if: { manner: 'friendly' }, text: '{Who} smiles, but not for long. "It\'s a shame. That only one can live, I mean."', or: ['"I like to think I\'m a good person," says {who}. "It\'s getting harder."'] },
    { if: { manner: 'hard' }, text: '"Only one goes home," says {who}. "Sooner or later, someone here has to act on that."', or: ['"We walk together," says {who}. "Until we don\'t."', '{Who} looks around the group. "There are too many of us for the way this ends."'] },
    { if: { manner: 'grieving' }, text: '"In the end there is one left," says {who}. "However kind we are until then."', or: ['"I used to know what was right," says {who}, to nobody.'] },
    { text: '"Only one of us will live," says {who}. "We both know it."', or: ['"Do you ever think about the last night?" asks {who}. "About who is still there?"'] },
    { if: { manner: 'frightened', day: LAST_DAYS }, text: '"There\'s no time left," {who} keeps whispering. "There\'s no time left."', or: ['{Who} is shaking. "I don\'t want to die here. I\'d do anything. Anything."'] },
    { if: { manner: 'friendly', day: LAST_DAYS }, text: '"I\'m sorry," says {who}, and will not say what for.', or: ['"I wanted everyone here to live," says {who}. "It doesn\'t work like that."'] },
    { if: { manner: 'hard', day: LAST_DAYS }, text: '"Day {day}," says {who}. "No more time to be polite about it."', or: ['"One of us at most," says {who}. "And it\'s nearly over. Think about that."'] },
    { if: { manner: 'grieving', day: LAST_DAYS }, text: '"It has to end," says {who}. "Somebody has to make it end."', or: ['"What would I still lose?" asks {who}. "Tell me. What is left?"'] },
    { if: { day: LAST_DAYS }, text: '"I want to live," says {who}, much too quietly. "Whatever it takes."', or: ['"Day {day}," says {who}. "We can\'t both pretend much longer."'] },
  ],
  'sized-up': [
    { if: { night: true, youArmed: true }, text: '{Who} looks at your weapon. "Do you keep that beside you when you sleep?"', or: ['"I could hold on to that for you tonight," says {who}, looking at your weapon.'] },
    { if: { youArmed: true }, text: '{Who} keeps looking at your weapon, and looks away when you notice.', or: ['"Is that heavy?" asks {who}, with a nod at your weapon. "You could put it down."'] },
    { if: { night: true }, text: '"You look tired," says {who}. "Go to sleep. I\'ll stay up."', or: ['"Go on, lie down," says {who}. "One of us should sleep."'] },
    { if: { manner: 'hard' }, text: '"Who keeps watch tonight?" asks {who}. "Nobody? Good to know."', or: ['"You sleep deeply?" asks {who}. "Some people do."'] },
    { text: '{Who} asks who will keep watch tonight, and how deeply everyone sleeps.', or: ['{Who} stands too close, says nothing, and steps back when you turn around.'] },
  ],
  watched: [
    { if: { night: true }, text: 'Someone in your group whispers to you. "{Who} isn\'t sleeping. Just sits there and looks at us."', or: ['Someone in your group whispers. "Stay near me tonight. It\'s {who}. I can\'t say why."'] },
    { text: 'Someone in your group takes you aside. "I don\'t like how {who} looks at us. Be careful tonight."', or: ['"Have you seen {who}\'s face?" someone in your group asks you. "I wouldn\'t sleep next to that."'] },
  ],
  'killed-sleeper': [{ text: 'It was {who}. You saw it. They were asleep.' }],
  brought: [{ text: 'Someone your companion knows has found you. {Who} is coming along.' }],
} as const satisfies Record<string, readonly VariedSays[]>;

/** Why someone will not talk to the player at all, as far as they let on. */
export type Unwilling = 'uncaring' | 'aggressive' | 'distrust' | 'fear' | 'dislike' | 'survival' | 'stop-killing' | 'kill' | 'days' | 'wronged' | 'history' | 'killer' | 'other';

/** What the player did to them, rather than something that passed between the two. */
const WRONGS: ReadonlySet<MemoryKind> = new Set([
  'attacked', 'attacked-companion', 'killed-companion', 'killed-dear', 'attacked-dear', 'needless-attack', 'stole-food', 'threatened', 'robbed-by', 'refused-food',
  'slipped-away', 'left-asleep', 'gave-away', 'let-down', 'left-alone', 'left-with-nothing',
]);

/** The heaviest of their reasons that there are words for. */
export function unwillingFor(reasons: readonly Reason[]): Unwilling {
  for (const reason of reasons) {
    switch (reason.type) {
      case 'trait':
        if (reason.trait === 'empathy') return 'uncaring';
        if (reason.trait === 'aggression') return 'aggressive';
        break;
      case 'feeling':
        return reason.feeling === 'trust' ? 'distrust' : reason.feeling === 'fear' ? 'fear' : 'dislike';
      case 'goal':
        if (reason.goal === 'survive') return 'survival';
        if (reason.goal === 'stop-killing' || reason.goal === 'kill') return reason.goal;
        break;
      case 'memory':
        return WRONGS.has(reason.memory) ? 'wronged' : 'history';
      case 'situation':
        if (reason.situation === 'days-running-out') return 'days';
        if (reason.situation === 'out-to-kill') return 'killer';
        if (reason.situation === 'had-it-out') return 'wronged';
        break;
    }
  }
  return 'other';
}

/** What they say as they turn away. It should hint at the reason, and never explain it. */
export const WILL_NOT_TALK: Readonly<Record<Unwilling, readonly Says[]>> = {
  killer: [
    { if: { youHurt: true }, text: "You're bleeding. Good. That saves me some work." },
    { if: { youArmed: true }, text: "Go on, lift it. The others tried that too." },
    { if: { met: true }, text: "You again. I don't leave things half done." },
    { if: { night: true }, text: 'You should have stayed in the dark.' },
    { text: 'You know who I am. So you know there is nothing to say.' },
    { text: "Don't beg. It takes longer, and it changes nothing." },
  ],
  uncaring: [
    { if: { manner: 'frightened' }, text: "I can't worry about you as well. I can't. Go." },
    { if: { manner: 'friendly' }, text: "You'll have to find someone else to talk to. Sorry." },
    { if: { manner: 'hard' }, text: 'You mean nothing to me. Keep it that way.' },
    { if: { manner: 'grieving' }, text: "Whatever it is, I don't care. Not about that. Not about anything." },
    { text: "Whatever you need, it's not my problem." },
  ],
  aggressive: [
    { if: { manner: 'frightened' }, text: "Go away! I'll hit you. I mean it, I will!" },
    { if: { manner: 'friendly' }, text: "Not now. I'm angry enough as it is. Just go." },
    { if: { manner: 'hard' }, text: 'Walk on, while I still let you.' },
    { if: { manner: 'grieving' }, text: 'Leave, before I take all of this out on you.' },
    { text: "One more word and you'll be sorry. Go." },
  ],
  distrust: [
    { if: { manner: 'frightened' }, text: "No. I don't know what you want. Stay there. Please, just stay there." },
    { if: { manner: 'friendly' }, text: "I'm sorry. I'd like to believe you. I can't." },
    { if: { manner: 'hard' }, text: "Talk? That's how it starts. No." },
    { if: { manner: 'grieving' }, text: "I'm done believing people. Let me be." },
    { if: { met: true }, text: "You again. No. I don't trust you." },
    { text: "I don't know what you're after. I won't wait to find out." },
  ],
  fear: [
    { if: { manner: 'frightened' }, text: "No, no. Don't hurt me. I'm going. I'm going!" },
    { if: { manner: 'friendly' }, text: 'Sorry. You scare me. I know how that sounds.' },
    { if: { manner: 'hard' }, text: "Not another step. I'm leaving, and you're staying here." },
    { if: { manner: 'grieving' }, text: "Not you. ...Please. I haven't got the strength." },
    { if: { youArmed: true }, text: "I can see what you're carrying. No. Don't follow me." },
    { text: "You frighten me. There, I said it. Don't follow me." },
  ],
  dislike: [
    { if: { manner: 'frightened' }, text: "I don't like this. I don't like how you look at me. No." },
    { if: { manner: 'friendly' }, text: "I'd rather not. It's nothing... Well. Maybe it is." },
    { if: { manner: 'hard' }, text: "I don't like your face. Keep walking." },
    { if: { manner: 'grieving' }, text: 'Not you. Leave me alone.' },
    { if: { met: true }, text: 'You again. We have nothing to say to each other.' },
    { text: "There's something about you. ...No. I'm going." },
  ],
  survival: [
    { if: { manner: 'hard', day: { from: 4 } }, text: "Day {day}. I didn't last this long by talking." },
    { if: { manner: 'frightened' }, text: "I just want to live. I can't stop for anyone. I'm sorry." },
    { if: { manner: 'friendly' }, text: "I have to think of myself now. I'm sorry. I really am." },
    { if: { manner: 'hard' }, text: 'Only one of us gets out of here. So what is there to talk about?' },
    { if: { manner: 'grieving' }, text: "I'm still breathing. That's all I can manage. Go away." },
    { text: "I'm trying to stay alive. Talking won't help with that." },
  ],
  'stop-killing': [
    { if: { manner: 'frightened' }, text: 'Leave me out of it. All of it. Please.' },
    { if: { manner: 'friendly' }, text: 'I want no part in this. Not even a word of it. Sorry.' },
    { if: { manner: 'hard' }, text: "I'm not playing. Not their game, and not yours." },
    { if: { manner: 'grieving' }, text: "None of this is worth a word. I'm going." },
    { text: 'I want nothing to do with any of this. That means you, too.' },
  ],
  kill: [
    { if: { score: 'you', manner: 'frightened' }, text: "Not now. I can't do it now. ...But I haven't forgotten you." },
    { if: { score: 'you', manner: 'friendly' }, text: "No. If I talk to you, I'll start to doubt it. We're not finished." },
    { if: { score: 'you', manner: 'hard' }, text: "Not here. Not like this. But you and I aren't done." },
    { if: { score: 'you', manner: 'grieving' }, text: "I've nothing to say to you. Not yet. You'll know when." },
    { if: { score: 'you' }, text: "You and I have something to settle. Not with words." },
    { if: { manner: 'frightened' }, text: "I can't. There's something I have to do first. Don't ask." },
    { if: { manner: 'friendly' }, text: 'Not now. I have something to settle. Better if you stay out of it.' },
    { if: { manner: 'hard' }, text: "I have something to settle here. Don't get in my way." },
    { if: { manner: 'grieving' }, text: 'There is one thing left for me to do. It is not talking.' },
    { text: "I have something to settle, and you're holding me up." },
  ],
  days: [
    { if: { manner: 'frightened' }, text: "There's no time. There's no time left! Let me go." },
    { if: { manner: 'friendly' }, text: 'Day {day}. ...I would have liked to, a few days ago. Not any more.' },
    { if: { manner: 'hard' }, text: 'Day {day}. The time for talking is over.' },
    { if: { manner: 'grieving' }, text: "It's nearly over. Let me have the rest of it in peace." },
    { text: 'Day {day}. You know what that means. Stay away from me.' },
  ],
  wronged: [
    { if: { manner: 'frightened' }, text: "It's you! No. Stay away. I know what you did." },
    { if: { manner: 'friendly' }, text: "I tried to forget what you did. I can't." },
    { if: { manner: 'hard' }, text: "I know what you did. Be glad I'm only walking away." },
    { if: { manner: 'grieving' }, text: 'You. After what you did. ...No.' },
    { text: "I haven't forgotten what you did. We're not talking." },
  ],
  history: [
    { if: { manner: 'frightened' }, text: 'Not again. Please. I went through that once.' },
    { if: { manner: 'friendly' }, text: "We tried that, you and I. Let's leave it there." },
    { if: { manner: 'hard' }, text: "You and I are done. Don't make me say it twice." },
    { if: { manner: 'grieving' }, text: 'You again. ...No. Not again.' },
    { text: "We've been through this. No more." },
  ],
  other: [
    { if: { manner: 'frightened' }, text: "I can't. I'm sorry. I have to go." },
    { if: { manner: 'hard' }, text: 'No. Out of my way.' },
    { text: "No. I don't want to talk." },
  ],
};

/** Added to what someone says as they join the player, who does not know their name yet. Keep it short. */
export const INTRODUCTIONS: readonly Says[] = [
  { if: { manner: 'frightened' }, text: "I'm... I'm {name}." },
  { if: { manner: 'friendly' }, text: "I'm {name}, by the way." },
  { if: { manner: 'hard' }, text: "{Name}. That's my name." },
  { if: { manner: 'grieving' }, text: 'My name is {name}.' },
  { text: "I'm {name}." },
];

/** The same for someone who comes along with them. The manner is that of the one who speaks. */
export const PRESENTATIONS: readonly Says[] = [
  { if: { manner: 'hard' }, text: 'That one is {name}.' },
  { text: 'And this is {name}.' },
];
