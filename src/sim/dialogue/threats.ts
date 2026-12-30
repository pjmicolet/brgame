import type { ThreatAnswer } from '../types.ts';
import type { Says } from './types.ts';

/** What people say when the player demands their food or their weapon. Written like `says` in stranger.ts. */
export const THREAT_ANSWERS: Readonly<Record<ThreatAnswer, readonly Says[]>> = {
  'gave-food': [
    { if: { manner: 'frightened' }, text: 'Here. Here! Take it. Just let me go.' },
    { if: { manner: 'friendly' }, text: "You didn't have to do it like this. ...Here." },
    { if: { manner: 'hard' }, text: "Take it. I'll remember your face." },
    { if: { manner: 'grieving' }, text: "Take it. I don't care any more." },
    { if: { hungry: true }, text: 'I need that. You know I need that. ...Here.' },
    { text: 'All right. All right. Here. Now stay back.' },
  ],
  'gave-weapon': [
    { if: { manner: 'frightened' }, text: "I'm putting it down. Look, I'm putting it down. Please." },
    { if: { manner: 'friendly' }, text: 'And what do I do now, without it? ...Here.' },
    { if: { manner: 'hard' }, text: "Take it. You'd better hope I don't find another." },
    { if: { manner: 'grieving' }, text: "Have it. It didn't help anyone." },
    { text: "It's yours. Don't come any closer." },
  ],
  refused: [
    { if: { manner: 'frightened' }, text: "No. I can't. Please, I can't. No." },
    { if: { manner: 'friendly' }, text: "No. And I don't think you want to do this." },
    { if: { manner: 'hard' }, text: 'No. What else have you got?' },
    { if: { manner: 'grieving' }, text: "I've lost enough. You get nothing from me." },
    { text: 'No. You will have to do better than that.' },
  ],
  'has-none': [
    { if: { manner: 'frightened' }, text: "I have no food. I swear. There's nothing. Please." },
    { if: { manner: 'hard' }, text: 'You picked the wrong one. I have nothing to eat.' },
    { if: { hungry: true }, text: "Food? Look at me. Do I look like I've got food?" },
    { text: "I don't have any food. That's the truth." },
  ],
  ran: [
    { if: { manner: 'frightened' }, text: 'No, no, no...' },
    { if: { manner: 'hard' }, text: "Not today. You'll have to catch me." },
    { text: "I'm not staying for this." },
  ],
  attacked: [
    { if: { manner: 'frightened' }, text: 'Get away from me! Get away!' },
    { if: { manner: 'friendly' }, text: "I didn't want this. You did." },
    { if: { manner: 'hard' }, text: 'You want it? Come and get it.' },
    { text: "You shouldn't have said that." },
  ],
  'called-bluff': [
    { if: { manner: 'frightened' }, text: "It isn't loaded. ...Is it? You'd have fired by now." },
    { if: { manner: 'friendly' }, text: "I don't think there's anything in that. Is there?" },
    { if: { manner: 'hard' }, text: "That thing is empty. Go on. Prove me wrong." },
    { if: { manner: 'grieving' }, text: "It's empty. And if it isn't, go ahead." },
    { text: "I don't believe it's loaded. Show me." },
  ],
  'saw-back-down': [
    { if: { manner: 'frightened' }, text: "I knew it. ...I knew it. Don't do that again." },
    { if: { manner: 'friendly' }, text: 'Good. Now put it away.' },
    { if: { manner: 'hard' }, text: "That's what I thought." },
    { text: "So that's all it was." },
  ],
  'attacks-empty': [
    { if: { manner: 'hard' }, text: 'Click. My turn.' },
    { text: 'Empty. I knew it was empty.' },
  ],
  'leaves-empty': [
    { if: { manner: 'frightened' }, text: 'You pulled the trigger. You really pulled it.' },
    { if: { manner: 'hard' }, text: "Empty. You're not worth my time." },
    { text: "You would have done it. If there'd been anything in there." },
  ],
};
