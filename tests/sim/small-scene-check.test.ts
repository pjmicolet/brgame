import { describe, expect, it } from 'vitest';
import { readSmallScene } from '../../src/sim/small-scene-check.ts';

const one = (details: object) => ({ people: [{ name: 'Mara', ...details }] });
const problemOf = (data: unknown): string => {
  try {
    readSmallScene(data);
  } catch (error) {
    return (error as Error).message;
  }
  return 'none';
};

describe('a scene from a file', () => {
  it('needs nothing but the people', () => {
    expect(problemOf(one({}))).toBe('none');
    expect(problemOf({})).toBe('scene: "people" is missing');
    expect(problemOf([])).toContain('is not an object');
  });

  it.each([
    [{ modifiers: ['nurse', 'nurze'] }, 'people[0].modifiers[1]: unknown modifier "nurze"'],
    [{ modifiers: ['nurse', 'nurse'] }, 'people[0].modifiers: has one of them twice'],
    [{ modifiers: ['betrayal'] }, 'people[0].modifiers[0]: "betrayal" only comes from what happens during the run'],
    [{ base: 'toString' }, 'people[0].base: unknown base "toString"'],
    [{ goal: 'win' }, 'people[0].goal: unknown goal "win"'],
    [{ items: ['bred'] }, 'people[0].items[0]: unknown item "bred"'],
    [{ colour: 'red' }, 'people[0]: unknown field "colour"'],
    [{ traits: { empathy: 1.5 } }, 'people[0].traits.empathy: 1.5 is not a whole number'],
    [{ at: [1] }, 'people[0].at: [1] is not a place'],
    [{ feels: { Viktor: { trust: 1 } } }, 'people[0].feels: there is nobody else called "Viktor"'],
  ])('names the field that is wrong in %j', (details, problem) => {
    expect(problemOf(one(details))).toContain(problem);
  });

  it('takes values up to the ends of their range', () => {
    for (const empathy of [0, 100]) expect(problemOf(one({ traits: { empathy } }))).toBe('none');
    for (const empathy of [-1, 101]) expect(problemOf(one({ traits: { empathy } }))).toContain('from 0 to 100');
    for (const trust of [-100, 100]) expect(problemOf(one({ feels: { player: { trust } } }))).toBe('none');
    for (const trust of [-101, 101]) expect(problemOf(one({ feels: { player: { trust } } }))).toContain('from -100 to 100');
    for (const hour of [0, 23]) expect(problemOf({ ...one({}), hour })).toBe('none');
    for (const hour of [-1, 24]) expect(problemOf({ ...one({}), hour })).toContain('hour: ');
  });

  it('has one of the three stages', () => {
    for (const stage of ['start', 'middle', 'end']) expect(problemOf({ ...one({}), stage })).toBe('none');
    expect(problemOf({ ...one({}), stage: 'late' })).toBe('stage: unknown stage "late". There are: start, middle, end');
  });

  it('has each given name once', () => {
    expect(problemOf({ people: [{ name: 'Mara' }, { name: 'Mara Lind' }] })).toBe('people[1].name: "Mara" is someone else already');
    expect(problemOf({ people: [{ name: 'player' }] })).toContain('people[0].name');
  });

  it('has a target with the goals that are about someone, and only with those', () => {
    expect(problemOf(one({ goal: 'find', target: 'player' }))).toBe('none');
    expect(problemOf(one({ goal: 'find' }))).toContain('people[0].target: "find" needs the name');
    expect(problemOf(one({ goal: 'leave', target: 'player' }))).toContain('people[0].target: only goes with');
    expect(problemOf(one({ goal: 'kill', target: 'Mara' }))).toContain('nobody else called "Mara"');
  });

  it('has no goal for those who never have one', () => {
    expect(problemOf(one({ base: 'killer' }))).toBe('none');
    expect(problemOf(one({ base: 'killer', goal: 'survive' }))).toContain('people[0].base: a killer has no goal');
    expect(problemOf(one({ goal: 'survive', strength: 101 }))).toContain('people[0].strength');
  });

  it('has everything on land', () => {
    const land = ['~~~', '~,^'];
    expect(problemOf({ land, ...one({ at: [1, 1] }) })).toBe('none');
    for (const at of [[0, 0], [2, 1], [3, 1], [1, 2], [-1, 0]]) expect(problemOf({ land, ...one({ at }) })).toContain('people[0].at: nobody can stand');
    expect(problemOf({ land, ...one({}), things: [{ item: 'pistol', at: [0, 0] }] })).toContain('things[0].at');
  });

  it('has land to stand on, in even rows and known letters, that fits on the map', () => {
    const withLand = (land: string[]) => problemOf({ land, ...one({}) });
    expect(withLand([])).toBe('land: there is nowhere to stand');
    expect(withLand(['~^'])).toBe('land: there is nowhere to stand');
    expect(withLand([',,', ','])).toContain('land[1]: has 1 tiles');
    expect(withLand([',x'])).toContain('land[0]: unknown terrain "x"');
    expect(withLand([','.repeat(200)])).toContain('tiles fit on the map');
  });

  it('has one site in a place, and leaves the contents of large places to the seed', () => {
    const withThings = (...things: object[]) => problemOf({ ...one({}), things });
    expect(withThings({ site: 'lot', at: [1, 1] }, { item: 'pistol', at: [1, 1] })).toBe('none');
    expect(withThings({ site: 'lot', at: [1, 1] }, { site: 'cache', at: [1, 1] })).toBe('things[1].at: there is a lot already');
    expect(withThings({ site: 'hospital', at: [1, 1] }, { site: 'hospital', at: [5, 1] })).toContain('only one hospital');
    expect(withThings({ site: 'hospital', at: [1, 1], items: ['pistol'] })).toContain('drawn from the seed');
    expect(withThings({ site: 'hospital', at: [1, 1] }, { item: 'pistol', at: [1, 1] })).toContain('drawn from the seed');
  });
});
