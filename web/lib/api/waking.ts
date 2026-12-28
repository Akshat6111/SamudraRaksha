/** Whether any call is waiting for the free server to start, for the notice to show. */
let waiting = 0;
const listeners = new Set<() => void>();

export function setWaiting(change: 1 | -1): void {
  waiting += change;
  listeners.forEach((listener) => listener());
}

export const isWaking = () => waiting > 0;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
