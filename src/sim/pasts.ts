import { CONFIG } from './config.ts';
import { MODIFIER_TEXTS } from './modifier-texts.ts';
import { GIVEN_NAMES } from './names.ts';
import {
  ANSWERS,
  BELIEFS,
  COMPANY,
  FIND,
  HOMES,
  HOME_CHILD,
  HOME_GRANDCHILD,
  HOME_OTHER,
  HOME_PARENT,
  KILL,
  LEAVE,
  STOP_KILLING,
  SURVIVE,
  WORKPLACES,
  type Text,
} from './past-texts.ts';
import type { Person } from './cast.ts';
import { fromPast, type Character } from './character.ts';
import { between, nextInt, type Rng } from './rng.ts';
import type { DrawnModifier, Goal, GoalKind, JobModifier, Modifier, Past, Tie, TieKind } from './types.ts';

/** Give everyone a past that fits their age, ties, value and goal, without repeating any part. */
export function createPasts(
  rng: Rng,
  cast: readonly Person[],
  characters: readonly Character[],
): Past[] {
  const used = new Set<Text>();
  const spareNames = [...GIVEN_NAMES.female, ...GIVEN_NAMES.male].filter(
    (name) => !cast.some((person) => person.name.given === name),
  );
  /** One that suits them, and that nobody has yet unless all of those are taken. */
  const pick = (texts: readonly Text[], { age }: Person, isSettled: boolean): Text => {
    const fits = texts.filter(
      ({ from = 0, to = 200, isSingle }) => age >= from && age <= to && !(isSingle && isSettled),
    );
    const suited = fits.length > 0 ? fits : texts;
    const fresh = suited.filter((text) => !used.has(text));
    const choice = fresh.length > 0 ? fresh : suited;
    const text = choice[nextInt(rng, choice.length)] as Text;
    used.add(text);
    return text;
  };
  const fill = (text: string, { sex }: Person, details: Record<string, string> = {}): string => {
    const words: Record<string, string> = {
      ...(sex === 'female'
        ? { their: 'her', them: 'her', they: 'she' }
        : { their: 'his', them: 'him', they: 'he' }),
      ...details,
    };
    return text.replace(/\{(\w+)\}/g, (_, word: string) => words[word] ?? word);
  };

  const jobs = drawJobs(rng, cast, used);
  const homes: string[] = [];
  const reasons: string[] = [];
  return cast.map((person, id) => {
    const { goal } = characters[id] as Character;
    const tieOf = (kind: TieKind): Tie | undefined => person.ties.find((tie) => tie.kind === kind);
    const partner = tieOf('partner');
    const isSettled = partner !== undefined || goal?.why === 'home';

    const theirs = partner && characters[partner.with];
    // A couple has one home, and one family in it.
    const home = (partner && homes[partner.with]) ?? fill(pick(HOMES, person, isSettled).text, person);
    homes[id] = home;

    let reason: string;
    if (goal && goal.target !== null) {
      const kind = person.ties.find((tie) => tie.with === goal.target)?.kind ?? 'friend';
      const texts = (goal.kind === 'kill' ? KILL : FIND)[kind] ?? (FIND.friend as readonly Text[]);
      const name = cast[goal.target]?.name.given ?? '';
      reason = fill(pick(texts, person, isSettled).text, person, { name });
    } else if (goal?.why === 'home') {
      const isShared = partner && partner.with < id && theirs?.goal?.why === 'home';
      reason = isShared
        ? (reasons[partner.with] as string)
        : fillHome(person, partner !== undefined);
    } else {
      reason = fill(pick(ownReasons(goal), person, isSettled).text, person);
    }
    reasons[id] = reason;
    const belief = fill(pick(beliefsOf(characters[id] as Character), person, isSettled).text, person);
    return { job: jobs[id] as string, home, reason, belief };
  });

  /** Someone who waits at home, of an age that makes sense. */
  function fillHome(person: Person, isCouple: boolean): string {
    const { oldestChild, childAgeGap, grandchildFrom } = CONFIG.character.home;
    const canHaveChild = person.age >= childAgeGap + 1;
    const hasFamilyHere = person.ties.some(({ kind }) => kind === 'family');
    const pools = [
      ...(canHaveChild && person.age < grandchildFrom ? [HOME_CHILD, HOME_CHILD] : []),
      ...(person.age >= grandchildFrom && !isCouple ? [HOME_GRANDCHILD] : []),
      // A couple would need to share a parent too.
      ...(person.age <= 58 && !hasFamilyHere && !isCouple ? [HOME_PARENT] : []),
      HOME_OTHER,
    ];
    const pool = pools[nextInt(rng, pools.length)] as readonly Text[];
    const { text } = pick(pool, person, isCouple);
    const isGirl = nextInt(rng, 2) === 0;
    const sex = text.includes('father') || text.includes('brother') || text.includes('boy')
      ? 'male'
      : text.includes('mother') || text.includes('sister') || isGirl
        ? 'female'
        : 'male';
    const names = spareNames.filter((name) => GIVEN_NAMES[sex].includes(name));
    const name = names[nextInt(rng, names.length)] as string;
    spareNames.splice(spareNames.indexOf(name), 1);
    const oldest = pool === HOME_CHILD ? Math.min(oldestChild, person.age - childAgeGap) : oldestChild;
    const age = String(between(rng, Math.min(4, oldest), oldest));
    return fill(text, person, { name, age, child: isGirl ? 'daughter' : 'son' });
  }
}

function beliefsOf({ base, modifiers, value }: Character): readonly Text[] {
  if (CONFIG.bases[base].refusesToKill) return MODIFIER_TEXTS['refuses-to-kill'];
  const drawn = modifiers.find(({ cause }) => cause.type === 'past' && cause.told === 'belief');
  return drawn ? MODIFIER_TEXTS[drawn.kind as DrawnModifier] : BELIEFS[value];
}

/** The value may come from anywhere. */
export const isJobModifier = (kind: unknown): kind is JobModifier =>
  kind !== undefined && WORKPLACES.flat().some(({ gives }) => gives === kind);

/** What their job has made of them, if anything. */
export function fromJob({ job }: Past): readonly Modifier[] {
  const gives = WORKPLACES.flat().find(({ text }) => text === job)?.gives;
  return gives ? [fromPast(gives, 'job')] : [];
}

/** Without a goal, there is still what they live for. */
const ownReasons = (goal: Goal | null): readonly Text[] => {
  if (goal?.why === 'answers') return ANSWERS;
  return OWN_REASONS[goal?.kind ?? 'survive'];
};

const OWN_REASONS: Readonly<Record<GoalKind, readonly Text[]>> = {
  survive: SURVIVE,
  leave: LEAVE,
  company: COMPANY,
  'stop-killing': STOP_KILLING,
  recover: SURVIVE,
  // These always have a target, except that a run can take the target away. See `drawOwnGoal`.
  find: COMPANY,
  kill: SURVIVE,
};

const suits = ({ from = 0, to = 200 }: Text, { age }: Pick<Person, 'age'>): boolean => age >= from && age <= to;

/** A job that made this of them, or nothing at all. Of any age only if none suits theirs. */
export function drawJobThatGives(rng: Rng, person: Pick<Person, 'age'>, gives: JobModifier | undefined): string {
  const jobs = WORKPLACES.flat().filter((text) => text.gives === gives);
  const suited = jobs.filter((text) => suits(text, person));
  const choice = suited.length > 0 ? suited : jobs;
  return (choice[nextInt(rng, choice.length)] as Text).text;
}

/** Coworkers first, so that they are sure to find room in one workplace. */
function drawJobs(rng: Rng, cast: readonly Person[], used: Set<Text>): string[] {
  const jobs: string[] = [];
  const take = (id: number, texts: readonly Text[]): boolean => {
    const person = cast[id] as Person;
    const fits = texts.filter((text) => !used.has(text) && suits(text, person));
    if (fits.length === 0) return false;
    const text = fits[nextInt(rng, fits.length)] as Text;
    used.add(text);
    jobs[id] = text.text;
    return true;
  };

  cast.forEach(({ ties }, id) => {
    const colleagues = [id, ...ties.filter(({ kind }) => kind === 'coworker').map((tie) => tie.with)];
    if (colleagues.length < 2 || jobs[id] !== undefined) return;
    const places = WORKPLACES.filter((texts) => canStaff(texts, colleagues));
    const place = places[nextInt(rng, Math.max(1, places.length))];
    if (!place) return;
    // Whoever has the fewest options chooses first, and the rest are then sure to fit.
    const options = (who: number) => place.filter((text) => suits(text, cast[who] as Person)).length;
    for (const who of [...colleagues].sort((a, b) => options(a) - options(b) || a - b)) take(who, place);
  });
  cast.forEach((_, id) => {
    if (jobs[id] !== undefined) return;
    if (!take(id, WORKPLACES.flat())) jobs[id] = 'odd-jobber';
  });
  return jobs;

  function canStaff(texts: readonly Text[], ids: readonly number[]): boolean {
    const free = texts.filter((text) => !used.has(text));
    return ids.every((id) => free.every((text) => suits(text, cast[id] as Person))) && free.length >= ids.length;
  }
}
