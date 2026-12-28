import { Music } from './music.ts';

/** The rate of the recordings. At any other, the browser would convert them, and leave a seam in the loop. */
const RATE = 44_100;

/** Music from the file at this address, that starts by itself on the first key or click. */
export function openMusic(url: string): Music {
  const music = new Music({
    load: async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return response.arrayBuffer();
    },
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
  return music;
}

function openStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
