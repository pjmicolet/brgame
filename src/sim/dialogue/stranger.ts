import { favour, found, report, tellWanted, told } from './goals.ts';
import type { Tree } from './types.ts';
import { ADMISSIONS, WARNINGS } from './warnings.ts';

/**
 * Talking to someone who is not with the player. For writers, in short (more in doc/dialogue.md):
 *
 * - A node is what they say, and then the player's lines. The first four lines that apply are shown.
 * - `says`: of the texts that apply, the one with the most conditions wins, then the first. One has
 *   no `if`, so that there is always something to say. At most 110 characters, and 60 for a line.
 * - `feels` changes affection, trust and fear by so many points, once per person. It is also what
 *   decides whether they join: +40 in all is a very good conversation.
 * - A line may only say what is true. If it states a fact, it needs an `if` that makes sure of it.
 * - Never change or reuse the `id` of a line. Text, conditions and order can all change freely.
 * - What is said about looking for someone is mostly in goals.ts.
 * - Check with: npx vitest run tests/sim/dialogue.test.ts
 */

const JOIN = { joins: 'joins', 'not-yet': 'not-yet', refuses: 'refuses' } as const;

export const STRANGER: Tree = {
  start: 'opening',
  leaves: 'leaves',
  attacks: 'attacks',
  // They may have a warning for the player, or be looking for someone who wronged them.
  detours: { know: { warning: 'warning', asks: 'asks' }, news: { warning: 'warning' } },
  nodes: {
    // 1. How they greet the player.
    opening: {
      says: [
        { if: { met: true, helping: ['open', 'dropped'], missing: 'looking' }, text: 'You came back. ...{MissingName}. Is there any news?' },
        { if: { met: true, helping: ['open', 'dropped'], missing: ['dead', 'found'] }, text: "It's you. ...You were looking for {missingHim}, weren't you?" },
        { if: { met: true, warned: true, manner: 'frightened' }, text: "You again. Don't come closer. And don't ask me that again. Please." },
        { if: { met: true, warned: true, manner: 'friendly' }, text: "You. ...I'll talk, if you want. Just don't start with that again." },
        { if: { met: true, warned: true, manner: 'hard' }, text: 'You remember what I told you. Think before you open your mouth.' },
        { if: { met: true, warned: true, manner: 'grieving' }, text: "You again. ...I haven't got the strength for this." },
        { if: { met: true, warned: true }, text: 'You again. I told you not to ask me. So what is it now?' },
        { if: { met: true, reunited: 'glad' }, text: "You brought us together. ...I don't know what to say. Thank you." },
        { if: { met: true, reunited: 'unwilling' }, text: 'You had to bring us together. ...What else do you want?' },
        { if: { met: true, leftAsleep: true, manner: 'frightened' }, text: 'You left me there, asleep. Anyone could have come. ...What do you want?' },
        { if: { met: true, leftAsleep: true }, text: 'You. I woke up and you were gone. ...What is it now?' },
        { if: { met: true, last: 'peace' }, text: "You. ...We settled that, you and I. What is it?" },
        { if: { met: true, last: 'gives-up' }, text: "You. ...I said I was done with you. What is it?" },
        { if: { warning: true, cameToTalk: true, manner: 'frightened' }, text: "You heard me. That's all I know. ...What? What do you want?" },
        { if: { warning: true, cameToTalk: true, manner: 'hard' }, text: "You heard me. I won't say it twice. What is it?" },
        { if: { warning: true, cameToTalk: true }, text: "I thought you should know. ...What is it?" },
        { if: { asking: true, cameToTalk: true }, text: "Wait. Don't run. I only want to ask you something." },
        { if: { met: true, last: 'not-yet' }, text: "You again. I said not yet. ...I haven't forgotten." },
        { if: { met: true, last: 'refuses' }, text: 'You again. I gave you my answer.' },
        { if: { hungry: true, cameToTalk: true }, text: "Have you got anything to eat? Anything. I can't think straight." },
        { if: { manner: 'frightened', night: true }, text: "Who's there? I can hear you. Don't move!" },
        { if: { manner: 'hard', day: { from: 5 } }, text: "Day {day}. Anyone still talking wants something. What is it?" },
        { if: { manner: 'plain', company: true }, text: "That's close enough. There's more than one of us." },
        { if: { manner: 'plain', health: ['badly-hurt', 'barely-standing'] }, text: 'Stay back. I can still stand. ...Just about.' },
        { if: { met: true }, text: 'You again. ...All right. What is it?' },
        { if: { manner: 'frightened' }, text: "Don't come any closer! Please. Just... stay there." },
        { if: { manner: 'friendly' }, text: "Oh. Hello. It's all right, I'm not going to run." },
        { if: { manner: 'hard' }, text: "That's far enough. Hands where I can see them. What do you want?" },
        { if: { manner: 'grieving' }, text: "...Go on, then. Say it. I don't much care what happens now." },
        { text: "Stop there. That's close enough." },
      ],
      lines: [
        // They have just called out a warning. Someone hungry leaves no room for it.
        { id: 'what-did-you-tell', if: { warning: true, hearsay: false, hungry: false }, text: 'What did you tell {hunterHim}?', does: 'ask-answer', to: 'admission' },
        { id: 'did-you-see-them', if: { warning: true, hearsay: true, hungry: false }, text: 'Did you see {hunterHim} yourself?', does: 'ask-answer', to: 'admission' },
        { id: 'raise-goal', if: { helping: ['open', 'dropped'] }, text: "It's about {yourMissing}.", does: 'raise-goal', to: 'report' },
        // Only one of these at a time, or there would be no room for asking them to join.
        ...tellWanted('').map((line) => ({ ...line, if: { ...line.if, helping: ['none', 'over'] as const } })),
        {
          id: 'share-food',
          if: { hungry: true, youFood: true },
          text: 'Here. Eat this.',
          does: 'give-food',
          to: 'know',
        },
        {
          id: 'lower-weapon',
          if: { youArmed: true },
          text: "I'm putting this down. See?",
          feels: [
            { trust: 7, fear: -5 },
            { if: { manner: 'frightened' }, trust: 10, fear: -12 },
            { if: { manner: 'hard' }, trust: 3 },
          ],
          to: 'know',
        },
        {
          id: 'show-hands',
          if: { youArmed: false },
          text: "I've got no weapon. Look.",
          feels: [
            { trust: 6, fear: -5 },
            { if: { manner: 'frightened' }, trust: 9, fear: -12 },
            { if: { manner: 'hard' }, trust: -2 },
          ],
          to: 'know',
        },
        { id: 'ask-again', if: { last: 'not-yet' }, text: 'Have you thought about it?', to: JOIN },
        // They said no only just now, and the player knows it.
        { id: 'ask-anyway', if: { last: ['none', 'parted', 'refuses', 'leaves', 'attacks', 'joins', 'peace', 'gives-up', 'stays', 'parts'], insisting: true }, text: "I'm asking you again. Come with me.", to: JOIN },
        {
          id: 'ask-now',
          if: { last: ['none', 'parted', 'refuses', 'leaves', 'attacks', 'joins', 'peace', 'gives-up', 'stays', 'parts'], insisting: false },
          text: 'Come with me.',
          to: JOIN,
        },
        {
          id: 'just-talk',
          text: 'Easy. I only want to talk.',
          feels: [
            { trust: 3 },
            { if: { manner: 'friendly' }, affection: 8, trust: 4 },
            { if: { manner: 'frightened' }, trust: 3, fear: -4 },
            { if: { manner: 'hard' }, trust: 0 },
            { if: { manner: 'grieving' }, affection: 5 },
          ],
          to: 'know',
        },
        {
          id: 'was-watching',
          if: { watched: true },
          text: 'I was watching you. You should know that.',
          feels: [
            { trust: 4, fear: 3 },
            { if: { manner: 'hard' }, trust: 10 },
            { if: { manner: 'frightened' }, trust: -4, fear: 10 },
          ],
          to: 'know',
        },
      ],
    },

    // 2. Getting to know them.
    know: {
      says: [
        { if: { said: 'share-food', manner: 'hard' }, text: "What's the catch? ...All right. Thanks." },
        { if: { said: 'share-food' }, text: '...For me? You need it too. ...Thank you.' },
        { if: { said: 'was-watching', manner: 'hard' }, text: 'I know what I would have done in your place. So talk.' },
        { if: { said: 'was-watching' }, text: 'You were watching me? ...Well. At least you say so.' },
        { if: { said: 'lower-weapon', manner: 'frightened' }, text: 'Thank you. ...Sorry. Everybody looks like a killer to me now.' },
        { if: { said: 'lower-weapon', manner: 'hard' }, text: 'Leave it there. Now talk. Make it short.' },
        { if: { said: 'show-hands', manner: 'frightened' }, text: 'Nothing? Really nothing? ...All right. All right.' },
        { if: { said: 'show-hands', manner: 'hard' }, text: "Nothing? Then you're a fool to walk up to people." },
        { if: { manner: 'frightened' }, text: 'Then talk. From there. What do you want with me?' },
        { if: { manner: 'friendly' }, text: "Good. I'd rather talk than run. So, what is it?" },
        { if: { manner: 'hard' }, text: 'So talk. Make it short.' },
        { if: { manner: 'grieving' }, text: "Talk, if you like. It won't change anything." },
        { if: { said: 'lower-weapon' }, text: '...Fine. Leave it there. What do you want?' },
        { text: "All right. I'm listening." },
      ],
      lines: [
        ...tellWanted('-later'),
        {
          id: 'ask-missing',
          if: { searching: true, wanted: 'no' },
          text: "I'm looking for a {targetLooks}. Seen {targetHim}?",
          does: 'ask-missing',
          to: 'news',
        },
        { id: 'ask-goal', text: 'What are you going to do out here?', to: 'goal' },
        { id: 'ask-early', text: 'Come with me. It beats being alone.', if: { company: false }, to: JOIN },
        { id: 'ask-early-all', text: 'Come with me. All of you.', if: { company: true }, to: JOIN },
        { id: 'ask-their-name', if: { name: 'unknown' }, text: "I don't know your name.", does: 'ask-name', to: 'name' },
        { id: 'ask-their-news', if: { news: 'none' }, text: 'What have you seen out here?', does: 'ask-seen', to: 'news' },
        { id: 'leave-early', text: "I'll leave you be.", to: 'parted' },
      ],
    },

    // 3. One of these three.
    goal: {
      says: [
        { if: { seeking: true, manner: 'grieving' }, text: "There's still {sought}. A {soughtLooks}. Have you seen {soughtHim}?" },
        { if: { seeking: true, manner: 'frightened' }, text: 'I have to find {sought}. A {soughtLooks}. Please. Have you seen {soughtHim}?' },
        { if: { seeking: true, manner: 'hard' }, text: "I'm looking for {sought}. A {soughtLooks}. If you've seen {soughtHim}, say so." },
        { if: { seeking: true, goal: 'find' }, text: '...{Sought}. A {soughtLooks}. Have you seen {soughtHim}?' },
        { if: { goal: 'find', guarding: true }, text: 'Keep {sought} alive. Nothing else matters.' },
        { if: { manner: 'grieving', lost: true }, text: "{Lost} is dead. ...I don't know what I'm for now." },
        { if: { manner: 'hard', goal: 'survive', goalWhy: 'itself' }, text: "Be the last one. Don't look at me like that. You can count too." },
        { if: { manner: 'frightened', goal: 'stop-killing' }, text: "Hide. I can't hurt anyone. I can't. They'll have to do it without me." },
        { if: { manner: 'friendly', goal: 'company' }, text: "Honestly? Find someone to sit with. That's the whole plan." },
        { if: { goalWhy: 'home' }, text: "Go home. Someone's waiting for me. That's all I think about." },
        { if: { goal: 'stop-killing' }, text: "Nothing. I won't play. They can't make me." },
        { if: { goal: 'company' }, text: "Not be alone. Stupid, isn't it? That's all I want." },
        { if: { goalWhy: 'answers' }, text: 'Find out who did this to us. Somebody sat down and planned it.' },
        { if: { goal: 'leave' }, text: 'I keep looking at the water. There has to be a way off.' },
        { if: { score: 'you' }, text: 'You and I have something to settle. You know that. I know that.' },
        { if: { goal: 'kill', hunting: true }, text: "There's a {preyLooks} out here. We have something to settle." },
        { if: { goal: 'kill' }, text: "There's someone here I know. We have something to settle." },
        { text: 'Stay alive. What else is there?' },
      ],
      lines: [
        {
          id: 'saw-them',
          if: { sought: 'seen' },
          text: 'I saw a {soughtLooks} in {seenArea}, {seenWhen}.',
          feels: { affection: 14, trust: 12 },
          does: 'tell-sighting',
          to: 'question',
        },
        {
          id: 'heard-of-them',
          if: { sought: 'heard' },
          text: 'I heard of a {soughtLooks}. {SeenArea}, {seenWhen}.',
          feels: { affection: 10, trust: 8 },
          does: 'tell-sighting',
          to: 'question',
        },
        {
          id: 'they-are-with-me',
          if: { sought: 'with-you' },
          text: '{SoughtHe} is with me. {SoughtHe} is alive.',
          feels: { affection: 25, trust: 20 },
          does: 'tell-sighting',
          to: 'question',
        },
        {
          id: 'i-killed-them',
          if: { sought: 'killed' },
          text: '{SoughtHe} is dead. I killed {soughtHim}.',
          feels: { affection: -60, trust: -20, fear: 30 },
          does: 'tell-death',
          to: 'question',
        },
        {
          id: 'not-seen-them',
          if: { seeking: true, sought: 'unknown' },
          text: "No. I haven't seen {soughtHim}. I'm sorry.",
          feels: { affection: 5, trust: 7 },
          to: 'question',
        },
        {
          id: 'offer-help',
          if: { seeking: true, helping: 'none', sought: ['unknown', 'seen', 'heard'] },
          text: 'I could look for {soughtHim}, too.',
          to: 'favour',
        },
        {
          id: 'sorry-for-loss',
          if: { lost: true, manner: 'grieving', seeking: false },
          text: "I'm sorry about {yourLost}.",
          feels: { affection: 14, trust: 8 },
          to: 'question',
        },
        {
          id: 'understand',
          text: 'I can understand that.',
          feels: [
            { affection: 7, trust: 3 },
            { if: { manner: 'friendly' }, affection: 9, trust: 5 },
            { if: { manner: 'frightened' }, affection: 8, trust: 4, fear: -4 },
            { if: { manner: 'hard' }, affection: 2 },
            { if: { manner: 'grieving' }, affection: -3 },
          ],
          to: 'question',
        },
        { id: 'ask-after-goal', text: 'Then come with me.', to: JOIN },
        {
          id: 'not-alone',
          text: "You won't manage that on your own.",
          feels: [
            { affection: -4, trust: 2 },
            { if: { manner: 'hard' }, trust: 10 },
            { if: { manner: 'frightened' }, trust: 2, fear: 9 },
            { if: { manner: 'grieving' }, affection: -10 },
          ],
          to: 'question',
        },
      ],
    },
    name: {
      says: [
        { if: { name: 'told', manner: 'frightened' }, text: "{Name}. It's {name}. ...Why do you want to know?" },
        { if: { name: 'told', manner: 'friendly' }, text: "I'm {name}. It's good to be asked." },
        { if: { name: 'told', manner: 'hard' }, text: "{Name}. Don't wear it out." },
        { if: { name: 'told', manner: 'grieving' }, text: '{Name}. Not that it matters any more.' },
        { if: { name: 'told' }, text: '{Name}. ...And you?' },
        { if: { name: 'refused', manner: 'frightened' }, text: "I... I'd rather not say." },
        { if: { name: 'refused', manner: 'hard' }, text: "No names. It's easier that way." },
        { text: "You don't need my name." },
      ],
      lines: [
        {
          id: 'give-own-name',
          text: "I'm {you}.",
          feels: [
            { affection: 4, trust: 6 },
            { if: { manner: 'friendly' }, affection: 8, trust: 6 },
            { if: { manner: 'hard' }, trust: 3 },
          ],
          to: 'question',
        },
        {
          id: 'thank-for-name',
          if: { name: 'told' },
          text: 'All right, {name}. Thank you.',
          feels: [{ affection: 6, trust: 3 }, { if: { manner: 'grieving' }, affection: 9, trust: 3 }],
          to: 'question',
        },
        {
          id: 'keep-your-name',
          if: { name: 'refused' },
          text: "Keep it, then. That's fine.",
          feels: [{ trust: 5 }, { if: { manner: 'hard' }, trust: 9 }, { if: { manner: 'frightened' }, trust: 6, fear: -6 }],
          to: 'question',
        },
        { id: 'ask-after-name', text: 'Will you come with me?', to: JOIN },
      ],
    },
    news: {
      says: [
        { if: { said: 'ask-missing', news: 'person' }, text: 'Someone like that? Yes. In {newsArea}, {newsWhen}. I hope it helps.' },
        { if: { said: 'ask-missing', news: 'nothing' }, text: 'No. Nobody like that.' },
        { if: { news: 'killer' }, text: 'Watch out for a {newsLooks}. {NewsHe} kills. I know what I saw, {newsWhen}.' },
        { if: { news: 'attacker' }, text: 'Watch out for a {newsLooks}. {NewsHe} attacks people. It happened {newsWhen}.' },
        { if: { news: 'person' }, text: "I saw a {newsLooks} in {newsArea}, {newsWhen}. That's all I know." },
        { if: { news: 'hidden-place' }, text: "There's something hidden in {newsArea}. I haven't been through it. You could." },
        { if: { news: 'searched-building' }, text: "Don't bother with the building in {newsArea}. I've been through it." },
        { if: { news: 'refused', manner: 'frightened' }, text: "I don't want to talk about that. Please." },
        { if: { news: 'refused', manner: 'hard' }, text: 'Use your own eyes.' },
        { if: { news: 'refused' }, text: 'Why would I tell you that?' },
        { text: 'Nothing worth telling.' },
      ],
      lines: [
        {
          id: 'thank-for-news',
          if: { news: ['killer', 'attacker', 'person', 'hidden-place', 'searched-building'] },
          text: 'Thank you. That helps.',
          feels: [{ affection: 5, trust: 4 }, { if: { manner: 'hard' }, trust: 5 }],
          to: 'question',
        },
        {
          id: 'had-to-ask',
          if: { news: ['none', 'refused', 'nothing'] },
          text: "That's all right. I had to ask.",
          feels: [{ trust: 5 }, { if: { manner: 'frightened' }, trust: 6, fear: -4 }],
          to: 'question',
        },
        {
          id: 'are-you-all-right',
          text: 'And you? Are you all right?',
          feels: [
            { affection: 7 },
            { if: { manner: 'friendly' }, affection: 10 },
            { if: { manner: 'frightened' }, affection: 9, fear: -5 },
            { if: { manner: 'hard' }, affection: 1, trust: -4 },
            { if: { manner: 'grieving' }, affection: 12 },
          ],
          to: 'question',
        },
        { id: 'ask-after-news', text: 'Come with me.', to: JOIN },
      ],
    },

    // Someone was asking about the player. In place of 'know' or 'news'.
    warning: {
      says: WARNINGS,
      lines: [
        { id: 'what-did-you-say', if: { warning: true, hearsay: false }, text: 'What did you tell {hunterHim}?', does: 'ask-answer', to: 'admission' },
        { id: 'did-you-see', if: { warning: true, hearsay: true }, text: 'Did you see {hunterHim} yourself?', does: 'ask-answer', to: 'admission' },
        { id: 'thank-for-warning', text: 'Thank you for telling me.', feels: [{ affection: 6, trust: 5 }, { if: { manner: 'hard' }, trust: 5 }], to: 'question' },
        { id: 'ask-after-warning', text: 'Then come with me. Two pairs of eyes see more.', to: JOIN },
      ],
    },
    admission: {
      says: ADMISSIONS,
      lines: [
        { id: 'forgive-telling', if: { warner: 'told' }, text: "It's all right. At least you told me.", feels: { affection: 10, trust: 8 }, to: 'decide' },
        { id: 'thank-for-silence', if: { warner: 'kept-quiet' }, text: "Thank you. You didn't have to do that.", feels: { affection: 10, trust: 6 }, to: 'decide' },
        { id: 'gave-me-away', if: { warner: ['told', 'silent'], hearsay: false }, text: 'You could have kept your mouth shut.', feels: [{ affection: -10, trust: -4 }, { if: { manner: 'frightened' }, affection: -6, fear: 10 }], to: 'decide' },
        { id: 'good-to-know-that', text: 'Good to know. Look after yourself.', feels: { affection: 3, trust: 3 }, to: 'decide' },
        { id: 'ask-after-admission', text: 'Come with me.', to: JOIN },
      ],
    },

    // They are after someone else, and ask the player. In place of 'know'.
    asks: {
      says: [
        { if: { hunting: true, manner: 'frightened' }, text: "I'm looking for a {preyLooks}. Please. Have you seen {preyHim}?" },
        { if: { hunting: true, manner: 'friendly' }, text: "Maybe you can help me. I'm looking for a {preyLooks}. Have you seen {preyHim}?" },
        { if: { hunting: true, manner: 'hard' }, text: 'A {preyLooks}. Have you seen {preyHim}? Think before you answer.' },
        { if: { hunting: true, manner: 'grieving' }, text: "There's a {preyLooks} I have to find. Nothing else matters. Have you seen {preyHim}?" },
        { if: { hunting: true }, text: "I'm looking for a {preyLooks}. Have you seen {preyHim}?" },
        { text: "I'm looking for someone. ...Never mind who." },
      ],
      lines: [
        { id: 'prey-killed', if: { prey: 'killed' }, text: '{PreyHe} is dead. I killed {preyHim}.', feels: { affection: 8, trust: 6, fear: 6 }, does: 'tell-prey', to: 'question' },
        { id: 'prey-seen', if: { prey: 'seen' }, text: 'Yes. In {preyArea}, {preyWhen}.', feels: { affection: 9, trust: 9 }, does: 'tell-prey', to: 'question' },
        { id: 'prey-heard', if: { prey: 'heard' }, text: 'I heard of someone like that. {PreyArea}, {preyWhen}.', feels: { affection: 6, trust: 7 }, does: 'tell-prey', to: 'question' },
        { id: 'prey-not-seen', if: { hunting: true, prey: 'unknown' }, text: "No. I haven't seen {preyHim}.", feels: { trust: 4 }, does: 'deny-prey', to: 'question' },
        { id: 'prey-wont-say', text: "I won't tell you that.", feels: [{ affection: -8, trust: -10 }, { if: { manner: 'hard' }, affection: -10, trust: -12 }], does: 'keep-prey', to: 'question' },
        { id: 'prey-let-go', text: 'Whatever it is, let it go.', feels: [{ affection: -5, trust: -2 }, { if: { refusesToKill: true }, trust: 4 }], does: 'keep-prey', to: 'question' },
      ],
    },

    favour: favour('decide', 'parted'),

    // About someone they asked the player to look for, or who is looking for them.
    report: report('parted'),
    told: told(
      [
        { id: 'look-on-together', if: { helping: 'open', missing: 'looking' }, text: 'Come with me. We go there together.', to: JOIN },
        {
          id: 'word-again',
          if: { helping: 'open', missing: 'looking' },
          text: "Stay safe. I'll come back when I know more.",
          does: 'ask-to-wait',
          to: 'waits',
        },
        { id: 'ask-after-news-of-them', if: { helping: 'over', company: false }, text: 'Come with me. You should not be alone now.', to: JOIN },
      ],
      'parted',
    ),
    found: found(
      [{ id: 'come-to-seeker', if: { found: 'glad' }, text: "Come with me. I'll help you find {seekerHim}.", to: JOIN }],
      'question',
      'parted',
    ),

    // 4. What they want to know about the player.
    question: {
      says: [
        { if: { said: 'i-killed-them' }, text: 'You... You say that to my face? How many others?' },
        { if: { said: 'they-are-with-me', sought: 'with-you' }, text: "With you? {SoughtHe}'s alive? ...Tell me one thing. Have you killed anyone?" },
        { if: { said: 'saw-them', sought: 'seen' }, text: "{SeenArea}. ...Thank you. You don't know what that means. Have you killed anyone?" },
        { if: { said: 'tell-where', found: 'glad' }, text: "{SeekerArea}. Then that's where I'm going. ...Wait. Have you killed anyone?" },
        { if: { said: 'respect-it' }, text: "Good. ...Good. And you? Have you killed anyone?" },
        { if: { said: 'plead-for-seeker' }, text: "Then say so. That I'm alive. Nothing else. ...Have you killed anyone?" },
        { if: { said: ['prey-seen', 'prey-heard'] }, text: "Good. That's something. ...And you? Have you killed anyone?" },
        { if: { said: 'prey-killed' }, text: 'You did? ...Then it is over. ...How many others have you killed?' },
        { if: { said: 'prey-wont-say' }, text: "Then you know something. ...I'll remember that. How many have you killed?" },
        { if: { said: 'prey-let-go' }, text: "You don't know what you're asking. ...Have you killed anyone?" },
        { if: { said: 'thank-for-warning' }, text: 'I thought you should know. ...Why would anyone be after you? Have you killed someone?' },
        { if: { said: 'sorry-for-loss' }, text: 'Everyone is sorry. ...Have you killed anyone? Tell me the truth.' },
        { if: { said: 'are-you-all-right', manner: 'grieving' }, text: 'Nobody asked me that yet. ...Have you killed anyone?' },
        { if: { said: 'are-you-all-right', manner: 'hard' }, text: "Don't play nurse. How many have you killed?" },
        { if: { said: 'not-alone', manner: 'hard' }, text: 'Maybe not. How many have you killed?' },
        { if: { said: 'not-alone', manner: 'frightened' }, text: "Don't say that! ...You haven't killed anyone. Have you?" },
        { if: { manner: 'hard', day: { from: 4 } }, text: "Day {day}, and you're still walking. How many did you kill?" },
        { if: { manner: 'frightened' }, text: "You haven't killed anyone. ...Have you?" },
        { if: { manner: 'friendly' }, text: 'I have to ask, sorry. Have you killed anyone?' },
        { if: { manner: 'hard' }, text: 'How many have you killed?' },
        { if: { manner: 'grieving' }, text: 'Have you killed anyone? Tell me the truth.' },
        { text: 'One thing. Have you killed anyone?' },
      ],
      lines: [
        {
          id: 'killed-nobody',
          if: { youKilled: 'nobody' },
          text: 'Nobody.',
          feels: [
            { affection: 4, trust: 9 },
            { if: { manner: 'frightened' }, affection: 5, trust: 10, fear: -10 },
            { if: { manner: 'hard' }, trust: 4 },
          ],
          to: 'decide',
        },
        {
          id: 'killed-attackers',
          if: { youKilled: 'attackers' },
          text: 'Yes. I was attacked. I fought back.',
          feels: [
            { trust: 6, fear: 4 },
            { if: { manner: 'hard' }, trust: 11 },
            { if: { manner: 'frightened' }, trust: 3, fear: 9 },
            { if: { refusesToKill: true, manner: ['plain', 'friendly', 'grieving'] }, trust: 1, fear: 6 },
          ],
          to: 'decide',
        },
        {
          id: 'killed-others',
          if: { youKilled: 'others' },
          text: 'Yes. I have.',
          feels: [
            { affection: -6, trust: 2, fear: 12 },
            { if: { manner: 'hard' }, trust: 7, fear: 4 },
            { if: { manner: 'frightened' }, affection: -8, fear: 22 },
          ],
          to: 'decide',
        },
        {
          id: 'will-not-say',
          text: "I'd rather not say.",
          feels: [
            { trust: -9, fear: 6 },
            { if: { manner: 'frightened' }, trust: -9, fear: 14 },
            { if: { manner: 'hard' }, trust: -5 },
          ],
          to: 'decide',
        },
        {
          id: 'have-you',
          text: 'Have you?',
          feels: [{ trust: -2 }, { if: { manner: 'hard' }, trust: 4 }, { if: { manner: 'grieving' }, affection: -6 }],
          to: 'decide',
        },
        { id: 'ask-instead', text: 'Come with me, and find out.', if: { youKilled: ['attackers', 'others'] }, to: JOIN },
      ],
    },

    // 5. The last word.
    decide: {
      says: [
        { if: { said: 'take-favour', helping: 'open', name: 'told', manner: 'hard' }, text: "{Name}. That's who is asking. If this is a trick, I'll find you. So what now?" },
        { if: { said: 'take-favour', helping: 'open', name: 'told' }, text: "You would do that? ...I'm {name}. Tell {missingHim} that. So what now?" },
        { if: { said: 'no-promise' }, text: 'No. Of course not. ...So what now?' },
        { if: { said: 'have-you', killed: true }, text: "...Yes. I don't talk about it. So. What now?" },
        { if: { said: 'have-you', killed: false, manner: 'hard' }, text: 'Not yet. So. What do you want from me?' },
        { if: { said: 'have-you', killed: false }, text: 'No. I hope I never have to. ...So what now?' },
        { if: { said: 'will-not-say', manner: 'hard' }, text: "Then I'll guess. What do you want from me?" },
        { if: { said: 'will-not-say', manner: 'frightened' }, text: 'Oh no. ...Oh no. What do you want?' },
        { if: { said: 'will-not-say' }, text: "That's an answer too. ...What do you want from me?" },
        { if: { said: 'killed-attackers', manner: 'hard' }, text: "Good. Then you know how it is. What's the offer?" },
        { if: { said: 'killed-attackers' }, text: "...I suppose I'd have done the same. So what now?" },
        { if: { said: 'killed-others' }, text: 'And you just say it like that. ...What do you want?' },
        { if: { said: 'killed-nobody', manner: 'hard' }, text: 'Then your luck has held. So what do you want?' },
        { if: { said: 'killed-nobody', manner: 'frightened' }, text: "Good. That's good. Me... I couldn't. So what now?" },
        { if: { said: 'killed-nobody', manner: 'friendly' }, text: 'I believe you. I do. So, what now?' },
        { if: { said: 'killed-nobody', manner: 'grieving' }, text: "...No. You don't look it. So what now?" },
        { text: 'All right. So what now?' },
      ],
      lines: [
        { id: 'look-together', if: { helping: 'open', missing: 'looking' }, text: 'Come with me. We look for {missingHim} together.', feels: { trust: 4 }, to: JOIN },
        {
          id: 'wait-for-word',
          if: { helping: 'open', missing: 'looking' },
          text: "Stay safe. I'll come back when I know something.",
          does: 'ask-to-wait',
          to: 'waits',
        },
        {
          id: 'ask-watch',
          text: 'Come with me. We can take turns keeping watch.',
          feels: [
            { trust: 4 },
            { if: { manner: 'frightened' }, trust: 8, fear: -6 },
            { if: { manner: 'hard' }, trust: 5 },
          ],
          to: JOIN,
        },
        {
          id: 'ask-kindly',
          text: 'Nobody should be alone out here. Come on.',
          if: { company: false },
          feels: [
            { affection: 3 },
            { if: { manner: 'friendly' }, affection: 8, trust: 2 },
            { if: { manner: 'grieving' }, affection: 10, trust: 4 },
            { if: { manner: 'hard' }, affection: -6 },
          ],
          to: JOIN,
        },
        {
          id: 'ask-coolly',
          text: 'Walk with me a while. Leave when you like.',
          feels: [
            { trust: 3 },
            { if: { manner: 'hard' }, trust: 10 },
            { if: { manner: 'grieving' }, trust: 5 },
            { if: { manner: 'friendly' }, affection: -2 },
          ],
          to: JOIN,
        },
        { id: 'say-goodbye', text: 'Nothing. Look after yourself.', feels: { affection: 3 }, to: 'parted' },
        { id: 'meet-again', if: { insisting: true }, text: 'Maybe we will meet again.', feels: { affection: 2 }, to: 'parted' },
      ],
    },

    // How it ends.
    joins: {
      end: 'joins',
      says: [
        { if: { seeking: true, sought: 'with-you' }, text: 'Take me to {soughtHim}. Please. Now.' },
        { if: { insisted: 'gave-in', manner: 'hard' }, text: "You don't let go, do you? ...Fine. Fine. But you walk in front." },
        { if: { insisted: 'gave-in' }, text: "You don't give up, do you? ...All right. All right. I'll come." },
        { if: { said: 'come-to-seeker', found: 'glad' }, text: "Yes. Yes. Let's go. If {seekerHe}'s alive, I have to see {seekerHim}." },
        { if: { said: ['look-together', 'look-on-together'], seeking: true }, text: 'Together. ...Yes. Thank you. Where do we start?' },
        { if: { company: true }, text: "...All right. We'll come with you." },
        { if: { seeking: true, sought: ['unknown', 'seen', 'heard'] }, text: "All right. But I'm still looking for {sought}. Don't forget that." },
        { if: { manner: 'frightened' }, text: "You mean it? ...All right. Don't go too fast. Please." },
        { if: { manner: 'friendly' }, text: 'Yes. Gladly. I was hoping somebody would ask.' },
        { if: { manner: 'hard' }, text: "Fine. Try anything and I'll know. Let's go." },
        { if: { manner: 'grieving' }, text: "...Why not. I can't stay here. Lead the way." },
        { text: "...All right. Together, then. But I'm watching you." },
      ],
    },
    'not-yet': {
      end: 'not-yet',
      says: [
        { if: { said: 'ask-again' }, text: "I have. And I still don't know. Give me more time." },
        { if: { said: 'ask-now', manner: 'hard' }, text: "I don't know you. Stay alive a while, then ask me again." },
        { if: { said: 'ask-now', manner: 'friendly' }, text: 'Just like that? Talk to me a bit first. Another time, maybe.' },
        { if: { manner: 'frightened' }, text: "I can't. Not yet. I'm sorry. Maybe... maybe later." },
        { if: { manner: 'friendly' }, text: "I'd like to. I'm just not sure yet. Ask me again, will you?" },
        { if: { manner: 'hard' }, text: 'Not today. Stay alive a while and ask me again.' },
        { if: { manner: 'grieving' }, text: 'Not now. I need... Not now. Ask me another day.' },
        { text: "Not yet. Ask me again, if we're both still here." },
      ],
    },
    refuses: {
      end: 'refuses',
      says: [
        { if: { insisted: 'warned', manner: 'frightened' }, text: "I said no! Don't ask me again. Please. Or I'll run, I swear." },
        { if: { insisted: 'warned', manner: 'friendly' }, text: "I said no, and I was nice about it. Don't ask me again. I mean that." },
        { if: { insisted: 'warned', manner: 'hard' }, text: 'I said no. Ask me one more time and see what happens.' },
        { if: { insisted: 'warned', manner: 'grieving' }, text: 'I told you no. Stop it. Stop asking me for things.' },
        { if: { insisted: 'warned' }, text: "I said no. Don't ask me again." },
        { if: { insisted: 'again', manner: 'hard' }, text: "No. And you're lucky that's all you get." },
        { if: { insisted: 'again', manner: 'grieving' }, text: '...' },
        { if: { insisted: 'again' }, text: "No. I'm not even going to answer that any more." },
        { if: { obstacle: 'no-room' }, text: "That's too many of us. Nobody can watch that many backs." },
        { if: { obstacle: 'their-companion' }, text: "It's not only up to me. And the answer is no. Sorry." },
        { if: { obstacle: 'your-companion' }, text: "I can see I'm not wanted by everyone here. So, no." },
        { if: { company: true }, text: "No. We're fine as we are." },
        { if: { manner: 'frightened' }, text: "No. No, I can't. Please just let me go." },
        { if: { manner: 'friendly' }, text: "I'm sorry. No. I'd only start to like you, and then what?" },
        { if: { manner: 'hard' }, text: "No. And don't follow me." },
        { if: { manner: 'grieving' }, text: 'No. Leave me alone with it.' },
        { text: "No. I'm better off on my own." },
      ],
    },
    leaves: {
      end: 'leaves',
      says: [
        { if: { insisted: 'again', manner: 'frightened' }, text: "Leave me alone! I told you! Leave me alone!" },
        { if: { insisted: 'again', manner: 'friendly' }, text: "I asked you to stop. You just don't listen, do you? We're done." },
        { if: { insisted: 'again', manner: 'hard' }, text: "You're deaf or you're stupid. Either way, I'm gone." },
        { if: { insisted: 'again', manner: 'grieving' }, text: "Can't you let me be? ...Then I'll go. I'll go." },
        { if: { insisted: 'again' }, text: "That's it. I warned you. Stay away from me." },
        { if: { said: ['i-killed-them', 'tell-killed'] }, text: "No. No, you're... Stay away from me!" },
        { if: { manner: 'frightened' }, text: "I have to go. Don't come after me. Please!" },
        { if: { manner: 'friendly' }, text: 'I think I had better go. Good luck to you.' },
        { if: { manner: 'hard' }, text: "We're done here." },
        { if: { manner: 'grieving' }, text: "You're like all the others. Goodbye." },
        { text: "That's enough. I'm going. Don't follow me." },
      ],
    },
    attacks: {
      end: 'attacks',
      says: [
        { if: { insisted: 'again', manner: 'frightened' }, text: 'I told you to stop! I told you!' },
        { if: { insisted: 'again', manner: 'friendly' }, text: 'I asked you to stop. I asked you nicely!' },
        { if: { insisted: 'again', manner: 'hard' }, text: 'I warned you.' },
        { if: { insisted: 'again' }, text: 'I told you not to ask me again!' },
        { if: { said: 'i-killed-them', sought: 'killed' }, text: 'You killed {soughtHim}. You killed {soughtHim}!' },
        { if: { said: 'tell-killed', helping: ['open', 'over'] }, text: 'You killed {missingHim}. You killed {missingHim}!' },
        { if: { manner: 'frightened' }, text: 'Stay away! Stay away from me!' },
        { if: { manner: 'grieving' }, text: 'It should have been you.' },
        { if: { manner: 'hard' }, text: "I've heard enough." },
        { text: 'You should have kept walking.' },
      ],
    },
    waits: {
      end: 'parted',
      says: [
        { if: { waiting: true, manner: 'hard' }, text: "One day. I'll stay around here for one day. After that I'm gone." },
        { if: { waiting: true }, text: "I'll stay around here for a day. Come back. Whatever it is, come back." },
        { if: { manner: 'hard' }, text: "I don't sit and wait. I'll keep looking myself." },
        { text: "I can't just sit here. I'll keep looking too. Find me, if you hear anything." },
      ],
    },
    parted: {
      end: 'parted',
      says: [
        { if: { said: 'name-was-read' }, text: '...No. You heard wrong. You must have. ...Leave me alone. Please.' },
        { if: { said: 'wish-i-had-more' }, text: '...So do I. Go on. Look after yourself.' },
        { if: { manner: 'frightened' }, text: 'You too. ...Thank you for not... Thank you.' },
        { if: { manner: 'friendly' }, text: 'You too. Stay alive, all right?' },
        { if: { manner: 'hard' }, text: 'Go on, then. You first.' },
        { if: { manner: 'grieving' }, text: '...Yes. Go.' },
        { text: 'Right. Good luck.' },
      ],
    },
  },
};
