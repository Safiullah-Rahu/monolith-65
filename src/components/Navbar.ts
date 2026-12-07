import { BRAND, CHAPTERS } from '../config/product';
import type { ScrollEngine } from '../core/ScrollEngine';
import { Drawer } from './Drawer';
import { esc } from './format';
import { icons } from './icons';

/** Chapters shown as navbar links (the hero is the logo). */
const LINKS = CHAPTERS.slice(1);

export function renderNavbar(): string {
  return `
    <header class="nav" data-interactive>
      <div class="nav__inner">
        <a class="nav__brand" href="#hero" data-nav="hero" aria-label="${esc(BRAND.full)}, back to top">
          ${icons.mark}<span class="nav__word">${esc(BRAND.name)}</span><span class="nav__model mono">// ${esc(BRAND.model)}</span>
        </a>
        <nav class="nav__links" aria-label="Sections">
          <ul>
            ${LINKS.map(
              (c) => `<li><a href="#${c.id}" data-nav="${c.id}" data-chapter-link="${CHAPTERS.indexOf(c)}"><span class="nav__dot" aria-hidden="true"></span>${esc(c.label)}</a></li>`,
            ).join('')}
          </ul>
        </nav>
        <div class="nav__actions">
          <button type="button" class="nav__sound" data-sound-toggle aria-pressed="false" aria-label="Keystroke sound off. Turn on">
            <span class="nav__sound-icon">${icons.soundOff}</span><span class="nav__sound-label">Sound</span>
          </button>
          <button type="button" class="nav__bag" data-open-bag aria-label="Open bag, 0 items">
            ${icons.bag}<span>Bag (<span data-bag-count>0</span>)</span>
          </button>
          <button type="button" class="nav__menu" data-open-menu aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">${icons.menu}</button>
        </div>
      </div>
    </header>`;
}

const MENU_INNER = `
  <div class="drawer__head">
    <h2 id="mobile-menu-title" class="drawer__title">Menu</h2>
    <button type="button" class="icon-btn" data-close aria-label="Close menu">${icons.close}</button>
  </div>
  <nav class="mobile-menu" aria-label="Sections">
    <ol>
      ${CHAPTERS.map(
        (c, i) => `<li><a href="#${c.id}" data-nav="${c.id}" data-chapter-link="${i}"><span class="mono">${c.index}</span>${esc(c.title)}</a></li>`,
      ).join('')}
    </ol>
  </nav>
  <div class="mobile-menu__foot">
    <button type="button" class="btn btn--ghost" data-sound-toggle aria-pressed="false">${icons.soundOff}<span>Keystroke sound</span></button>
  </div>`;

/**
 * Fixed header: brand, chapter links with an active dot, sound toggle and the
 * always-visible Bag button. Below 768px the links move into a drawer.
 */
export class Navbar {
  private readonly header: HTMLElement;
  private readonly links: HTMLAnchorElement[];
  private readonly count: HTMLElement;
  private readonly bagButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  readonly menu: Drawer;
  private active = -1;
  private scrolled = false;

  constructor(root: HTMLElement, scroll: ScrollEngine, host: HTMLElement) {
    this.header = root.querySelector<HTMLElement>('.nav')!;
    this.count = this.header.querySelector<HTMLElement>('[data-bag-count]')!;
    this.bagButton = this.header.querySelector<HTMLButtonElement>('[data-open-bag]')!;
    this.menuButton = this.header.querySelector<HTMLButtonElement>('[data-open-menu]')!;
    this.menu = new Drawer(host, 'mobile-menu', 'mobile-menu-title', MENU_INNER, scroll, 'left');
    this.links = [
      ...Array.from(this.header.querySelectorAll<HTMLAnchorElement>('[data-chapter-link]')),
      ...Array.from(this.menu.panel.querySelectorAll<HTMLAnchorElement>('[data-chapter-link]')),
    ];
    this.menuButton.addEventListener('click', () => {
      this.menu.open();
      this.menuButton.setAttribute('aria-expanded', 'true');
    });
    this.menu.root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-nav], [data-close]')) {
        this.menu.close();
        this.menuButton.setAttribute('aria-expanded', 'false');
      }
    });
  }

  get height(): number {
    return this.header.offsetHeight;
  }

  setActive(index: number): void {
    if (index === this.active) return;
    this.active = index;
    for (const a of this.links) {
      const on = Number(a.dataset.chapterLink) === index;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
  }

  setScrolled(scrolled: boolean): void {
    if (scrolled === this.scrolled) return;
    this.scrolled = scrolled;
    this.header.classList.toggle('is-scrolled', scrolled);
  }

  setBagCount(count: number, bump: boolean): void {
    this.count.textContent = String(count);
    this.bagButton.setAttribute('aria-label', `Open bag, ${count} ${count === 1 ? 'item' : 'items'}`);
    if (bump) {
      this.bagButton.classList.remove('is-bumped');
      void this.bagButton.offsetWidth;
      this.bagButton.classList.add('is-bumped');
    }
  }

  setSound(enabled: boolean): void {
    const buttons = [
      ...Array.from(this.header.querySelectorAll<HTMLButtonElement>('[data-sound-toggle]')),
      ...Array.from(this.menu.panel.querySelectorAll<HTMLButtonElement>('[data-sound-toggle]')),
    ];
    for (const b of buttons) {
      b.setAttribute('aria-pressed', String(enabled));
      b.classList.toggle('is-on', enabled);
      const icon = b.querySelector('svg');
      if (icon) icon.outerHTML = enabled ? icons.soundOn : icons.soundOff;
      if (b.closest('.nav')) b.setAttribute('aria-label', enabled ? 'Keystroke sound on. Turn off' : 'Keystroke sound off. Turn on');
    }
  }

  dispose(): void {
    this.menu.dispose();
  }
}
