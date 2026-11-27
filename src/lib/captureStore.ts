// Hands a captured photo from the full-screen camera modal back to the Log tab.
export type Capture = { uri: string; width: number; height: number; kind: 'label' | 'meal' };

let pending: Capture | null = null;
const listeners = new Set<(c: Capture) => void>();

export const captureStore = {
  put(c: Capture) {
    pending = c;
    listeners.forEach((l) => l(c));
  },
  take(): Capture | null {
    const c = pending;
    pending = null;
    return c;
  },
  subscribe(l: (c: Capture) => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
