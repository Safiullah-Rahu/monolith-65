import { FAQ, SHIPPING_COPY, SPEC_SHEET, WARRANTY_COPY } from '../config/product';
import type { ScrollEngine } from '../core/ScrollEngine';
import { Drawer } from './Drawer';
import { esc } from './format';
import { icons } from './icons';
import type { InfoTab } from './types';

const TABS: { id: InfoTab; label: string }[] = [
  { id: 'specs', label: 'Specs' },
  { id: 'faq', label: 'FAQ' },
  { id: 'warranty', label: 'Warranty' },
  { id: 'shipping', label: 'Shipping' },
];

const INNER = `
  <div class="drawer__head">
    <h2 id="info-title" class="drawer__title">Studio notes</h2>
    <button type="button" class="icon-btn" data-close aria-label="Close" data-autofocus>${icons.close}</button>
  </div>
  <div class="tabs" role="tablist" aria-label="Topics">
    ${TABS.map((t) => `<button type="button" role="tab" id="tab-${t.id}" aria-controls="panel-${t.id}" aria-selected="false" tabindex="-1" data-tab="${t.id}">${t.label}</button>`).join('')}
  </div>
  <div class="info">
    <section role="tabpanel" id="panel-specs" aria-labelledby="tab-specs" hidden>
      <table class="spec-table"><tbody>
        ${SPEC_SHEET.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
      </tbody></table>
    </section>
    <section role="tabpanel" id="panel-faq" aria-labelledby="tab-faq" hidden>
      ${FAQ.map(([q, a]) => `<details class="faq"><summary>${esc(q)}<span aria-hidden="true">${icons.plus}</span></summary><p>${esc(a)}</p></details>`).join('')}
    </section>
    <section role="tabpanel" id="panel-warranty" aria-labelledby="tab-warranty" hidden>
      ${WARRANTY_COPY.map((p) => `<p class="info__p">${esc(p)}</p>`).join('')}
    </section>
    <section role="tabpanel" id="panel-shipping" aria-labelledby="tab-shipping" hidden>
      ${SHIPPING_COPY.map((p) => `<p class="info__p">${esc(p)}</p>`).join('')}
    </section>
  </div>`;

/** Spec sheet, FAQ, warranty and shipping in one tabbed drawer (footer links open it on a tab). */
export class InfoDrawer {
  readonly drawer: Drawer;
  private readonly tabs: HTMLButtonElement[];

  constructor(host: HTMLElement, scroll: ScrollEngine) {
    this.drawer = new Drawer(host, 'info-drawer', 'info-title', INNER, scroll);
    this.tabs = Array.from(this.drawer.panel.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    this.tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => this.select(tab.dataset.tab as InfoTab));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const next = this.tabs[(i + (e.key === 'ArrowRight' ? 1 : this.tabs.length - 1)) % this.tabs.length];
        this.select(next.dataset.tab as InfoTab);
        next.focus();
      });
    });
  }

  open(tab: InfoTab): void {
    this.select(tab);
    this.drawer.open();
  }

  private select(id: InfoTab): void {
    for (const tab of this.tabs) {
      const on = tab.dataset.tab === id;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      const panel = this.drawer.panel.querySelector<HTMLElement>(`#panel-${tab.dataset.tab}`);
      if (panel) panel.hidden = !on;
    }
  }

  dispose(): void {
    this.drawer.dispose();
  }
}
