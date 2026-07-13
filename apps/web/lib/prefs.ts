import { create } from "zustand";

/**
 * Cross-cutting UI preferences only (design D4) — never server or session
 * state. Consumed via granular selectors: useUiPrefs((s) => s.showProse).
 */
interface UiPrefs {
  /** Rigor mode off: show the prose annotations under each verified claim. */
  showProse: boolean;
  toggleProse: () => void;
}

export const useUiPrefs = create<UiPrefs>((set) => ({
  showProse: true,
  toggleProse: () => set((s) => ({ showProse: !s.showProse })),
}));
