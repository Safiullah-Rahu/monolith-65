import { BRAND, TRUST } from '../../config/product';
import { bagStore } from '../../store/bagStore';
import { buildStore } from '../../store/buildStore';
import { safeStorage } from '../../store/emitter';
import { esc } from '../format';
import { icons } from '../icons';
import type { UiContext } from '../types';

const TRUST_ICONS = [icons.shield, icons.swap, icons.truck];

export function renderReserve(): string {
  const pct = Math.round((BRAND.batchReserved / BRAND.batchSize) * 100);
  return `
    <section id="reserve" class="chapter chapter--reserve" aria-labelledby="reserve-title">
      <div class="reserve__card glass" data-interactive>
        <p class="eyebrow"><span class="mono">05</span> ${esc(BRAND.batch)}</p>
        <h2 id="reserve-title" class="h2">Reserve your build.</h2>
        <div class="batch">
          <div class="batch__row mono"><span>${BRAND.batchReserved} / ${BRAND.batchSize} reserved</span><span>${pct}%</span></div>
          <div class="batch__bar" role="progressbar" aria-label="Batch 04 reserved" aria-valuemin="0" aria-valuemax="${BRAND.batchSize}" aria-valuenow="${BRAND.batchReserved}"><span style="transform:scaleX(${(pct / 100).toFixed(3)})"></span></div>
        </div>
        <dl class="summary">
          <div><dt>Case</dt><dd><span class="summary__swatch" data-bind="finish-swatch" aria-hidden="true"></span><span data-bind="finish-name"></span></dd></div>
          <div><dt>Switches</dt><dd data-bind="switch-name"></dd></div>
          <div><dt>Plate</dt><dd data-bind="plate-name"></dd></div>
          <div><dt>Underglow</dt><dd data-bind="glow-name"></dd></div>
          <div class="summary__sku"><dt>SKU</dt><dd class="mono" data-bind="sku"></dd></div>
        </dl>
        <div class="reserve__total">
          <span>Your build</span>
          <span class="mono reserve__price" data-bind="price"></span>
        </div>
        <div class="reserve__actions">
          <button type="button" class="btn btn--primary" data-reserve-add>${icons.bag}<span>Add Build to Bag</span></button>
          <button type="button" class="btn btn--ghost" data-notify-open aria-expanded="false" aria-controls="notify-form">Notify Next Batch</button>
          <a class="btn btn--text" href="#configure" data-nav="configure">Change build</a>
        </div>
        <form id="notify-form" class="notify" hidden novalidate>
          <label for="notify-email" class="notify__label">Email for Batch 05</label>
          <div class="notify__row">
            <input id="notify-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@studio.com" required />
            <button type="submit" class="btn btn--primary">Notify me</button>
          </div>
          <p class="notify__msg" role="status" aria-live="polite"></p>
        </form>
      </div>
      <ul class="trust" aria-label="Guarantees">
        ${TRUST.map((t, i) => `<li>${TRUST_ICONS[i]}<span>${esc(t)}</span></li>`).join('')}
      </ul>
    </section>`;
}

export function bindReserve(root: HTMLElement, ctx: UiContext): () => void {
  const section = root.querySelector<HTMLElement>('#reserve')!;
  const add = section.querySelector<HTMLButtonElement>('[data-reserve-add]')!;
  const notifyOpen = section.querySelector<HTMLButtonElement>('[data-notify-open]')!;
  const form = section.querySelector<HTMLFormElement>('#notify-form')!;
  const input = form.querySelector<HTMLInputElement>('input')!;
  const msg = form.querySelector<HTMLElement>('.notify__msg')!;

  const onAdd = (): void => {
    bagStore.add(buildStore.get());
    // The drawer is the confirmation here (it takes focus and is announced as
    // a dialog); a "View bag" toast beneath an open bag would be noise.
    ctx.openBag();
  };
  const onNotifyOpen = (): void => {
    const show = form.hidden;
    form.hidden = !show;
    notifyOpen.setAttribute('aria-expanded', String(show));
    if (show) input.focus();
  };
  const onSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    const value = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      msg.textContent = 'Enter a valid email address.';
      msg.classList.add('is-error');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    // Kept on this device only: the concept page has no mailing backend.
    safeStorage.write('monolith65.notify', { email: value, at: Date.now() });
    input.removeAttribute('aria-invalid');
    msg.classList.remove('is-error');
    msg.textContent = 'You are on the list for Batch 05. Saved on this device only.';
    form.classList.add('is-done');
  };
  add.addEventListener('click', onAdd);
  notifyOpen.addEventListener('click', onNotifyOpen);
  form.addEventListener('submit', onSubmit);
  return () => {
    add.removeEventListener('click', onAdd);
    notifyOpen.removeEventListener('click', onNotifyOpen);
    form.removeEventListener('submit', onSubmit);
  };
}
