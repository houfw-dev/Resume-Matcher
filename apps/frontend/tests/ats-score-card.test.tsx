import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ATSScoreCard } from '@/components/tailor/ats-score-card';
import zh from '@/messages/zh.json';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    locale: 'zh',
    t: (key: string) => {
      const value: unknown = key
        .split('.')
        .reduce<unknown>(
          (current, segment) =>
            current && typeof current === 'object'
              ? (current as Record<string, unknown>)[segment]
              : undefined,
          zh
        );
      return typeof value === 'string' ? value : key;
    },
  }),
}));

const score = {
  overall_score: 86.4,
  sub_scores: { keyword_match: 72, skills_coverage: 90, section_completeness: 100 },
  missing_keywords: ['用户访谈'],
  injectable_keywords: ['设计系统'],
  recommendations: ['补充一次有量化结果的用户访谈。'],
};

describe('ATSScoreCard', () => {
  it('renders localized, semantic Swiss data without rounded or animated bars', () => {
    const { container } = render(<ATSScoreCard atsScore={score} />);
    expect(screen.getByRole('heading', { name: 'ATS 得分详情' })).toBeVisible();
    expect(screen.getByText('86.4')).toBeVisible();
    expect(screen.getByText('关键词匹配')).toBeVisible();
    expect(screen.getByText('缺失关键词')).toBeVisible();
    expect(screen.getByText('主简历已支持')).toBeVisible();
    expect(screen.getByText('补充一次有量化结果的用户访谈。')).toBeVisible();
    expect(screen.getByRole('meter', { name: '匹配度' })).toHaveAttribute('aria-valuenow', '86.4');
    expect(container.querySelector('[class*="rounded"]')).toBeNull();
    expect(container.querySelector('[class*="transition-all"]')).toBeNull();
  });

  it('clamps invalid meter values while keeping a readable score fallback', () => {
    render(
      <ATSScoreCard
        atsScore={{
          ...score,
          overall_score: Number.NaN,
          sub_scores: { ...score.sub_scores, keyword_match: 140 },
        }}
      />
    );
    expect(screen.getByText('—')).toBeVisible();
    expect(screen.getByRole('meter', { name: '匹配度' })).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByRole('meter', { name: '关键词匹配' })).toHaveAttribute(
      'aria-valuenow',
      '100'
    );
  });
});
