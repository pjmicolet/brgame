import type { WrongKind } from '../types.ts';
import type { Says, Tree } from './types.ts';

/**
 * Someone who is after the player for something the player did. Written like stranger.ts: see there.
 *
 * - `{victim}` is such as "my brother", `{victimName}` their name, and `{wrongArea}` and `{wrongWhen}` say
 *   where and when it happened.
 * - `wrong`, `harm`, `blame`, `wasTold` and `starved` say what it was. The player only explains what is true.
 * - A line that leads to PEACE asks them to let go of it. The rules decide the answer.
 */

/** The first thing they say when they come face to face, or as they attack. */
export const ACCUSATIONS: Readonly<Record<WrongKind, readonly Says[]>> = {
  'stole-food': [
    { if: { starved: true }, text: 'You took my food. I nearly starved.' },
    { if: { manner: 'hard' }, text: "You took my food. Did you think I'd let that go?" },
    { text: 'You took my food. I know it was you.' },
  ],
  hurt: [
    { if: { harm: 'grave', manner: 'hard' }, text: "Look at me. You left me for dead. Do I look dead?" },
    { if: { harm: 'grave' }, text: "You left me for dead. I didn't die." },
    { if: { blame: 'them' }, text: "I know who started it. But you hurt me, and I can't let that go." },
    { if: { blame: 'you', value: 'no-killing' }, text: '{WrongArea}, {wrongWhen}. You started it, and you hurt me. You are going to hear me out.' },
    { if: { blame: 'you', manner: 'hard' }, text: '{WrongArea}, {wrongWhen}. You started it. I came to finish it.' },
    { if: { blame: 'you' }, text: 'You remember me. {WrongArea}, {wrongWhen}. You started it, and you hurt me.' },
    { text: "You hurt me. You didn't think you'd see me again." },
  ],
  'killed-companion': [
    { if: { wrong: 'killed-companion', wasTold: true }, text: '{VictimName} was {victim}. Someone told me it was you who killed {victimHim}.' },
    { if: { wrong: 'killed-companion', manner: 'hard' }, text: '{VictimName}. You killed {victimHim}, {wrongWhen}. Remember the name.' },
    { if: { wrong: 'killed-companion' }, text: '{VictimName} was {victim}. You killed {victimHim}.' },
    { text: 'I know who you killed.' },
  ],
  'killed-kin': [
    { if: { wrong: 'killed-kin', wasTold: true }, text: '{VictimName} was {victim}. Someone told me it was you who killed {victimHim}.' },
    { if: { wrong: 'killed-kin', manner: 'grieving' }, text: '{Victim}. You killed {victim}. Look at me.' },
    { if: { wrong: 'killed-kin' }, text: '{VictimName} was {victim}. You killed {victimHim}.' },
    { text: 'I know who you killed.' },
  ],
};

/** The same when they have said it before. */
export const AGAIN: readonly Says[] = [
  { if: { wrong: ['killed-companion', 'killed-kin'] }, text: "There you are. {VictimName} is still dead, and I'm still here." },
  { if: { value: 'no-killing' }, text: "It's me again. We weren't finished, you and I." },
  { if: { manner: 'hard' }, text: "There you are. We aren't done." },
  { text: "There you are. I told you what you did. It isn't over." },
];

const PEACE = { peace: 'peace', attacks: 'attacks', leaves: 'leaves' } as const;

export const HUNTER: Tree = {
  start: 'opening',
  leaves: 'leaves',
  attacks: 'attacks',
  nodes: {
    // 1. They have said what was done to them, and wait for an answer.
    opening: {
      says: [
        { if: { value: 'no-killing', manner: 'hard' }, text: "I won't lay a hand on you. But you'll look at me and answer. Why?" },
        { if: { value: 'no-killing' }, text: "I won't hurt you. I don't do that. I only want to hear it from you. Why?" },
        { if: { manner: 'frightened' }, text: "Don't move. ...Say something. Say anything." },
        { if: { manner: 'friendly' }, text: "I don't want to be like this. So talk. Tell me why." },
        { if: { manner: 'hard' }, text: 'Well? Talk. It had better be good.' },
        { if: { manner: 'grieving' }, text: "Tell me why. That's all I have left to ask." },
        { text: "Well? What have you got to say to me?" },
      ],
      lines: [
        { id: 'they-began', if: { wrong: 'hurt', blame: 'them' }, text: 'You started that fight. I fought back.', feels: [{ affection: 2, trust: 9 }, { if: { manner: 'hard' }, trust: 11 }], answers: 'admitted', to: 'answer' },
        { id: 'victim-began', if: { blame: 'victim' }, text: '{VictimHe} attacked me. I fought back.', feels: [{ affection: 2, trust: 8 }, { if: { wrong: 'killed-kin' }, trust: 3 }], answers: 'admitted', to: 'answer' },
        { id: 'own-up', text: 'Yes. That was me.', feels: [{ trust: 9 }, { if: { manner: 'hard' }, trust: 12 }], answers: 'admitted', to: 'answer' },
        { id: 'was-not-me', if: { wasTold: true }, text: "It wasn't me.", feels: [{ affection: -6, trust: -12 }, { if: { manner: 'hard' }, affection: -8, trust: -16 }], answers: 'denied', to: 'denied' },
        // Only four lines are shown. Someone who was told can hear this one in the next step.
        { id: 'say-sorry', if: { wasTold: false }, text: "I'm sorry for what I did.", feels: [{ affection: 8, trust: 3 }, { if: { manner: 'hard' }, affection: 3 }, { if: { manner: 'grieving' }, affection: 5, trust: 2 }], answers: 'admitted', to: 'answer' },
        { id: 'nothing-to-say', text: "I've got nothing to say to you.", feels: { affection: -12, trust: -8 }, to: 'answer' },
        { id: 'only-one-lives', text: 'Only one of us gets out. You know that.', feels: [{ affection: -8, trust: -2 }, { if: { manner: 'hard' }, affection: -3, trust: 4 }], to: 'answer' },
      ],
    },

    // 2. What they make of it.
    answer: {
      says: [
        { if: { said: 'they-began', manner: 'hard' }, text: 'So I did. Do you think that makes us even?' },
        { if: { said: 'they-began' }, text: "...I know. I know I did. That doesn't make it go away." },
        { if: { said: 'victim-began', blame: 'victim' }, text: '{VictimHe} attacked you? ...{VictimHe}\'s still dead. And you are still here.' },
        { if: { said: 'own-up', value: 'no-killing' }, text: 'You just say it. Like that. ...All right. At least you say it.' },
        { if: { said: 'own-up' }, text: "At least you don't lie about it. ...And now?" },
        { if: { said: 'say-sorry', wrong: ['killed-companion', 'killed-kin'] }, text: "{VictimName} is dead, and you're sorry." },
        { if: { said: 'say-sorry', manner: 'hard' }, text: 'Everyone is sorry, once I am standing in front of them.' },
        { if: { said: 'say-sorry' }, text: "Sorry. ...I wanted to hear that. It doesn't fix anything." },
        { if: { said: 'only-one-lives' }, text: "I know the rules. I'm not asking about the rules." },
        { if: { said: 'nothing-to-say' }, text: 'Nothing. After all that. Nothing.' },
        { text: '...And now?' },
      ],
      lines: [
        { id: 'offer-hunter-food', if: { youFood: true }, text: 'Take this. You need to eat, too.', feels: [{ affection: 6, trust: 4 }, { if: { wrong: 'stole-food' }, affection: 12, trust: 8 }], does: 'give-food', to: 'demand' },
        { id: 'offer-hunter-weapon', if: { youArmed: true }, text: 'Here. My weapon. Take it. I want no more of this.', feels: { affection: 6, trust: 16, fear: -10 }, does: 'give-weapon', to: 'demand' },
        { id: 'sorry-after-all', if: { said: ['they-began', 'victim-began', 'own-up', 'only-one-lives', 'nothing-to-say'] }, text: "I'm sorry. I mean that.", feels: [{ affection: 8, trust: 3 }, { if: { manner: 'hard' }, affection: 3 }], answers: 'admitted', to: 'demand' },
        { id: 'what-do-you-want', text: 'What do you want from me?', to: 'demand' },
        { id: 'no-regrets', text: "I'd do it again.", feels: [{ affection: -22, trust: -4, fear: 6 }], answers: 'admitted', to: 'demand' },
      ],
    },

    // Or if the player says it was someone else.
    denied: {
      says: [
        { if: { manner: 'hard' }, text: "Someone saw you. Don't insult me." },
        { if: { manner: 'friendly' }, text: "I want to believe that. ...I don't think I do." },
        { text: "That's not what I was told. ...Look at me and say it again." },
      ],
      lines: [
        { id: 'was-me-after-all', text: 'All right. It was me.', feels: [{ affection: 2, trust: 8 }, { if: { manner: 'hard' }, affection: 0, trust: 10 }], answers: 'admitted', to: 'demand' },
        { id: 'told-you-wrong', text: 'Whoever told you that got it wrong.', feels: { affection: -3, trust: -6 }, answers: 'denied', to: 'demand' },
        { id: 'denied-what-now', text: "Believe what you like. What now?", feels: { affection: -2, trust: -2 }, to: 'demand' },
      ],
    },

    // 3. What they want.
    demand: {
      says: [
        { if: { value: 'no-killing' }, text: "Stay away from people. Don't do it to anyone else. I want to hear you say it." },
        { if: { said: 'offer-hunter-weapon', manner: 'hard' }, text: 'You give me this and stand there. ...Brave or stupid. Give me one more reason.' },
        { if: { said: 'offer-hunter-weapon' }, text: "You'd just hand it to me? ...Why should I let you walk away?" },
        { if: { said: 'offer-hunter-food', manner: 'hard' }, text: 'You think you can buy me with that? Give me a better reason.' },
        { if: { said: 'offer-hunter-food' }, text: "You're feeding me. Me. ...Why should I let you walk away?" },
        { if: { said: 'was-me-after-all' }, text: 'So you lied to me first. ...Then why should I let you go?' },
        { if: { said: 'told-you-wrong' }, text: "Then who was it? ...You can't say. So why should I let you go?" },
        { if: { said: 'no-regrets' }, text: 'Again. You would do it again. ...Then why should I let you go?' },
        { if: { wrong: ['killed-companion', 'killed-kin'] }, text: 'I want {victimHim} back. Can you do that? No. ...So why should I let you go?' },
        { text: 'I want one reason to let you walk away. Just one.' },
      ],
      lines: [
        { id: 'give-my-word', if: { value: 'no-killing' }, text: "I'll keep away from people. You have my word.", feels: { affection: 6, trust: 8 }, to: PEACE },
        { id: 'both-worn-out', if: { health: ['hurt', 'badly-hurt', 'barely-standing'] }, text: "You're hurt. Go on, and it only gets worse.", feels: [{ affection: 3, trust: 3 }, { if: { manner: 'hard' }, affection: 0, trust: 3 }], to: PEACE },
        { id: 'undoes-nothing', if: { value: ['family', 'fairness', 'own-life'] }, text: "Killing me won't undo it.", feels: [{ trust: 3 }, { if: { manner: 'hard' }, trust: 5 }, { if: { value: 'own-life' }, trust: 0 }], to: PEACE },
        { id: 'let-it-end', text: 'Let it end here. For both of us.', feels: [{ affection: 4, trust: 3 }, { if: { manner: 'hard' }, trust: 1 }, { if: { manner: 'grieving' }, affection: 7, trust: 3 }], to: PEACE },
        { id: 'owe-you-nothing', text: "I don't owe you anything.", feels: { affection: -16, trust: -8 }, to: 'leaves' },
      ],
    },

    // How it ends.
    peace: {
      end: 'peace',
      says: [
        { if: { said: 'give-my-word', value: 'no-killing' }, text: "Then keep it. ...That's all I wanted. Go." },
        { if: { wrong: ['killed-companion', 'killed-kin'] }, text: "It won't bring {victimHim} back. Nothing will. ...Go. Before I change my mind." },
        { if: { manner: 'hard' }, text: "...Fine. It's settled. Don't make me regret it." },
        { if: { manner: 'grieving' }, text: "...I'm so tired of this. Go. Just go." },
        { if: { manner: 'friendly' }, text: "...All right. I don't want to carry this any more. It's over." },
        { if: { manner: 'frightened' }, text: 'All right. All right. ...Then it is over? It is over.' },
        { text: "...All right. It's over. Go your way." },
      ],
    },
    leaves: {
      end: 'leaves',
      says: [
        { if: { value: 'no-killing', manner: 'hard' }, text: "That isn't an answer. We're not finished." },
        { if: { value: 'no-killing' }, text: "That isn't what I came to hear. ...This isn't over." },
        { if: { manner: 'frightened' }, text: "I can't do this now. But I won't forget it. I won't." },
        { if: { manner: 'hard' }, text: "Not today, then. But it isn't settled." },
        { text: "This isn't over. Not for me." },
      ],
    },
    attacks: {
      end: 'attacks',
      says: [
        { if: { wrong: ['killed-companion', 'killed-kin'] }, text: 'This is for {victimName}.' },
        { if: { manner: 'hard' }, text: "That's not good enough." },
        { if: { manner: 'grieving' }, text: "Then there's nothing left to say." },
        { if: { manner: 'frightened' }, text: "No. No! It can't just end like that!" },
        { text: "No. It doesn't end like that." },
      ],
    },
  },
};
