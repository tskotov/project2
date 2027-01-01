/**
 * Finger gestures on the board canvas: a tap, dragging one finger (moves the view when it is zoomed in) and
 * pinching with two fingers (zoom). The mouse is not handled here: it keeps its own hover and click.
 */
export interface TouchHandlers {
  /** A finger touched the board and lifted without moving. */
  readonly onTap: (event: PointerEvent) => void;
  /** The view moves by `dx`, `dy` pixels (one finger dragging, or the middle of a pinch moving). */
  readonly onPan: (dx: number, dy: number) => void;
  /** The fingers of a pinch moved by `factor` (1 = no change) around the screen point `x`, `y`. */
  readonly onZoom: (factor: number, x: number, y: number) => void;
}

/** How far a finger may move and still count as a tap, in pixels. */
const TAP_SLOP = 10;

export function attachTouch(canvas: HTMLElement, handlers: TouchHandlers): () => void {
  const fingers = new Map<number, { x: number; y: number }>();
  let startX = 0;
  let startY = 0;
  let moved = false;
  let pinched = false;

  const spread = (): number => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const middle = (): { x: number; y: number } => {
    const [a, b] = [...fingers.values()];
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 0, y: 0 };
  };

  const down = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 1) {
      startX = event.clientX;
      startY = event.clientY;
      moved = false;
      pinched = false;
    } else {
      pinched = true;
    }
  };

  const move = (event: PointerEvent): void => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    if (fingers.size >= 2) {
      const before = spread();
      const midBefore = middle();
      finger.x = event.clientX;
      finger.y = event.clientY;
      const after = spread();
      const midAfter = middle();
      if (before > 0 && after > 0) handlers.onZoom(after / before, midAfter.x, midAfter.y);
      handlers.onPan(midAfter.x - midBefore.x, midAfter.y - midBefore.y);
      return;
    }
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) <= TAP_SLOP) return;
    moved = true;
    handlers.onPan(dx, dy);
  };

  const up = (event: PointerEvent): void => {
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size === 0 && !moved && !pinched && event.type === 'pointerup') handlers.onTap(event);
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  };
}

/** The main way to point is a finger (a phone or tablet), not a mouse. */
export function isTouchScreen(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}
