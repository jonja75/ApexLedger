// Keeps what you've typed or analysed on the Log screen until you add it or discard it,
// so moving to another tab (or the camera) never loses it, and other screens can remind you about it.
import type { IntakeAnalysis, IntakeSource } from '../types/intake.ts';

export type PendingIntake = {
  analysis: IntakeAnalysis;
  source: IntakeSource;
  rawInput: string | null;
  previewUri?: string;
  clarificationAnswer?: string;
};

export type Draft = { text: string; pending: PendingIntake | null };

let draft: Draft = { text: '', pending: null };
const listeners = new Set<(d: Draft) => void>();

export const draftStore = {
  get: (): Draft => draft,
  set(patch: Partial<Draft>) {
    draft = { ...draft, ...patch };
    listeners.forEach((l) => l(draft));
  },
  clear() {
    draftStore.set({ text: '', pending: null });
  },
  subscribe(l: (d: Draft) => void): () => void {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
