import type { ScrollEngine } from '../core/ScrollEngine';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';

let openCount = 0;

/**
 * Slide-over dialog shell: overlay, focus trap, Escape to close, focus
 * restore, and scroll lock (Lenis stopped while open).
 */
export class Drawer {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  private returnFocus: HTMLElement | null = null;
  private isOpen = false;
  private closeTimer = 0;
  private readonly listeners: (() => void)[] = [];

  constructor(
    host: HTMLElement,
    id: string,
    labelledBy: string,
    inner: string,
    private readonly scroll: ScrollEngine,
    side: 'right' | 'left' = 'right',
  ) {
    this.root = document.createElement('div');
    this.root.className = `drawer-root drawer-root--${side}`;
    this.root.id = id;
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="drawer-overlay" data-close></div>
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="${labelledBy}" tabindex="-1">${inner}</aside>`;
    host.appendChild(this.root);
    this.panel = this.root.querySelector<HTMLElement>('.drawer')!;

    const onClick = (e: MouseEvent): void => {
      if ((e.target as HTMLElement).closest('[data-close]')) this.close();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Tab') {
        this.trap(e);
      }
    };
    this.root.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    this.listeners.push(() => this.root.removeEventListener('click', onClick));
    this.listeners.push(() => document.removeEventListener('keydown', onKey));
  }

  get opened(): boolean {
    return this.isOpen;
  }

  open(): void {
    if (this.isOpen) return;
    window.clearTimeout(this.closeTimer);
    this.isOpen = true;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.root.hidden = false;
    if (openCount === 0) this.scroll.stop();
    openCount++;
    document.documentElement.classList.add('drawer-open');
    requestAnimationFrame(() => {
      this.root.classList.add('is-open');
      const first = this.panel.querySelector<HTMLElement>('[data-autofocus]') ?? this.panel;
      first.focus({ preventScroll: true });
    });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('is-open');
    openCount = Math.max(0, openCount - 1);
    if (openCount === 0) {
      document.documentElement.classList.remove('drawer-open');
      this.scroll.start();
    }
    this.closeTimer = window.setTimeout(() => {
      this.root.hidden = true;
    }, 420);
    this.returnFocus?.focus({ preventScroll: true });
  }

  private trap(e: KeyboardEvent): void {
    const items = Array.from(this.panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === this.panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  dispose(): void {
    window.clearTimeout(this.closeTimer);
    if (this.isOpen) {
      openCount = Math.max(0, openCount - 1);
      if (openCount === 0) {
        document.documentElement.classList.remove('drawer-open');
        this.scroll.start();
      }
    }
    this.listeners.splice(0).forEach((fn) => fn());
    this.root.remove();
  }
}
