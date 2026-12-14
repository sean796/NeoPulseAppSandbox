/**
 * Client insight highlights stay idle until the Properties left-panel site click.
 * URL restore and profile mount do not request that load.
 */

type Listener = () => void;

let requestedSiteId: string | null = null;
let requestVersion = 0;
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function requestClientInsightLoad(siteId: string): void {
  const trimmed = siteId.trim();
  if (!trimmed) return;
  requestedSiteId = trimmed;
  requestVersion += 1;
  notify();
}

export function clientInsightLoadRequested(siteId: string): boolean {
  return requestedSiteId === siteId.trim();
}

export function consumeClientInsightLoad(siteId: string): boolean {
  if (!clientInsightLoadRequested(siteId)) return false;
  requestedSiteId = null;
  return true;
}

export function readClientInsightLoadVersion(): number {
  return requestVersion;
}

export function subscribeClientInsightLoad(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetClientInsightLoadForTests(): void {
  requestedSiteId = null;
  requestVersion = 0;
  listeners.clear();
}
