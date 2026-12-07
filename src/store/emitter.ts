/** Minimal typed subscribe/notify used by the stores. */
export class Emitter<T> {
  private readonly listeners = new Set<(value: T) => void>();

  subscribe(fn: (value: T) => void, immediate = true, current?: T): () => void {
    this.listeners.add(fn);
    if (immediate && current !== undefined) fn(current);
    return () => this.listeners.delete(fn);
  }

  emit(value: T): void {
    for (const fn of [...this.listeners]) fn(value);
  }

  clear(): void {
    this.listeners.clear();
  }
}

/** localStorage wrapped in try/catch: private windows and blocked storage must never break the page. */
export const safeStorage = {
  read<T>(key: string): T | null {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown): void {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable: state stays in memory for this visit */
    }
  },
};
