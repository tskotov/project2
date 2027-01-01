import { describe, expect, it } from 'vitest';
import { attachTouch } from './boardTouch.js';

/** A canvas that only records listeners; the tests send it pointer events by hand. */
function fakeCanvas() {
  const listeners = new Map<string, (event: PointerEvent) => void>();
  return {
    canvas: {
      addEventListener: (type: string, fn: (event: PointerEvent) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
      setPointerCapture: () => undefined,
    } as unknown as HTMLElement,
    fire(type: string, id: number, x: number, y: number, pointerType = 'touch') {
      listeners.get(type)?.({ type, pointerId: id, clientX: x, clientY: y, pointerType } as PointerEvent);
    },
    count: () => listeners.size,
  };
}

function setup() {
  const fake = fakeCanvas();
  const taps: [number, number][] = [];
  const pans: [number, number][] = [];
  const zooms: [number, number, number][] = [];
  const off = attachTouch(fake.canvas, {
    onTap: (e) => taps.push([e.clientX, e.clientY]),
    onPan: (dx, dy) => pans.push([dx, dy]),
    onZoom: (f, x, y) => zooms.push([f, x, y]),
  });
  return { fake, taps, pans, zooms, off };
}

describe('attachTouch', () => {
  it('a finger that lifts without moving is a tap', () => {
    const { fake, taps, pans } = setup();
    fake.fire('pointerdown', 1, 50, 60);
    fake.fire('pointerup', 1, 50, 60);
    expect(taps).toEqual([[50, 60]]);
    expect(pans).toEqual([]);
  });

  it('a tiny wobble is still a tap, a real drag is a pan and not a tap', () => {
    const wobble = setup();
    wobble.fake.fire('pointerdown', 1, 50, 60);
    wobble.fake.fire('pointermove', 1, 54, 63);
    wobble.fake.fire('pointerup', 1, 54, 63);
    expect(wobble.taps).toHaveLength(1);
    expect(wobble.pans).toEqual([]);

    const drag = setup();
    drag.fake.fire('pointerdown', 1, 50, 60);
    drag.fake.fire('pointermove', 1, 70, 60);
    drag.fake.fire('pointermove', 1, 90, 80);
    drag.fake.fire('pointerup', 1, 90, 80);
    expect(drag.taps).toHaveLength(0);
    // The first move past the tap limit and the next one are reported as they came.
    expect(drag.pans).toEqual([
      [20, 0],
      [20, 20],
    ]);
  });

  it('two fingers spreading apart zoom in, and never end in a tap', () => {
    const { fake, taps, zooms } = setup();
    fake.fire('pointerdown', 1, 100, 100);
    fake.fire('pointerdown', 2, 200, 100);
    fake.fire('pointermove', 2, 300, 100); // the gap goes from 100 to 200
    expect(zooms).toHaveLength(1);
    expect(zooms[0]?.[0]).toBeCloseTo(2);
    fake.fire('pointerup', 2, 300, 100);
    fake.fire('pointerup', 1, 100, 100);
    expect(taps).toHaveLength(0);
  });

  it('ignores the mouse', () => {
    const { fake, taps } = setup();
    fake.fire('pointerdown', 1, 5, 5, 'mouse');
    fake.fire('pointerup', 1, 5, 5, 'mouse');
    expect(taps).toHaveLength(0);
  });

  it('stops listening when detached', () => {
    const { fake, off } = setup();
    expect(fake.count()).toBe(4);
    off();
    expect(fake.count()).toBe(0);
  });
});
