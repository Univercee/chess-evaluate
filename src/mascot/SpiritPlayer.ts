import { SpiritState, type Emotion, type PokeKind } from './spiritModel';
import { createSpiritRenderer, type SpiritRenderer } from './spiritRender';

/**
 * Runs the spirit in a box: one requestAnimationFrame loop (no React render per frame), only while the
 * box is on screen and the tab visible. With reduced motion there is no loop: the emotion's still
 * pose is drawn once per change. The pointer anywhere on the page steers his gaze (and irritates him
 * when it comes close); a press on him is a poke (taken on the window: the box lets the pointer through, as
 * it spills over what is around it).
 */
export class SpiritPlayer {
  private state = new SpiritState();
  private renderer: SpiritRenderer;
  private frameId = 0;
  private last = 0;
  private onScreen = false;
  private reduced: boolean;
  private client: { x: number; y: number } | null = null;
  private observer: IntersectionObserver | null = null;

  /** Told of each poke: whether it made him furious */
  onPoke: ((kind: PokeKind) => void) | null = null;

  constructor(private box: HTMLElement, cssSize: number, reduced: boolean) {
    this.reduced = reduced;
    this.renderer = createSpiritRenderer(box, cssSize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown, { passive: true });
    document.addEventListener('visibilitychange', this.sync);
    if (typeof IntersectionObserver === 'function') {
      this.observer = new IntersectionObserver((entries) => {
        this.onScreen = entries[entries.length - 1].isIntersecting;
        this.sync();
      });
      this.observer.observe(box);
    } else {
      this.onScreen = true;
    }
    this.drawStill();
    this.sync();
  }

  setEmotion(emotion: Emotion, again = false) {
    this.state.setEmotion(emotion, again);
    if (this.reduced) this.drawStill();
  }

  setReduced(reduced: boolean) {
    this.reduced = reduced;
    this.drawStill();
    this.sync();
  }

  destroy() {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.observer?.disconnect();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    document.removeEventListener('visibilitychange', this.sync);
    this.renderer.destroy();
  }

  private drawStill() {
    if (!this.reduced) return;
    this.state.update(0, true);
    this.renderer.draw(this.state, true);
  }

  private sync = () => {
    const run = this.onScreen && !this.reduced && document.visibilityState === 'visible';
    if (run && !this.frameId) {
      this.last = performance.now();
      this.frameId = requestAnimationFrame(this.frame);
    } else if (!run && this.frameId) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }
  };

  private frame = (now: number) => {
    const dt = Math.min(1 / 30, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.client) {
      const [x, y] = this.toUnits(this.client.x, this.client.y);
      this.state.pointAt(x, y);
      this.client = null;
    }
    this.state.update(dt, false);
    this.renderer.draw(this.state, false);
    this.frameId = requestAnimationFrame(this.frame);
  };

  private toUnits(clientX: number, clientY: number): [number, number] {
    const r = this.box.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2];
  }

  private onPointerMove = (e: PointerEvent) => {
    this.client = { x: e.clientX, y: e.clientY };
  };

  private onPointerDown = (e: PointerEvent) => {
    const [x, y] = this.toUnits(e.clientX, e.clientY);
    if (!this.state.hits(x, y)) return;
    const kind = this.state.poke();
    if (this.reduced) this.drawStill();
    this.onPoke?.(kind);
  };
}
