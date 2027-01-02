import { favour, found, report, tellWanted, told } from './goals.ts';
import { ASKED_WHAT_IS_WRONG, HOLDING_BACK, SPEAKS_DARKLY, TO_ATTEMPTS } from './plotter.ts';
import type { Tree } from './types.ts';

/** Talking to someone who travels with the player. It is written like stranger.ts: see there. */
export const COMPANION: Tree = {
  start: 'opening',
  nodes: {
    opening: {
      says: [
        { if: { wary: true, manner: 'frightened' }, text: "Don't come so close. Please. Say it from there." },
        { if: { wary: true, manner: 'hard' }, text: 'Hands where I can see them. What?' },
        { if: { wary: true }, text: '...What do you want?' },
        { if: { leftAsleep: true, manner: 'frightened' }, text: 'I woke up and you were gone. I thought... Please, just wake me next time.' },
        { if: { leftAsleep: true, manner: 'hard' }, text: 'You left me lying there. I know you did. What do you want?' },
        { if: { leftAsleep: true }, text: 'I woke up and you were gone. ...You could have woken me.' },
        { if: { leaving: true }, text: '...What? No. Nothing. I was just thinking.' },
        { if: { hungry: true }, text: "I'm so hungry. Is there anything left?" },
        { if: { health: ['badly-hurt', 'barely-standing'] }, text: "I'm all right. ...Give me a minute." },
        { if: { content: false }, text: 'What now?' },
        { if: { manner: 'frightened' }, text: 'You startled me. What is it? Did you hear something?' },
        { if: { manner: 'friendly' }, text: "I'm here. What is it?" },
        { if: { manner: 'hard' }, text: 'Quietly. What?' },
        { if: { manner: 'grieving' }, text: '...Hm? Sorry. I was somewhere else.' },
        { text: 'Yes? What is it?' },
      ],
      lines: [
        { id: 'acting-strange', if: { hinted: true }, text: "You've been acting strange. What is it?", does: 'ask-what-is-wrong', to: 'meant' },
        { id: 'raise-goal', if: { helping: ['open', 'dropped'] }, text: "It's about {yourMissing}.", does: 'raise-goal', to: 'report' },
        ...tellWanted('').map((line) => ({ ...line, if: { ...line.if, helping: ['none', 'over'] as const } })),
        { id: 'feed-companion', if: { hungry: true, youFood: true }, text: 'Here. Eat something.', does: 'give-food', to: 'stays' },
        { id: 'how-are-you', text: 'How are you holding up?', to: 'holding' },
        // While the player looks for someone for them, there is no need to ask what they want.
        { id: 'what-next', if: { helping: ['none', 'over'], wanted: 'no' }, text: 'What do you think we should do?', to: 'advice' },
        { id: 'part-ways', text: 'This is where we part.', to: 'parts' },
        { id: 'keep-going', text: "Never mind. Let's keep going.", to: 'stays' },
      ],
    },
    holding: {
      says: [
        { if: { wary: true, manner: 'hard' }, text: "You were there. I sleep with one eye open now." },
        { if: { wary: true }, text: "I can't sleep. You were there. I keep thinking about that." },
        ...HOLDING_BACK,
        ...SPEAKS_DARKLY,
        { if: { leaving: true }, text: "Fine. I'm fine. You should get some sleep soon." },
        { if: { content: false, day: { from: 5 } }, text: 'You know how this ends. One of us. I think about it every hour.' },
        { if: { content: false }, text: "Badly, if you want to know. I'm not sure about this. About us." },
        { if: { manner: 'grieving', lost: true }, text: 'I keep seeing {lost}. ...Walking helps. Keep walking.' },
        { if: { manner: 'frightened' }, text: 'I jump at every sound. But less, with someone there.' },
        { if: { manner: 'friendly' }, text: 'Better than I would be alone. Really.' },
        { if: { manner: 'hard' }, text: "I'm still standing. That will do." },
        { text: "I'm tired. But I'm here." },
      ],
      lines: [
        ...tellWanted('-later'),
        { id: 'what-now', if: { wanted: ['maybe', 'known'] }, text: 'What do you want to do?', to: 'advice' },
        { id: 'thank-companion', text: "I'm glad you're here.", feels: [{ affection: 6, trust: 3 }, { if: { manner: 'hard' }, affection: 2 }], to: 'stays' },
        { id: 'still-alive', text: "We're still alive. That's something.", feels: [{ affection: 2, trust: 2 }, { if: { manner: 'hard' }, trust: 5 }], to: 'stays' },
        { id: 'pull-together', text: 'Pull yourself together.', feels: [{ affection: -7, fear: 3 }, { if: { manner: 'hard' }, trust: 2 }], to: 'stays' },
      ],
    },
    meant: {
      says: ASKED_WHAT_IS_WRONG,
      lines: [
        { id: 'talk-down', text: "We've come this far together. Don't throw that away.", feels: { affection: 11, trust: 11 }, countsAgain: true, to: 'stays' },
        { id: 'feed-plotter', if: { youFood: true }, text: "You're worn out. Here, eat something.", does: 'give-food', to: 'stays' },
        { id: 'watching-you', text: "I'm watching you. Remember that.", feels: { affection: -8, fear: 12 }, countsAgain: true, to: 'stays' },
        { id: 'part-from-plotter', text: 'Then this is where we part.', to: 'parts' },
      ],
    },
    advice: {
      says: [
        { if: { seeking: true }, text: "I want to find {sought}. A {soughtLooks}. You know that." },
        { if: { hungry: true }, text: 'Food. Before anything else.' },
        { if: { goalWhy: 'home' }, text: "Stay alive. I've got someone to get back to." },
        { if: { goal: 'stop-killing' }, text: 'Find somewhere to hide, and stay there. Hurt nobody.' },
        { if: { goalWhy: 'answers' }, text: "Get a look at that base. That's where the answers are." },
        { if: { goal: 'leave' }, text: 'The coast. I want to see the coast again.' },
        { if: { goal: 'company' }, text: "Stick together. I don't much mind where." },
        { text: 'Keep our heads down. Let the others find each other first.' },
      ],
      lines: [
        { id: 'companion-seen', if: { sought: 'seen' }, text: 'I saw a {soughtLooks} in {seenArea}, {seenWhen}.', feels: { affection: 14, trust: 10 }, does: 'tell-sighting', to: 'stays' },
        { id: 'companion-heard', if: { sought: 'heard' }, text: 'I heard of a {soughtLooks}. {SeenArea}, {seenWhen}.', feels: { affection: 10, trust: 8 }, does: 'tell-sighting', to: 'stays' },
        {
          id: 'offer-help',
          if: { seeking: true, helping: 'none', sought: ['unknown', 'seen', 'heard'] },
          text: 'Tell me about {soughtHim}. We could look together.',
          to: 'favour',
        },
        { id: 'good-to-know', text: "All right. I'm glad you said it.", feels: { affection: 3, trust: 3 }, to: 'stays' },
        { id: 'not-now', text: 'Not now.', feels: { affection: -4 }, to: 'stays' },
      ],
    },
    favour: favour('stays', 'stays'),
    report: report('stays'),
    told: told([], 'stays'),
    found: found([], 'stays', 'stays'),
    stays: {
      end: 'stays',
      says: [
        { if: { said: 'name-was-read' }, text: '...No. You heard wrong. ...Give me a minute. Just walk ahead.' },
        { if: { said: 'take-favour', helping: 'open', name: 'told' }, text: "Thank you. If you see {missingHim} before I do, tell {missingHim} it's {name}." },
        { if: { said: 'tell-where', found: 'glad' }, text: 'Then I know where I want to go. Come with me? Please.' },
        ...TO_ATTEMPTS,
        { if: { said: 'feed-companion' }, text: 'Thank you. ...I mean it.' },
        { if: { said: ['pull-together', 'not-now'] }, text: '...Right.', or: ['...If you say so.', '...Fine. I heard you.'] },
        { if: { said: ['companion-seen', 'companion-heard'], sought: ['seen', 'heard'] }, text: '{SeenArea}? Then we have to look there. Please.' },
        { if: { manner: 'frightened' }, text: 'All right. Stay close.', or: ["Yes. All right. Don't go too far ahead.", "All right. Let's not stand still."] },
        { if: { manner: 'hard' }, text: 'Then move.', or: ["Fine. Let's go.", 'Enough talk. Come on.'] },
        { text: 'All right. Lead on.', or: ["All right. I'm coming.", "Let's go, then."] },
      ],
    },
    parts: {
      end: 'parts',
      says: [
        { if: { content: false }, text: "Good. I was going to say the same." },
        { if: { manner: 'frightened' }, text: "You're leaving me here? ...Please. ...All right." },
        { if: { manner: 'friendly' }, text: 'Oh. ...Well. We got this far. Good luck.' },
        { if: { manner: 'hard' }, text: "Fine. Next time we meet, I don't know you." },
        { text: '...So that is it. Good luck, then.' },
      ],
    },
  },
};
