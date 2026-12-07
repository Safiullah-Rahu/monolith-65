import Lenis from 'lenis';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * Lenis smooth scroll synced with GSAP ScrollTrigger, or native scrolling for
 * reduced motion. Driven by the shared GSAP ticker (autoRaf off).
 */
export class ScrollEngine {
  private lenis: Lenis | null = null;
  private lastY = 0;
  private nativeVelocity = 0;
  private stopCount = 0;

  constructor(reducedMotion: boolean) {
    if (!reducedMotion) {
      this.lenis = new Lenis({
        lerp: 0.09,
        wheelMultiplier: 0.9,
        smoothWheel: true,
        syncTouch: false,
        autoRaf: false,
      });
      this.lenis.on('scroll', ScrollTrigger.update);
    } else {
      window.addEventListener('scroll', ScrollTrigger.update, { passive: true });
    }
    this.lastY = window.scrollY;
  }

  get smooth(): boolean {
    return this.lenis !== null;
  }

  get y(): number {
    return this.lenis ? this.lenis.scroll : window.scrollY;
  }

  get velocity(): number {
    return this.lenis ? this.lenis.velocity : this.nativeVelocity;
  }

  get limit(): number {
    return this.lenis ? this.lenis.limit : document.documentElement.scrollHeight - window.innerHeight;
  }

  raf(timeMs: number): void {
    if (this.lenis) {
      this.lenis.raf(timeMs);
      return;
    }
    const y = window.scrollY;
    this.nativeVelocity = y - this.lastY;
    this.lastY = y;
  }

  /** Scrolls to an absolute position (already offset for the header). */
  scrollTo(top: number, immediate = false): void {
    const clamped = Math.max(0, Math.min(top, this.limit));
    if (this.lenis) {
      this.lenis.scrollTo(clamped, { immediate, force: true, duration: 1.5, easing: (t) => 1 - Math.pow(1 - t, 4) });
      return;
    }
    window.scrollTo({ top: clamped, behavior: 'auto' });
  }

  /** Nested stop/start: drawers and the preloader can each hold scrolling. */
  stop(): void {
    this.stopCount++;
    this.lenis?.stop();
  }

  start(): void {
    this.stopCount = Math.max(0, this.stopCount - 1);
    if (this.stopCount === 0) this.lenis?.start();
  }

  resize(): void {
    this.lenis?.resize();
  }

  destroy(): void {
    if (!this.lenis) window.removeEventListener('scroll', ScrollTrigger.update);
    this.lenis?.destroy();
    this.lenis = null;
  }
}
