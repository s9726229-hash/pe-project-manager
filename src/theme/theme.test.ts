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

  it('accepts the warm-brown preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');
    expect(readStoredTheme()).toBe('warm-brown');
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

  it('applies and reads the root data attribute', () => {
    applyTheme('warm-brown');

    expect(document.documentElement.dataset.theme).toBe('warm-brown');
    expect(getAppliedTheme()).toBe('warm-brown');
  });

  it('initializes the stored theme before React mounts', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');

    expect(initializeTheme()).toBe('warm-brown');
    expect(document.documentElement.dataset.theme).toBe('warm-brown');
  });

  it('does not throw when persistence is blocked', () => {
    const storage = {
      setItem: vi.fn(() => {
        throw new Error('blocked');
      }),
    };

    expect(() => persistTheme('warm-brown', storage)).not.toThrow();
  });
});
