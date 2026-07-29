import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from './theme';
import { useTheme } from './useTheme';

function Harness() {
  const { theme, toggleTheme } = useTheme();
  return <button onClick={toggleTheme}>{theme}</button>;
}

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'dark';
  });

  it('toggles the root theme and persists the preference', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'dark' }));

    expect(screen.getByRole('button', { name: 'warm-brown' })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('warm-brown');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('warm-brown');
  });
});
