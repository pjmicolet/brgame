import type { Build } from '../sim/index.ts';

/** How the version of the game is written in the page, by the plugin in `vite/build.ts`. */
export const BUILD_META = 'game-build';

/** Asked for again once the page has loaded. Only the dev server answers. */
export const BUILD_PATH = '/__build';

export const writeBuild = ({ commit, isDirty }: Build): string => `${commit} ${isDirty ? 'dirty' : 'clean'}`;

/** Anything unclear counts as uncommitted changes, so a recording never claims to be more exact than it is. */
export function readBuild(text: string | null | undefined): Build {
  const [, commit, state] = /^([0-9a-f]{40}|unknown) (clean|dirty)$/.exec(text?.trim() ?? '') ?? [];
  if (!commit) return { commit: 'unknown', isDirty: true };
  return { commit, isDirty: state !== 'clean' || commit === 'unknown' };
}

/** The version to record, given what the page was made from and how things were after it loaded. */
export function settleBuild(loaded: Build, after: Build): Build {
  const isCertain = loaded.commit === after.commit && !loaded.isDirty && !after.isDirty;
  return { ...loaded, isDirty: !isCertain };
}
