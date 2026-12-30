import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { PLAY_HOST, PLAY_PORT, whoHasPort } from './playPort.ts';
import { createPlayServer } from './playServer.ts';

/** What `npm run play` runs, once built into `play/server.js`. */

const play = realpathSync(import.meta.dirname);
const address = `http://${PLAY_HOST}:${PLAY_PORT}/`;

const server = createPlayServer(play, join(play, '..', 'replays'));
server.on('error', async (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') console.error(`The game cannot be served: ${error.message}`);
  else if ((await whoHasPort(play)) === 'this') console.error(`The game is already running at ${address}`);
  else console.error(`Port ${PLAY_PORT} is taken by another program. Stop that one first, then try again.`);
  process.exit(1);
});
server.listen(PLAY_PORT, PLAY_HOST, () => {
  console.log(`Play at ${address}`);
  console.log('Every run is saved to replays/ by itself. Press Ctrl+C here to stop.');
});
