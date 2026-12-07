import { REVIEWS, STATS } from '../../config/product';
import { esc } from '../format';
import { icons } from '../icons';

const fmt = (value: number, decimals: number): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const AREAS = ['mass', 'angle', 'polling', 'latency', 'height'] as const;

function statVisual(area: string): string {
  switch (area) {
    case 'angle':
      return `<svg class="stat__viz" viewBox="0 0 160 70" aria-hidden="true"><path d="M8 62H152" stroke="currentColor" stroke-opacity=".25"/><path d="M8 62 152 45.6" stroke="var(--accent)" stroke-width="2"/><path d="M118 62a34 34 0 0 0-.9-8" stroke="var(--accent)" fill="none"/></svg>`;
    case 'polling':
      return `<svg class="stat__viz" viewBox="0 0 160 40" aria-hidden="true">${Array.from({ length: 32 }, (_, i) => `<rect x="${i * 5}" y="${8 + (i % 4) * 2}" width="2" height="${24 - (i % 4) * 2}" rx="1" fill="currentColor" fill-opacity="${0.18 + (i % 8) * 0.06}"/>`).join('')}</svg>`;
    case 'mass':
      return `<svg class="stat__viz" viewBox="0 0 220 36" aria-hidden="true"><rect x="2" y="8" width="216" height="20" rx="4" fill="none" stroke="currentColor" stroke-opacity=".25"/><rect x="6" y="12" width="96" height="12" rx="2" fill="var(--metal)" fill-opacity=".85"/><text x="110" y="22" fill="currentColor" fill-opacity=".55" font-size="9" font-family="JetBrains Mono Variable, monospace">820 G BRASS · 1.03 KG CASE</text></svg>`;
    default:
      return '';
  }
}

export function renderSpecs(): string {
  const stars = Array.from({ length: 5 }, () => icons.star).join('');
  return `
    <section id="specs" class="chapter chapter--specs" aria-labelledby="specs-title">
      <header class="specs__head scrim">
        <p class="eyebrow"><span class="mono">04</span> Acoustic wave &amp; spec proof</p>
        <h2 id="specs-title" class="h2">Measured feel.</h2>
        <p class="body">Every keystroke sends a ripple through the field below the board. Try typing.</p>
      </header>
      <div class="specs__stage" aria-hidden="true"></div>
      <div class="bento">
        ${STATS.map(
          (s, i) => `
          <article class="stat glass stat--${AREAS[i]}" data-interactive>
            <p class="stat__value mono"><span data-count="${s.value}" data-decimals="${s.decimals}">${fmt(s.value, s.decimals)}</span><span class="stat__unit">${esc(s.unit)}</span></p>
            <p class="stat__label">${esc(s.label)}</p>
            ${statVisual(AREAS[i])}
          </article>`,
        ).join('')}
        <article class="rating glass" data-interactive aria-label="Average builder rating ${REVIEWS.rating} out of 5">
          <p class="rating__score mono">${REVIEWS.rating.toFixed(1)}<span>/ 5.0</span></p>
          <p class="rating__stars" aria-hidden="true">${stars}</p>
          <p class="rating__count">${REVIEWS.count.toLocaleString('en-US')} builder reviews</p>
          <p class="rating__note mono">Sample reviews · concept page</p>
        </article>
        ${REVIEWS.quotes
          .map(
            (q, i) => `
          <figure class="quote glass quote--${i + 1}" data-interactive>
            <blockquote>“${esc(q.quote)}”</blockquote>
            <figcaption><span>${esc(q.name)}</span><span class="mono">${esc(q.meta)}</span></figcaption>
          </figure>`,
          )
          .join('')}
      </div>
    </section>`;
}

/** Counts each stat up when its tile first scrolls into view. */
export function bindSpecs(root: HTMLElement, reducedMotion: () => boolean): () => void {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('#specs [data-count]'));
  const rafs = new Set<number>();
  const run = (el: HTMLElement): void => {
    const target = Number(el.dataset.count);
    const decimals = Number(el.dataset.decimals);
    if (reducedMotion()) {
      el.textContent = fmt(target, decimals);
      return;
    }
    const start = performance.now();
    const dur = 1500;
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(2, -10 * t);
      el.textContent = fmt(target * (t >= 1 ? 1 : eased), decimals);
      if (t < 1) {
        const id = requestAnimationFrame(step);
        rafs.add(id);
      }
    };
    el.textContent = fmt(0, decimals);
    rafs.add(requestAnimationFrame(step));
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        run(entry.target as HTMLElement);
      }
    },
    { threshold: 0.6 },
  );
  nodes.forEach((n) => io.observe(n));
  return () => {
    io.disconnect();
    rafs.forEach((id) => cancelAnimationFrame(id));
  };
}
