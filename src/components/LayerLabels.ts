import * as THREE from 'three';
import { LAYERS, type LayerKey } from '../config/product';
import { esc } from './format';
import type { KeyboardModel } from '../webgl/KeyboardModel';

/** Clear space kept between two stacked label rows, in px. */
const LABEL_GAP = 8;

/**
 * Chapter 2 callouts: a column of layer names at the left edge, each with a
 * hairline leader to its layer's projected position in the exploded stack.
 */
export class LayerLabels {
  private readonly root: HTMLElement;
  private readonly items: { key: LayerKey; el: HTMLElement; line: HTMLElement }[];
  private readonly v = new THREE.Vector3();
  private active: string | null = null;
  /** Rendered label heights, measured once per viewport width (text can wrap). */
  private heights: number[] | null = null;
  private measuredWidth = 0;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'layer-labels';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = LAYERS.map(
      (l) => `<div class="layer-label" data-layer="${l.key}"><span class="layer-label__line"></span><span class="layer-label__index mono">${l.index}</span><span class="layer-label__text"><span class="layer-label__name">${esc(l.name)}</span><span class="layer-label__detail">${esc(l.detail)}</span></span></div>`,
    ).join('');
    host.appendChild(this.root);
    this.items = LAYERS.map((l) => {
      const el = this.root.querySelector<HTMLElement>(`[data-layer="${l.key}"]`)!;
      return { key: l.key, el, line: el.querySelector<HTMLElement>('.layer-label__line')! };
    });
  }

  setActive(layer: string | null): void {
    if (layer === this.active) return;
    this.active = layer;
    for (const item of this.items) item.el.classList.toggle('is-active', item.key === layer);
  }

  update(model: KeyboardModel, camera: THREE.Camera, opacity: number, width: number, height: number, enabled: boolean): void {
    const visible = enabled && opacity > 0.02;
    this.root.style.opacity = visible ? opacity.toFixed(3) : '0';
    this.root.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    const left = 28;
    const textW = 172;
    if (!this.heights || this.measuredWidth !== width) {
      this.heights = this.items.map((item) => item.el.offsetHeight || 32);
      this.measuredWidth = width;
    }
    const heights = this.heights;
    // Project each layer's anchor, then space the label rows so adjacent
    // layers never overlap; leaders angle from the row to the true anchor.
    const rows = this.items.map((item) => {
      model.layerAnchor(item.key, this.v);
      this.v.project(camera);
      const x = (this.v.x * 0.5 + 0.5) * width;
      const y = (-this.v.y * 0.5 + 0.5) * height;
      return { item, x, y, ly: y, h: heights[this.items.indexOf(item)] };
    });
    rows.sort((a, b) => a.y - b.y);
    const top = 96;
    const bottom = height - 32;
    for (let i = 0; i < rows.length; i++) {
      const min = i === 0 ? top : rows[i - 1].ly + rows[i - 1].h + LABEL_GAP;
      rows[i].ly = Math.max(rows[i].y, min);
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      const max = i === rows.length - 1 ? bottom - rows[i].h : rows[i + 1].ly - rows[i].h - LABEL_GAP;
      rows[i].ly = Math.min(rows[i].ly, max);
    }
    for (const row of rows) {
      const dx = Math.max(0, row.x - left - textW - 12);
      // The leader leaves from the label's vertical centre (margin-top is −14px).
      const dy = row.y - (row.ly - 14 + row.h / 2);
      const length = dx > 0 ? Math.hypot(dx, dy) : 0;
      row.item.el.style.transform = `translate3d(${left}px, ${row.ly.toFixed(1)}px, 0)`;
      row.item.line.style.width = `${length.toFixed(1)}px`;
      row.item.line.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
