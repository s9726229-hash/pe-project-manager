import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  getAppliedTheme,
  initializeTheme,
  persistTheme,
  readStoredTheme,
} from './theme';

describe('theme', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
  });

  it('uses dark when no preference exists', () => {
    expect(readStoredTheme()).toBe(DEFAULT_THEME);
  });

  it('accepts the warm-light preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-light');
    expect(readStoredTheme()).toBe('warm-light');
  });

  it('migrates the legacy warm-brown preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');
    expect(readStoredTheme()).toBe('warm-light');
  });

  it('rejects an unknown stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readStoredTheme()).toBe('dark');
  });

  it('falls back when storage cannot be read', () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error('blocked');
      }),
    };

    expect(readStoredTheme(storage)).toBe('dark');
  });

  it('applies and reads the warm-light root attribute', () => {
    applyTheme('warm-light');

    expect(document.documentElement.dataset.theme).toBe('warm-light');
    expect(getAppliedTheme()).toBe('warm-light');
  });

  it('initializes the stored warm-light theme before React mounts', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-light');

    expect(initializeTheme()).toBe('warm-light');
    expect(document.documentElement.dataset.theme).toBe('warm-light');
  });

  it('does not throw when persistence is blocked', () => {
    const storage = {
      setItem: vi.fn(() => {
        throw new Error('blocked');
      }),
    };

    expect(() => persistTheme('warm-light', storage)).not.toThrow();
  });
});
