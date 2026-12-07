import { FREE_SHIPPING_THRESHOLD, INSURED_SHIPPING_FEE, priceOf, skuOf, type BuildConfig } from '../config/product';
import { Emitter, safeStorage } from './emitter';

export interface BagItem {
  /** Same configuration = same line; SKU doubles as the line id. */
  id: string;
  build: BuildConfig;
  unitPrice: number;
  qty: number;
}

export interface BagSnapshot {
  items: readonly BagItem[];
  count: number;
  subtotal: number;
  shipping: number;
  total: number;
  /** 0–1 progress toward free insured shipping. */
  freeShippingProgress: number;
  /** Dollars still needed for free shipping (0 once reached). */
  freeShippingRemaining: number;
}

const KEY = 'monolith65.bag';
const MAX_QTY = 5;

class BagStore {
  private items: BagItem[];
  private readonly emitter = new Emitter<BagSnapshot>();

  constructor() {
    const saved = safeStorage.read<BagItem[]>(KEY);
    this.items = Array.isArray(saved)
      ? saved
          .filter((i) => i && typeof i.id === 'string' && i.build && Number.isFinite(i.qty) && i.qty > 0)
          .map((i) => ({ ...i, unitPrice: priceOf(i.build), qty: Math.min(MAX_QTY, Math.round(i.qty)) }))
      : [];
  }

  snapshot(): BagSnapshot {
    const count = this.items.reduce((n, i) => n + i.qty, 0);
    const subtotal = this.items.reduce((n, i) => n + i.qty * i.unitPrice, 0);
    const free = subtotal >= FREE_SHIPPING_THRESHOLD;
    const shipping = count === 0 || free ? 0 : INSURED_SHIPPING_FEE;
    return {
      items: this.items,
      count,
      subtotal,
      shipping,
      total: subtotal + shipping,
      freeShippingProgress: Math.min(1, subtotal / FREE_SHIPPING_THRESHOLD),
      freeShippingRemaining: Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal),
    };
  }

  /** Adds a build; an identical configuration increments its existing line. Returns the line id. */
  add(build: BuildConfig, qty = 1): string {
    const id = skuOf(build);
    const existing = this.items.find((i) => i.id === id);
    if (existing) {
      this.items = this.items.map((i) => (i.id === id ? { ...i, qty: Math.min(MAX_QTY, i.qty + qty) } : i));
    } else {
      this.items = [...this.items, { id, build: { ...build }, unitPrice: priceOf(build), qty: Math.min(MAX_QTY, qty) }];
    }
    this.commit();
    return id;
  }

  setQty(id: string, qty: number): void {
    if (qty <= 0) {
      this.remove(id);
      return;
    }
    this.items = this.items.map((i) => (i.id === id ? { ...i, qty: Math.min(MAX_QTY, qty) } : i));
    this.commit();
  }

  increment(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (item) this.setQty(id, item.qty + 1);
  }

  decrement(id: string): void {
    const item = this.items.find((i) => i.id === id);
    if (item) this.setQty(id, item.qty - 1);
  }

  remove(id: string): void {
    this.items = this.items.filter((i) => i.id !== id);
    this.commit();
  }

  clear(): void {
    this.items = [];
    this.commit();
  }

  get maxQty(): number {
    return MAX_QTY;
  }

  subscribe(fn: (snapshot: BagSnapshot) => void, immediate = true): () => void {
    return this.emitter.subscribe(fn, immediate, this.snapshot());
  }

  private commit(): void {
    safeStorage.write(KEY, this.items);
    this.emitter.emit(this.snapshot());
  }
}

export const bagStore = new BagStore();
