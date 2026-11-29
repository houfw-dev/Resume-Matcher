import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaginatedPreview } from '@/components/preview/paginated-preview';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { DEFAULT_TEMPLATE_SETTINGS } from '@/lib/types/template-settings';

const zhMessages: Record<string, string> = {
  'resume.sections.summary': '个人优势',
  'resume.sections.skills': '专业技能',
  'resume.sections.skillsOnly': '专业技能',
};

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({ t: (key: string) => zhMessages[key] ?? key }),
}));

vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({ contentLanguage: 'zh' }),
}));

// Pagination geometry is irrelevant here; keep the real PaginatedPreview and
// real Resume/SingleColumn render path while avoiding jsdom layout measurement.
vi.mock('@/components/preview/use-pagination', () => ({
  usePagination: () => ({
    pages: [{ pageNumber: 1, contentOffset: 0, contentEnd: 1000 }],
    isCalculating: false,
  }),
}));

const resumeData: ResumeData = {
  personalInfo: { name: '测试用户' },
  summary: '专注于后端开发。',
  additional: { technicalSkills: ['熟悉 Java'] },
  sectionMeta: [
    {
      id: 'summary',
      key: 'summary',
      displayName: 'Summary',
      sectionType: 'text',
      isDefault: true,
      isVisible: true,
      order: 0,
    },
    {
      id: 'additional',
      key: 'additional',
      displayName: '技能清单',
      sectionType: 'stringList',
      isDefault: true,
      isVisible: true,
      order: 1,
    },
  ],
} as ResumeData;

describe('PaginatedPreview default section titles', () => {
  it.each(['swiss-single', 'modern'] as const)(
    'localizes stored default titles in the real %s template',
    (template) => {
      render(
        <PaginatedPreview
          resumeData={resumeData}
          settings={{ ...DEFAULT_TEMPLATE_SETTINGS, template }}
        />
      );

      // Both the hidden measurement instance and the visible page must agree.
      expect(screen.getAllByText('个人优势', { exact: true })).toHaveLength(2);
      expect(screen.getAllByText('专业技能', { exact: true })).toHaveLength(2);
      expect(screen.queryByText('SUMMARY', { exact: true })).not.toBeInTheDocument();
      expect(screen.queryByText('Summary', { exact: true })).not.toBeInTheDocument();
      expect(screen.queryByText('技能清单', { exact: true })).not.toBeInTheDocument();

      // Display localization must not rewrite the editable/confirmation payload.
      expect(resumeData.sectionMeta?.map((section) => section.displayName)).toEqual([
        'Summary',
        '技能清单',
      ]);
    }
  );
});
