import { CONFIG } from './config.ts';
import { drawWeighted } from './items.ts';
import { FAMILY_NAMES, GIVEN_NAMES } from './names.ts';
import { between, nextInt, shuffle, type Rng } from './rng.ts';
import type { ContestantId, Name, Sex, Stats, Tie, TieKind } from './types.ts';

/** Who a contestant is, as opposed to the state they are in. */
export interface Person {
  name: Name;
  age: number;
  sex: Sex;
  maxHealth: number;
  stats: Stats;
  ties: readonly Tie[];
}

const chance = (rng: Rng, percent: number): boolean => nextInt(rng, 100) < percent;

/** Create the cast. Whoever has id `playerId` gets no ties, and is otherwise made like the rest. */
export function createCast(rng: Rng, count: number, playerId: ContestantId): Person[] {
  const { minAge, maxAge } = CONFIG.cast;
  // The lower of two draws, so that there are more young contestants than old ones.
  const ages = Array.from({ length: count }, () =>
    Math.min(between(rng, minAge, maxAge), between(rng, minAge, maxAge)),
  );
  const sexes = Array.from({ length: count }, (): Sex => (chance(rng, 50) ? 'female' : 'male'));
  const families = pick(rng, FAMILY_NAMES, count);
  const ties: Tie[][] = Array.from({ length: count }, () => []);

  for (const { kind, members } of drawGroups(rng, count, playerId)) {
    for (const id of members) {
      for (const other of members) if (other !== id) ties[id]?.push({ kind, with: other });
    }
    const [first, second] = members as [ContestantId, ContestantId];
    if (kind === 'partner' || kind === 'ex') {
      ages[second] = near(rng, ages[first] as number, CONFIG.cast.partnerAgeGap);
      const sex = sexes[first] as Sex;
      const opposite = sex === 'female' ? 'male' : 'female';
      sexes[second] = chance(rng, CONFIG.cast.sameSexPercent) ? sex : opposite;
    }
    if (kind === 'family') {
      familyAges(rng, members.length).forEach((age, i) => {
        ages[members[i] as number] = age;
      });
    }
    const { partnerSameNamePercent } = CONFIG.cast;
    if (kind === 'family' || (kind === 'partner' && chance(rng, partnerSameNamePercent))) {
      for (const id of members) families[id] = families[first] as string;
    }
  }

  const given = { female: pick(rng, GIVEN_NAMES.female, count), male: pick(rng, GIVEN_NAMES.male, count) };
  return ages.map((age, id) => {
    const sex = sexes[id] as Sex;
    return {
      name: { given: given[sex][id] as string, family: families[id] as string },
      age,
      sex,
      ...drawBody(rng, age),
      ties: ties[id] as Tie[],
    };
  });
}

/** In random order, starting over if there are not enough. */
function pick(rng: Rng, names: readonly string[], count: number): string[] {
  const order = [...names];
  shuffle(rng, order);
  return Array.from({ length: count }, (_, i) => order[i % order.length] as string);
}

interface Group {
  kind: TieKind;
  members: ContestantId[];
}

/** Split about the configured share of the NPCs into pairs and the odd group of three. */
function drawGroups(rng: Rng, count: number, playerId: ContestantId): Group[] {
  const { tiedPercent, triosPercent, tieKinds, trioKinds } = CONFIG.cast;
  const ids = Array.from({ length: count }, (_, id) => id).filter((id) => id !== playerId);
  shuffle(rng, ids);
  const tied = ids.slice(0, Math.round((ids.length * tiedPercent) / 100));

  const groups: Group[] = [];
  while (tied.length >= 2) {
    // Three left over always stay together, so that nobody meant to have a tie goes without.
    const isTrio = tied.length === 3 || (tied.length > 4 && chance(rng, triosPercent));
    const kind = drawWeighted(rng, isTrio ? trioKinds : tieKinds);
    groups.push({ kind, members: tied.splice(0, isTrio ? 3 : 2) });
  }
  return groups;
}

const near = (rng: Rng, age: number, gap: number): number =>
  between(rng, Math.max(CONFIG.cast.minAge, age - gap), Math.min(CONFIG.cast.maxAge, age + gap));

/** Either siblings, or a parent followed by one or two grown children. */
function familyAges(rng: Rng, size: number): number[] {
  const { minAge, maxAge, siblingAgeGap, parentAgeGap, parentPercent } = CONFIG.cast;
  const hasParent = chance(rng, parentPercent);
  const youngest = between(rng, minAge, maxAge - (hasParent ? parentAgeGap.max : siblingAgeGap));
  const children = Array.from({ length: hasParent ? size - 1 : size }, (_, i) =>
    i === 0 ? youngest : youngest + between(rng, 0, siblingAgeGap),
  );
  if (!hasParent) return children;
  return [between(rng, Math.max(...children) + parentAgeGap.min, youngest + parentAgeGap.max), ...children];
}

/** Age costs health and brings skill. Both vary from person to person. */
function drawBody(rng: Rng, age: number): Pick<Person, 'maxHealth' | 'stats'> {
  const { minAge, maxAge, health, skill } = CONFIG.cast;
  const seniority = (age - minAge) / (maxAge - minAge);
  const typical = (range: { young: number; old: number }) =>
    Math.round(range.young + (range.old - range.young) * seniority);
  const stat = () => Math.min(10, Math.max(1, typical(skill) + between(rng, -skill.spread, skill.spread)));
  return {
    maxHealth: typical(health) + between(rng, -health.spread, health.spread),
    stats: { conversation: stat(), fighting: stat(), survival: stat() },
  };
}
