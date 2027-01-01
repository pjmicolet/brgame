import { companionsView, type CompanionView, type ContestantId, type GameState } from '../sim/index.ts';

/** Words about companions who sleep: the question before the player walks off, and what came of it. */

/** The answers, in the order they are asked. The first is what the question opens with. */
export const SLEEPER_CHOICES = ['wake', 'wait', 'leave'] as const;

interface Sleepers {
  /** Their names, or such as "the woman", to start a sentence with or not. */
  who: string;
  they: string;
  them: string;
  are: string;
}

/** "Marek", "Marek and the woman", or "the two men" where there is nothing to tell them apart by. */
function listed(people: readonly CompanionView[]): string {
  const [first] = people;
  if (people.length > 1 && people.every(({ name, sex }) => !name && sex === first?.sex)) {
    const counted = ['two', 'three', 'four', 'five'][people.length - 2] ?? String(people.length);
    return `the ${counted} ${first?.sex === 'female' ? 'women' : 'men'}`;
  }
  const names = people.map(({ name, sex }) => name?.given ?? (sex === 'female' ? 'the woman' : 'the man'));
  const last = names.pop() ?? '';
  return names.length > 0 ? `${names.join(', ')} and ${last}` : last;
}

const ONE = { female: { they: 'She', them: 'her', are: 'is' }, male: { they: 'He', them: 'him', are: 'is' } } as const;
const SEVERAL = { they: 'They', them: 'them', are: 'are' } as const;

function sleepersIn(state: GameState, ids: readonly ContestantId[]): Sleepers {
  const people = companionsView(state).filter(({ id }) => ids.includes(id));
  const [first] = people;
  return { who: listed(people), ...(people.length === 1 && first ? ONE[first.sex] : SEVERAL) };
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function sleepersQuestion(state: GameState, ids: readonly ContestantId[]): { title: string; labels: readonly string[] } {
  const { who, them, are } = sleepersIn(state, ids);
  const labels: Record<(typeof SLEEPER_CHOICES)[number], string> = { wake: `Wake ${them}`, wait: 'Wait an hour', leave: `Leave ${them}` };
  return { title: `${capital(who)} ${are} asleep.`, labels: SLEEPER_CHOICES.map((choice) => labels[choice]) };
}

export function describeWaking(state: GameState, ids: readonly ContestantId[]): string {
  const { who, they, are } = sleepersIn(state, ids);
  return `You wake ${who}. ${they} ${are} up.`;
}

export function describeLeaving(state: GameState, ids: readonly ContestantId[]): string {
  return `You leave ${sleepersIn(state, ids).who} asleep.`;
}
