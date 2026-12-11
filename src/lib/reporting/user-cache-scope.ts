/**
 * Per-user browser cache scoping so reporting/task localStorage caches never leak
 * across profiles on a shared browser, while migrating existing legacy keys once.
 */

let activeUserId: number | null = null;

export function setActiveUserCacheScope(userId: number | null): void {
  activeUserId = typeof userId === "number" && Number.isFinite(userId) && userId > 0 ? Math.floor(userId) : null;
}

export function getActiveUserCacheScope(): number | null {
  return activeUserId;
}

export function scopedCacheKey(baseKey: string): string {
  return activeUserId ? `${baseKey}:u${activeUserId}` : baseKey;
}

/**
 * Reads a user-scoped localStorage key. If absent and a legacy unscoped key exists,
 * migrates it once into the active user's namespace so existing insights/plans stay intact.
 */
export function readScopedStorage(baseKey: string): string | null {
  try {
    const scoped = scopedCacheKey(baseKey);
    const hit = localStorage.getItem(scoped);
    if (hit !== null) return hit;
    if (scoped !== baseKey) {
      const legacy = localStorage.getItem(baseKey);
      if (legacy !== null) {
        localStorage.setItem(scoped, legacy);
        return legacy;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function writeScopedStorage(baseKey: string, value: string): void {
  try {
    localStorage.setItem(scopedCacheKey(baseKey), value);
  } catch {
    // ignore storage quota errors
  }
}
