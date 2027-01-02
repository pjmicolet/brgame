import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SmallScene } from '../../src/sim/index.ts';
import { readSmallScene } from '../../src/sim/small-scene-check.ts';
import { addPerson, chooseStage, formOf, removePerson, sceneOf } from '../../src/workshop/form.ts';

const load = (name: string): SmallScene =>
  readSmallScene(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'scripts', 'scenes', `${name}.json`), 'utf8')));

const everything: SmallScene = {
  land: ['.....', '.....'],
  day: 2,
  hour: 13,
  player: { at: [0, 0], items: ['bread'] },
  people: [
    { name: 'Ann Lee', sex: 'female', base: 'protector', traits: {}, modifiers: [], goal: 'protect', target: 'Bo', items: [], at: [1, 0], feels: { player: { fear: 5 }, Bo: { trust: 40 } } },
    { name: 'Bo', goal: 'score', target: 'player', feels: {} },
    { name: 'Cy' },
  ],
  things: [{ item: 'pistol', at: [2, 0] }],
  zones: { announced: [[3, 1]] },
};

describe('the form of the workshop', () => {
  it.each([load('field'), load('one-pistol'), readSmallScene(everything)])('gives a loaded scene back unchanged', (scene) => {
    expect(sceneOf(formOf(scene))).toStrictEqual(scene);
  });

  it('writes what is set and leaves out what is emptied', () => {
    const form = formOf(load('field'));
    const [mara, , edith] = form.people;
    Object.assign(mara!, { base: 'hothead', traits: { aggression: 90 }, goal: 'survive', items: [] });
    edith!.traits = {};
    const { people } = sceneOf(form);
    expect(people[0]).toMatchObject({ base: 'hothead', traits: { aggression: 90 }, goal: 'survive', items: [], at: [18, 22], sex: 'female' });
    expect(people[2]).toMatchObject({ traits: {}, modifiers: ['shaken'] });
  });

  it('follows a new name in what others want and feel', () => {
    const form = formOf(everything);
    form.people[1]!.name = 'Dee';
    const [ann] = sceneOf(form).people;
    expect(ann).toMatchObject({ target: 'Dee', feels: { player: { fear: 5 }, Dee: { trust: 40 } } });
  });

  it('adds people under new names, and forgets those who are removed', () => {
    const form = formOf(everything);
    removePerson(form, 3);
    removePerson(form, 2);
    addPerson(form);
    const { people } = sceneOf(form);
    expect(people.map(({ name }) => name)).toEqual(['Ann Lee', 'Person2']);
    expect(people[0]).toMatchObject({ goal: 'protect', feels: { player: { fear: 5 } } });
    expect(people[0]).not.toHaveProperty('target');
    expect(people[1]).toStrictEqual({ name: 'Person2' });
  });

  it('saves the chosen stage, and shows it again when loaded', () => {
    const form = formOf(load('field'));
    chooseStage(form, 'end');
    const saved = readSmallScene(JSON.parse(JSON.stringify(sceneOf(form))));
    expect(saved.stage).toBe('end');
    expect(formOf(saved).scene.stage).toBe('end');
    chooseStage(form, '');
    expect(sceneOf(form)).toStrictEqual(load('field'));
  });

  it('keeps a loaded day until a stage is chosen', () => {
    const form = formOf(everything);
    chooseStage(form, '');
    expect(sceneOf(form)).toStrictEqual(everything);
    chooseStage(form, 'middle');
    expect(sceneOf(form)).toHaveProperty('stage', 'middle');
    expect(sceneOf(form)).not.toHaveProperty('day');
  });
});
