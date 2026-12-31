import type { Line, Node, Says } from './types.ts';

/**
 * What is said about looking for someone. The parts here are in both trees, stranger.ts and
 * companion.ts, and are written like the rest: see there. Two people can be spoken of:
 *
 * - `{missing}` is the person that the one the player talks to has asked them to find.
 * - `{seeker}` is the one who is looking for the person the player talks to.
 */

/** Taking it on, once they have said whom they seek. `onward` is the node to go on with. */
export const favour = (onward: string, parted: string): Node => ({
  says: [
    { if: { seeking: true, soughtLast: 'known', manner: 'hard' }, text: "{SoughtName}. That's the name. Last I know, {lastArea}, {lastWhen}. Why would you?" },
    { if: { seeking: true, soughtLast: 'known' }, text: "You would? {SoughtName}, that's the name. The last I know is {lastArea}, {lastWhen}." },
    { if: { seeking: true, manner: 'hard' }, text: "{SoughtName}. That's the name. I don't know where {soughtHe} is. Why would you?" },
    { if: { seeking: true }, text: "You would? {SoughtName}, that's the name. I don't know where {soughtHe} is. I don't know anything." },
    { text: 'Never mind. Forget I said it.' },
  ],
  lines: [
    {
      id: 'name-was-read',
      if: { soughtDead: true },
      text: "They read out that name at dawn. I'm sorry.",
      feels: { affection: 6, trust: 6 },
      does: 'tell-death',
      to: parted,
    },
    {
      id: 'take-favour',
      if: { seeking: true, soughtDead: false, helping: 'none' },
      text: "I'll look for {soughtHim}. You have my word.",
      feels: [
        { affection: 14, trust: 12 },
        { if: { manner: 'frightened' }, affection: 15, trust: 12, fear: -8 },
        { if: { manner: 'hard' }, affection: 8, trust: 9 },
      ],
      does: 'take-goal',
      to: onward,
    },
    { id: 'no-promise', text: "I can't promise you anything.", feels: { affection: -3, trust: 4 }, to: onward },
    { id: 'think-it-over', text: 'I hope you find {soughtHim}.', if: { seeking: true }, feels: { affection: 2 }, to: parted },
    { id: 'favour-goodbye', text: 'I have to go.', to: parted },
  ],
});

/** Coming back to them. */
export const report = (parted: string): Node => ({
  says: [
    { if: { missing: 'found' }, text: 'I found {missingHim}. Or {missingHe} found me. You can stop looking.' },
    { if: { missing: 'dead', manner: 'hard' }, text: "{MissingHe}'s dead. You don't have to say it." },
    { if: { missing: 'dead' }, text: "I know. {MissingName} is dead. You don't have to say it." },
    { if: { missing: 'looking', manner: 'frightened' }, text: 'Did you find {missingHim}? Is {missingHe}... Just say it. Please.' },
    { if: { missing: 'looking', manner: 'hard' }, text: '{MissingName}. Well? What do you know?' },
    { if: { missing: 'looking', manner: 'grieving' }, text: "Don't tell me {missingHe}'s dead too. ...Tell me." },
    { if: { missing: 'looking' }, text: 'Did you find {missingHim}? Tell me. Whatever it is.' },
    { text: 'What about it?' },
  ],
  lines: [
    {
      id: 'tell-killed',
      if: { helping: 'open', missing: 'looking', word: 'killed' },
      text: '{MissingHe} is dead. I killed {missingHim}.',
      feels: { affection: -60, trust: -20, fear: 30 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-dead',
      if: { helping: 'open', missing: 'looking', word: 'dead' },
      text: "{MissingName} is dead. I'm sorry.",
      feels: { affection: 4, trust: 10 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-with-me',
      if: { helping: 'open', missing: 'looking', word: 'with-you' },
      text: '{MissingHe} is with me. {MissingHe} is close by.',
      feels: { affection: 25, trust: 20 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-glad',
      if: { helping: 'open', missing: 'looking', word: 'glad' },
      text: 'I found {missingHim} in {missingArea}. {MissingHe} wants to see you.',
      feels: { affection: 20, trust: 18 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-unwilling',
      if: { helping: 'open', missing: 'looking', word: 'unwilling' },
      text: "{MissingHe} is alive. {MissingHe} doesn't want to be found.",
      feels: { trust: 8 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-met',
      if: { helping: 'open', missing: 'looking', word: ['met', 'unwilling'] },
      text: 'I met {missingHim} in {missingArea}, {missingWhen}.',
      feels: { affection: 16, trust: 14 },
      does: 'tell-met',
      to: 'told',
    },
    {
      id: 'tell-killed-someone',
      if: { helping: 'open', missing: 'looking', word: 'killed-someone' },
      text: 'I killed a {missingLooks}. In {missingArea}, {missingWhen}.',
      feels: { affection: -25, trust: -5, fear: 25 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-seen',
      if: { helping: 'open', missing: 'looking', word: 'seen' },
      text: 'I saw a {missingLooks} in {missingArea}, {missingWhen}.',
      feels: { affection: 9, trust: 8 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-heard',
      if: { helping: 'open', missing: 'looking', word: 'heard' },
      text: 'I heard of a {missingLooks}. {MissingArea}, {missingWhen}.',
      feels: { affection: 7, trust: 6 },
      does: 'tell-word',
      to: 'told',
    },
    {
      id: 'tell-nothing',
      if: { helping: 'open', missing: 'looking', word: 'nothing' },
      text: "Nothing new. I'm still looking.",
      feels: { trust: 3 },
      to: 'told',
    },
    {
      id: 'tell-alive',
      if: { missing: 'dead', mournsLiving: true },
      text: '{MissingName} is alive. I opened the collar myself.',
      feels: { affection: 16, trust: 14 },
      does: 'tell-alive',
      to: 'told',
    },
    {
      id: 'share-loss',
      if: { missing: 'dead', mournsLiving: false },
      text: "I'm sorry about {yourMissing}.",
      feels: { affection: 10, trust: 6 },
      does: 'settle-goal',
      to: 'told',
    },
    {
      id: 'share-joy',
      if: { missing: 'found' },
      text: "I'm glad. I mean it.",
      feels: { affection: 8, trust: 4 },
      does: 'settle-goal',
      to: 'told',
    },
    {
      id: 'give-up-looking',
      if: { helping: 'open', missing: 'looking' },
      text: "I can't go on looking for {missingHim}. I'm sorry.",
      does: 'drop-goal',
      to: 'told',
    },
    {
      id: 'gave-up-looking',
      if: { helping: 'dropped', missing: 'looking' },
      text: "I've stopped looking for {missingHim}. I'm sorry.",
      does: 'drop-goal',
      to: 'told',
    },
    { id: 'not-the-time', text: "Not now. We'll talk about it another time.", to: parted },
    { id: 'just-came-by', text: 'I only wanted to see how you are.', feels: { affection: 3 }, to: parted },
  ],
});

/** How they take it. */
const TOLD: readonly Says[] = [
  { if: { said: 'tell-killed' }, text: 'You... You went looking for {missingHim}, and you killed {missingHim}.' },
  { if: { said: 'tell-dead', manner: 'hard' }, text: '...Right. ...Right. How do you... No. Thank you for saying it to my face.' },
  { if: { said: 'tell-dead', reaction: 'well' }, text: 'No. ...No. ...Thank you for telling me. I had to know.' },
  { if: { said: 'tell-dead', reaction: 'badly' }, text: 'You said you would find {missingHim}! You said... Oh no. No.' },
  { if: { said: 'tell-with-me' }, text: 'Here? {MissingHe} is here? Take me there. Now. Please.' },
  { if: { said: 'tell-glad' }, text: "Alive. {MissingHe}'s alive. ...Thank you. I have to go there." },
  { if: { said: 'tell-unwilling', reaction: 'well' }, text: '...I see. At least {missingHe} is alive. Thank you for telling me.' },
  { if: { said: 'tell-unwilling', reaction: 'badly' }, text: "That's not true. {MissingHe} would never say that. What did you do?" },
  { if: { said: ['tell-met', 'tell-alive'] }, text: "Alive. You're sure it was {missingHim}? ...Thank you. Thank you." },
  { if: { said: 'tell-killed-someone' }, text: 'You killed... Was it {missingHim}? You don\'t even know. ...Get it over with. Go.' },
  { if: { said: ['tell-seen', 'tell-heard'] }, text: "That could be {missingHim}. It could be anyone. ...I'll look there. Thank you." },
  { if: { said: 'tell-nothing', manner: 'hard' }, text: 'Then why are you standing here?' },
  { if: { said: 'tell-nothing' }, text: 'Nothing. ...All right. At least you are still looking.' },
  { if: { said: 'share-loss' }, text: "...You looked. I won't forget that." },
  { if: { said: 'share-joy' }, text: 'I know you looked. I know. Thank you.' },
  { if: { said: ['give-up-looking', 'gave-up-looking'], reaction: 'well' }, text: '...I never should have asked. You have yourself to keep alive.' },
  { if: { said: ['give-up-looking', 'gave-up-looking'], reaction: 'badly', manner: 'hard' }, text: 'So your word is worth nothing. Good to know.' },
  { if: { said: ['give-up-looking', 'gave-up-looking'], reaction: 'badly' }, text: 'You gave me your word. You gave me your word!' },
  { text: '...All right.' },
];
export const told = (lines: readonly Line[], parted: string): Node => ({
  says: TOLD,
  lines: [
    ...lines,
    { id: 'wish-i-had-more', text: "I wish I could have done more.", feels: { affection: 4 }, to: parted },
    { id: 'leave-it-there', text: "That's all I know.", to: parted },
  ],
});

/** They are the one that somebody is looking for, or they are not. */
export const found = (lines: readonly Line[], onward: string, parted: string): Node => ({
  says: [
    { if: { found: 'wrong-person', manner: 'frightened' }, text: "No! That's not me. You have the wrong person. Please." },
    { if: { found: 'wrong-person', manner: 'hard' }, text: 'Wrong person.' },
    { if: { found: 'wrong-person' }, text: "No. That's not me. I hope you find whoever it is." },
    { if: { found: 'glad', manner: 'frightened' }, text: "{SeekerName}? {SeekerHe}'s alive? Where? Oh, please. Where?" },
    { if: { found: 'glad', manner: 'hard' }, text: "{SeekerName} sent you? ...Where is {seekerHe}? Don't lie to me." },
    { if: { found: 'glad' }, text: "{SeekerName} is looking for me? {SeekerHe}'s alive? Where is {seekerHe}?" },
    { if: { found: 'unwilling', manner: 'frightened' }, text: "No. No, don't tell {seekerHim}. Please. You never saw me." },
    { if: { found: 'unwilling', manner: 'hard' }, text: '{SeekerName}. No. I have nothing to say to {seekerHim}. You never saw me.' },
    { if: { found: 'unwilling' }, text: "{SeekerName}. ...I don't want to be found. Not by {seekerHim}. Can you understand that?" },
    { text: "I don't know what you mean." },
  ],
  lines: [
    {
      id: 'tell-where',
      if: { found: 'glad' },
      text: '{SeekerHe} was in {seekerArea}, {seekerWhen}.',
      feels: { affection: 16, trust: 14 },
      does: 'tell-where',
      to: onward,
    },
    ...lines,
    {
      id: 'respect-it',
      if: { found: 'unwilling' },
      text: "I understand. That's up to you.",
      feels: { affection: 8, trust: 10 },
      to: onward,
    },
    {
      id: 'plead-for-seeker',
      if: { found: 'unwilling' },
      text: '{SeekerHe} only wants to know that you are alive.',
      feels: [{ affection: 2, trust: -4 }, { if: { manner: 'hard' }, trust: -8 }],
      to: onward,
    },
    { id: 'wrong-person', if: { found: 'wrong-person' }, text: 'My mistake. I had to ask.', feels: { trust: 2 }, to: onward },
    { id: 'thought-you-should-know', text: 'I thought you should know.', feels: { affection: 3, trust: 3 }, to: onward },
    { id: 'only-came-to-ask', text: "That's all I came to say.", to: parted },
  ],
});

/** Telling someone that they are being looked for. The ids differ, as a tree can have them twice. */
export const tellWanted = (where: string): readonly Line[] => [
  { id: `wanted-known${where}`, if: { wanted: 'known' }, text: '{SeekerName} is looking for you.', does: 'tell-wanted', to: 'found' },
  { id: `wanted-maybe${where}`, if: { wanted: 'maybe' }, text: 'Are you {wantedName}? {SeekerName} is looking for you.', does: 'tell-wanted', to: 'found' },
];

/**
 * For the list of goals and for messages, seen from the player. These have gaps of their own:
 * `{asker}` and `{sought}` are names, `{relation}` is such as "her brother", `{looks}` is such as
 * "man of about 40", and `{area}`, `{when}` and `{until}` belong to what the text is about.
 */
export const GOAL_TEXTS = {
  title: 'Find {sought}',
  taken: '{Asker} asked you to find {sought}, {relation}, a {looks}.',
  told: '{Asker} is looking for {sought}, {relation}, a {looks}.',
  'last-seen': 'The last place {asker} knows of is {area}, {when}.',
  'not-seen': '{Asker} has no idea where {sought} is.',
  waits: '{Asker} said {askerHe} would stay around {area} until day {until}.',

  fits: 'You saw a {looks} in {area}, {when}. It may be {sought}.',
  heard: 'You were told of a {looks} in {area}, {when}. It may be {sought}.',
  'killed-someone': 'You killed a {looks} in {area}, {when}. It may have been {sought}.',
  met: 'You met {sought} in {area}, {when}.',
  glad: '{Sought} knows that {asker} is looking for {soughtHim}, and is glad of it.',
  unwilling: '{Sought} knows that {asker} is looking for {soughtHim}, and does not want to be found.',
  announced: '{Sought} is dead. The name was read out at dawn, {when}.',
  seen: '{Sought} is dead. You were there.',
  killed: '{Sought} is dead. You killed {soughtHim}.',
  'told-dead-by-asker': '{Sought} is dead. {Asker} knew already.',

  reunited: '{Asker} and {sought} have found each other.',
  'reunited-unwilling': '{Asker} has found {sought}, who does not look glad.',
  'told-alive': 'You told {asker} that {sought} is alive.',
  'told-unwilling': 'You told {asker} that {sought} does not want to be found.',
  'told-dead': 'You told {asker} that {sought} is dead.',
  confessed: 'You told {asker} that you killed {sought}.',
  'died-first': '{Sought} died before you could find {soughtHim}, and {asker} knew.',
  'found-alone': '{Asker} and {sought} found each other without you.',
  'asker-died': '{Asker} is dead. Nobody is waiting for word of {sought} any more.',
  dropped: 'You gave up looking for {sought}.',
} as const;
