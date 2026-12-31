import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';

/** Makes an event from a file one of the scenarios, in Node and in the browser, without changing the game's files. */

export const PLUGGED_ID = 'plugged';

const isSocket = (path: string): boolean => path.endsWith('/src/sim/scenarios/plugged.ts');
const socketWith = (event: string): string => `import event from ${JSON.stringify(event)};\nexport const PLUGGED = { ${PLUGGED_ID}: event };\n`;

/** Call before anything of the sim is imported. */
export function plugIntoNode(file: string): void {
  registerHooks({
    load: (url, context, next) =>
      isSocket(url) ? { format: 'module', source: socketWith(pathToFileURL(file).href), shortCircuit: true } : next(url, context),
  });
}

export const plugIntoPage = (file: string): Plugin => ({
  name: 'brgame-event',
  enforce: 'pre',
  load: (id) => (isSocket(id) ? socketWith(file) : null),
});
