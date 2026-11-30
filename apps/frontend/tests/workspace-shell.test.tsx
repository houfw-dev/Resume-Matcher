import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceShell } from '@/components/navigation/workspace-shell';

const route = vi.hoisted(() => ({ pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({ t: (key: string) => key, locale: 'en' }),
}));
vi.mock('@/components/ui/theme-toggle', () => ({
  ThemeToggle: () => <button type="button">theme</button>,
}));

beforeEach(() => {
  route.pathname = '/dashboard';
});

describe('WorkspaceShell', () => {
  it('keeps the landing page free of duplicate application navigation', () => {
    route.pathname = '/';
    render(<WorkspaceShell>home</WorkspaceShell>);
    expect(screen.getByText('home')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('marks exactly one current workspace route, including resume documents', () => {
    route.pathname = '/resumes/resume-1';
    render(<WorkspaceShell>document</WorkspaceShell>);
    expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /nav.dashboard/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it.each(['/builder', '/resume-wizard', '/resumes/resume-1/cover-letter'])(
    'uses focus mode instead of unsafe global links on %s',
    (pathname) => {
      route.pathname = pathname;
      render(<WorkspaceShell>editor</WorkspaceShell>);
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.getByText('editor')).toBeInTheDocument();
    }
  );
});
