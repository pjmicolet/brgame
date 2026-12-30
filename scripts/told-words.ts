import type { GameEvent, GameState, PlayedStep } from '../src/sim/index.ts';
import { conversationView } from '../src/sim/index.ts';
import { writeAnnouncement } from '../src/ui/announcement.ts';
import { openScene, writeStep, type EncounterMenu, type EncounterPage, type StepScreen } from '../src/ui/encounterMenu.ts';
import { headingFor } from '../src/ui/encounterText.ts';
import { readGrave } from '../src/ui/graves.ts';
import type { Memory } from '../src/ui/memory.ts';
import { describeStep } from '../src/ui/messages.ts';

/** The words that the player reads, as the screens of the game have them. */

/** Every page ends with it when there is nothing else to say. */
const PROMPT = 'What do you do?';
/** Wide enough that nothing is cut into columns. */
const WIDTH = 1000;

/** After an action, in the order they show. `memory` is from before it. */
export function wordsAfter({ action, before, after, events }: PlayedStep, memory: Memory): string[] {
  const { screens, message } = writeStep(before, action, after, events, memory.visits, memory.run);
  const isReply = events.some(({ type }) => type === 'said');
  // What they said last still shows, but has been told.
  const heard = isReply ? null : (conversationView(before)?.says ?? null);
  return [
    ...screens.flatMap((screen) => wordsOn(screen, after, heard)),
    message ?? describeStep(before, after, events, memory.visits),
    readGrave(before, after, memory.isGraveUnread).text,
  ].filter((text) => text !== '');
}

/** Of a run that starts in the middle of an encounter. */
export function openingWords(state: GameState, memory: Memory): string[] {
  const menu = openScene(state, false, memory.visits);
  return menu ? wordsOnPages(menu, null) : [];
}

function wordsOn(screen: StepScreen, state: GameState, heard: string | null): string[] {
  switch (screen.type) {
    case 'encounter':
      return wordsOnPages(screen, heard);
    case 'dawn':
      return [announce(state, screen.event)];
    case 'sighting':
      return [screen.lines.join(' ')];
    case 'news':
      return [`${screen.title}: ${screen.lines.join(' ')}`];
    case 'scanned':
      // The message says what they saw.
      return [];
  }
}

function announce(state: GameState, dawn: Extract<GameEvent, { type: 'dawn' }>): string {
  const lines = writeAnnouncement(state, dawn, WIDTH).flat();
  const text = lines.map((line) => [line.text, line.beside].filter(Boolean).join(', ')).filter((line) => line !== '');
  return `Loudspeakers: ${text.join(' / ')}`;
}

function wordsOnPages({ pages }: EncounterMenu, heard: string | null): string[] {
  return pages.flatMap((page, i) => {
    const says = page.speech?.says;
    const isNew = says !== undefined && says !== (i === 0 ? heard : pages[i - 1]?.speech?.says);
    const lines = (isOwn: boolean) => page.lines.filter(({ tone }) => (tone === 'own') === isOwn).map(({ text }) => text).join(' ');
    const others = lines(false);
    return [lines(true), isNew ? quote(page, says) : '', others === PROMPT ? '' : others].filter((text) => text !== '');
  });
}

const quote = ({ view }: EncounterPage, says: string): string => `${view ? headingFor(view) : 'Someone'}: "${says}"`;
