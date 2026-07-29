import { Moon, SunMedium } from 'lucide-react';
import { useTheme } from '../../theme/useTheme';

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const Icon = isDark ? SunMedium : Moon;
  const label = isDark ? '切換暖色' : '切換深夜';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`${label}主題`}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Icon size={16} aria-hidden="true" />
      <span className="flex-1 text-left">{label}</span>
    </button>
  );
}
