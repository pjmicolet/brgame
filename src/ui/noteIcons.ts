import type { NoteIcon } from './notes.ts';

export const ICON_SIZE = 7;

export const ICON_NAMES: Readonly<Record<NoteIcon, string>> = {
  food: 'Food',
  weapon: 'Weapon',
  danger: 'Danger',
  person: 'Person',
  shelter: 'Shelter',
  question: 'Not sure',
};

const ART: Readonly<Record<NoteIcon, readonly string[]>> = {
  food: ['...##..', '...#...', '.##.##.', '#######', '#######', '.#####.', '..#.#..'],
  weapon: ['.....##', '....###', '...###.', '#.###..', '.###...', '.###...', '#...#..'],
  danger: ['...#...', '..###..', '..#.#..', '.##.##.', '.#####.', '###.###', '#######'],
  person: ['..###..', '..###..', '..###..', '...#...', '.#####.', '#.###.#', '..#.#..'],
  shelter: ['...#...', '..###..', '.#####.', '#######', '.##.##.', '.#...#.', '.#...#.'],
  question: ['.####..', '##..##.', '....##.', '...##..', '..##...', '.......', '..##...'],
};

/** Draw an icon with its top left at `x`, `y`, on a solid patch if `backing` is given. */
export function drawIcon(
  context: CanvasRenderingContext2D,
  icon: NoteIcon,
  x: number,
  y: number,
  colour: string,
  backing?: string,
): void {
  if (backing) {
    context.fillStyle = backing;
    context.fillRect(x - 1, y - 1, ICON_SIZE + 2, ICON_SIZE + 2);
  }
  context.fillStyle = colour;
  ART[icon].forEach((row, down) => {
    for (let across = 0; across < row.length; across++) {
      if (row[across] === '#') context.fillRect(x + across, y + down, 1, 1);
    }
  });
}
