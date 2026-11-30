import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/lib/context/theme-context';
import { ThemeToggle } from '@/components/ui/theme-toggle';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({ t: (key: string) => key, locale: 'en' }),
}));

function renderToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = '';
});

describe('ThemeToggle', () => {
  it('defaults to light and persists both theme changes', () => {
    renderToggle();
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('resume_matcher_theme')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'common.switchToDark' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem('resume_matcher_theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'common.switchToLight' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: 'common.switchToLight' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(localStorage.getItem('resume_matcher_theme')).toBe('light');
  });

  it('restores a saved dark preference without changing the light default', async () => {
    localStorage.setItem('resume_matcher_theme', 'dark');
    renderToggle();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'common.switchToLight' })).toBeInTheDocument()
    );
    expect(document.documentElement).toHaveClass('dark');
  });

  it('keeps the in-session toggle usable when storage is blocked', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderToggle();
    fireEvent.click(screen.getByRole('button', { name: 'common.switchToDark' }));
    expect(document.documentElement).toHaveClass('dark');
    setItem.mockRestore();
  });
});
