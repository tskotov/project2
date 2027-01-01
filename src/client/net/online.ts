import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../../protocol/index.js';

/**
 * - connecting: opening the connection for the first time
 * - open: connected and welcomed
 * - reconnecting: the connection dropped, trying again (the game on the server goes on without us)
 * - outdated: the server speaks a newer protocol: the page has to be reloaded
 * - replaced: the same player opened the game in another tab, which took over (this tab does not fight for it)
 * - closed: closed on purpose
 */
export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'outdated' | 'replaced' | 'closed';

type Welcome = Extract<ServerMessage, { type: 'welcome' }>;

const RETRY_MS = [500, 1000, 2000, 4000, 8000];
/** How long to wait for the `pong` after the page comes back. */
const PONG_WAIT_MS = 4000;

/** Where the game server is: the same address as this page (Vite passes /ws on to the server in development). */
export function serverUrl(location: { protocol: string; host: string; search: string }): string {
  const override = new URLSearchParams(location.search).get('server');
  if (override) return override;
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
}

/**
 * The connection from the page to the game server. It says hello with the player's token, so after a drop
 * (or a reload) the server puts the player back where they were. After the first successful connection it
 * reconnects by itself.
 */
export class OnlineClient {
  private socket: WebSocket | null = null;
  private status: ConnectionStatus = 'connecting';
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closedOnPurpose = false;
  private welcomed = false;
  private readonly messageListeners = new Set<(message: ServerMessage) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  /** Waiting for the `pong` that says the connection is alive (see `checkAlive`). */
  private pongTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly url: string,
    private readonly identity: { readonly token: string; name: string },
  ) {
    // A phone that sleeps (or loses the network) often leaves the socket looking open while it is dead,
    // and waits for the back-off timer when it knows it is closed: when the page is back, look at once.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onBack);
      window.addEventListener('online', this.onBack);
      window.addEventListener('pageshow', this.onBack);
    }
  }

  private readonly onBack = (): void => {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.checkAlive();
  };

  /**
   * Makes sure the connection works. If the socket is closed, reconnects now instead of waiting for the next
   * retry. If it looks open, asks the server `ping` and reconnects when no `pong` comes back in time.
   */
  private checkAlive(): void {
    if (this.closedOnPurpose || !this.welcomed) return;
    const socket = this.socket;
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
      this.reopenNow();
      return;
    }
    if (socket.readyState !== WebSocket.OPEN || this.pongTimer) return;
    this.send({ type: 'ping' });
    this.pongTimer = setTimeout(() => {
      this.pongTimer = null;
      if (this.socket === socket) this.reopenNow();
    }, PONG_WAIT_MS);
  }

  /** Drops the current socket (if any) and connects again right away. */
  private reopenNow(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = null;
    const old = this.socket;
    this.socket = null; // its "close" is then ignored
    old?.close();
    this.attempt = 0;
    this.setStatus('reconnecting');
    this.open();
  }

  get currentStatus(): ConnectionStatus {
    return this.status;
  }

  /**
   * Connects. Resolves with the welcome when the server answers; rejects if it cannot be reached (nothing
   * keeps trying then). After a success a dropped connection is reopened automatically.
   */
  connect(): Promise<Welcome> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const off = this.listen((message) => {
        if (message.type === 'welcome' && !settled) {
          settled = true;
          off();
          resolve(message);
        }
      });
      this.open((reason) => {
        if (settled) return;
        settled = true;
        off();
        this.closedOnPurpose = true;
        reject(new Error(reason));
      });
    });
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  /** Listens for messages of the server. Returns a function that stops listening. */
  listen(listener: (message: ServerMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  setName(name: string): void {
    this.identity.name = name;
    this.send({ type: 'set_name', name });
  }

  /** Closes for good (no reconnecting). The server keeps the player's place for a while. */
  close(): void {
    this.closedOnPurpose = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onBack);
      window.removeEventListener('online', this.onBack);
      window.removeEventListener('pageshow', this.onBack);
    }
    this.socket?.close();
    this.setStatus('closed');
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }

  private open(onFirstFailure?: (reason: string) => void): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      onFirstFailure?.('The server address is not valid.');
      return;
    }
    this.socket = socket;
    socket.addEventListener('open', () => {
      socket.send(
        JSON.stringify({
          type: 'hello',
          protocol: PROTOCOL_VERSION,
          token: this.identity.token,
          name: this.identity.name,
        } satisfies ClientMessage),
      );
    });
    socket.addEventListener('message', (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === 'pong' && this.pongTimer) {
        clearTimeout(this.pongTimer);
        this.pongTimer = null;
      }
      if (message.type === 'welcome') {
        this.welcomed = true;
        this.attempt = 0;
        this.setStatus('open');
      }
      if (message.type === 'error' && message.code === 'protocol_mismatch') {
        this.closedOnPurpose = true;
        this.setStatus('outdated');
      }
      for (const listener of [...this.messageListeners]) listener(message);
    });
    socket.addEventListener('close', (event) => {
      if (this.socket !== socket) return;
      if (event.reason === 'replaced') {
        this.closedOnPurpose = true;
        this.setStatus('replaced');
        return;
      }
      if (this.closedOnPurpose) {
        if (this.status !== 'outdated' && this.status !== 'replaced') this.setStatus('closed');
        return;
      }
      if (!this.welcomed) {
        onFirstFailure?.('Cannot reach the game server.');
        return;
      }
      this.setStatus('reconnecting');
      const wait = RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)] ?? 8000;
      this.retry = setTimeout(() => this.open(), wait);
    });
    socket.addEventListener('error', () => undefined); // "close" follows
  }
}
