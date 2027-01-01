import type { ServerMessage } from '../protocol/index.js';
import type { Connection } from './room.js';
import type { Timers } from './gameHost.js';

/** A clock for tests: time only moves when the test says so. */
export class FakeClock implements Timers {
  private time = 0;
  private nextId = 1;
  private readonly tasks = new Map<number, { at: number; run: () => void }>();

  after(ms: number, run: () => void): () => void {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.time + ms, run });
    return () => {
      this.tasks.delete(id);
    };
  }

  now(): number {
    return this.time;
  }

  get pending(): number {
    return this.tasks.size;
  }

  /** Moves time forward and runs what is due, in order (including what that schedules). */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      let nextId: number | null = null;
      let nextAt = Infinity;
      for (const [id, task] of this.tasks) {
        if (task.at <= end && task.at < nextAt) {
          nextAt = task.at;
          nextId = id;
        }
      }
      if (nextId === null) break;
      const task = this.tasks.get(nextId);
      this.tasks.delete(nextId);
      this.time = Math.max(this.time, nextAt);
      task?.run();
    }
    this.time = end;
  }
}

/** A connection that keeps what it was sent. */
export class FakeConnection implements Connection {
  readonly received: ServerMessage[] = [];
  closed: string | null = null;

  send(message: ServerMessage): void {
    this.received.push(message);
  }

  close(reason = 'closed'): void {
    this.closed = reason;
  }

  of<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.received.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.of(type).at(-1);
  }
}
