export type Theme = 'dark' | 'warm-light';

export const THEME_STORAGE_KEY = 'pe-pm:theme';
export const DEFAULT_THEME: Theme = 'dark';

function isTheme(value: string | null | undefined): value is Theme {
  return value === 'dark' || value === 'warm-light';
}

export function readStoredTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): Theme {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    if (value === 'warm-brown') return 'warm-light';
    return isTheme(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function getAppliedTheme(
  root: HTMLElement = document.documentElement,
): Theme {
  return isTheme(root.dataset.theme) ? root.dataset.theme : DEFAULT_THEME;
}

export function applyTheme(
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset.theme = theme;
}

export function persistTheme(
  theme: Theme,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Keep the visual change active for this session when storage is blocked.
  }
}

export function initializeTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
  root: HTMLElement = document.documentElement,
): Theme {
  const theme = readStoredTheme(storage);
  applyTheme(theme, root);
  return theme;
}
