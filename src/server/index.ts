import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MapValidationError } from '../rules/index.js';
import { loadMapsFromDisk } from './maps.js';
import { startServer } from './net.js';

/**
 * The game server. Settings come from the environment:
 *   PORT             the port (default 3001)
 *   HOST             127.0.0.1 = this computer only (default); 0.0.0.0 = other computers on the network too
 *   SNAKES_DEV       "1" allows the developer shortcuts (npm run dev sets it)
 *   MAPS_DIR         the folder with the map files (default: ./maps)
 *   STATIC_DIR       the built game to serve (default: ./dist, when it exists)
 *   ALLOWED_ORIGINS  comma-separated list of page origins that may connect (default: any)
 */
const log = (message: string): void => console.log(`${new Date().toISOString()} ${message}`);

const root = fileURLToPath(new URL('../../', import.meta.url));
const mapsDir = process.env.MAPS_DIR ?? `${root}maps`;
const distDir = process.env.STATIC_DIR ?? `${root}dist`;

let maps;
try {
  maps = loadMapsFromDisk(mapsDir);
} catch (error) {
  console.error(error instanceof MapValidationError ? error.message : error);
  process.exit(1);
}

const origins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const server = await startServer({
  maps,
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? '127.0.0.1',
  staticDir: existsSync(distDir) ? distDir : undefined,
  dev: process.env.SNAKES_DEV === '1',
  allowedOrigins: origins,
  log,
});

log(`Game server on port ${server.port} with ${maps.length} maps (${maps.map((m) => m.name).join(', ')}).`);
if (existsSync(distDir)) log(`Serving the built game from ${distDir}.`);
if (process.env.SNAKES_DEV === '1') log('Developer shortcuts are on.');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log(`${signal}: shutting down.`);
    void server.close().then(() => process.exit(0));
  });
}
