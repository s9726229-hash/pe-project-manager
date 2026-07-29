import { useCallback, useState } from 'react';
import {
  type Theme,
  applyTheme,
  getAppliedTheme,
  persistTheme,
} from './theme';

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => getAppliedTheme());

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
