import { esc } from './format';

/** Polite live-region toasts with an optional action button. */
export class Toaster {
  private readonly region: HTMLElement;
  private timer = 0;

  constructor(host: HTMLElement) {
    this.region = document.createElement('div');
    this.region.className = 'toast-region';
    this.region.setAttribute('role', 'status');
    this.region.setAttribute('aria-live', 'polite');
    host.appendChild(this.region);
  }

  show(message: string, action?: { label: string; run: () => void }): void {
    window.clearTimeout(this.timer);
    this.region.innerHTML = `<div class="toast"><span>${esc(message)}</span>${
      action ? `<button type="button" class="toast__action">${esc(action.label)}</button>` : ''
    }</div>`;
    const button = this.region.querySelector<HTMLButtonElement>('.toast__action');
    if (button && action) {
      button.addEventListener('click', () => {
        action.run();
        this.hide();
      });
    }
    requestAnimationFrame(() => this.region.firstElementChild?.classList.add('is-in'));
    this.timer = window.setTimeout(() => this.hide(), 3600);
  }

  hide(): void {
    const toast = this.region.firstElementChild;
    if (!toast) return;
    toast.classList.remove('is-in');
    window.setTimeout(() => {
      if (this.region.firstElementChild === toast) this.region.innerHTML = '';
    }, 300);
  }

  dispose(): void {
    window.clearTimeout(this.timer);
    this.region.remove();
  }
}
