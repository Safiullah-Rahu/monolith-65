import type { ScrollEngine } from '../core/ScrollEngine';

/** What every UI module receives from the App. */
export interface UiContext {
  scroll: ScrollEngine;
  reducedMotion: () => boolean;
  /** Smooth-scrolls to a chapter by id (header offset applied). */
  goTo: (id: string) => void;
  openBag: () => void;
  openInfo: (tab: InfoTab) => void;
  toast: (message: string, action?: { label: string; run: () => void }) => void;
  /** Registers teardown work for App.destroy(). */
  onDestroy: (fn: () => void) => void;
}

export type InfoTab = 'specs' | 'faq' | 'warranty' | 'shipping';
