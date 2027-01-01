import { CONFIG } from '../config.ts';
import { firstDayWith } from '../pressure.ts';
import type { Manner, VariedSays, When } from './types.ts';

/**
 * What a companion says once the player has noticed that something is wrong. All of it has to be true whether they mean
 * to kill the player, someone else, or nobody any more, as the player is never told which.
 */

type Ways = readonly [string, ...string[]];
/** `late` is for the last days, when people grow desperate. */
type InManners = Readonly<Record<Manner, { readonly early: Ways; readonly late: Ways }>>;

const LATE = { from: firstDayWith(CONFIG.betrayal.lastResortFrom) } as const;

const varied = (when: When, [text, ...or]: Ways): VariedSays => ({ if: when, text, or });

const inManners = (words: InManners, when: When): VariedSays[] =>
  (Object.keys(words) as Manner[]).flatMap((manner) => [
    varied({ ...when, manner }, words[manner].early),
    varied({ ...when, manner, day: LATE }, words[manner].late),
  ]);

const WHAT_IS_WRONG: InManners = {
  frightened: {
    early: ["Only one of us can live. How am I supposed to act? Doesn't it scare you?", "Don't look at me like that. ...One. Only one goes home. You know that."],
    late: ["There's hardly any time left! Only one of us... How can anyone be calm?", "Day {day}! It's day {day}, and only one can live. What do you want me to say?"],
  },
  friendly: {
    early: ['You noticed. ...Only one of us goes home. It makes it hard to sit here and smile.', 'Only one gets to live. How does anyone stay kind, knowing that?'],
    late: ["It's nearly over. And it can't end well for both of us. That's what it is.", 'Day {day}. ...I look at you, and I know that one of us at most goes home.'],
  },
  hard: {
    early: ['One of us lives. You can count, too. Why ask me?', "What do you think it is? One goes home. The rest don't.", "You know the rules as well as I do. That's what it is."],
    late: ["Day {day}. One walks out, and it's nearly time. Don't ask me what's strange.", 'No more days to waste. Only one gets out. What did you think this was?'],
  },
  grieving: {
    early: ['It ends with one person. Just one. Would you act any different, knowing that?', 'However kind we are, one is left. ...That is what is wrong. All of it.'],
    late: ["It's almost done. One of us, or neither. I'm so tired of knowing that.", "So little time. And then one, alone. Who wouldn't be strange?"],
  },
  plain: {
    early: ["Only one of us can live. You must think about it, too. ...That's what it is.", "Strange? Only one gets to go home. I don't know how to be normal about that."],
    late: ["Day {day}. It ends soon, and only one of us can live. That's what it is.", "There's no more later. Soon it's one of us, or none. You feel it, too."],
  },
};

const TO_APPEAL: InManners = {
  frightened: {
    early: ["I know. I know we have. ...Can we not talk about it now?", '...I heard you. Please. Say something else. Anything.'],
    late: ['Far? Look how little is left! ...I heard you. I did.', "I know how far we've come. I know! ...It's just so close to the end."],
  },
  friendly: {
    early: ["...We have. I haven't forgotten that.", "You say it as if it were simple. ...I heard you."],
    late: ["We have. And there's so little left. ...I heard you.", "All this way. ...I wish it weren't day {day}."],
  },
  hard: {
    early: ['...You talk too much. But I heard you.', "Far, yes. That's not the same as the end.", "I know how far it was. I walked it, too."],
    late: ["Day {day}, and you talk about how far we've come. ...I heard you.", 'It was a long way. The rest is short.'],
  },
  grieving: {
    early: ['...Far. Yes. And it was a hard road.', 'I hear you. ...Give me a minute.'],
    late: ["It's nearly over. ...I know how far we've come. I know.", 'So far. And so little left of it. ...I heard you.'],
  },
  plain: {
    early: ["...I know how far we've come.", 'I heard you. Let me be for a bit.'],
    late: ["We've come far. And it ends soon. Both of those are true.", "I heard you. ...There isn't much road left, that's all."],
  },
};

const TO_FOOD: InManners = {
  frightened: {
    early: ['Oh. ...Thanks. Just give me a moment.', 'For me? ...All right. Thanks.'],
    late: ["There's so little time left, and you give me food. ...Thanks.", "Food? Now? ...I don't know what to say. Thanks."],
  },
  friendly: {
    early: ["...Thank you. You didn't have to do that.", "That's kind. ...It's strange, being given things here."],
    late: ['You give me food, with the end this close. ...Thank you.', 'Even now. ...Thank you. I have no other words for it.'],
  },
  hard: {
    early: ['...Food. All right. Give it here.', "You can spare it? Then I'll take it.", '...Thanks. Now stop looking at me.'],
    late: ["Day {day}, and you give food away. ...I'll take it.", "This late, I'd have kept it. ...Thanks."],
  },
  grieving: {
    early: ["...Thanks. I'll try to eat.", "I'm not sure I can taste anything. ...Thanks."],
    late: ['It all runs out soon. The food, too. ...Thanks.', "...Thanks. It's strange to eat, so close to the end."],
  },
  plain: {
    early: ["...Thanks. I'll take it.", "Food. ...Thanks. I don't know what to say."],
    late: ["You'd give that away now? With the end this close? ...Thanks.", "Not many days left to eat in. ...Thanks."],
  },
};

const TO_THREAT: InManners = {
  frightened: {
    early: ["Then watch. I can't stop you.", "Don't say it like that. Please. Don't."],
    late: ["Everyone's watching everyone now. I can't bear it.", "Stop it! It's bad enough, with so little time left."],
  },
  friendly: {
    early: ["...I see. So that's how we are now.", 'Watch me, then. What else can I say?'],
    late: ["It's come to that, then. So close to the end.", "I can't even blame you. Not on day {day}."],
  },
  hard: {
    early: ['Watch all you like.', "I heard you. You don't have to say it twice.", "Everyone watches everyone here. You're late."],
    late: ['On day {day}? So is everyone else.', "Then watch. There isn't much left to see."],
  },
  grieving: {
    early: ["Then watch. There isn't much to see.", '...Do what you have to.'],
    late: ["Watch, then. It won't be for long, one way or the other.", 'So close to the end, and this is how we talk.'],
  },
  plain: {
    early: ["All right. I heard you.", "If that's what you need to do."],
    late: ["This close to the end, who isn't being watched?", 'Day {day}. ...I suppose it had to come to that.'],
  },
};

const HOW_THEY_ARE: InManners = {
  frightened: {
    early: ["I'm still here. Please don't ask me more than that.", 'I jump at every sound. I wish it were quiet.', 'Tired. Scared. The same as before.'],
    late: ["It's nearly over. I can't think about anything else.", "I count the hours. I can't help it.", "Don't ask. If I talk about it, I'll start to scream."],
  },
  friendly: {
    early: ['Tired. Thinking too much. I suppose we all are.', "I've been better. It's good of you to ask.", "One hour, then the next one. That's how I do it."],
    late: ['I keep wondering what the last hours will be like.', "There's so little left of this. I don't know how to feel.", 'Day {day}, and still walking. That has to be enough.'],
  },
  hard: {
    early: ["I'm on my feet. That's all you need to know.", "Tired. Who isn't?", 'Still breathing. So are you.'],
    late: ["Day {day}. I'm still standing. So are you.", "It ends soon. I don't feel like talking.", 'Ask me when this is over.'],
  },
  grieving: {
    early: ["I walk, I sit, I breathe. That's about all.", 'Empty, mostly. It comes and goes.', "Heavy. Everything's heavy. ...I'm still walking."],
    late: ['It will be over soon. I hold on to that.', "Nearly the end. I'm too tired to be afraid of it.", "Day {day}. I don't know how I got this far."],
  },
  plain: {
    early: ["Tired. I don't have much to say.", "I've had a lot on my mind. I'd rather not go through it.", 'I keep going. Ask me something easier.'],
    late: ['Not much longer now. I try not to think past the next hour.', "Day {day}. I didn't know I could be this tired.", "Worn thin. It's this place, and how little time is left."],
  },
};

/** Now and then, from someone who gave up a plan to kill the player and does not dislike them. */
const WARMER: Readonly<Record<Manner, string>> = {
  frightened: "It's easier when someone's near. ...When you are, I mean.",
  friendly: "It helps that you're here. I wanted to say that.",
  hard: "You're all right. That's all I'm saying.",
  grieving: "It's a little easier with you around.",
  plain: "It could be worse. I could be here without you.",
};

const withWarmth = (words: InManners): InManners => {
  const add = ([first, ...others]: Ways, warm: string): Ways => [first, warm, ...others];
  return Object.fromEntries(
    Object.entries(words).map(([manner, { early, late }]) => {
      const warm = WARMER[manner as Manner];
      return [manner, { early: add(early, warm), late: add(late, warm) }];
    }),
  ) as unknown as InManners;
};

export const ASKED_WHAT_IS_WRONG: readonly VariedSays[] = [
  ...inManners(WHAT_IS_WRONG, {}),
  { text: "Only one of us can live. That's what it is." },
];

export const TO_ATTEMPTS: readonly VariedSays[] = [
  ...inManners(TO_APPEAL, { said: 'talk-down' }),
  ...inManners(TO_FOOD, { said: 'feed-plotter' }),
  ...inManners(TO_THREAT, { said: 'watching-you' }),
];

/** They come before what someone unhappy would say, but not before a suspicion against the player. */
export const HOLDING_BACK: readonly VariedSays[] = [
  ...inManners(HOW_THEY_ARE, { cagey: true, wary: false }),
  ...inManners(withWarmth(HOW_THEY_ARE), { cagey: true, wary: false, relented: true, likes: ['middle', 'high'] }),
];

/** Before the player has asked, someone with a plan lets something slip. */
export const SPEAKS_DARKLY: readonly VariedSays[] = [
  varied({ plotting: true, manner: 'hard' }, ["I count who's left. Every night. It's always one too many.", "I think about the end. Somebody has to get there first."]),
  varied({ plotting: true, manner: 'hard', day: LATE }, ["Day {day}. Only one walks out, and I've stopped pretending I don't know it.", 'I count us. Every hour now. The number is still wrong.']),
  varied({ plotting: true }, ["I don't sleep. I lie there and count how many of us are left.", "I have thoughts I don't like. They come at night, when it's quiet."]),
  varied({ plotting: true, day: LATE }, ["There's no time left to be good. ...Forget I said that.", "I look at who's left, and I do the sum. I can't stop doing it."]),
];
