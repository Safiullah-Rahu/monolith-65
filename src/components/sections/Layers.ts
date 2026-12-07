import { ENGINEERING_CARDS, type HighlightKey } from '../../config/product';
import { esc } from '../format';
import type { KeyboardModel } from '../../webgl/KeyboardModel';

export function renderLayers(): string {
  return `
    <section id="layers" class="chapter chapter--layers" aria-labelledby="layers-title">
      <div class="layers__col">
        <div class="layers__head scrim scrim--right">
          <p class="eyebrow"><span class="mono">02</span> Exploded gasket stack</p>
          <h2 id="layers-title" class="h2">Six layers of acoustic engineering.</h2>
          <p class="body">Each layer is tuned on its own and then pressed together on silicone. Hover or tap a card to find it in the stack.</p>
        </div>
        <ol class="eng-cards">
          ${ENGINEERING_CARDS.map(
            (c) => `
            <li class="eng-card glass" data-highlight="${c.highlight}" data-layer="${c.layer}">
              <button type="button" class="eng-card__hit" aria-pressed="false" aria-describedby="eng-${c.index}">
                <span class="eng-card__index mono">${c.index}</span>
                <span class="eng-card__title">${esc(c.title)}</span>
                <span class="eng-card__state mono" aria-hidden="true">Locate</span>
              </button>
              <p id="eng-${c.index}" class="eng-card__body">${esc(c.body)}</p>
              <p class="eng-card__stat mono">${esc(c.stat)}</p>
            </li>`,
          ).join('')}
        </ol>
      </div>
    </section>`;
}

/** Card hover/focus highlights a layer in 3D; click pins it (touch friendly). */
export function bindLayers(root: HTMLElement, model: KeyboardModel | null, onLayer: (layer: string | null) => void): () => void {
  const cards = Array.from(root.querySelectorAll<HTMLElement>('.eng-card'));
  let pinned: HTMLElement | null = null;
  let hovered: HTMLElement | null = null;

  const apply = (): void => {
    const card = hovered ?? pinned;
    const key = (card?.dataset.highlight as HighlightKey | undefined) ?? null;
    model?.setHighlight(key);
    onLayer(card?.dataset.layer ?? null);
    for (const c of cards) {
      const on = c === card;
      c.classList.toggle('is-active', on);
      c.querySelector('.eng-card__hit')?.setAttribute('aria-pressed', String(c === pinned));
      const state = c.querySelector('.eng-card__state');
      if (state) state.textContent = c === pinned ? 'Pinned' : on ? 'Live' : 'Locate';
    }
  };

  const off: (() => void)[] = [];
  for (const card of cards) {
    const enter = (): void => {
      hovered = card;
      apply();
    };
    const leave = (): void => {
      if (hovered === card) hovered = null;
      apply();
    };
    const click = (): void => {
      pinned = pinned === card ? null : card;
      apply();
    };
    const hit = card.querySelector<HTMLButtonElement>('.eng-card__hit')!;
    card.addEventListener('pointerenter', enter);
    card.addEventListener('pointerleave', leave);
    hit.addEventListener('focus', enter);
    hit.addEventListener('blur', leave);
    hit.addEventListener('click', click);
    off.push(() => {
      card.removeEventListener('pointerenter', enter);
      card.removeEventListener('pointerleave', leave);
      hit.removeEventListener('focus', enter);
      hit.removeEventListener('blur', leave);
      hit.removeEventListener('click', click);
    });
  }
  return () => off.forEach((fn) => fn());
}
