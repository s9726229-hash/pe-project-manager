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

export const THEME_CHANGE_EVENT = 'pe-pm:theme-change';
let switchFrameId: number | null = null;

export function applyTheme(
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  const prev = root.dataset.theme;
  if (prev === theme) return;

  // 若是從既有主題切換（非初次載入），暫停過渡動畫一幀讓全頁同步瞬切、避免頓挫
  const isSwitching = !!prev;
  if (isSwitching && root.classList) {
    root.classList.add('theme-switching');
  }

  root.dataset.theme = theme;

  if (isSwitching && root.classList) {
    // 強制結算該幀樣式後於下一幀恢復 hover 過渡
    void root.offsetHeight;
    if (typeof requestAnimationFrame === 'function') {
      if (switchFrameId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(switchFrameId);
      }
      switchFrameId = requestAnimationFrame(() => {
        root.classList.remove('theme-switching');
        switchFrameId = null;
      });
    } else {
      root.classList.remove('theme-switching');
    }
  }

  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent<Theme>(THEME_CHANGE_EVENT, { detail: theme }));
  }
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
