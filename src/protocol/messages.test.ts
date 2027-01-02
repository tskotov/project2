import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, actionSchema } from './messages.js';

describe('the use_item action', () => {
  it('accepts a slot, with a square (the cannon) or a target player (Mud Puddle, Sticky Fingers)', () => {
    expect(actionSchema.safeParse({ type: 'use_item', slot: 0 }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'use_item', slot: 1, square: 7 }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'use_item', slot: 2, target: 'Jake' }).success).toBe(true);
  });

  it('rejects a target that is not a character, and unknown keys', () => {
    expect(actionSchema.safeParse({ type: 'use_item', slot: 0, target: 'Nobody' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'use_item', slot: 0, target: 3 }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'use_item', slot: 0, victim: 'Lila' }).success).toBe(false);
  });

  it('is version 4 of the protocol (the new items add events and a field of the game state)', () => {
    expect(PROTOCOL_VERSION).toBe(4);
  });
});
