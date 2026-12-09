import { useCallback, useEffect, useState } from 'react';
import {
  type Theme,
  THEME_CHANGE_EVENT,
  applyTheme,
  getAppliedTheme,
  persistTheme,
} from './theme';

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => getAppliedTheme());

  useEffect(() => {
    function onThemeChange(event: Event) {
      const next = (event as CustomEvent<Theme>).detail ?? getAppliedTheme();
      setThemeState(next);
    }
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const setTheme = useCallback((nextTheme: Theme) => {
    applyTheme(nextTheme);
    persistTheme(nextTheme);
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'warm-light' : 'dark');
  }, [setTheme, theme]);

  return { theme, setTheme, toggleTheme };
}
