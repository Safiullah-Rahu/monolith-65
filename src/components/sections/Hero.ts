import { BRAND } from '../../config/product';
import { esc, money } from '../format';
import { icons } from '../icons';

/**
 * Product-first hero: the board sits centre stage on the studio floor in front
 * of the wordmark (both drawn in WebGL), so the DOM only frames it: a batch
 * label up top, the headline anchored bottom-left, price and actions
 * bottom-right.
 */
export function renderHero(): string {
  return `
    <section id="hero" class="chapter chapter--hero" aria-labelledby="hero-title">
      <div class="hero__frame">
        <div class="hero__top">
          <p class="pill mono"><span class="pill__dot" aria-hidden="true"></span>${esc(BRAND.edition)}</p>
        </div>
        <div class="hero__bottom">
          <div class="hero__copy scrim">
            <p class="eyebrow">${esc(BRAND.full)} <span aria-hidden="true">—</span> ${esc(BRAND.descriptor)}</p>
            <h1 id="hero-title" class="display hero__title"><span class="display__strong">Precision machined.</span><br /><span class="display__soft">Acutely tuned.</span></h1>
            <p class="lede hero__lede">Milled from a solid block of 6063 aluminum and floated on silicone gaskets, so every keystroke lands deep, even and quiet.</p>
          </div>
          <div class="hero__buy scrim">
            <div class="hero__price">
              <span class="hero__price-note">As configured<br />Base kit ${money(BRAND.basePrice)}</span>
              <span class="hero__amount mono" data-bind="price">${money(BRAND.basePrice)}</span>
            </div>
            <div class="hero__ctas">
              <a class="btn btn--text" href="#layers" data-nav="layers">Inspect Layers</a>
              <a class="btn btn--primary" href="#configure" data-nav="configure">Configure Your Build ${icons.arrow}</a>
            </div>
            <p class="hero__hint mono"><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> Type or hover to press the keys</p>
          </div>
        </div>
        <a class="scroll-cue" href="#layers" data-nav="layers" aria-label="Scroll to chapter 02, layers">
          <span class="mono">Scroll</span><span class="scroll-cue__line" aria-hidden="true"></span>
        </a>
      </div>
    </section>`;
}
