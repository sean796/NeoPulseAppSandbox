import { beforeEach, describe, expect, it } from "vitest";
import {
  getActiveUserCacheScope,
  readScopedStorage,
  scopedCacheKey,
  setActiveUserCacheScope,
  writeScopedStorage,
} from "../user-cache-scope";

const store = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: mockLocalStorage,
  configurable: true,
});

describe("user-cache-scope", () => {
  beforeEach(() => {
    store.clear();
    setActiveUserCacheScope(null);
  });

  it("namespaces keys per active user ID so profiles cannot read each other's caches", () => {
    setActiveUserCacheScope(2);
    expect(getActiveUserCacheScope()).toBe(2);
    expect(scopedCacheKey("neo-pulse-reporting-overview-brief:v8")).toBe(
      "neo-pulse-reporting-overview-brief:v8:u2",
    );

    writeScopedStorage("neo-pulse-reporting-done-priority-fixes:v1", JSON.stringify(["fix-a"]));
    expect(readScopedStorage("neo-pulse-reporting-done-priority-fixes:v1")).toBe('["fix-a"]');

    setActiveUserCacheScope(4);
    expect(readScopedStorage("neo-pulse-reporting-done-priority-fixes:v1")).toBeNull();
  });

  it("migrates a legacy unscoped key once into the active user's namespace", () => {
    store.set("neo-pulse-reporting-overview-brief:v8", '{"brief":true}');
    setActiveUserCacheScope(2);
    expect(readScopedStorage("neo-pulse-reporting-overview-brief:v8")).toBe('{"brief":true}');
    expect(store.get("neo-pulse-reporting-overview-brief:v8:u2")).toBe('{"brief":true}');
  });
});
