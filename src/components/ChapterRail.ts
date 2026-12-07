import { CHAPTERS } from '../config/product';
import { esc } from './format';

export function renderChapterRail(): string {
  return `
    <nav class="rail" aria-label="Chapters">
      <div class="rail__track" aria-hidden="true"><span class="rail__fill"></span></div>
      <ol class="rail__list">
        ${CHAPTERS.map(
          (c, i) => `
          <li>
            <button type="button" class="rail__item" data-rail="${i}" aria-label="Chapter ${c.index}: ${esc(c.title)}">
              <span class="rail__index mono">${c.index}</span>
              <span class="rail__label">${esc(c.label)}</span>
              <span class="rail__dot" aria-hidden="true"></span>
            </button>
          </li>`,
        ).join('')}
      </ol>
    </nav>`;
}

/** Right-edge chapter navigation. Reads the same activeChapter as the navbar. */
export class ChapterRail {
  private readonly items: HTMLButtonElement[];
  private readonly fill: HTMLElement;
  private active = -1;

  constructor(root: HTMLElement, onSelect: (index: number) => void) {
    const rail = root.querySelector<HTMLElement>('.rail')!;
    this.items = Array.from(rail.querySelectorAll<HTMLButtonElement>('[data-rail]'));
    this.fill = rail.querySelector<HTMLElement>('.rail__fill')!;
    this.items.forEach((btn) => btn.addEventListener('click', () => onSelect(Number(btn.dataset.rail))));
  }

  setActive(index: number): void {
    if (index === this.active) return;
    this.active = index;
    this.items.forEach((btn, i) => {
      btn.classList.toggle('is-active', i === index);
      if (i === index) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
  }

  setProgress(progress: number): void {
    this.fill.style.transform = `scaleY(${progress.toFixed(4)})`;
  }
}
