import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../protocol/index.js';
import { parseMap } from '../rules/index.js';
import { startServer, type RunningServer } from './net.js';

const map = parseMap(`
id: tiny
name: Tiny
squares: 10
layout: { type: zigzag, columns: 5 }
`);

// These tests start real servers and connections: give them time on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

let running: RunningServer | null = null;
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  await running?.close();
  running = null;
});

async function serve(extra: Partial<Parameters<typeof startServer>[0]> = {}): Promise<RunningServer> {
  running = await startServer({
    maps: [map],
    port: 0,
    host: '127.0.0.1',
    options: { aiThinkMs: 5, ackTimeoutMs: 200, graceMs: 100 },
    ...extra,
  });
  return running;
}

/** A browser for tests: sends messages, and remembers and waits for what the server sends. */
class TestBrowser {
  readonly received: ServerMessage[] = [];
  private readonly socket: WebSocket;
  closeCode: number | null = null;

  constructor(port: number, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
    sockets.push(this.socket);
    this.socket.on('message', (data) => this.received.push(JSON.parse(data.toString()) as ServerMessage));
    this.socket.on('close', (code) => {
      this.closeCode = code;
    });
    this.socket.on('error', () => undefined);
  }

  opened(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.socket.readyState === WebSocket.OPEN) resolve();
      this.socket.once('open', () => resolve());
      this.socket.once('error', reject);
      this.socket.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    });
  }

  send(message: ClientMessage | string): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  async until<T extends ServerMessage['type']>(
    type: T,
    where: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + 15_000;
    for (;;) {
      const found = this.received.find((m): m is Extract<ServerMessage, { type: T }> => m.type === type && where(m as never));
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${type}. Got: ${this.received.map((m) => m.type).join(', ')}`);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
}

async function browser(server: RunningServer, token: string, name: string): Promise<TestBrowser> {
  const b = new TestBrowser(server.port);
  await b.opened();
  b.send({ type: 'hello', protocol: PROTOCOL_VERSION, token, name });
  await b.until('welcome');
  return b;
}

describe('the game server', () => {
  it('answers /health', async () => {
    const server = await serve();
    const response = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(await response.json()).toEqual({ status: 'ok', rooms: 0 });
  });

  it('plays a whole game between two browsers and the computer', async () => {
    const server = await serve();
    const ann = await browser(server, 'ann-token-0123456789', 'Ann');
    const bob = await browser(server, 'bob-token-0123456789', 'Bob');
    expect((await ann.until('welcome')).maps.map((m) => m.id)).toEqual(['tiny']);

    ann.send({ type: 'create_room' });
    const code = (await ann.until('room')).room.code;
    bob.send({ type: 'join_room', code });
    await ann.until('room', (m) => m.room.members.length === 2);
    // No item windows here: this test is about playing.
    ann.send({ type: 'set_settings', settings: { startingItems: 0, bonusItems: 1, bonusEvery: 0, firstBonusTurn: 4 } });
    ann.send({ type: 'start_game' });

    const annStart = await ann.until('game_start');
    const bobStart = await bob.until('game_start');
    expect(annStart.controls).toEqual(['Lila']);
    expect(bobStart.controls).toEqual(['May']);
    for (const b of [ann, bob]) b.send({ type: 'ack', seq: 0 });

    // Each human rolls when it is their turn; both screens acknowledge every step.
    let seq = 0;
    let state = annStart.state;
    while (!state.over) {
      const who = state.players[state.current]?.character;
      if (who === 'Lila') ann.send({ type: 'action', action: { type: 'roll' } });
      if (who === 'May') bob.send({ type: 'action', action: { type: 'roll' } });
      const batch = await ann.until('batch', (m) => m.seq > seq);
      await bob.until('batch', (m) => m.seq === batch.seq);
      seq = batch.seq;
      state = batch.state;
      for (const b of [ann, bob]) b.send({ type: 'ack', seq });
    }
    const room = await bob.until('room', (m) => m.room.phase === 'finished');
    expect(room.room.hostId).toBeDefined();
    const batches = bob.received.filter((m) => m.type === 'batch');
    expect(batches.length).toBeGreaterThan(3);
    // Both browsers saw exactly the same steps, in the same order.
    const annSeen = ann.received.filter((m) => m.type === 'batch');
    expect(JSON.stringify(annSeen)).toBe(JSON.stringify(batches));
    const last = batches.at(-1);
    expect(last?.type === 'batch' && last.events.at(-1)?.type).toBe('game_over');
  });

  it('rejects text that is not JSON without dropping the connection', async () => {
    const server = await serve();
    const b = await browser(server, 'ann-token-0123456789', 'Ann');
    b.send('this is not json');
    const error = await b.until('error');
    expect(error.code).toBe('bad_message');
    b.send({ type: 'create_room' });
    await b.until('room');
  });

  it('closes a connection that sends far too many messages', async () => {
    const server = await serve();
    const b = await browser(server, 'ann-token-0123456789', 'Ann');
    for (let i = 0; i < 200; i++) b.send({ type: 'ack', seq: 0 });
    await b.until('error', (m) => m.code === 'rate_limited');
    await new Promise((r) => setTimeout(r, 100));
    expect(b.closeCode).toBe(1008);
  });

  it('refuses other paths and unknown origins when origins are restricted', async () => {
    const server = await serve({ allowedOrigins: ['http://game.example'] });
    const wrongPath = new WebSocket(`ws://127.0.0.1:${server.port}/other`);
    sockets.push(wrongPath);
    await expect(new Promise((resolve, reject) => { wrongPath.on('open', resolve); wrongPath.on('error', reject); })).rejects.toBeDefined();

    const stranger = new TestBrowser(server.port, { Origin: 'http://evil.example' });
    await expect(stranger.opened()).rejects.toBeDefined();

    const friend = new TestBrowser(server.port, { Origin: 'http://game.example' });
    await friend.opened();
  });

  it('keeps a player in the game when they reconnect with the same token', async () => {
    const server = await serve();
    const ann = await browser(server, 'ann-token-0123456789', 'Ann');
    ann.send({ type: 'create_room' });
    const code = (await ann.until('room')).room.code;
    // No item windows here: this test is about playing.
    ann.send({ type: 'set_settings', settings: { startingItems: 0, bonusItems: 1, bonusEvery: 0, firstBonusTurn: 4 } });
    ann.send({ type: 'start_game' });
    await ann.until('game_start');
    ann.send({ type: 'ack', seq: 0 });

    const again = await browser(server, 'ann-token-0123456789', 'Ann');
    const room = await again.until('room');
    expect(room.room.code).toBe(code);
    expect((await again.until('game_start')).controls).toEqual(['Lila']);
  });
});

describe('serving the built game', () => {
  it('serves files from the folder, and nothing outside it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'snakes-static-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<h1>hello</h1>');
    writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
    writeFileSync(`${dir}-secret.txt`, 'secret');
    const server = await serve({ staticDir: dir });
    const base = `http://127.0.0.1:${server.port}`;

    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(await page.text()).toBe('<h1>hello</h1>');
    expect((await fetch(`${base}/?room=ABCD`)).status).toBe(200);

    const script = await fetch(`${base}/assets/app-abc123.js`);
    expect(script.headers.get('content-type')).toContain('javascript');
    expect(script.headers.get('cache-control')).toContain('immutable');

    expect((await fetch(`${base}/nothing.html`)).status).toBe(404);
    expect((await fetch(`${base}/..%2f${dir.split('/').pop()}-secret.txt`)).status).toBe(404);
    expect((await fetch(`${base}/%2e%2e/${dir.split('/').pop()}-secret.txt`)).status).toBe(404);
  });
});
