import {
  DEFAULT_BUILD,
  FINISHES,
  GLOWS,
  PLATES,
  SWITCHES,
  priceOf,
  skuOf,
  type BuildConfig,
} from '../config/product';
import { Emitter, safeStorage } from './emitter';

const KEY = 'monolith65.build';

function isValid(build: Partial<BuildConfig> | null): build is BuildConfig {
  return (
    !!build &&
    FINISHES.some((f) => f.id === build.finish) &&
    SWITCHES.some((s) => s.id === build.switch) &&
    PLATES.some((p) => p.id === build.plate) &&
    GLOWS.some((g) => g.id === build.glow)
  );
}

/** The build currently on the configurator. One source of truth for the 3D model, the panel and the conversion card. */
class BuildStore {
  private state: BuildConfig;
  private readonly emitter = new Emitter<BuildConfig>();

  constructor() {
    const saved = safeStorage.read<BuildConfig>(KEY);
    this.state = isValid(saved) ? saved : { ...DEFAULT_BUILD };
  }

  get(): BuildConfig {
    return this.state;
  }

  get price(): number {
    return priceOf(this.state);
  }

  get sku(): string {
    return skuOf(this.state);
  }

  set<K extends keyof BuildConfig>(key: K, value: BuildConfig[K]): void {
    if (this.state[key] === value) return;
    this.state = { ...this.state, [key]: value };
    safeStorage.write(KEY, this.state);
    this.emitter.emit(this.state);
  }

  subscribe(fn: (build: BuildConfig) => void, immediate = true): () => void {
    return this.emitter.subscribe(fn, immediate, this.state);
  }
}

export const buildStore = new BuildStore();
