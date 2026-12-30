import type { Says } from './types.ts';

/**
 * What people say when someone has asked them about the player. They tell only what they saw: `{hunterLooks}`
 * is such as "man of about 40", `{hunterState}` such as "badly hurt", and `{hunterWeapon}` such as "an axe".
 * Written like `says` in stranger.ts.
 */
const SEEN: readonly Says[] = [
  { if: { warning: true, hunterNamed: true, hunterHurt: true, hunterArmed: true }, text: '{HunterName} was asking about you. A {hunterLooks}. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}, and had {hunterWeapon}.' },
  { if: { warning: true, hunterNamed: true, hunterArmed: true }, text: '{HunterName} was asking about you. A {hunterLooks}. In {hunterArea}, {hunterWhen}. {HunterHe} had {hunterWeapon}.' },
  { if: { warning: true, hunterNamed: true, hunterHurt: true }, text: '{HunterName} was asking about you. A {hunterLooks}. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}.' },
  { if: { warning: true, hunterNamed: true }, text: '{HunterName} was asking about you. A {hunterLooks}. In {hunterArea}, {hunterWhen}.' },
  { if: { warning: true, hunterHurt: true, hunterArmed: true }, text: 'A {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}, and had {hunterWeapon}.' },
  { if: { warning: true, hunterArmed: true }, text: 'A {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} had {hunterWeapon}.' },
  { if: { warning: true, hunterHurt: true }, text: 'A {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}.' },
  { if: { warning: true }, text: 'A {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}.' },
  { text: 'Someone was asking about you. Be careful.' },
];

/** The same from someone who only heard of it. */
const HEARSAY: readonly Says[] = [
  { if: { warning: true, hearsay: true, hunterNamed: true, hunterHurt: true, hunterArmed: true }, text: 'Someone told me {hunterName} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}, and had {hunterWeapon}.' },
  { if: { warning: true, hearsay: true, hunterNamed: true, hunterArmed: true }, text: 'Someone told me {hunterName} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} had {hunterWeapon}.' },
  { if: { warning: true, hearsay: true, hunterNamed: true, hunterHurt: true }, text: 'Someone told me {hunterName} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}.' },
  { if: { warning: true, hearsay: true, hunterNamed: true }, text: 'Someone told me {hunterName} was asking about you. A {hunterLooks}. In {hunterArea}, {hunterWhen}.' },
  { if: { warning: true, hearsay: true, hunterHurt: true, hunterArmed: true }, text: 'Someone told me a {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}, and had {hunterWeapon}.' },
  { if: { warning: true, hearsay: true, hunterArmed: true }, text: 'Someone told me a {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} had {hunterWeapon}.' },
  { if: { warning: true, hearsay: true, hunterHurt: true }, text: 'Someone told me a {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}. {HunterHe} was {hunterState}.' },
  { if: { warning: true, hearsay: true }, text: 'Someone told me a {hunterLooks} was asking about you. In {hunterArea}, {hunterWhen}.' },
];

export const WARNINGS: readonly Says[] = [...HEARSAY, ...SEEN];

/** How someone begins who calls out to the player, before the same words. */
export const CALLS_OUT: readonly Says[] = [
  { if: { manner: 'frightened' }, text: "Wait! Don't come closer. Just listen." },
  { if: { manner: 'friendly' }, text: 'Hey! Wait. You need to hear this.' },
  { if: { manner: 'hard' }, text: 'You. Listen, and then do what you like.' },
  { if: { manner: 'grieving' }, text: "You there. ...I'd want someone to tell me." },
  { text: 'Hey. You there. You should know something.' },
];

/** What they answered, if the player wants to know. Those who would rather not say never say anything untrue. */
export const ADMISSIONS: readonly Says[] = [
  { if: { warner: 'told', warning: true, manner: 'frightened' }, text: "I told {hunterHim} where I saw you. I didn't know what else to do. I'm sorry." },
  { if: { warner: 'told', warning: true, manner: 'hard' }, text: 'Where I saw you. I owe you nothing. But now you know.' },
  { if: { warner: 'told', warning: true }, text: "I told {hunterHim} where I saw you. I'm sorry." },
  { if: { warner: 'kept-quiet', warning: true, manner: 'hard' }, text: "Nothing. It was none of {hunterHis} business." },
  { if: { warner: 'kept-quiet', warning: true }, text: "I didn't tell {hunterHim} anything." },
  { if: { warner: 'knew-nothing', warning: true }, text: "I hadn't seen you anywhere. So I couldn't tell {hunterHim} a thing." },
  { if: { warner: 'other-told', warning: true }, text: '{HunterHe} asked someone I was with, who said where you had been.' },
  { if: { warner: 'other-did-not', warning: true }, text: "It wasn't me {hunterHe} asked. It was someone I was with." },
  { if: { warner: 'silent', warning: true, hearsay: true }, text: "I never saw {hunterHim} myself. I only know what I was told." },
  { if: { warner: 'silent', manner: 'hard' }, text: 'Does it matter? Watch your back.' },
  { text: "What matters is that you know. Be careful." },
];

/** How a companion begins, before the same words. */
export const TAKES_ASIDE: readonly Says[] = [
  { if: { manner: 'frightened' }, text: '{Who} grabs your sleeve.' },
  { if: { manner: 'hard' }, text: '{Who} stops you.' },
  { text: '{Who} takes you aside.' },
];
