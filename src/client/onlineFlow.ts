import { CHARACTERS, type Character, type ItemId, type PlayerSetup } from '../rules/index.js';
import type { RoomInfo, ServerMessage } from '../protocol/index.js';
import type { GameController } from './controller.js';
import type { GameLink } from './net/link.js';
import { OnlineClient, serverUrl, type ConnectionStatus } from './net/online.js';
import { remoteLink } from './net/remoteLink.js';
import { itemSelectScreen, pickingWaitScreen } from './itemScreens.js';
import { lobbyScreen, onlineEntryScreen, onlineResultScreen, onlineStatusScreen } from './onlineScreens.js';

export interface OnlineUi {
  /** Where the windows (entry, lobby, result) are shown. */
  readonly overlay: HTMLElement;
  /** Where the side panel of a game is. */
  readonly hud: HTMLElement;
  /** Makes and starts the game screen for a link. */
  makeGame(link: GameLink, onGameOver: (ranking: readonly PlayerSetup[]) => void): GameController;
  /** Back to the start menu. */
  onExit(): void;
}

type Mode = 'connecting' | 'entry' | 'joining' | 'lobby' | 'picking' | 'game';


/** Reads from localStorage, or null when the browser does not allow it. */
function stored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // not saved: it only means the name and identity are forgotten after a reload
  }
}

/** A hard-to-guess identity of this browser. (`crypto.randomUUID` is missing on plain http, so build it by hand.) */
function newToken(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The player's token (their identity on the server), kept in this browser so a reload brings them back to
 * their game. `?as=bob` in the page address gives a separate identity, so two tabs of one browser can be
 * two players (handy for trying it out alone).
 */
function identityKey(search: string, what: 'token' | 'name'): string {
  const as = new URLSearchParams(search).get('as');
  return as ? `snakes.online.${what}.${as}` : `snakes.online.${what}`;
}

/**
 * Playing online: connect to the server, then the entry window (name, create or join), the lobby, the game,
 * and the result. It shows what the server says (the room, the game) and sends what the player asks for.
 * It also copes with the connection dropping: the page reconnects and the server puts the player back.
 */
export class OnlineFlow {
  private client: OnlineClient | null = null;
  private mode: Mode = 'connecting';
  private welcome: Extract<ServerMessage, { type: 'welcome' }> | null = null;
  private room: RoomInfo | null = null;
  private game: GameController | null = null;
  private ranking: readonly PlayerSetup[] | null = null;
  private entryMessage: string | null = null;
  private pendingCode: string | null;
  private readonly banner = document.createElement('div');
  private readonly leaveButton = document.createElement('button');
  private stopped = false;
  private name: string;
  /** While the room chooses starting items: what this player has chosen so far, and which window is up. */
  private draft: ItemId[] = [];
  private pickShown: 'select' | 'wait' | null = null;

  constructor(
    private readonly ui: OnlineUi,
    initialCode: string | null,
  ) {
    this.pendingCode = initialCode;
    this.name = stored(identityKey(window.location.search, 'name')) ?? '';
    this.banner.className = 'conn-banner';
    this.leaveButton.className = 'online-leave';
    this.leaveButton.type = 'button';
    this.leaveButton.textContent = 'Leave game';
    this.leaveButton.addEventListener('click', () => {
      if (window.confirm('Leave this game? The computer will play your character.')) {
        this.client?.send({ type: 'leave_room' });
      }
    });
  }

  /** Connects to the server and shows the first window. */
  async start(): Promise<void> {
    this.stopped = false;
    this.showStatus('Connecting…', 'Looking for the game server.');
    const key = identityKey(window.location.search, 'token');
    let token = stored(key);
    if (!token) {
      token = newToken();
      store(key, token);
    }
    const client = new OnlineClient(serverUrl(window.location), { token, name: this.name });
    this.client = client;
    client.listen((message) => this.onMessage(message));
    client.onStatus((status) => this.onStatus(status));
    try {
      await client.connect();
    } catch (error) {
      if (this.stopped) return;
      this.client = null;
      this.ui.overlay.replaceChildren(
        onlineStatusScreen(
          'Cannot reach the server',
          `${error instanceof Error ? error.message : 'Something went wrong.'} Start the game server (npm run dev, or npm start) and try again.`,
          () => this.exit(),
          () => void this.start(),
        ),
      );
    }
  }

  /** Leaves the online game screens (the server keeps the player's place for a while). */
  stop(): void {
    this.stopped = true;
    this.game?.stop();
    this.game = null;
    this.client?.close();
    this.client = null;
    this.banner.remove();
    this.leaveButton.remove();
    this.setUrlRoom(null);
  }

  private exit(): void {
    this.ui.onExit();
  }

  private send(message: Parameters<OnlineClient['send']>[0]): void {
    this.client?.send(message);
  }

  // -- the server speaks -------------------------------------------------------------------------------

  private onMessage(message: ServerMessage): void {
    if (this.stopped) return;
    switch (message.type) {
      case 'welcome':
        this.welcome = message;
        this.name = message.name;
        store(identityKey(window.location.search, 'name'), message.name);
        if (this.pendingCode) {
          const code = this.pendingCode;
          this.pendingCode = null;
          this.mode = 'joining';
          this.showStatus('Joining…', `Looking for the game ${code}.`);
          this.send({ type: 'join_room', code });
        } else if (this.mode === 'connecting') {
          // If the player is already in a room, the server tells us right away; otherwise show the entry window.
          this.mode = 'entry';
          this.showEntry();
        }
        return;
      case 'room':
        this.room = message.room;
        this.setUrlRoom(message.room.code);
        this.onRoom(message.room);
        return;
      case 'game_start':
        this.startGame(message);
        return;
      case 'left_room':
        this.game?.stop();
        this.game = null;
        this.ui.hud.replaceChildren();
        this.leaveButton.remove();
        this.room = null;
        this.ranking = null;
        this.setUrlRoom(null);
        this.mode = 'entry';
        this.showEntry();
        return;
      case 'error':
        if (message.code === 'no_such_room') {
          this.entryMessage = message.message;
          this.mode = 'entry';
          this.setUrlRoom(null);
          this.showEntry();
        } else if (message.code !== 'illegal_action') {
          this.toast(message.message);
        }
        return;
      case 'batch':
        return;
    }
  }

  private onStatus(status: ConnectionStatus): void {
    if (this.stopped) return;
    if (status === 'reconnecting') {
      this.banner.textContent = 'Connection lost. Trying to reconnect…';
      this.ui.overlay.parentElement?.append(this.banner);
    } else if (status === 'open') {
      this.banner.remove();
    } else if (status === 'replaced') {
      this.banner.remove();
      this.game?.stop();
      this.game = null;
      this.ui.hud.replaceChildren();
      this.leaveButton.remove();
      this.ui.overlay.replaceChildren(
        onlineStatusScreen(
          'Playing in another tab',
          'You opened the game in another tab or window, and it took over. Use that one, or play here instead.',
          () => this.exit(),
          () => window.location.reload(),
          'Play here',
        ),
      );
    } else if (status === 'outdated') {
      this.banner.remove();
      this.game?.stop();
      this.game = null;
      this.ui.overlay.replaceChildren(
        onlineStatusScreen('Please reload', 'The game was updated. Reload the page to play.', () => this.exit(), () => window.location.reload(), 'Reload'),
      );
    }
  }

  private onRoom(room: RoomInfo): void {
    if (room.phase === 'lobby') {
      if (this.game) {
        this.game.stop();
        this.game = null;
        this.ui.hud.replaceChildren();
        this.leaveButton.remove();
      }
      this.ranking = null;
      this.mode = 'lobby';
      this.pickShown = null;
      this.draft = [];
      this.showLobby(room);
    } else if (room.phase === 'picking') {
      this.mode = 'picking';
      this.showPicking(room);
    } else if (this.mode === 'game') {
      // The room changed during or after a game (the host changed, someone left): keep the result up to date.
      if (this.ranking) this.showResult(this.ranking);
    } else {
      this.mode = 'joining';
      this.showStatus('Joining the game…', 'The game is already running.');
    }
  }

  private startGame(message: Extract<ServerMessage, { type: 'game_start' }>): void {
    const map = this.welcome?.maps.find((m) => m.id === message.mapId);
    if (!map || !this.client || !this.welcome) {
      this.toast('The server sent a game with a map this page does not know.');
      return;
    }
    this.game?.stop();
    this.ranking = null;
    this.pickShown = null;
    this.draft = [];
    this.ui.overlay.replaceChildren();
    const link = remoteLink(this.client, message, map, this.welcome.dev);
    this.mode = 'game';
    this.game = this.ui.makeGame(link, (ranking) => this.showResult(ranking));
    this.ui.overlay.parentElement?.append(this.leaveButton);
  }

  // -- windows ------------------------------------------------------------------------------------------

  private showStatus(title: string, text: string): void {
    this.ui.overlay.replaceChildren(onlineStatusScreen(title, text, () => this.exit()));
  }

  private showEntry(): void {
    const message = this.entryMessage;
    this.entryMessage = null;
    this.leaveButton.remove();
    this.ui.overlay.replaceChildren(
      onlineEntryScreen({
        name: this.name,
        code: '',
        message,
        onCreate: (name) => {
          this.rename(name);
          this.send({ type: 'create_room' });
        },
        onJoin: (name, code) => {
          this.rename(name);
          this.send({ type: 'join_room', code });
        },
        onBack: () => this.exit(),
      }),
    );
  }

  private rename(name: string): void {
    const clean = name.trim();
    if (clean && clean !== this.name) {
      this.name = clean;
      store(identityKey(window.location.search, 'name'), clean);
      this.client?.setName(clean);
    }
  }

  private showLobby(room: RoomInfo): void {
    const me = this.welcome?.playerId ?? '';
    const share = new URL(window.location.href);
    share.search = '';
    share.searchParams.set('room', room.code);
    this.ui.overlay.replaceChildren(
      lobbyScreen({
        room,
        me,
        maps: this.welcome?.maps ?? [],
        shareUrl: share.toString(),
        setMap: (mapId) => this.send({ type: 'set_map', mapId }),
        setSettings: (settings) => this.send({ type: 'set_settings', settings }),
        setSeat: (character, seat) => this.send({ type: 'set_seat', character, seat }),
        sit: (character) => this.send({ type: 'sit', character }),
        stand: () => this.send({ type: 'stand' }),
        start: () => this.send({ type: 'start_game' }),
        leave: () => this.send({ type: 'leave_room' }),
      }),
    );
  }

  /** The room is choosing starting items: a window to choose for a player, a waiting window for the others. */
  private showPicking(room: RoomInfo): void {
    const me = this.welcome?.playerId ?? '';
    const picking = room.picking;
    if (!picking) return;
    const mySeat = CHARACTERS.find((c) => {
      const seat = room.seats[c];
      return seat.kind === 'human' && seat.playerId === me;
    });
    const map = this.welcome?.maps.find((m) => m.id === room.mapId);
    const ready = picking.ready.includes(me);
    if (mySeat && !ready && map) {
      // The window stays as it is while the others finish (it keeps what the player has chosen).
      if (this.pickShown === 'select') return;
      this.pickShown = 'select';
      this.ui.overlay.replaceChildren(
        itemSelectScreen({
          character: mySeat,
          items: map.items,
          count: picking.count,
          seconds: picking.secondsLeft,
          initial: this.draft,
          doneLabel: 'Ready',
          onChange: (items) => {
            this.draft = items;
            this.send({ type: 'start_items', items, done: false });
          },
          onDone: (items) => {
            this.draft = items;
            this.send({ type: 'start_items', items, done: true });
          },
        }),
      );
      return;
    }
    this.pickShown = 'wait';
    const still = CHARACTERS.flatMap((c) => {
      const seat = room.seats[c];
      if (seat.kind !== 'human' || picking.ready.includes(seat.playerId)) return [];
      return [room.members.find((m) => m.playerId === seat.playerId)?.name ?? c];
    });
    this.ui.overlay.replaceChildren(
      pickingWaitScreen(
        ready ? 'Waiting for the others' : 'Players are choosing their items',
        still.length > 0
          ? `Choices stay secret until the game starts. Still choosing: ${still.join(', ')}.`
          : 'Starting the game…',
        picking.secondsLeft,
        () => this.send({ type: 'leave_room' }),
      ),
    );
  }

  private showResult(ranking: readonly PlayerSetup[]): void {
    this.ranking = ranking;
    const room = this.room;
    const names: Partial<Record<Character, string>> = {};
    if (room) {
      for (const [character, seat] of Object.entries(room.seats) as [Character, RoomInfo['seats'][Character]][]) {
        if (seat.kind === 'human') names[character] = room.members.find((m) => m.playerId === seat.playerId)?.name;
      }
    }
    this.leaveButton.remove();
    this.ui.overlay.replaceChildren(
      onlineResultScreen(
        ranking,
        names,
        room?.hostId === this.welcome?.playerId,
        () => this.send({ type: 'back_to_lobby' }),
        () => this.send({ type: 'leave_room' }),
      ),
    );
  }

  private toast(text: string): void {
    const note = document.createElement('div');
    note.className = 'toast';
    note.textContent = text;
    this.ui.overlay.parentElement?.append(note);
    setTimeout(() => note.remove(), 4000);
  }

  /** Puts the room code in the page address (so a reload comes back to the room), or takes it out. */
  private setUrlRoom(code: string | null): void {
    try {
      const url = new URL(window.location.href);
      if (code) url.searchParams.set('room', code);
      else url.searchParams.delete('room');
      window.history.replaceState(null, '', url);
    } catch {
      // the address bar is not changed: nothing else depends on it
    }
  }
}
