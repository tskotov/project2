import { fromSnapshot, type Action, type Character, type MapDef } from '../../rules/index.js';
import type { ServerMessage } from '../../protocol/index.js';
import type { GameLink } from './link.js';
import type { OnlineClient } from './online.js';

/** The host gives a person this long for each bonus item (see `HostOptions.pickMs`). */
const BONUS_SECONDS = 10;

type GameStart = Extract<ServerMessage, { type: 'game_start' }>;

/** A game on the server, as seen from this page. The server decides everything; this only passes messages. */
export function remoteLink(client: OnlineClient, start: GameStart, map: MapDef, dev: boolean): GameLink {
  const listeners: (() => void)[] = [];
  return {
    initial: fromSnapshot(map, start.state),
    initialSeq: start.seq,
    controls: new Set<Character>(start.controls),
    dev,
    bonusSeconds: BONUS_SECONDS,
    send(action: Action): void {
      client.send({ type: 'action', action });
    },
    ack(seq: number): void {
      client.send({ type: 'ack', seq });
    },
    onBatch(listener) {
      const off = client.listen((message) => {
        if (message.type === 'batch') listener(message);
      });
      listeners.push(off);
      return off;
    },
    onError(listener) {
      const off = client.listen((message) => {
        if (message.type === 'error' && message.code === 'illegal_action') listener(message.message);
      });
      listeners.push(off);
      return off;
    },
    close() {
      for (const off of listeners.splice(0)) off();
    },
  };
}
