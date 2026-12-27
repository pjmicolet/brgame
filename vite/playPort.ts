/**
 * What the play server and the update script agree on. Nothing is imported here, so that the
 * script runs even while the game itself is being edited.
 */

export const PLAY_HOST = '127.0.0.1';
export const PLAY_PORT = 4188;
/** Says which folder is being served. */
export const ABOUT_PATH = '/__play';

/** Names the commit when building from an export of it, which has no git to ask. */
export const COMMIT_VARIABLE = 'BRGAME_COMMIT';

/** Whether the game in this folder is being served, something else has the port, or nothing does. */
export async function whoHasPort(play: string, port = PLAY_PORT): Promise<'this' | 'other' | 'nobody'> {
  try {
    const signal = AbortSignal.timeout(2000);
    const response = await fetch(`http://${PLAY_HOST}:${port}${ABOUT_PATH}`, { signal });
    const about = (await response.json()) as { play?: unknown } | null;
    return about?.play === play ? 'this' : 'other';
  } catch (error) {
    const cause = error instanceof Error ? (error.cause as NodeJS.ErrnoException | undefined) : undefined;
    return cause?.code === 'ECONNREFUSED' ? 'nobody' : 'other';
  }
}
