import { Music } from './music.ts';

/** The rate of the recordings. At any other, the browser would convert them, and leave a seam in the loop. */
const RATE = 44_100;

async function fetchFile(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

/** Music from the files at these addresses, that starts by itself on the first key or click and pauses in a hidden tab. */
export function openMusic(world: string, hospital: { intro: string; main: string }, opening: string, ambush: string): Music {
  const music = new Music({
    load: () => fetchFile(world),
    loadHospital: () => Promise.all([fetchFile(hospital.intro), fetchFile(hospital.main)]),
    loadOpening: () => fetchFile(opening),
    loadAmbush: () => fetchFile(ambush),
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
