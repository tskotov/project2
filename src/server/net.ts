import { randomInt } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { Hub, type Connection, type HostOptions, type Timers } from '../host/index.js';
import type { MapDef, Rng } from '../rules/index.js';
import { serveStatic } from './static.js';

export interface ServerOptions {
  readonly maps: readonly MapDef[];
  /** 0 picks a free port (tests). */
  readonly port: number;
  /** The address to listen on. 127.0.0.1 = this computer only; 0.0.0.0 = the whole network. */
  readonly host: string;
  /** The built game to serve (the `dist` folder). Without it the server only does the WebSocket (use Vite for the page). */
  readonly staticDir?: string;
  /** Developer shortcuts (adding an item to a player) are allowed. */
  readonly dev?: boolean;
  /** If set, only pages from these origins (for example "https://example.com") may connect. */
  readonly allowedOrigins?: readonly string[];
  readonly options?: Partial<HostOptions>;
  readonly log?: (message: string) => void;
}

export interface RunningServer {
  readonly port: number;
  readonly hub: Hub;
  close(): Promise<void>;
}

/** Random numbers the players cannot predict, for dice and for the seeds of a game. */
export function cryptoRng(): Rng {
  return { int: (min, max) => randomInt(min, max + 1) };
}

const realTimers: Timers = {
  after(ms, run) {
    const handle = setTimeout(run, ms);
    return () => clearTimeout(handle);
  },
  now: () => Date.now(),
};

/** The most messages one connection may send per second. A person sends a handful. */
const MAX_MESSAGES_PER_SECOND = 40;
const MAX_MESSAGE_BYTES = 16 * 1024;
const HEARTBEAT_MS = 30_000;

/** Starts the game server: the WebSocket (`/ws`), a health check (`/health`) and, if asked, the built game. */
export function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? (() => undefined);
  const hub = new Hub({
    maps: options.maps,
    timers: realTimers,
    newRng: cryptoRng,
    randomInt: (limit) => randomInt(limit),
    options: options.options,
    dev: options.dev,
    log,
  });
  const staticDir = options.staticDir ? resolve(options.staticDir) : null;

  const http: Server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    if (path === '/health') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ status: 'ok', rooms: hub.roomCount }));
      return;
    }
    if (staticDir && serveStatic(staticDir, request, response)) return;
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(staticDir ? 'Not found' : 'This is the game server. Open the game page (npm run dev) in your browser.');
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const originAllowed = (request: IncomingMessage): boolean => {
    const allowed = options.allowedOrigins;
    if (!allowed || allowed.length === 0) return true;
    const origin = request.headers.origin;
    return typeof origin === 'string' && allowed.includes(origin);
  };

  http.on('upgrade', (request, socket, head) => {
    const path = (request.url ?? '/').split('?')[0];
    if (path !== '/ws' || !originAllowed(request)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request));
  });

  sockets.on('connection', (ws: WebSocket) => {
    const conn: Connection = {
      send: (message) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
      },
      close: (reason) => ws.close(1000, reason?.slice(0, 100)),
    };
    const handle = hub.connect(conn);

    let windowStart = Date.now();
    let inWindow = 0;
    ws.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) return;
      const now = Date.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        inWindow = 0;
      }
      if (++inWindow > MAX_MESSAGES_PER_SECOND) {
        conn.send({ type: 'error', code: 'rate_limited', message: 'Too many messages.' });
        ws.close(1008, 'rate_limited');
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        parsed = undefined; // the hub answers with "bad_message"
      }
      handle.receive(parsed);
    });
    ws.on('close', () => handle.disconnect());
    ws.on('error', () => undefined); // a broken connection is followed by "close"

    // Drop connections that went silent (a closed laptop, a lost network).
    let alive = true;
    ws.on('pong', () => {
      alive = true;
    });
    const heartbeat = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      ws.ping();
    }, HEARTBEAT_MS);
    ws.on('close', () => clearInterval(heartbeat));
  });

  return new Promise((resolveStart, rejectStart) => {
    http.once('error', rejectStart);
    http.listen(options.port, options.host, () => {
      http.off('error', rejectStart);
      const port = (http.address() as AddressInfo).port;
      resolveStart({
        port,
        hub,
        close: () =>
          new Promise<void>((resolveClose) => {
            for (const client of sockets.clients) client.terminate();
            sockets.close();
            http.close(() => resolveClose());
            http.closeAllConnections();
          }),
      });
    });
  });
}
