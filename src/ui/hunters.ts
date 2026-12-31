import { accusersView, warningsView, type AccuserView, type Admission, type GameState, type HunterEnding, type WarningView } from '../sim/index.ts';
import { describeLooks, describeStateThen, headingFor, lookAt, personOf } from './encounterText.ts';
import { formatDayAndTime, quadrantName } from './text.ts';

/**
 * Who is looking for the player, as far as the player knows. Everything here comes from `accusersView`, from
 * `warningsView` and from who stands in front of them. Whether anyone really is after them must never show in any other way.
 */

/** Someone who told the player what they hold against them, or who was asking about the player, or both. */
export interface Hunter {
  title: string;
  /** The same, but only their given name if the player knows it. */
  name: string;
  /** Null until the player is certain who it was. Until then every warning could be about someone else. */
  person: number | null;
  sex: WarningView['sex'];
  isOver: boolean;
  ending: HunterEnding | null;
  /** What they told the player to their face, if they have. */
  accuser: AccuserView | null;
  /** What others told the player about them, the latest first. */
  reports: readonly WarningView[];
  /** The latest that the player saw or heard of them. */
  latest: Pick<WarningView, 'position' | 'time'> & { wasSeen: boolean };
}

/**
 * Everyone who is after the player, as far as the player knows. Those it is not over with come first, and among
 * them those who said so to the player's face. The latest first among the rest.
 */
export function listHunters(state: GameState): Hunter[] {
  const reports = [...warningsView(state)].sort((a, b) => b.time - a.time || b.id - a.id);
  const accusers = accusersView(state);
  const known = accusers.map((accuser) => hunterOf(state, accuser, reports.filter(({ id }) => accuser.warningIds.includes(id))));
  const others = new Map<string, WarningView[]>();
  for (const report of reports) {
    if (accusers.some(({ warningIds }) => warningIds.includes(report.id))) continue;
    const key = report.person === null ? `report ${report.id}` : `person ${report.person}`;
    others.set(key, [...(others.get(key) ?? []), report]);
  }
  const rankOf = ({ isOver, accuser }: Hunter): number => (isOver ? 2 : 0) + (accuser ? 0 : 1);
  return [...known, ...[...others.values()].map((about) => hunterOf(state, null, about))]
    .sort((a, b) => rankOf(a) - rankOf(b) || b.latest.time - a.latest.time);
}

/** At least one of the two has to be there. */
function hunterOf(state: GameState, accuser: AccuserView | null, reports: readonly WarningView[]): Hunter {
  const looks = accuser ?? (reports[0] as WarningView);
  const person = accuser?.person ?? reports[0]?.person ?? null;
  const name = accuser?.name ?? (person === null ? null : (lookAt(state, person)?.name ?? null));
  const told = reports.find((one) => one.name !== null)?.name ?? headingFor({ ...looks, name: null });
  const [report] = reports;
  const isLater = report !== undefined && (!accuser || report.time > accuser.time);
  const { position, time } = isLater ? report : looks;
  return {
    title: name ? `${name.given} ${name.family}` : told,
    name: name?.given ?? told,
    person,
    sex: looks.sex,
    isOver: accuser ? accuser.isOver : reports.some(({ isOver }) => isOver),
    ending: accuser ? accuser.ending : (reports.find(({ ending }) => ending)?.ending ?? null),
    accuser,
    reports,
    latest: { position, time, wasSeen: !isLater },
  };
}

/** Whether there is any reason to look over one's shoulder. */
export const isWarned = (state: GameState): boolean => listHunters(state).some(({ isOver }) => !isOver);

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const pronounsOf = ({ sex }: Pick<WarningView, 'sex'>) => personOf({ sex, name: null });

/** What whoever warned the player said they had answered. */
function describeAdmission(admitted: Admission | null, from: WarningView['from'], him: string): string {
  const he = pronounsOf(from).he;
  const answers: Readonly<Record<Admission, string>> = {
    told: `${he} told ${him} where you had been`,
    'kept-quiet': `${he} told ${him} nothing`,
    'knew-nothing': `${he} had not seen you, and could not tell ${him} anything`,
    'other-told': `someone with ${pronounsOf(from).him} told ${him} where you had been`,
    'other-did-not': `someone with ${pronounsOf(from).him} was asked, and told ${him} nothing`,
  };
  return admitted ? `${capital(answers[admitted])}.` : `You do not know what ${he} answered.`;
}

export interface HunterLine {
  text: string;
  kind: 'end' | 'known' | 'told' | 'source';
}

const ENDINGS: Readonly<Record<HunterEnding, (him: string, he: string) => string>> = {
  peace: (him) => `You have made peace with ${him}.`,
  'gave-up': (_, he) => `${capital(he)} has given up on it.`,
  killed: (him) => `You killed ${him}.`,
  dead: (_, he) => `${capital(he)} is dead.`,
};

/** What they said that the player did, and no more than they said. */
function describeAccusation({ sex, wrong, said: { victim, place, wasTold } }: AccuserView): string {
  const { he, him, his } = personOf({ sex, name: null });
  const killed = `killed ${victim ?? 'someone'}`;
  const deeds: Readonly<Record<AccuserView['wrong'], string>> = { 'stole-food': `took ${his} food`, hurt: `hurt ${him}`, 'killed-companion': killed, 'killed-kin': killed };
  const where = place ? ` in ${quadrantName(place.position)}, ${formatDayAndTime(place.time)}` : '';
  return `${capital(he)} told you to your face that you ${deeds[wrong]}${where}.${wasTold ? ` Someone had told ${him} it was you.` : ''}`;
}

/** Everything the player knows about one of them: how it ended, who it is and what they said, and then every warning, the latest first. */
export function describeHunter({ person, sex, isOver, ending, accuser, reports }: Hunter, state: GameState): HunterLine[] {
  const known = person === null ? null : lookAt(state, person);
  const { he, him } = pronounsOf({ sex });
  const who = known?.name ? `You know who this is: ${known.name.given} ${known.name.family}.` : `You have met ${him}.`;
  const lines: HunterLine[] = [];
  if (isOver) lines.push({ text: `${ending ? `${ENDINGS[ending](him, he)} ` : ''}It is over.`, kind: 'end' });
  if (accuser) {
    lines.push({ text: describeAccusation(accuser), kind: 'known' });
    const seen = `You last saw ${him} in ${quadrantName(accuser.position)}, ${formatDayAndTime(accuser.time)}.`;
    lines.push({ text: [seen, describeStateThen(accuser)].filter(Boolean).join(' '), kind: 'told' });
  } else if (known) {
    lines.push({ text: `${who}${known.hasAccused ? ` ${capital(he)} told you to your face what you did.` : ''}`, kind: 'known' });
  }
  for (const report of reports) {
    const { name, position, time, from, toldAt, admitted, isHearsay } = report;
    const looks = name ? `${name}, ${describeLooks(report)},` : capital(describeLooks(report));
    const teller = from.name ?? capital(describeLooks(from));
    const answer = isHearsay ? `Someone had told ${pronounsOf(from).him}.` : describeAdmission(admitted, from, him);
    const asked = `${looks} was asking about you in ${quadrantName(position)}, ${formatDayAndTime(time)}.`;
    lines.push({ text: [asked, describeStateThen(report)].filter(Boolean).join(' '), kind: 'told' });
    lines.push({ text: `${teller} told you, ${formatDayAndTime(toldAt)}. ${answer}`, kind: 'source' });
  }
  return lines;
}

export type LastKnown = Hunter['latest'] & { name: string };

/** Where someone was last seen or heard of, one for each area. */
export function lastKnown(state: GameState): LastKnown[] {
  const places = new Map<string, LastKnown>();
  for (const { name, isOver, latest } of listHunters(state)) {
    const area = quadrantName(latest.position);
    if (!isOver && (places.get(area)?.time ?? -1) < latest.time) places.set(area, { ...latest, name });
  }
  return [...places.values()];
}

export const describeLastKnown = ({ name, wasSeen }: Pick<LastKnown, 'name' | 'wasSeen'>): string => {
  const who = name.replace(',', '');
  return wasSeen ? `You last saw ${/^(Man|Woman) about/.test(who) ? `a ${who.toLowerCase()}` : who} here.` : `${who} asked about you here.`;
};
