import { BRAND, PRELOADER_LINES } from '../config/product';
import { esc, pad3 } from './format';

/**
 * Boot curtain: a monospace tolerance/switch-check counter (000 → 100) that
 * follows real boot steps, then lifts with a vertical clip-path reveal.
 */
export class Preloader {
  private readonly root: HTMLElement;
  private readonly count: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly log: HTMLElement;
  private displayed = 0;
  private target = 0;
  private raf = 0;
  private lastTime = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'preloader';
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-live', 'polite');
    this.root.innerHTML = `
      <div class="preloader__inner">
        <p class="preloader__brand">${esc(BRAND.full)}</p>
        <p class="preloader__count mono" aria-hidden="true"><span data-count>000</span><span class="preloader__of">/100</span></p>
        <div class="preloader__bar" aria-hidden="true"><span></span></div>
        <ul class="preloader__log mono"></ul>
        <span class="sr-only">Loading the 3D keyboard</span>
      </div>`;
    host.prepend(this.root);
    this.count = this.root.querySelector<HTMLElement>('[data-count]')!;
    this.bar = this.root.querySelector<HTMLElement>('.preloader__bar span')!;
    this.log = this.root.querySelector<HTMLElement>('.preloader__log')!;
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Raises the target percentage and logs a check line. */
  advance(percent: number, lineIndex: number): void {
    this.target = Math.max(this.target, Math.min(100, percent));
    const text = PRELOADER_LINES[lineIndex];
    if (text) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${esc(text)}</span><span class="preloader__ok">OK</span>`;
      this.log.appendChild(li);
      requestAnimationFrame(() => li.classList.add('is-in'));
    }
  }

  private tick = (time: number): void => {
    const dt = this.lastTime ? Math.min(0.1, (time - this.lastTime) / 1000) : 0.016;
    this.lastTime = time;
    // Ease toward the target but always keep counting a little so it never looks stalled.
    const step = Math.max(14 * dt, (this.target - this.displayed) * (1 - Math.exp(-5 * dt)));
    this.displayed = Math.min(this.target, this.displayed + step);
    this.count.textContent = pad3(this.displayed);
    this.bar.style.transform = `scaleX(${this.displayed / 100})`;
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Resolves once the counter reads 100 and the curtain has lifted. */
  async reveal(reducedMotion: boolean, onLift: () => void): Promise<void> {
    this.target = 100;
    await new Promise<void>((resolve) => {
      const check = (): void => {
        if (this.displayed >= 99.5) resolve();
        else window.setTimeout(check, 50);
      };
      check();
    });
    this.root.classList.add('is-lifting');
    onLift();
    await new Promise<void>((resolve) => window.setTimeout(resolve, reducedMotion ? 60 : 1150));
    this.dispose();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.root.remove();
  }
}
