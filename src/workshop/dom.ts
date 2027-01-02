/** Just enough to build plain HTML controls. */

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: readonly (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export const labelled = (text: string, control: Node): HTMLLabelElement => make('label', {}, [make('span', {}, [text]), control]);

export const button = (text: string, onclick: () => void): HTMLButtonElement =>
  make('button', { type: 'button', textContent: text, onclick });

/** `options` are value and words. `onPick` gets the value. */
export function choose(options: readonly (readonly [string, string])[], value: string, onPick: (value: string) => void): HTMLSelectElement {
  const select = make('select', {}, options.map(([of, words]) => make('option', { value: of, textContent: words })));
  select.value = value;
  select.onchange = () => onPick(select.value);
  return select;
}

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The page has no #${id}`);
  return element as T;
}
