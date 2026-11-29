import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Hero from '@/components/home/hero';
import { locales } from '@/i18n/config';
import { getMessages } from '@/lib/i18n/messages';
import en from '@/messages/en.json';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string) => {
      const homeMessages: Record<string, string> = {
        'home.brandLine1': en.home.brandLine1,
        'home.brandLine2': en.home.brandLine2,
        'home.docs': en.home.docs,
        'home.launchApp': en.home.launchApp,
      };
      return homeMessages[key] ?? key;
    },
  }),
}));

describe('home hero', () => {
  it('shows the requested Chinese copy and repository link', () => {
    render(<Hero />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('简历优化工作台');
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/houfw-dev/Resume-Matcher'
    );
    expect(screen.getByRole('link', { name: '文档' })).toHaveAttribute(
      'href',
      'https://resumematcher.fyi'
    );
    expect(screen.getByRole('link', { name: '打开工作台' })).toHaveAttribute('href', '/dashboard');
  });

  it.each(locales)('uses the requested home copy for the %s locale', (locale) => {
    expect(getMessages(locale).home).toMatchObject({
      brandLine1: '简历优化',
      brandLine2: '工作台',
      docs: '文档',
      launchApp: '打开工作台',
    });
  });
});
