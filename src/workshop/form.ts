import type { BaseKind, Feeling, GoalKind, PersonInScene, SceneStage, SmallScene, Traits } from '../sim/index.ts';
import type { PlainItemType } from '../sim/items.ts';
import { NEEDS_TARGET } from '../sim/small-scene-check.ts';

/**
 * A scene as the form holds it, and back. People are referred to by a key, so that renaming or
 * removing one does not break what others feel or want. What the form does not show is kept.
 */

/** Someone in the form, by key, or the player. */
export type Who = number | 'player';

export type ModifierChoice = NonNullable<PersonInScene['modifiers']>[number];

export interface PersonForm {
  readonly key: number;
  name: string;
  /** Empty: left out. */
  base: BaseKind | '';
  /** A trait that is not here comes from the base. */
  traits: Partial<Traits>;
  modifiers: readonly ModifierChoice[];
  goal: GoalKind | '';
  /** Of whom the goal is about, if it is about anyone. */
  target: Who | null;
  items: readonly PlainItemType[];
  feels: readonly (readonly [Who, Partial<Feeling>])[];
  /** As loaded, or null for someone new. */
  readonly was: PersonInScene | null;
}

export interface Form {
  /** As loaded. All but the people, and the stage once chosen, is kept as it is. */
  scene: SmallScene;
  people: PersonForm[];
}

export function formOf(scene: SmallScene): Form {
  const names = scene.people.map(({ name }) => name);
  const who = (name: string): Who => (name === 'player' ? 'player' : names.indexOf(name) + 1);
  const people = scene.people.map((was, i): PersonForm => ({
    key: i + 1,
    name: was.name,
    base: was.base ?? '',
    traits: { ...was.traits },
    modifiers: was.modifiers ?? [],
    goal: was.goal ?? '',
    target: was.target === undefined ? null : who(was.target),
    items: was.items ?? [],
    feels: Object.entries(was.feels ?? {}).map(([name, felt]) => [who(name), felt] as const),
    was,
  }));
  return { scene, people };
}

export function sceneOf({ scene, people }: Form): SmallScene {
  const names = new Map<Who, string>([['player', 'player'], ...people.map(({ key, name }) => [key, name] as const)]);
  return { ...scene, people: people.map((person) => personOf(person, names)) };
}

function personOf(person: PersonForm, names: ReadonlyMap<Who, string>): PersonInScene {
  const { name, base, traits, modifiers, goal, items, was } = person;
  const { base: _base, traits: hadTraits, modifiers: hadModifiers, goal: _goal, target: _target, items: hadItems, feels: hadFeels, ...kept }: Partial<PersonInScene> = was ?? {};
  const target = goal !== '' && NEEDS_TARGET[goal] && person.target !== null ? names.get(person.target) : undefined;
  const feels = person.feels.flatMap(([who, felt]) => {
    const other = names.get(who);
    return other === undefined ? [] : [[other, felt] as const];
  });
  // What is empty is left out, unless it was there already.
  return {
    ...kept,
    name,
    ...(base && { base }),
    ...((Object.keys(traits).length > 0 || hadTraits) && { traits }),
    ...((modifiers.length > 0 || hadModifiers) && { modifiers }),
    ...(goal && { goal }),
    ...(target !== undefined && { target }),
    ...((items.length > 0 || hadItems) && { items }),
    ...((feels.length > 0 || hadFeels) && { feels: Object.fromEntries(feels) }),
  };
}

/** Empty: left out. A chosen stage replaces the day of the scene, which would win over it. */
export function chooseStage(form: Form, stage: SceneStage | ''): void {
  const { stage: _stage, day, ...others } = form.scene;
  form.scene = { ...others, ...(stage ? { stage } : day !== undefined && { day }) };
}

/** Someone with everything left to chance, under a name that nobody has. */
export function addPerson(form: Form): void {
  const key = Math.max(0, ...form.people.map((person) => person.key)) + 1;
  const taken = new Set(form.people.map(({ name }) => name));
  let number = key;
  while (taken.has(`Person${number}`)) number++;
  const person: PersonForm = { key, name: `Person${number}`, base: '', traits: {}, modifiers: [], goal: '', target: null, items: [], feels: [], was: null };
  form.people = [...form.people, person];
}

export function removePerson(form: Form, key: number): void {
  form.people = form.people.filter((person) => person.key !== key);
  // A key can be given out again, and must not bring along what was about the one before.
  for (const person of form.people) {
    if (person.target === key) person.target = null;
    person.feels = person.feels.filter(([who]) => who !== key);
  }
}
