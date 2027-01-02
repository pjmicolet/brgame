import field from '../../tests/scripts/scenes/field.json';
import { isValidSeed, type SmallScene } from '../sim/index.ts';
import { readSmallScene } from '../sim/small-scene-check.ts';
import { byId } from './dom.ts';
import { formOf, sceneOf, type Form } from './form.ts';
import { Game } from './game.ts';
import { showPeople } from './people.ts';

/** The page of `npm run workshop`: design people, and watch them in the game beside the form. */

const people = byId('people');
const message = byId('message');
const seed = byId<HTMLInputElement>('seed');
const hours = byId<HTMLInputElement>('hours');
const game = new Game(byId<HTMLIFrameElement>('game'), byId('told'));
let form: Form;

function load(scene: SmallScene): void {
  form = formOf(scene);
  showPeople(people, form);
}

/** Show whatever is wrong with what was asked for. */
async function attempt(what: () => unknown): Promise<void> {
  message.textContent = '';
  message.className = '';
  try {
    const told = await what();
    if (typeof told === 'string') message.textContent = told;
  } catch (error) {
    message.className = 'wrong';
    message.textContent = error instanceof Error ? error.message : String(error);
  }
}

const checked = (): SmallScene => readSmallScene(sceneOf(form));

function run(): void {
  const number = Number(seed.value);
  if (seed.value.trim() === '' || !isValidSeed(number)) throw new Error('The seed has to be a whole number.');
  game.run(number, checked());
  byId('run').textContent = 'Run again';
}

function save(): void {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(checked(), null, 2)}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'scene.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

byId('run').onclick = () => void attempt(run);
byId('pass').onclick = () => void attempt(() => game.pass(Math.max(1, Math.floor(Number(hours.value)) || 1)));
byId('save').onclick = () => void attempt(save);
const file = byId<HTMLInputElement>('load');
file.onchange = () => {
  const [chosen] = file.files ?? [];
  // So that the same file can be loaded again.
  void attempt(async () => {
    if (chosen) load(readSmallScene(JSON.parse(await chosen.text())));
  }).then(() => (file.value = ''));
};

load(readSmallScene(field));
