import { getFinish, getGlow, getPlate, getSwitch, priceOf, skuOf } from '../config/product';
import { buildStore } from '../store/buildStore';
import { money } from './format';

/**
 * Writes the current build into every [data-bind] slot on the page and tints
 * the UI accent with the finish's rim colour. Returns an unsubscribe.
 */
export function bindBuild(root: HTMLElement): () => void {
  return buildStore.subscribe((build) => {
    const f = getFinish(build.finish);
    const s = getSwitch(build.switch);
    const p = getPlate(build.plate);
    const g = getGlow(build.glow);
    const values: Record<string, string> = {
      price: money(priceOf(build)),
      sku: skuOf(build),
      'finish-name': f.name,
      'finish-blurb': f.blurb,
      'switch-name': `${s.name} · ${s.feel}`,
      'plate-name': p.name,
      'plate-note': p.note,
      'glow-name': g.name,
    };
    root.querySelectorAll<HTMLElement>('[data-bind]').forEach((el) => {
      const key = el.dataset.bind!;
      if (key === 'finish-swatch') {
        el.style.setProperty('--a', f.swatch[0]);
        el.style.setProperty('--b', f.swatch[1]);
      } else if (key in values) {
        el.textContent = values[key];
      }
    });
    const style = document.documentElement.style;
    style.setProperty('--accent', f.rim);
    style.setProperty('--metal', f.weight.color);
    document.documentElement.dataset.finish = f.id;
  });
}
