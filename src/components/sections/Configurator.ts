import { FINISHES, GLOWS, PLATES, SWITCHES, type BuildConfig } from '../../config/product';
import { bagStore } from '../../store/bagStore';
import { buildStore } from '../../store/buildStore';
import { esc, money } from '../format';
import { icons } from '../icons';
import type { UiContext } from '../types';

const delta = (n: number): string => (n === 0 ? 'Included' : `+${money(n)}`);

export function renderConfigurator(): string {
  return `
    <section id="configure" class="chapter chapter--configure" aria-labelledby="configure-title">
      <div class="configure__spacer" aria-hidden="true"></div>
      <div class="config glass" data-interactive>
        <header class="config__head">
          <p class="eyebrow"><span class="mono">03</span> Live studio configurator</p>
          <h2 id="configure-title" class="h2">Tune your build.</h2>
        </header>

        <fieldset class="opt">
          <legend class="opt__legend">Case finish <span class="opt__value" data-bind="finish-name"></span></legend>
          <div class="swatches">
            ${FINISHES.map(
              (f) => `
              <label class="swatch" title="${esc(f.name)}">
                <input type="radio" name="finish" value="${f.id}" class="sr-only" />
                <span class="swatch__chip" style="--a:${f.swatch[0]};--b:${f.swatch[1]};--rim:${f.rim}" aria-hidden="true"></span>
                <span class="swatch__name">${esc(f.short)}</span>
              </label>`,
            ).join('')}
          </div>
          <p class="opt__note" data-bind="finish-blurb"></p>
        </fieldset>

        <fieldset class="opt">
          <legend class="opt__legend">Switch feel</legend>
          <div class="choices choices--3">
            ${SWITCHES.map(
              (s) => `
              <label class="choice">
                <input type="radio" name="switch" value="${s.id}" class="sr-only" />
                <span class="choice__stem" style="--stem:${s.stem}" aria-hidden="true"></span>
                <span class="choice__name">${esc(s.feel)}</span>
                <span class="choice__meta mono">${esc(s.name)}</span>
                <span class="choice__price mono">${delta(s.delta)}</span>
              </label>`,
            ).join('')}
          </div>
        </fieldset>

        <fieldset class="opt">
          <legend class="opt__legend">Plate material</legend>
          <div class="segmented">
            ${PLATES.map(
              (p) => `
              <label class="segment">
                <input type="radio" name="plate" value="${p.id}" class="sr-only" />
                <span class="segment__name">${esc(p.name)}</span>
                <span class="segment__price mono">${delta(p.delta)}</span>
              </label>`,
            ).join('')}
          </div>
          <p class="opt__note" data-bind="plate-note"></p>
        </fieldset>

        <fieldset class="opt">
          <legend class="opt__legend">Underglow mode</legend>
          <div class="chips">
            ${GLOWS.map(
              (g) => `
              <label class="chip">
                <input type="radio" name="glow" value="${g.id}" class="sr-only" />
                <span class="chip__dot" style="--glow:${g.color ?? 'var(--accent)'}" aria-hidden="true"></span>${esc(g.name)}
              </label>`,
            ).join('')}
          </div>
        </fieldset>

        <div class="config__sound">
          <button type="button" class="btn btn--ghost btn--sound" data-sound-test aria-describedby="sound-hint">
            ${icons.play}<span data-sound-label>Play Sound Test</span>
          </button>
          <p id="sound-hint" class="config__hint">Synthesised live for this switch and plate. Turns sound on.</p>
        </div>

        <div class="config__summary">
          <dl class="config__readout">
            <div><dt>SKU</dt><dd class="mono" data-bind="sku"></dd></div>
            <div><dt>Price</dt><dd class="mono config__price" data-bind="price"></dd></div>
          </dl>
          <button type="button" class="btn btn--primary btn--block" data-add-build>
            <span class="btn__label">Add Custom Build — <span data-bind="price"></span></span>
          </button>
        </div>
      </div>
    </section>`;
}

/** Radios → buildStore; buildStore → checked state. Sound test + add to bag. */
export function bindConfigurator(root: HTMLElement, ctx: UiContext, playSoundTest: () => Promise<void>): () => void {
  const section = root.querySelector<HTMLElement>('#configure')!;
  const inputs = Array.from(section.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const onChange = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    if (!input.checked) return;
    buildStore.set(input.name as keyof BuildConfig, input.value as never);
  };
  section.addEventListener('change', onChange);
  const unsub = buildStore.subscribe((build) => {
    for (const input of inputs) input.checked = build[input.name as keyof BuildConfig] === input.value;
  });

  const soundBtn = section.querySelector<HTMLButtonElement>('[data-sound-test]')!;
  const soundLabel = soundBtn.querySelector<HTMLElement>('[data-sound-label]')!;
  const onSound = async (): Promise<void> => {
    if (soundBtn.classList.contains('is-playing')) return;
    soundBtn.classList.add('is-playing');
    soundBtn.setAttribute('aria-busy', 'true');
    soundLabel.textContent = 'Playing…';
    try {
      await playSoundTest();
    } finally {
      soundBtn.classList.remove('is-playing');
      soundBtn.removeAttribute('aria-busy');
      soundLabel.textContent = 'Play Again';
    }
  };
  const onSoundClick = (): void => void onSound();
  soundBtn.addEventListener('click', onSoundClick);

  const addBtn = section.querySelector<HTMLButtonElement>('[data-add-build]')!;
  const addLabel = addBtn.querySelector<HTMLElement>('.btn__label')!;
  const original = addLabel.innerHTML;
  let resetTimer = 0;
  const onAdd = (): void => {
    bagStore.add(buildStore.get());
    window.clearTimeout(resetTimer);
    addBtn.classList.add('is-confirmed');
    addLabel.innerHTML = `${icons.check}<span>Added to your bag</span>`;
    ctx.toast('Custom build added to your bag.', { label: 'View bag', run: ctx.openBag });
    resetTimer = window.setTimeout(() => {
      addBtn.classList.remove('is-confirmed');
      addLabel.innerHTML = original;
      // Re-render the bound price inside the restored label.
      const price = addLabel.querySelector<HTMLElement>('[data-bind="price"]');
      if (price) price.textContent = money(buildStore.price);
    }, 1900);
  };
  addBtn.addEventListener('click', onAdd);

  return () => {
    section.removeEventListener('change', onChange);
    soundBtn.removeEventListener('click', onSoundClick);
    addBtn.removeEventListener('click', onAdd);
    window.clearTimeout(resetTimer);
    unsub();
  };
}
