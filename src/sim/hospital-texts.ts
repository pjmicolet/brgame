import type { LargePlaceText } from './types.ts';

/**
 * What can be read in the hospital. No text may imply that anyone got away or that it is possible, or
 * say anything that differs between runs, such as how much medicine there is. A part of the code has
 * `<digit>` and `<position>` instead, and is never in a room that can be locked or is dark.
 */
const COLLAR = [
  {
    id: 'collar-fitting-log',
    voice: 'staff',
    source: 'a work log',
    text: 'Fitted 50. All 50 closed. Behind the front plate is a small keypad. Told not to ask what it is for.',
    rooms: ['x-ray-room'],
  },
  {
    id: 'collar-four-numbers',
    voice: 'escapee',
    source: 'the back of a form',
    text: 'Four numbers. They only keep one here. The nurse swore she never saw the others, and I believe her.',
    rooms: ['records'],
  },
  {
    id: 'collar-split-code',
    voice: 'staff',
    source: 'a folded memo',
    text: 'A guard tried to open a collar. From today the code is split. Each post keeps one part, and nobody is to hold two.',
    rooms: ['entrance-hall', 'pharmacy', 'records'],
  },
  {
    id: 'collar-fitting-steps',
    voice: 'staff',
    source: 'a page of instructions',
    text: 'The collar goes on last, when they are under. Keypad at the throat, behind the plate. Do not mention it to anyone who wakes.',
    rooms: ['operating-theatre', 'ward'],
    things: ['cabinet', 'table'],
  },
  {
    id: 'collar-felt-keys',
    voice: 'escapee',
    source: 'a scrap of wallpaper',
    text: "There are keys behind the front plate. I felt them with a fingernail. I'm not guessing numbers with this on my neck.",
    rooms: ['waiting-room', 'front-corridor', 'stairs'],
  },
] as const;

const CODE_PARTS = [
  {
    id: 'hospital-part-card',
    voice: 'staff',
    source: 'a card for the night shift',
    text: 'This post keeps the <position> number of the four. It is <digit>. Learn it, burn this card, and do not ask the other posts for theirs.',
    rooms: ['entrance-hall', 'ward', 'x-ray-room'],
  },
  {
    id: 'hospital-part-nurse',
    voice: 'escapee',
    source: 'pencil on a bandage wrapper',
    text: "The nurse said it twice, so I wouldn't get it wrong. The number is <digit>, and it goes <position> of the four. Then she asked me to leave.",
    rooms: ['ward', 'front-corridor', 'stairs'],
  },
  {
    id: 'hospital-part-aloud',
    voice: 'staff',
    source: 'a page from a diary',
    text: "I say it on every round, so that I don't lose it. Ours is the <position> of the four numbers. It is <digit>. Today I said it to a sleeping man. He won't tell.",
    rooms: ['waiting-room', 'front-corridor', 'ward'],
  },
] as const;

const OTHER_PLACES = [
  {
    id: 'mine-lamp',
    voice: 'escapee',
    source: 'words scratched into a drawer',
    text: "Not staying. Miner's lamp in drawer 9, so there is a way down somewhere. Dry, dark, no windows. Good.",
    leadsTo: ['mine'],
    rooms: ['mortuary'],
    things: ['desk'],
  },
  {
    id: 'power-station-delivery',
    voice: 'staff',
    source: 'a delivery book',
    text: 'Collars came from the power station, tested and charged. One was still warm. I signed for them.',
    leadsTo: ['power-station'],
    rooms: ['entrance-hall', 'x-ray-room', 'records'],
    things: ['counter', 'desk'],
  },
  {
    id: 'power-station-boxes',
    voice: 'escapee',
    source: 'a torn box lid',
    text: "The boxes the collars came in are stamped POWER STATION. Somebody there knew more than the nurses do. That's next.",
    leadsTo: ['power-station'],
    rooms: ['stairs', 'pharmacy'],
    things: ['crate', 'shelf'],
  },
  {
    id: 'lighthouse-letter',
    voice: 'islander',
    source: "a child's letter",
    text: "Dear Gran, Dad says someone will keep the lighthouse lit, so the island won't be dark while we're gone.",
    leadsTo: ['lighthouse'],
    rooms: ['waiting-room', 'ward'],
  },
  {
    id: 'lighthouse-reports',
    voice: 'staff',
    source: 'a list of duties',
    text: 'Report to the lighthouse every evening. They keep the watch there. Keep it short. Do not mention how anyone is sleeping.',
    leadsTo: ['lighthouse'],
    rooms: ['entrance-hall', 'ward', 'operating-theatre'],
    things: ['counter', 'cabinet'],
  },
  {
    id: 'harbour-at-seven',
    voice: 'islander',
    source: 'a note to a neighbour',
    text: 'Harbour by seven, one bag each. Leave the key in your door, they said, so that nobody has to break it.',
    leadsTo: ['harbour'],
    rooms: ['entrance-hall', 'front-corridor', 'waiting-room'],
  },
] as const;

const ISLANDERS = [
  {
    id: 'islander-cat',
    source: "a child's drawing, with writing by an adult",
    text: 'Two weeks, they said. Mia wanted to bring the cat. I told her he would mind the house.',
    rooms: ['waiting-room'],
  },
  {
    id: 'islander-thursday',
    source: "a nurse's notebook",
    text: "Bed 6 asked me when the boat comes back. I said Thursday. I don't know why I said Thursday.",
    rooms: ['ward'],
  },
  {
    id: 'islander-prescription',
    source: 'the back of a prescription',
    text: 'Pills for two weeks, the doctor wrote. I asked him to make it three. He looked at me, and then he looked at the door.',
    rooms: ['pharmacy'],
  },
  {
    id: 'islander-files',
    source: "a clerk's diary",
    text: "All the files stay here. I put the newest babies on top, so I can find them first when we're back.",
    rooms: ['records'],
  },
  {
    id: 'islander-dad',
    source: 'a card with a ribbon',
    text: "Dad, they won't let us take you on the boat. I asked them to leave a light on for you. Back in two weeks.",
    rooms: ['mortuary'],
  },
  {
    id: 'islander-hens',
    source: "the visitors' book",
    text: "Came to see Gran. Told her we're all going on a trip. She asked who would feed the hens. I said I'd ask.",
    rooms: ['entrance-hall'],
  },
  {
    id: 'islander-decorations',
    source: 'a label on a box',
    text: 'Ward decorations. Two of the stars are broken. Buy new ones before December.',
    rooms: ['stairs'],
  },
  {
    id: 'islander-ruth',
    source: 'a note pinned to a blanket',
    text: "This is Ruth. She is 84. Please don't lift her by the arms, and talk to her while you do it. She likes to be told.",
    rooms: ['front-corridor', 'ward'],
    things: ['bed'],
  },
] as const;

const STAFF = [
  {
    id: 'staff-ring',
    source: 'a torn page',
    text: 'They sleep while we do it. That was meant to make it easier. One of them had a wedding ring on. I counted to fifty and went outside.',
    rooms: ['operating-theatre'],
  },
  {
    id: 'staff-night-round',
    source: 'a night log',
    text: '02:00, all asleep. 03:00, all asleep. 04:00, one of them was crying without waking up. I wrote: all asleep.',
    rooms: ['ward'],
  },
  {
    id: 'staff-dose',
    source: 'a dosage chart',
    text: 'Dose by weight. Do not use names. If one of them wakes, smile and say that this is a hospital. It is.',
    rooms: ['pharmacy', 'ward', 'operating-theatre'],
    things: ['cabinet', 'shelf', 'counter'],
  },
  {
    id: 'staff-pockets',
    source: 'a staff notice',
    text: 'Check their pockets while they sleep. Put everything back as it was. Do not read the letters.',
    rooms: ['entrance-hall', 'waiting-room'],
  },
  {
    id: 'staff-faces',
    source: 'a small notebook',
    text: 'I know some of these faces. I held the needle and told them to count back from ten. One of them got to three.',
    rooms: ['mortuary'],
  },
  {
    id: 'staff-gloves',
    source: 'a page from a diary',
    text: "The others are gone and their coats are still here. I was told to wait. I keep my gloves on so I don't see my hands.",
    rooms: ['front-corridor', 'waiting-room', 'stairs'],
  },
  {
    id: 'staff-sore-neck',
    source: 'a note in neat handwriting',
    text: 'Woke with a sore neck. I know how long I slept, because I know the dose. I know what it is without touching it.',
    rooms: ['ward', 'x-ray-room', 'operating-theatre'],
  },
  {
    id: 'staff-healthy',
    source: 'a stack of reports',
    text: 'Healthy. Healthy. Healthy. I wrote it fifty times today. Nobody asked me what they need to be healthy for.',
    rooms: ['x-ray-room', 'records'],
  },
] as const;

const ESCAPEE = [
  {
    id: 'escapee-barricade',
    source: 'pencil on a magazine',
    text: "Pushed whatever would move against the front door. It won't stop anyone. It will make a noise.",
    rooms: ['entrance-hall', 'waiting-room'],
  },
  {
    id: 'escapee-under-the-bed',
    source: 'writing on a bed frame',
    text: 'Slept under this one, not in it. Twenty minutes. People look at beds. Nobody looks under them.',
    rooms: ['ward', 'front-corridor'],
    things: ['bed'],
  },
  {
    id: 'escapee-stairs',
    source: 'chalk marks',
    text: "Walk on the edge of the stairs. Shoes in your hand. Listen at the bottom, count to thirty, then go.",
    rooms: ['stairs'],
  },
  {
    id: 'escapee-names',
    source: 'a list with one line underlined',
    text: 'Read the names out loud, quietly. Somebody should. Then I came to one I knew. Moving on.',
    rooms: ['records'],
  },
  {
    id: 'escapee-picture',
    source: 'the edge of an X-ray picture',
    text: "Held it up to the light. Somebody's neck, with the same thing on it as mine. Looked until I could draw it. Now food.",
    rooms: ['x-ray-room'],
  },
  {
    id: 'escapee-slab',
    source: 'a few words in pencil',
    text: 'Lay down between the dead and held my breath. They looked in and left. Counting to a hundred before I move.',
    rooms: ['mortuary'],
  },
] as const;

export const HOSPITAL_TEXTS: readonly LargePlaceText[] = [
  ...COLLAR.map((text) => ({ ...text, tells: 'collar' as const })),
  ...CODE_PARTS.map((text) => ({ ...text, tells: 'code-part' as const })),
  ...OTHER_PLACES.map((text) => ({ ...text, tells: 'other-place' as const })),
  ...ISLANDERS.map((text) => ({ ...text, voice: 'islander' as const, tells: 'nothing-useful' as const })),
  ...STAFF.map((text) => ({ ...text, voice: 'staff' as const, tells: 'nothing-useful' as const })),
  ...ESCAPEE.map((text) => ({ ...text, voice: 'escapee' as const, tells: 'nothing-useful' as const })),
];
