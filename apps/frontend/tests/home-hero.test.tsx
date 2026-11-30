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
      const homeKey = key.replace(/^home\./, '') as keyof typeof en.home;
      return en.home[homeKey] ?? key;
    },
  }),
}));
vi.mock('@/components/ui/theme-toggle', () => ({
  ThemeToggle: () => <button type="button">theme</button>,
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
    expect(screen.getByRole('link', { name: '进入工作台' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('从经历出发，向岗位靠近。');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('上传简历')).toBeVisible();
    expect(screen.getByText('匹配岗位')).toBeVisible();
    expect(screen.getByText('优化投递')).toBeVisible();
  });

  it.each(locales)('uses the requested home copy for the %s locale', (locale) => {
    expect(getMessages(locale).home).toMatchObject({
      brandLine1: '简历优化',
      brandLine2: '工作台',
      docs: '文档',
      launchApp: '进入工作台',
    });
  });

  it('keeps desktop document overflow out of the page and within the two panels', () => {
    const { container } = render(<Hero />);

    expect(container.firstElementChild).toHaveClass('lg:h-dvh', 'lg:overflow-hidden');
    const section = screen.getByRole('heading', { level: 1 }).closest('section');
    expect(section).toHaveClass('min-h-0');
    const panels = section?.querySelectorAll(':scope > div');
    expect(panels).toHaveLength(2);
    panels?.forEach((panel) => {
      expect(panel).toHaveClass('min-h-0', 'lg:overflow-y-auto');
      expect(panel).toHaveAttribute('role', 'region');
      expect(panel).toHaveAttribute('tabindex', '0');
      expect(panel).toHaveClass('focus-visible:outline-2');
    });
  });
});
