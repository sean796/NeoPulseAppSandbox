import { describe, expect, it, beforeEach } from 'vitest';
import {
  getDecisionModel,
  DEFAULT_SETTINGS,
} from '@/lib/optimization-settings-storage';
import {
  readGlobalDecisionAgentModel,
  resetAgentModelCacheForTests,
  writeGlobalDecisionAgentModel,
} from '@/lib/global-agent-models';
import { resolveModelForAgentCategory } from '@/lib/openrouter-agent-category-api';
import { normalizeOpenRouterChatModel } from '@/lib/openrouter-app-api';

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Decision Agent Settings & Category', () => {
  beforeEach(() => {
    const mem = createMemoryLocalStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = mem;
    (globalThis as unknown as { window: unknown }).window = { localStorage: mem };
    resetAgentModelCacheForTests();
  });

  it('defaults decisionModel to google/gemini-4-hydrogen in DEFAULT_SETTINGS', () => {
    expect(DEFAULT_SETTINGS.decisionModel).toBe('google/gemini-4-hydrogen');
  });

  it('reads global decision agent model default when cache is empty', () => {
    expect(readGlobalDecisionAgentModel()).toBe('google/gemini-4-hydrogen');
    expect(getDecisionModel()).toBe('google/gemini-4-hydrogen');
  });

  it('migrates a stored retired liquid/d1.1 decision model to the listed replacement', () => {
    writeGlobalDecisionAgentModel('liquid/d1.1');
    expect(readGlobalDecisionAgentModel()).toBe('liquid/lfm-2.5-24b-a2b');
    expect(getDecisionModel()).toBe('liquid/lfm-2.5-24b-a2b');
  });

  it('persists and retrieves updated global decision agent model in memory', () => {
    writeGlobalDecisionAgentModel('liquid/lfm-2.5-24b-a2b');
    expect(readGlobalDecisionAgentModel()).toBe('liquid/lfm-2.5-24b-a2b');
    expect(getDecisionModel()).toBe('liquid/lfm-2.5-24b-a2b');
  });

  it('ignores site-specific decisionModel in localStorage', () => {
    const siteId = 'test-site-99';
    localStorage.setItem(
      `optimization_settings_${siteId}`,
      JSON.stringify({ decisionModel: 'google/gemini-2.5-flash-lite' }),
    );
    expect(getDecisionModel(siteId)).toBe('google/gemini-4-hydrogen');
    writeGlobalDecisionAgentModel('google/gemini-2.5-flash-lite');
    expect(getDecisionModel(siteId)).toBe('google/gemini-2.5-flash-lite');
  });

  it('resolves model for decision agent category', () => {
    expect(resolveModelForAgentCategory('decision')).toBe('google/gemini-4-hydrogen');
    writeGlobalDecisionAgentModel('deepseek/deepseek-v4.1-flash');
    expect(resolveModelForAgentCategory('decision')).toBe('deepseek/deepseek-v4.1-flash');
  });

  it('normalizes liquid/d1.1 and liquid/lfm-2.5-2.6b to policy-compliant liquid/lfm-2.5-24b-a2b', () => {
    expect(normalizeOpenRouterChatModel('liquid/d1.1')).toBe('liquid/lfm-2.5-24b-a2b');
    expect(normalizeOpenRouterChatModel('liquid/lfm-2.5-2.6b')).toBe('liquid/lfm-2.5-24b-a2b');
    expect(normalizeOpenRouterChatModel('liquid/lfm-2.5-2.6b:free')).toBe('liquid/lfm-2.5-24b-a2b');
    expect(normalizeOpenRouterChatModel('google/gemini-2.5-flash')).toBe('google/gemini-2.5-flash');
  });
});
