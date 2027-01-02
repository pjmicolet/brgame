import { CONFIG, type BaseKind, type GoalKind, type Traits } from '../sim/index.ts';
import { isPlainItem, type PlainItemType } from '../sim/items.ts';
import { isJobModifier } from '../sim/pasts.ts';
import { ITEMS } from '../ui/text.ts';
import { button, choose, labelled, make } from './dom.ts';
import { addPerson, removePerson, type Form, type ModifierChoice, type PersonForm } from './form.ts';
import { NEEDS_TARGET } from '../sim/small-scene-check.ts';

/** The controls for the people. */

const TRAITS = ['empathy', 'aggression', 'determinism', 'temptation'] as const satisfies readonly (keyof Traits)[];
const BASES = Object.keys(CONFIG.bases) as BaseKind[];
/** Those that someone can start a run with. */
const MODIFIERS = Object.keys(CONFIG.modifiers.kinds).filter(
  (kind) => isJobModifier(kind) || Object.hasOwn(CONFIG.modifiers.drawn, kind),
) as ModifierChoice[];
const GOALS = Object.keys(NEEDS_TARGET) as GoalKind[];
const THINGS = Object.keys(ITEMS).filter(isPlainItem);

const itemWords = (type: PlainItemType): string => ITEMS[type]?.[0] ?? type;

/** Draw them all anew into `into`. It is done again after every change that adds or removes controls. */
export function showPeople(into: HTMLElement, form: Form): void {
  const again = () => showPeople(into, form);
  const add = button('Add someone', () => {
    addPerson(form);
    again();
  });
  add.id = 'add';
  into.replaceChildren(...form.people.map((person) => showPerson(form, person, again)), add);
}

function showPerson(form: Form, person: PersonForm, again: () => void): HTMLElement {
  const name = make('input', { className: 'name', value: person.name });
  name.oninput = () => {
    person.name = name.value;
    // Where others can pick them.
    for (const option of document.querySelectorAll<HTMLOptionElement>(`option[value="${person.key}"]`)) option.textContent = name.value;
  };
  const remove = button('Remove', () => {
    removePerson(form, person.key);
    again();
  });
  const bases = [['', 'left out (ordinary)'], ...BASES.map((base) => [base, base])] as [string, string][];
  const base = choose(bases, person.base, (value) => {
    person.base = value as BaseKind | '';
    again();
  });
  base.className = 'base';
  return make('fieldset', {}, [
    make('div', { className: 'row' }, [name, remove]),
    labelled('base', base),
    ...TRAITS.map((trait) => showTrait(person, trait, again)),
    showModifiers(person),
    ...showGoal(form, person, again),
    showItems(person, again),
  ]);
}

/** Without a tick it comes from the base, and the slider only shows the range. */
function showTrait(person: PersonForm, trait: keyof Traits, again: () => void): HTMLElement {
  const own = person.traits[trait];
  const range = CONFIG.bases[person.base || 'ordinary'].traits[trait];
  const told = make('output', { textContent: own === undefined ? `${range.min}-${range.max}` : String(own) });
  const slider = make('input', { type: 'range', min: '0', max: '100', disabled: own === undefined });
  slider.value = String(own ?? Math.round((range.min + range.max) / 2));
  slider.dataset.trait = trait;
  slider.oninput = () => {
    person.traits = { ...person.traits, [trait]: Number(slider.value) };
    told.textContent = slider.value;
  };
  const isOwn = make('input', { type: 'checkbox', checked: own !== undefined, title: 'Set it by hand' });
  isOwn.onchange = () => {
    const { [trait]: _, ...others } = person.traits;
    person.traits = isOwn.checked ? { ...others, [trait]: Number(slider.value) } : others;
    again();
  };
  return make('div', { className: 'trait' }, [make('span', {}, [trait]), isOwn, slider, told]);
}

function showModifiers(person: PersonForm): HTMLElement {
  const boxes = MODIFIERS.map((kind) => {
    const box = make('input', { type: 'checkbox', checked: person.modifiers.includes(kind) });
    box.onchange = () => {
      person.modifiers = box.checked ? [...person.modifiers, kind] : person.modifiers.filter((other) => other !== kind);
    };
    return make('label', { className: 'tick' }, [box, kind]);
  });
  return make('div', { className: 'ticks' }, boxes);
}

function showGoal(form: Form, person: PersonForm, again: () => void): HTMLElement[] {
  const goals = [['', 'left out (drawn)'], ...GOALS.map((goal) => [goal, goal])] as [string, string][];
  const goal = choose(goals, person.goal, (value) => {
    person.goal = value as GoalKind | '';
    again();
  });
  const shown = [labelled('goal', goal)];
  if (person.goal === '' || !NEEDS_TARGET[person.goal]) return shown;
  const others = form.people.filter(({ key }) => key !== person.key);
  const targets: [string, string][] = [['', 'choose'], ['player', 'the player'], ...others.map(({ key, name }): [string, string] => [String(key), name])];
  const target = choose(targets, String(person.target ?? ''), (value) => {
    person.target = value === 'player' ? value : Number(value) || null;
  });
  return [...shown, labelled('about', target)];
}

function showItems(person: PersonForm, again: () => void): HTMLElement {
  const carried = person.items.map((type, i) =>
    button(`${itemWords(type)} x`, () => {
      person.items = person.items.toSpliced(i, 1);
      again();
    }),
  );
  const things = [['', 'add a thing'], ...THINGS.map((type) => [type, itemWords(type)])] as [string, string][];
  const add = choose(things, '', (value) => {
    if (!isPlainItem(value)) return;
    person.items = [...person.items, value];
    again();
  });
  return make('div', { className: 'items' }, [...carried, add]);
}
