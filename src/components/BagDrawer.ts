import { BRAND, getFinish, getGlow, getPlate, getSwitch } from '../config/product';
import type { ScrollEngine } from '../core/ScrollEngine';
import { bagStore, type BagItem, type BagSnapshot } from '../store/bagStore';
import { Drawer } from './Drawer';
import { esc, money } from './format';
import { icons } from './icons';

const INNER = `
  <div class="drawer__head">
    <h2 id="bag-title" class="drawer__title">Your Bag <span class="drawer__count mono" data-bag-total-count>(0)</span></h2>
    <button type="button" class="icon-btn" data-close aria-label="Close bag" data-autofocus>${icons.close}</button>
  </div>
  <div class="bag" data-view="cart">
    <div class="ship">
      <p class="ship__text" data-ship-text></p>
      <div class="ship__bar" role="progressbar" aria-label="Progress to free insured shipping" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
    </div>
    <ul class="bag__lines" aria-label="Builds in your bag"></ul>
    <div class="bag__empty" hidden>
      <p class="bag__empty-title">Your bag is empty.</p>
      <p class="bag__empty-body">Configure a build and it will wait here with every detail you chose.</p>
      <a class="btn btn--ghost" href="#configure" data-nav="configure" data-close>Configure a build</a>
    </div>
    <div class="bag__foot">
      <dl class="bag__totals">
        <div><dt>Subtotal</dt><dd class="mono" data-subtotal></dd></div>
        <div><dt>Insured shipping</dt><dd class="mono" data-shipping></dd></div>
        <div class="bag__total"><dt>Total</dt><dd class="mono" data-total></dd></div>
      </dl>
      <button type="button" class="btn btn--primary btn--block" data-checkout>Checkout</button>
      <p class="bag__note">Simulated checkout. No payment is taken.</p>
    </div>
  </div>
  <div class="bag-confirm" data-view="confirm" hidden>
    <span class="bag-confirm__icon" aria-hidden="true">${icons.check}</span>
    <h3 class="bag-confirm__title" tabindex="-1">Order confirmed.</h3>
    <p class="bag-confirm__body" data-confirm-body></p>
    <p class="bag-confirm__id mono" data-confirm-id></p>
    <button type="button" class="btn btn--ghost" data-close>Back to the studio</button>
  </div>`;

function lineHtml(item: BagItem, max: number): string {
  const f = getFinish(item.build.finish);
  const s = getSwitch(item.build.switch);
  const p = getPlate(item.build.plate);
  const g = getGlow(item.build.glow);
  const name = `${BRAND.full}, ${f.short}, ${s.name}, ${p.name}`;
  return `
    <li class="line" data-line="${esc(item.id)}">
      <span class="line__swatch" style="--a:${f.swatch[0]};--b:${f.swatch[1]}" aria-hidden="true"></span>
      <div class="line__info">
        <p class="line__title">${esc(BRAND.full)} <span>${esc(f.short)}</span></p>
        <p class="line__meta">${esc(f.name)} · ${esc(s.name)} ${esc(s.force)} · ${esc(p.name)} · ${esc(g.name)}</p>
        <p class="line__sku mono">${esc(item.id)}</p>
        <div class="line__controls">
          <div class="stepper" role="group" aria-label="Quantity for ${esc(name)}">
            <button type="button" data-dec aria-label="Decrease quantity of ${esc(name)}">${icons.minus}</button>
            <output class="mono" aria-live="polite">${item.qty}</output>
            <button type="button" data-inc aria-label="Increase quantity of ${esc(name)}" ${item.qty >= max ? 'disabled' : ''}>${icons.plus}</button>
          </div>
          <button type="button" class="line__remove" data-remove aria-label="Remove ${esc(name)} from bag">${icons.trash}<span>Remove</span></button>
        </div>
      </div>
      <p class="line__price mono">${money(item.unitPrice * item.qty)}</p>
    </li>`;
}

/** Slide-over Build Bag: line items with full configuration, qty, removal, shipping progress, simulated checkout. */
export class BagDrawer {
  readonly drawer: Drawer;
  private readonly lines: HTMLElement;
  private readonly unsub: () => void;
  private checkoutTimer = 0;

  constructor(host: HTMLElement, scroll: ScrollEngine, onCount: (count: number, bump: boolean) => void) {
    this.drawer = new Drawer(host, 'bag-drawer', 'bag-title', INNER, scroll);
    const panel = this.drawer.panel;
    this.lines = panel.querySelector<HTMLElement>('.bag__lines')!;
    let lastCount = -1;
    this.unsub = bagStore.subscribe((snap) => {
      this.render(snap);
      onCount(snap.count, lastCount >= 0 && snap.count > lastCount);
      lastCount = snap.count;
    });

    panel.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const line = target.closest<HTMLElement>('[data-line]');
      const id = line?.dataset.line;
      if (id && target.closest('[data-inc]')) bagStore.increment(id);
      else if (id && target.closest('[data-dec]')) bagStore.decrement(id);
      else if (id && target.closest('[data-remove]')) {
        bagStore.remove(id);
        panel.querySelector<HTMLElement>('[data-close]')?.focus();
      } else if (target.closest('[data-checkout]')) this.checkout(target.closest<HTMLButtonElement>('[data-checkout]')!);
    });
  }

  open(): void {
    this.showView('cart');
    this.drawer.open();
  }

  private render(snap: BagSnapshot): void {
    const panel = this.drawer.panel;
    panel.querySelector('[data-bag-total-count]')!.textContent = `(${snap.count})`;
    // Re-rendering replaces the stepper buttons: remember which one had focus
    // so keyboard users can keep pressing + / − without losing their place.
    const active = document.activeElement as HTMLElement | null;
    const focusLine = active && this.lines.contains(active) ? active.closest<HTMLElement>('[data-line]')?.dataset.line : undefined;
    const focusControl = active?.hasAttribute('data-inc') ? 'data-inc' : active?.hasAttribute('data-dec') ? 'data-dec' : null;
    this.lines.innerHTML = snap.items.map((i) => lineHtml(i, bagStore.maxQty)).join('');
    if (focusLine && focusControl) {
      const line = [...this.lines.querySelectorAll<HTMLElement>('[data-line]')].find((el) => el.dataset.line === focusLine);
      const preferred = line?.querySelector<HTMLButtonElement>(`[${focusControl}]`);
      const fallback = line?.querySelector<HTMLButtonElement>('[data-dec], [data-inc]:not(:disabled)');
      (preferred && !preferred.disabled ? preferred : fallback)?.focus();
    }
    const empty = snap.items.length === 0;
    panel.querySelector<HTMLElement>('.bag__empty')!.hidden = !empty;
    panel.querySelector<HTMLElement>('.bag__foot')!.hidden = empty;
    panel.querySelector<HTMLElement>('.ship')!.hidden = empty;
    panel.querySelector('[data-subtotal]')!.textContent = money(snap.subtotal);
    panel.querySelector('[data-shipping]')!.textContent = snap.shipping === 0 ? 'Free' : money(snap.shipping);
    panel.querySelector('[data-total]')!.textContent = money(snap.total);
    const shipText = panel.querySelector<HTMLElement>('[data-ship-text]')!;
    shipText.innerHTML =
      snap.freeShippingRemaining > 0
        ? `Add <span class="mono">${money(snap.freeShippingRemaining)}</span> for free insured shipping.`
        : `${icons.check}<span>Free insured shipping unlocked.</span>`;
    const bar = panel.querySelector<HTMLElement>('.ship__bar')!;
    bar.setAttribute('aria-valuenow', String(Math.round(snap.freeShippingProgress * 100)));
    bar.classList.toggle('is-full', snap.freeShippingProgress >= 1);
    bar.querySelector<HTMLElement>('span')!.style.transform = `scaleX(${snap.freeShippingProgress.toFixed(3)})`;
  }

  private showView(view: 'cart' | 'confirm'): void {
    const panel = this.drawer.panel;
    panel.querySelector<HTMLElement>('[data-view="cart"]')!.hidden = view !== 'cart';
    panel.querySelector<HTMLElement>('[data-view="confirm"]')!.hidden = view !== 'confirm';
  }

  private checkout(button: HTMLButtonElement): void {
    const snap = bagStore.snapshot();
    if (snap.count === 0 || button.classList.contains('is-busy')) return;
    button.classList.add('is-busy');
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Processing…';
    this.checkoutTimer = window.setTimeout(() => {
      const id = `M65-04-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const panel = this.drawer.panel;
      panel.querySelector('[data-confirm-body]')!.textContent = `${snap.count} ${snap.count === 1 ? 'build' : 'builds'} · ${money(snap.total)} total. In a live store this is where payment and the confirmation email would happen.`;
      panel.querySelector('[data-confirm-id]')!.textContent = `Order ${id}`;
      bagStore.clear();
      this.showView('confirm');
      panel.querySelector<HTMLElement>('.bag-confirm__title')?.focus();
      button.classList.remove('is-busy');
      button.removeAttribute('aria-busy');
      button.textContent = 'Checkout';
    }, 1100);
  }

  dispose(): void {
    window.clearTimeout(this.checkoutTimer);
    this.unsub();
    this.drawer.dispose();
  }
}
