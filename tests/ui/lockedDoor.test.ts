import { describe, expect, it } from 'vitest';
import { createGame, lockedDoorView, step, walkView, type ContestantEvent, type GameState, type ScenarioId } from '../../src/sim/index.ts';
import { textWidth } from '../../src/ui/glyphs.ts';
import { describeBreakIn, describeTry, latestNoises, lockedDoorLines, WALK_AWAY } from '../../src/ui/lockedDoor.ts';
import { dangerLabels } from '../../src/ui/question.ts';
import { SCREEN } from '../../src/ui/screen.ts';
import { itemLabel } from '../../src/ui/text.ts';
import { rememberScene } from '../../src/ui/visits.ts';
import { visibleScene } from '../../src/sim/index.ts';

const at = (scenario: ScenarioId): GameState => createGame(4, { scenario });
const viewAt = (scenario: ScenarioId) => {
  const view = lockedDoorView(at(scenario));
  if (!view) throw new Error(`${scenario} faces no locked door`);
  return view;
};
const SCENARIOS = ['pharmacy-axe', 'pharmacy-knife', 'pharmacy-hands', 'pharmacy-keys'] as const;

describe('the choices at a locked door', () => {
  it('names the room, and gives every way in with its chance, noise and time, then walking away', () => {
    const view = viewAt('pharmacy-axe');
    const lines = lockedDoorLines(view, 0);
    const texts = lines.map(({ text }) => text);
    expect(texts[0]).toBe('The door to the pharmacy is locked.');
    expect(texts).toContain('Pry it open with the axe');
    expect(texts).toContain('Break it down with the axe');
    expect(texts).toContain('Break it down by hand');
    for (const { chance, noise, minutes } of view.ways) {
      expect(texts.some((text) => text.includes(`${chance} chance, ${noise.replace('-', ' ')}, ${minutes} min`))).toBe(true);
    }
    expect(lines.find(({ text }) => text === WALK_AWAY)?.option?.index).toBe(view.ways.length);
  });

  it('says what may break and what tires', () => {
    const texts = lockedDoorLines(viewAt('pharmacy-knife'), 0).map(({ text }) => text);
    expect(texts.some((text) => text.includes('may break'))).toBe(true);
    expect(texts.some((text) => text.endsWith('tiring'))).toBe(true);
  });

  it('offers the keys as certain', () => {
    expect(lockedDoorLines(viewAt('pharmacy-keys'), 0).map(({ text }) => text)).toContain('  certain, silent, 1 min');
    expect(itemLabel('keys')).toBe('Bunch of keys');
  });

  it('fits on the screen', () => {
    for (const scenario of SCENARIOS) {
      for (const { text } of lockedDoorLines(viewAt(scenario), 0)) {
        expect(textWidth(text) + 32, text).toBeLessThanOrEqual(SCREEN.width);
      }
    }
    const ways = Array.from({ length: 9 }, () => viewAt('pharmacy-hands').ways[0]!);
    for (const choice of [0, 6, 9]) expect(lockedDoorLines({ room: 4, roomKind: 'pharmacy', ways }, choice).length).toBeLessThanOrEqual(15);
  });

  it('asks in its own words if trying would kill', () => {
    expect(dangerLabels(viewAt('pharmacy-axe').ways[0]!.action, 'stays-past-dawn')).toEqual(['Leave the door', 'Try and die']);
  });
});

describe('what is told of doors', () => {
  const tried = { type: 'tried-door', contestantId: 0, room: 4, way: 'pry', outcome: 'failed', broke: null } as const;

  it('says how a try ended, and that it can be tried again', () => {
    expect(describeTry(tried, 'pharmacy')).toBe('The door to the pharmacy holds. It is still locked. Press Enter to try again.');
    expect(describeTry({ ...tried, broke: 'knife' }, 'pharmacy')).toMatch(/^Your knife breaks! /);
    expect(describeTry({ ...tried, outcome: 'opened', broke: 'knife' }, 'pharmacy')).toBe(
      'The lock gives. The door to the pharmacy is open. But you have broken a knife.',
    );
    expect(describeTry({ ...tried, outcome: 'open-already' }, null)).toBe('Someone else has opened the door already.');
  });

  const heard: ContestantEvent = { type: 'heard-break-in', contestantId: 0, through: 1, isNear: true, way: 'break', gaveWay: false };

  it('says where someone else breaking in is heard from', () => {
    const state = at('pharmacy-break-in');
    const scene = visibleScene(state, state.playerId)!;
    expect(describeBreakIn(heard, state, {})).toBe('You hear someone smashing at a door close by, from beyond one of the doors. It holds.');
    expect(describeBreakIn({ ...heard, through: scene.room, gaveWay: true }, state, {})).toContain('right here. It gives way!');
    const beyond = rememberScene({}, { ...scene, room: 1, roomKind: 'front-corridor' }, null);
    expect(describeBreakIn({ ...heard, isNear: false, way: 'pry' }, state, beyond)).toBe(
      'You hear someone prying at a door some way off, from the corridor. It holds.',
    );
  });

  it('tells each noise once, as it ended', () => {
    const last: ContestantEvent = { ...heard, gaveWay: true };
    expect(latestNoises([heard, heard, last])).toEqual([last]);
  });

  it('is heard in the scenario made for it', () => {
    let state = at('pharmacy-break-in');
    for (let i = 0; i < 40; i++) {
      const facing = walkView(state)!.stance.facing;
      const result = step(state, i < 2 ? { type: 'turn', facing: facing === 'north' ? 'east' : 'north' } : { type: 'rest' });
      if (!result.ok) break;
      state = result.state;
      if (result.events.some((event) => event.type === 'heard-break-in')) return;
    }
    expect.fail('Nothing was heard');
  });
});
