import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from '@/app/(default)/settings/page';
import { sectionAnchorId } from '@/lib/utils/settings-sections';

const api = vi.hoisted(() => ({
  fetchLlmConfig: vi.fn(),
  fetchFeatureConfig: vi.fn(),
  fetchPromptConfig: vi.fn(),
  fetchFeaturePrompts: vi.fn(),
  fetchApiKeyStatus: vi.fn(),
  updateApiKeys: vi.fn(),
  updateLlmConfig: vi.fn(),
  testLlmConnection: vi.fn(),
  updateFeatureConfig: vi.fn(),
  updateFeaturePrompts: vi.fn(),
  deleteApiKey: vi.fn(),
  clearAllApiKeys: vi.fn(),
  resetDatabase: vi.fn(),
  refreshStatus: vi.fn(),
  setUiLanguage: vi.fn(),
  setContentLanguage: vi.fn(),
}));

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({ t: (key: string) => key, locale: 'en' }),
}));

vi.mock('@/lib/context/status-cache', () => ({
  useStatusCache: () => ({
    status: {
      status: 'ready',
      llm_configured: true,
      llm_healthy: true,
      database_stats: {
        total_resumes: 3,
        total_jobs: 4,
        total_improvements: 5,
      },
      has_master_resume: true,
    },
    isLoading: false,
    lastFetched: null,
    refreshStatus: api.refreshStatus,
  }),
}));

vi.mock('@/lib/context/language-context', () => ({
  useLanguage: () => ({
    contentLanguage: 'en',
    uiLanguage: 'en',
    setContentLanguage: api.setContentLanguage,
    setUiLanguage: api.setUiLanguage,
    languageNames: { en: 'English', es: 'Español' },
    supportedLanguages: ['en', 'es'],
    isLoading: false,
  }),
}));

vi.mock('@/lib/api/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/config')>();
  return {
    ...actual,
    fetchLlmConfig: api.fetchLlmConfig,
    fetchFeatureConfig: api.fetchFeatureConfig,
    fetchPromptConfig: api.fetchPromptConfig,
    fetchFeaturePrompts: api.fetchFeaturePrompts,
    fetchApiKeyStatus: api.fetchApiKeyStatus,
    updateApiKeys: api.updateApiKeys,
    updateLlmConfig: api.updateLlmConfig,
    testLlmConnection: api.testLlmConnection,
    updateFeatureConfig: api.updateFeatureConfig,
    updateFeaturePrompts: api.updateFeaturePrompts,
    deleteApiKey: api.deleteApiKey,
    clearAllApiKeys: api.clearAllApiKeys,
    resetDatabase: api.resetDatabase,
  };
});

vi.mock('@/components/settings/section-nav', () => ({
  SettingsSectionNav: () => <nav aria-label="settings.nav.label" />,
}));

vi.mock('@/components/ui/confirm-dialog', () => ({
  ConfirmDialog: () => null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchLlmConfig.mockResolvedValue({
    provider: 'openai',
    model: 'gpt-4o-mini',
    api_base: '',
    reasoning_effort: null,
  });
  api.fetchFeatureConfig.mockResolvedValue({
    enable_cover_letter: true,
    enable_outreach_message: true,
    enable_interview_prep: false,
  });
  api.fetchPromptConfig.mockResolvedValue({
    prompt_options: [],
    default_prompt_id: 'keywords',
  });
  api.fetchFeaturePrompts.mockResolvedValue({
    cover_letter_prompt: '',
    outreach_message_prompt: '',
    parse_resume_prompt: '',
    cover_letter_default: 'Cover letter default',
    outreach_message_default: 'Outreach default',
    parse_resume_default: 'Parse default',
  });
  api.fetchApiKeyStatus.mockResolvedValue({
    providers: [{ provider: 'openai', configured: true, masked_key: '••••test' }],
  });
  api.updateApiKeys.mockResolvedValue(undefined);
  api.updateLlmConfig.mockResolvedValue(undefined);
  api.refreshStatus.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

async function renderPage(parentKeyDown?: React.KeyboardEventHandler<HTMLDivElement>) {
  render(
    <div onKeyDown={parentKeyDown}>
      <SettingsPage />
    </div>
  );
  await screen.findByDisplayValue('gpt-4o-mini');
}

describe('settings workbench layout', () => {
  it('uses a full-width document header and one consistent six-metric grid', async () => {
    await renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'settings.title' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'common.back' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByTestId('settings-workbench')).toHaveClass('w-full', 'bg-background');
    expect(screen.getByTestId('settings-workbench')).not.toHaveClass('max-w-4xl', 'shadow-sw-lg');

    const grid = screen.getByTestId('settings-status-grid');
    expect(grid).toHaveClass('grid', 'md:grid-cols-3', 'xl:grid-cols-6');
    expect(grid.querySelectorAll('dt')).toHaveLength(6);
    expect(grid.querySelectorAll('dd')).toHaveLength(6);
    expect(grid.querySelectorAll('[class*="shadow-"]')).toHaveLength(0);
    for (const label of [
      'settings.statusCards.llm',
      'settings.statusCards.database',
      'settings.statusCards.resumes',
      'settings.statusCards.jobs',
      'settings.statusCards.improvements',
      'settings.statusCards.masterResume',
    ]) {
      expect(within(grid).getByText(label)).toBeVisible();
    }

    const sectionHeadings = screen.getAllByRole('heading', { level: 2 });
    expect(sectionHeadings).toHaveLength(5);
    for (const heading of sectionHeadings) expect(heading).toHaveClass('font-serif');
  });

  it('stops Enter propagation for every settings textarea without trapping other keys', async () => {
    const parentKeyDown = vi.fn();
    await renderPage(parentKeyDown);

    for (const id of ['coverLetterPrompt', 'outreachPrompt', 'parseResumePrompt']) {
      const textarea = document.getElementById(id);
      expect(textarea).toBeInstanceOf(HTMLTextAreaElement);
      fireEvent.keyDown(textarea as HTMLTextAreaElement, { key: 'Enter', bubbles: true });
    }
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.keyDown(document.getElementById('parseResumePrompt') as HTMLTextAreaElement, {
      key: 'a',
      bubbles: true,
    });
    expect(parentKeyDown).toHaveBeenCalledTimes(1);
  });

  it('keeps language button names and both language update paths intact', async () => {
    await renderPage();
    const spanishOptions = screen.getAllByRole('button', { name: 'Español' });
    expect(spanishOptions).toHaveLength(2);

    fireEvent.click(spanishOptions[0] as HTMLButtonElement);
    expect(api.setUiLanguage).toHaveBeenCalledWith('es');
    fireEvent.click(spanishOptions[1] as HTMLButtonElement);
    expect(api.setContentLanguage).toHaveBeenCalledWith('es');
  });

  it('keeps secrets in the encrypted key update and out of the LLM config payload', async () => {
    await renderPage();
    const section = document.getElementById(sectionAnchorId('llm'));
    expect(section).not.toBeNull();
    const llm = within(section as HTMLElement);

    fireEvent.change(llm.getByLabelText('settings.llmConfiguration.apiKeyLabel'), {
      target: { value: 'unit-test-only' },
    });
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(llm.getByRole('button', { name: 'common.save' }));
    });

    expect(api.updateApiKeys).toHaveBeenCalledWith({ openai: 'unit-test-only' });
    expect(api.updateLlmConfig).toHaveBeenCalledWith({
      provider: 'openai',
      model: 'gpt-4o-mini',
      api_base: null,
      reasoning_effort: '',
    });
    expect(api.updateLlmConfig.mock.calls[0]?.[0]).not.toHaveProperty('api_key');

    act(() => {
      vi.runAllTimers();
    });
  });
});
