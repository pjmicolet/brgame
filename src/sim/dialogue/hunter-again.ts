import type { Tree } from './types.ts';

/**
 * Someone who is after the player, and has talked with them about it before. This settles it, so no line leads to
 * their leaving it open. `answered` says what the player told them the last time. See hunter.ts.
 */

const SETTLED = { peace: 'peace', attacks: 'attacks', 'gives-up': 'gives-up' } as const;

export const HUNTER_AGAIN: Tree = {
  start: 'opening',
  nodes: {
    // 1. What they have made of the last time.
    opening: {
      says: [
        { if: { answered: 'admitted', manner: 'hard' }, text: 'You told me it was you. Now tell me why I should live with that.' },
        { if: { answered: 'admitted', manner: 'grieving' }, text: 'You told me it was you. I hear it whenever I close my eyes.' },
        { if: { answered: 'admitted', manner: 'frightened' }, text: 'You told me it was you. You just said it. I keep hearing you say it.' },
        { if: { answered: 'admitted', manner: 'friendly' }, text: "You were honest with me. I keep telling myself that. It isn't enough." },
        { if: { answered: 'admitted' }, text: "You told me it was you. I haven't stopped thinking about it." },
        { if: { answered: 'denied', manner: 'hard' }, text: "You told me it wasn't you. I don't believe you. Try again." },
        { if: { answered: 'denied', manner: 'grieving' }, text: "You said it wasn't you. I wanted that to be true. It isn't." },
        { if: { answered: 'denied', manner: 'frightened' }, text: "You said it wasn't you. Why would you say that? I know it was." },
        { if: { answered: 'denied', manner: 'friendly' }, text: "You said it wasn't you. I tried to believe it. I really tried." },
        { if: { answered: 'denied' }, text: "Last time you said it wasn't you. I still think it was." },
        { if: { manner: 'hard' }, text: 'You never gave me an answer. This time you will.' },
        { if: { manner: 'grieving' }, text: "I came to you, and you gave me nothing. I can't live with nothing." },
        { if: { manner: 'frightened' }, text: 'You never answered me. I have to know. Please. Just say it.' },
        { if: { manner: 'friendly' }, text: "I still don't have an answer from you. I'd like one. Then we're done." },
        { text: "You never gave me an answer. I've waited long enough." },
      ],
      lines: [
        { id: 'again-was-me', if: { answered: ['denied', 'nothing'] }, text: 'It was me. I should have told you.', feels: [{ affection: 6, trust: 12 }, { if: { manner: 'hard' }, affection: 2, trust: 16 }], to: 'last-word' },
        { id: 'again-not-me', if: { answered: 'denied' }, text: "I told you. You've got the wrong person.", feels: { affection: -8, trust: -14 }, to: 'last-word' },
        { id: 'again-not-forgotten', if: { answered: 'admitted' }, text: "I haven't forgotten it either.", feels: { affection: 7, trust: 6 }, to: 'last-word' },
        { id: 'again-was-wrong', if: { answered: ['admitted', 'nothing'] }, text: 'What I did was wrong. I know that.', feels: [{ affection: 10, trust: 9 }, { if: { manner: 'hard' }, affection: 5, trust: 9 }], to: 'last-word' },
        { id: 'again-what-would-it-take', text: 'What would it take to end this?', to: 'last-word' },
        { id: 'again-not-over-this', text: "I'm not going over this again.", feels: { affection: -12, trust: -8 }, to: 'last-word' },
      ],
    },

    // 2. The last thing they want to hear.
    'last-word': {
      says: [
        { if: { said: 'again-was-me', answered: 'denied' }, text: 'So you lied to my face. ...At least you stopped. What now?' },
        { if: { said: 'again-was-me', manner: 'hard' }, text: 'There. Was that so hard? ...Now give me a reason to leave it there.' },
        { if: { said: 'again-was-me' }, text: '...There it is. I needed to hear you say it. And what do I do with it now?' },
        { if: { said: 'again-not-me', manner: 'hard' }, text: "Say that once more and we're done talking." },
        { if: { said: 'again-not-me' }, text: "Don't. Not again. I know it was you." },
        { if: { said: 'again-not-forgotten', manner: 'hard' }, text: "Good. Don't you dare forget it. ...So how does this end?" },
        { if: { said: 'again-not-forgotten' }, text: "Then we both carry it. ...I don't know if that helps." },
        { if: { said: 'again-was-wrong', wrong: ['killed-companion', 'killed-kin'] }, text: "It was wrong. And {victimHe}'s still dead. ...So how does this end?" },
        { if: { said: 'again-was-wrong', manner: 'hard' }, text: "Wrong. That's a small word for it. Find a bigger one." },
        { if: { said: 'again-was-wrong' }, text: 'You know that. ...All right. You know that. And now?' },
        { if: { said: 'again-what-would-it-take', manner: 'hard' }, text: "I'm still deciding. Keep talking." },
        { if: { said: 'again-what-would-it-take', manner: 'grieving' }, text: 'Nothing would. ...I just want it to stop.' },
        { if: { said: 'again-what-would-it-take' }, text: "I don't know. I thought I'd know once I saw you." },
        { if: { said: 'again-not-over-this', manner: 'hard' }, text: 'Yes, you are. One last time.' },
        { if: { said: 'again-not-over-this' }, text: "I am. I go over it all the time. I can't stop." },
        { text: "I won't ask you again. How does this end?" },
      ],
      lines: [
        { id: 'again-leave-you-be', text: "I won't come after you. I promise you that.", feels: [{ affection: 7, trust: 10 }, { if: { manner: 'frightened' }, affection: 7, trust: 10, fear: -8 }], to: SETTLED },
        { id: 'again-put-it-down', text: "This is eating you up. Put it down.", feels: [{ affection: 6, trust: 3 }, { if: { manner: 'hard' }, affection: -3 }, { if: { manner: 'grieving' }, affection: 11, trust: 5 }], to: SETTLED },
        { id: 'again-your-choice', text: "Do what you have to. I won't beg.", feels: [{ affection: -3, trust: 3 }, { if: { manner: 'hard' }, trust: 9 }], to: SETTLED },
        { id: 'again-get-over-it', text: 'Get over it.', feels: { affection: -24, trust: -8 }, to: SETTLED },
      ],
    },

    // How it ends.
    peace: {
      end: 'peace',
      says: [
        { if: { wrong: ['killed-companion', 'killed-kin'] }, text: "{VictimHe}'s gone, and I'm still here. ...So are you. Let's leave it there." },
        { if: { value: 'no-killing' }, text: "...That's enough. I can live with that. Go in peace." },
        { if: { manner: 'hard' }, text: "All right. That's an end to it. Don't make me come back." },
        { if: { manner: 'grieving' }, text: "Then it's done. I can stop now." },
        { if: { manner: 'friendly' }, text: "Good. ...Good. I'm glad it ends like this." },
        { if: { manner: 'frightened' }, text: "So I don't have to be afraid of you? ...Then it's over." },
        { text: "That will do. There's nothing left between us." },
      ],
    },
    'gives-up': {
      end: 'gives-up',
      says: [
        { if: { value: 'no-killing', manner: 'hard' }, text: "I could shout at you all day. It's no use. I'm done with you." },
        { if: { value: 'no-killing' }, text: "There's nothing I could do to you and live with. ...I'm done. Goodbye." },
        { if: { manner: 'hard' }, text: "You aren't worth dying for. I'm done with you." },
        { if: { manner: 'grieving' }, text: "It won't change anything. ...I'm going. Don't follow me." },
        { if: { manner: 'frightened' }, text: "I can't do this any more. I give up. Just leave me alone." },
        { if: { manner: 'friendly' }, text: "You can't give me what I need. ...I'll stop asking. Goodbye." },
        { text: "I'm tired of this. I won't spend what's left of my life on you." },
      ],
    },
    attacks: {
      end: 'attacks',
      says: [
        { if: { wrong: ['killed-companion', 'killed-kin'] }, text: 'I let you talk twice. {VictimName} never got to.' },
        { if: { manner: 'hard' }, text: 'Wrong answer. And that was the last one.' },
        { if: { manner: 'grieving' }, text: 'I tried to leave it. I really tried.' },
        { if: { manner: 'friendly' }, text: 'I wanted it to end some other way.' },
        { if: { manner: 'frightened' }, text: 'Then it has to be like this. It has to!' },
        { text: "I've heard enough. We finish it here." },
      ],
    },
  },
};
