import { BRAND } from '../../config/product';
import { esc } from '../format';
import { icons } from '../icons';
import type { InfoTab, UiContext } from '../types';

export function renderFooter(): string {
  return `
    <footer class="site-footer" aria-labelledby="footer-title">
      <div class="footer__inner">
        <div class="footer__brand">
          <p id="footer-title" class="footer__logo">${icons.mark}<span>${esc(BRAND.full)}</span></p>
          <p class="footer__tag">${esc(BRAND.tagline)}</p>
        </div>
        <nav class="footer__cols" aria-label="Footer">
          <div>
            <h3 class="footer__h mono">Product</h3>
            <ul>
              <li><a href="#layers" data-nav="layers">Layers</a></li>
              <li><a href="#configure" data-nav="configure">Configurator</a></li>
              <li><button type="button" class="footer__link" data-info="specs">Full spec sheet</button></li>
            </ul>
          </div>
          <div>
            <h3 class="footer__h mono">Support</h3>
            <ul>
              <li><button type="button" class="footer__link" data-info="faq">FAQ</button></li>
              <li><button type="button" class="footer__link" data-info="warranty">5-year warranty</button></li>
              <li><button type="button" class="footer__link" data-info="shipping">Shipping &amp; returns</button></li>
            </ul>
          </div>
          <div>
            <h3 class="footer__h mono">Studio</h3>
            <ul>
              <li><a href="#reserve" data-nav="reserve">Reserve ${esc(BRAND.batch.toLowerCase())}</a></li>
              <li><button type="button" class="footer__link" data-open-bag>Your bag</button></li>
              <li><a href="#hero" data-nav="hero">Back to top</a></li>
            </ul>
          </div>
        </nav>
      </div>
      <div class="footer__base">
        <p class="mono">© 2026 MONOLITH Keyboard Studio</p>
        <p class="footer__fine">Concept storefront. Product, prices and reviews are placeholder content, and checkout is simulated.</p>
      </div>
    </footer>`;
}

export function bindFooter(root: HTMLElement, ctx: UiContext): () => void {
  const footer = root.querySelector<HTMLElement>('.site-footer')!;
  const onClick = (e: MouseEvent): void => {
    const info = (e.target as HTMLElement).closest<HTMLElement>('[data-info]');
    if (info) ctx.openInfo(info.dataset.info as InfoTab);
  };
  footer.addEventListener('click', onClick);
  return () => footer.removeEventListener('click', onClick);
}
