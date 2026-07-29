import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import ThemeToggle from './ThemeToggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'dark';
  });

  it('describes the destination theme and switches it', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = screen.getByRole('button', { name: '切換暖棕主題' });
    expect(screen.getByText('切換暖棕')).toBeTruthy();

    await user.click(button);

    expect(screen.getByRole('button', { name: '切換深夜主題' })).toBeTruthy();
    expect(screen.getByText('切換深夜')).toBeTruthy();
  });
});
