import type { ThreatMoment } from '../types.ts';

/**
 * What people say who threaten the player. Whoever has an empty gun always speaks hesitantly, so
 * the player can count on this: no `straight` line may hesitate, and every `hesitant` one must.
 */
type Way = 'straight' | 'hesitant';

export const THREATENING_WORDS: Readonly<Record<ThreatMoment, Readonly<Record<Way, readonly string[]>>>> = {
  'demands-food': {
    straight: [
      'Stay where you are. Your food. Put it on the ground.',
      "Don't move. You have food, and I have none. Hand it over.",
      "That's close enough. Give me something to eat, and you can go.",
      'I need food, and you are going to give it to me. Now.',
    ],
    hesitant: [
      "H... hold it right there. Your food. G... give it to me.",
      "D... don't move! I just... I need something to eat. Hand it over.",
      "Stop! Stop there. I... I'll do it, I mean it. Your food.",
      'Stay... stay back. No, wait. Your food first. Please. I mean, now!',
    ],
  },
  'demands-weapon': {
    straight: [
      'Stay where you are. Your weapon. Drop it and step back.',
      "Don't reach for it. Put it on the ground, slowly.",
      "That weapon is mine now. Hand it over, and we're done.",
      'Hands where I can see them. The weapon goes on the ground.',
    ],
    hesitant: [
      "H... hold it right there. Your weapon. P... put it down.",
      "D... don't come closer! That thing you've got... give it here.",
      "I... I don't want to hurt you. Just... just drop the weapon.",
      'Wait. Stop. Your weapon... on the ground. I... I mean it!',
    ],
  },
  waits: {
    straight: [
      'What are you looking at? Decide.',
      'Stop staring. I asked you for something.',
      "I won't ask again.",
      'You are wasting my time. That is a bad idea.',
    ],
    hesitant: [
      "W... what are you looking at? Come on!",
      "Don't... don't look at me like that. Just do it.",
      "Why are you... stop that. Hurry up. Please.",
      "I... I said now. Didn't I say now?",
    ],
  },
  proves: {
    straight: [
      'The next one is for you. Now hand it over.',
      'That was the only warning you get.',
      'Did that sound empty to you?',
    ],
    hesitant: [
      "See? S... see? It works! Now give it to me!",
      "Oh god... I'll do it again. I... I will!",
      "There! Now... now do you believe me?",
    ],
  },
  attacks: {
    straight: ['You had your chance.', 'Have it your way, then.', 'Wrong answer.'],
    hesitant: [
      "You... you made me do this!",
      "Why couldn't you just... no. No!",
      "I'm sorry... I'm sorry!",
    ],
  },
  'gives-up': {
    straight: [
      "Forget it. You're not worth it.",
      'Keep it, then. Stay out of my way.',
      'Fine. Not today.',
    ],
    hesitant: [
      "I... forget it. Just forget it. Don't follow me.",
      'All right, all right... I was never here.',
      "I can't... I can't do this.",
    ],
  },
  'finds-nothing': {
    straight: [
      "Nothing at all? Then you're no better off than I am. Go.",
      'I believe you. Get out of here.',
      'A waste of time, then. Stay where you are until I am gone.',
    ],
    hesitant: [
      "Nothing? You... you too? I'm sorry. I'm going.",
      "Oh. I... I thought you had some. Don't follow me.",
      "You're... you're telling the truth, aren't you. Forget this.",
    ],
  },
  'takes-it': {
    straight: [
      'Good. Now stay there until I am gone.',
      'That was the right choice. Do not follow me.',
      "That's all I wanted. We're done.",
    ],
    hesitant: [
      "Th... thank you. I mean... don't follow me!",
      "Good. That's... that's good. Stay there.",
      "I'm sorry. I had to... I'm sorry.",
    ],
  },
  'takes-and-hurts': {
    straight: [
      "Good. And this is so you don't come after me.",
      'Thank you. Nothing personal.',
      'You will not be following me.',
    ],
    hesitant: [
      "You'd... you'd come after me. I can't let you.",
      "Good. Now... I have to do this. Hold still.",
      "I... I can't have you following me.",
    ],
  },
};
