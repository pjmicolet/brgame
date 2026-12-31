import type { EncounterMood, LargeLook } from '../sim/index.ts';
import { Music, type MusicSource } from './music.ts';

/** The addresses of a large place's music. */
interface PlaceMusic {
  intro: string;
  main: string;
}

/** The rate of the recordings. At any other, the browser would convert them, and leave a seam in the loop. */
const RATE = 44_100;

async function fetchFile(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

/** Music from the files at these addresses, that starts by itself on the first key or click and pauses in a hidden tab. */
export function openMusic(world: string, places: Readonly<Partial<Record<LargeLook, PlaceMusic>>>, opening: string, ambush: string, encounter: Readonly<Record<EncounterMood, string>>): Music {
  const music = new Music({
    load: () => fetchFile(world),
    places: Object.fromEntries(
      Object.entries<PlaceMusic>(places).map(([look, { intro, main }]) => [look, () => Promise.all([fetchFile(intro), fetchFile(main)])]),
    ) as Required<MusicSource>['places'],
    loadOpening: () => fetchFile(opening),
    loadAmbush: () => fetchFile(ambush),
    loadEncounter: async () =>
      Object.fromEntries(
        await Promise.all(Object.entries(encounter).map(async ([mood, url]) => [mood, await fetchFile(url)])),
      ) as Record<EncounterMood, ArrayBuffer>,
    createContext: () => new AudioContext({ sampleRate: RATE }),
    storage: openStorage(),
  });
  const onGesture = () => {
    // Some keys, such as Escape, do not count for the browser, and it warns about sound after those.
    if (navigator.userActivation?.hasBeenActive ?? true) music.onGesture();
  };
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup']) {
    window.addEventListener(type, onGesture, { capture: true });
  }
  const onVisibility = () => music.setHidden(document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', onVisibility);
  // The page may open in the background.
  onVisibility();
  return music;
}

function openStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
