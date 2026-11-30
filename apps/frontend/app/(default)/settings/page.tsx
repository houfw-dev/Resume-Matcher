'use client';

import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  fetchLlmConfig,
  updateLlmConfig,
  testLlmConnection,
  fetchFeatureConfig,
  updateFeatureConfig,
  fetchPromptConfig,
  updatePromptConfig,
  clearAllApiKeys,
  resetDatabase,
  PROVIDER_INFO,
  fetchFeaturePrompts,
  updateFeaturePrompts,
  FeaturePromptsError,
  fetchApiKeyStatus,
  updateApiKeys,
  deleteApiKey,
  llmProviderToKeyProvider,
  API_KEY_PROVIDER_INFO,
  type LLMConfigUpdate,
  type LLMProvider,
  type LLMHealthCheck,
  type PromptOption,
  type ReasoningEffort,
  type FeaturePromptsUpdate,
  type ApiKeyProviderStatus,
  type ApiKeyProvider,
} from '@/lib/api/config';
import { API_URL } from '@/lib/api/client';
import { getVersionString } from '@/lib/config/version';
import { ToggleSwitch } from '@/components/ui/toggle-switch';
import { useStatusCache } from '@/lib/context/status-cache';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dropdown } from '@/components/ui/dropdown';
import { PageHeader } from '@/components/ui/page-header';
import { SettingsSectionNav } from '@/components/settings/section-nav';
import Save from 'lucide-react/dist/esm/icons/save';
import Key from 'lucide-react/dist/esm/icons/key';
import Activity from 'lucide-react/dist/esm/icons/activity';
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left';
import CheckCircle2 from 'lucide-react/dist/esm/icons/check-circle-2';
import XCircle from 'lucide-react/dist/esm/icons/x-circle';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw';
import Clock from 'lucide-react/dist/esm/icons/clock';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2';
import { useLanguage } from '@/lib/context/language-context';
import { useTranslations } from '@/lib/i18n';
import { ATTACHMENT_DRAFT_STORAGE_PREFIX } from '@/lib/utils/attachment-draft-storage';
import { RESUME_DRAFT_STORAGE_PREFIX, safeStorage } from '@/lib/utils/resume-draft-storage';
import { SETTINGS_SECTION_IDS, sectionAnchorId } from '@/lib/utils/settings-sections';
import type { SupportedLanguage } from '@/lib/api/config';
import type { Locale } from '@/i18n/config';

type Status = 'idle' | 'loading' | 'saving' | 'saved' | 'error' | 'testing';

const PROVIDERS: LLMProvider[] = [
  'openai',
  'openai_compatible',
  'azure_foundry',
  'anthropic',
  'openrouter',
  'gemini',
  'deepseek',
  'groq',
  'ollama',
];

const SEGMENTED_BUTTON_BASE =
  'min-h-11 border border-border px-3 py-2 font-mono text-xs uppercase tracking-wide shadow-sw-xs hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const SEGMENTED_BUTTON_ACTIVE = 'bg-primary text-white hover:bg-primary/90';
const SEGMENTED_BUTTON_INACTIVE = 'bg-background text-foreground hover:bg-secondary';
const SETTINGS_SECTION_CLASS = 'scroll-mt-44 space-y-6 lg:scroll-mt-36';

const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key === 'Enter') event.stopPropagation();
};

function SectionHeading({
  index,
  title,
  action,
  danger = false,
}: {
  index: string;
  title: string;
  action?: ReactNode;
  danger?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between ${
        danger ? 'border-destructive' : 'border-border'
      }`}
    >
      <div className="flex min-w-0 items-baseline gap-4">
        <span
          className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
            danger ? 'text-ink' : 'text-primary-strong'
          }`}
        >
          {index}
        </span>
        <h2
          className={`text-balance font-serif text-2xl font-bold leading-tight tracking-tight sm:text-3xl ${
            danger ? 'text-destructive-strong' : 'text-ink'
          }`}
        >
          {title}
        </h2>
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-3">{action}</div>}
    </div>
  );
}

function StatusMetric({
  label,
  value,
  indicator,
}: {
  label: string;
  value: string | number;
  indicator?: 'success' | 'danger' | 'warning';
}) {
  const indicatorClass = {
    success: 'bg-success',
    danger: 'bg-destructive',
    warning: 'bg-warning',
  };

  return (
    <div className="flex min-h-28 flex-col justify-between gap-5 border-b border-r border-border bg-background p-4 sm:p-5">
      <dt className="font-mono text-xs font-bold uppercase tracking-wider text-steel-grey">
        {label}
      </dt>
      <dd className="m-0 flex items-center gap-2 font-mono text-xl font-bold tabular-nums text-ink">
        {indicator && (
          <span
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 border border-border ${indicatorClass[indicator]}`}
          />
        )}
        {value}
      </dd>
    </div>
  );
}

const unwrapCodeBlock = (value?: string | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```\s*$/);
  if (fenced) {
    return fenced[1]?.trimEnd() || null;
  }
  return trimmed;
};

const getHealthCheckMessage = (
  t: (key: string, params?: Record<string, string | number>) => string,
  baseKey: string,
  code?: string,
  fallback?: string
): string | null => {
  if (code) {
    const key = `${baseKey}.${code}`;
    const localized = t(key);
    return localized !== key ? localized : (fallback ?? code);
  }
  return fallback ?? null;
};

export default function SettingsPage() {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);

  // LLM Config state
  const [provider, setProvider] = useState<LLMProvider>('openai');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiBase, setApiBase] = useState('');
  const [hasStoredApiKey, setHasStoredApiKey] = useState(false);
  // Per-provider encrypted key store status (drives the saved/empty hints and
  // the provider key list). Keyed by key-store provider name.
  const [apiKeyStatuses, setApiKeyStatuses] = useState<ApiKeyProviderStatus[]>([]);
  // 'auto' is the UI sentinel for "do not send reasoning_effort". Maps to
  // empty string when persisted to the backend (so gpt-5 auto-migration
  // won't re-fire on next load). Typed tightly so invalid values can't leak
  // through the save path.
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort | 'auto'>('auto');

  // Use cached system status (loaded on app start, refreshes every 30 min)
  const {
    status: systemStatus,
    isLoading: statusLoading,
    lastFetched,
    refreshStatus,
  } = useStatusCache();

  // Health check result from manual test
  const [healthCheck, setHealthCheck] = useState<LLMHealthCheck | null>(null);

  // Feature config state
  const [enableCoverLetter, setEnableCoverLetter] = useState(false);
  const [enableOutreach, setEnableOutreach] = useState(false);
  const [enableInterviewPrep, setEnableInterviewPrep] = useState(false);
  const [featureConfigLoading, setFeatureConfigLoading] = useState(false);
  const [promptConfigLoading, setPromptConfigLoading] = useState(false);
  const [promptOptions, setPromptOptions] = useState<PromptOption[]>([]);
  const [defaultPromptId, setDefaultPromptId] = useState('keywords');

  // Custom feature prompts (cover letter, cold outreach, resume parse).
  // Empty string means "use default"; the backend's *_default fields give
  // us the actual default text for placeholder display.
  const [coverLetterPrompt, setCoverLetterPrompt] = useState('');
  const [outreachPrompt, setOutreachPrompt] = useState('');
  const [parseResumePrompt, setParseResumePrompt] = useState('');
  const [coverLetterDefault, setCoverLetterDefault] = useState('');
  const [outreachDefault, setOutreachDefault] = useState('');
  const [parseResumeDefault, setParseResumeDefault] = useState('');
  const [featurePromptSaving, setFeaturePromptSaving] = useState<string | null>(null);
  const [featurePromptError, setFeaturePromptError] = useState<{
    field: string;
    missing: string[];
  } | null>(null);

  // Per-provider key deletion confirm target (null = dialog closed).
  const [keyToDelete, setKeyToDelete] = useState<ApiKeyProvider | null>(null);

  // Danger Zone state
  const [showClearApiKeysDialog, setShowClearApiKeysDialog] = useState(false);
  const [showResetDatabaseDialog, setShowResetDatabaseDialog] = useState(false);
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [successMessage, setSuccessDialogMessage] = useState({ title: '', description: '' });
  const [isResetting, setIsResetting] = useState(false);

  // Language settings
  const {
    contentLanguage,
    uiLanguage,
    setContentLanguage,
    setUiLanguage,
    languageNames,
    supportedLanguages,
    isLoading: languageLoading,
  } = useLanguage();

  // Translations
  const { t } = useTranslations();
  const providerInfo = PROVIDER_INFO[provider] ?? PROVIDER_INFO['openai'];
  const fallbackPromptOptions = useMemo<PromptOption[]>(
    () => [
      {
        id: 'nudge',
        label: t('tailor.promptOptions.nudge.label'),
        description: t('tailor.promptOptions.nudge.description'),
      },
      {
        id: 'keywords',
        label: t('tailor.promptOptions.keywords.label'),
        description: t('tailor.promptOptions.keywords.description'),
      },
      {
        id: 'full',
        label: t('tailor.promptOptions.full.label'),
        description: t('tailor.promptOptions.full.description'),
      },
    ],
    [t]
  );
  const promptOptionOverrides = useMemo<Record<string, { label: string; description: string }>>(
    () => ({
      nudge: {
        label: t('tailor.promptOptions.nudge.label'),
        description: t('tailor.promptOptions.nudge.description'),
      },
      keywords: {
        label: t('tailor.promptOptions.keywords.label'),
        description: t('tailor.promptOptions.keywords.description'),
      },
      full: {
        label: t('tailor.promptOptions.full.label'),
        description: t('tailor.promptOptions.full.description'),
      },
    }),
    [t]
  );
  const localizedPromptOptions = useMemo(() => {
    const options = promptOptions.length ? promptOptions : fallbackPromptOptions;
    return options.map((option) => {
      const override = promptOptionOverrides[option.id];
      return override ? { ...option, ...override } : option;
    });
  }, [promptOptions, fallbackPromptOptions, promptOptionOverrides]);
  const healthDetailItems = useMemo(() => {
    if (!healthCheck) return [];

    return [
      {
        key: 'testPrompt',
        label: t('settings.llmConfiguration.testPromptLabel'),
        value: unwrapCodeBlock(healthCheck.test_prompt),
      },
      {
        key: 'modelOutput',
        label: t('settings.llmConfiguration.modelOutputLabel'),
        value: unwrapCodeBlock(healthCheck.model_output),
      },
      {
        key: 'reasoningContent',
        label: t('settings.llmConfiguration.reasoningContentLabel'),
        value: unwrapCodeBlock(healthCheck.reasoning_content),
      },
      {
        key: 'errorDetail',
        label: t('settings.llmConfiguration.errorDetailLabel'),
        value: unwrapCodeBlock(healthCheck.error_detail),
      },
    ].filter((item) => item.value);
  }, [healthCheck, t]);
  const healthCheckError = useMemo(() => {
    if (!healthCheck) return null;
    return getHealthCheckMessage(
      t,
      'settings.llmConfiguration.healthErrors',
      healthCheck.error_code,
      healthCheck.error
    );
  }, [healthCheck, t]);
  const healthCheckWarning = useMemo(() => {
    if (!healthCheck) return null;
    return getHealthCheckMessage(
      t,
      'settings.llmConfiguration.healthWarnings',
      healthCheck.warning_code,
      healthCheck.warning
    );
  }, [healthCheck, t]);

  // Load LLM config and feature config on mount
  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      try {
        const [llmConfig, featureConfig, promptConfig, featurePrompts, keyStatus] =
          await Promise.all([
            fetchLlmConfig().catch(() => null),
            fetchFeatureConfig().catch(() => null),
            fetchPromptConfig().catch(() => null),
            fetchFeaturePrompts().catch(() => null),
            fetchApiKeyStatus().catch(() => null),
          ]);

        if (cancelled) return;

        const statuses = keyStatus?.providers ?? [];
        setApiKeyStatuses(statuses);

        if (llmConfig) {
          const providerFromBackend = llmConfig.provider || 'openai';
          const safeProvider = PROVIDERS.includes(providerFromBackend as LLMProvider)
            ? (providerFromBackend as LLMProvider)
            : 'openai';
          setProvider(safeProvider);
          setModel(llmConfig.model || PROVIDER_INFO[safeProvider].defaultModel);
          // Whether THIS provider already has an encrypted key (per-provider,
          // not the legacy shared slot) drives the "leave blank to keep" hint.
          const keyProvider = llmProviderToKeyProvider(safeProvider);
          setHasStoredApiKey(statuses.some((s) => s.provider === keyProvider && s.configured));
          setApiKey('');
          setApiBase(llmConfig.api_base || '');
          setReasoningEffort((llmConfig.reasoning_effort as ReasoningEffort | null) ?? 'auto');

          if (providerFromBackend !== safeProvider) {
            setError(t('settings.errors.unknownProvider', { provider: providerFromBackend }));
          }
        }

        if (featureConfig) {
          setEnableCoverLetter(featureConfig.enable_cover_letter);
          setEnableOutreach(featureConfig.enable_outreach_message);
          setEnableInterviewPrep(featureConfig.enable_interview_prep);
        }

        if (promptConfig) {
          setPromptOptions(promptConfig.prompt_options || []);
          setDefaultPromptId(promptConfig.default_prompt_id || 'keywords');
        }

        if (featurePrompts) {
          setCoverLetterPrompt(featurePrompts.cover_letter_prompt);
          setOutreachPrompt(featurePrompts.outreach_message_prompt);
          setParseResumePrompt(featurePrompts.parse_resume_prompt);
          setCoverLetterDefault(featurePrompts.cover_letter_default);
          setOutreachDefault(featurePrompts.outreach_message_default);
          setParseResumeDefault(featurePrompts.parse_resume_default);
        }

        setStatus('idle');
      } catch (err) {
        console.error('Failed to load settings', err);
        if (!cancelled) {
          setError(t('settings.errors.unableToConnectBackend'));
          setStatus('error');
        }
      }
    }

    loadConfig();
    return () => {
      cancelled = true;
    };
  }, [t]);

  // Whether a given key-store provider currently has a saved key.
  const providerHasStoredKey = (p: LLMProvider): boolean => {
    const keyProvider = llmProviderToKeyProvider(p);
    return apiKeyStatuses.some((s) => s.provider === keyProvider && s.configured);
  };

  // Re-fetch the per-provider key status (after save/delete/clear).
  const refreshApiKeyStatus = async (): Promise<ApiKeyProviderStatus[]> => {
    const status = await fetchApiKeyStatus().catch(() => null);
    const statuses = status?.providers ?? [];
    setApiKeyStatuses(statuses);
    return statuses;
  };

  // Delete one provider's saved key (per-row action).
  const handleDeleteApiKey = async (keyProvider: ApiKeyProvider) => {
    try {
      await deleteApiKey(keyProvider);
      const statuses = await refreshApiKeyStatus();
      if (llmProviderToKeyProvider(provider) === keyProvider) {
        setHasStoredApiKey(false);
      }
      // Keep the local hint in sync even if the active provider differs.
      void statuses;
    } catch (err) {
      console.error('Failed to delete API key', err);
      setError((err as Error).message || t('settings.errors.unableToSaveConfiguration'));
    } finally {
      setKeyToDelete(null);
    }
  };

  // Handle provider change
  const handleProviderChange = (newProvider: LLMProvider) => {
    const nextInfo = PROVIDER_INFO[newProvider];
    setProvider(newProvider);
    setModel(nextInfo.defaultModel);

    // H-09: the Base URL field is shared across providers, so an endpoint left
    // over from the previous one used to be persisted against the next —
    // e.g. Azure -> Anthropic routed every Claude call at the Azure host.
    //
    // Reset on EVERY actual switch and seed only the destination's own default.
    // Keying off the previous provider's flags was not enough: a base URL typed
    // manually under a provider that declares neither (openai, anthropic, ...)
    // survived the switch and was saved as Azure's required endpoint.
    if (newProvider !== provider) {
      setApiBase(nextInfo.defaultBaseUrl ?? '');
    } else if (nextInfo.defaultBaseUrl && !apiBase.trim()) {
      setApiBase(nextInfo.defaultBaseUrl);
    }

    // Clear the key input on switch, but drive the "has stored key" hint from
    // the per-provider store so a saved key for the new provider is recognized
    // (each provider keeps its own key — switching no longer wipes anything).
    setApiKey('');
    setHasStoredApiKey(providerHasStoredKey(newProvider));
  };

  // Save configuration
  const handleSave = async () => {
    setStatus('saving');
    setError(null);
    setHealthCheck(null);

    try {
      if (requiresApiKey && !apiKey.trim() && !hasStoredApiKey) {
        setError(t('settings.errors.apiKeyRequired'));
        setStatus('error');
        return;
      }
      if (requiresApiBase && !apiBase.trim()) {
        setError(t('settings.errors.baseUrlRequired', { provider: providerInfo.name }));
        setStatus('error');
        return;
      }

      const trimmedKey = apiKey.trim();

      // (1) Persist the key to the encrypted PER-PROVIDER store (only when the
      // user typed a new one). This is the bug fix: keys no longer ride on the
      // shared config slot, so saving one provider never wipes another's key.
      if (trimmedKey) {
        const keyProvider = llmProviderToKeyProvider(provider);
        await updateApiKeys({ [keyProvider]: trimmedKey } as Record<ApiKeyProvider, string>);
      }

      // (2) Persist non-secret LLM config — WITHOUT api_key.
      const update: LLMConfigUpdate = {
        provider,
        model: model.trim(),
        api_base: apiBase.trim() || null,
        // Map UI sentinel 'auto' → '' so the server persists an empty string
        // and the gpt-5 auto-migration won't re-fire.
        reasoning_effort: reasoningEffort === 'auto' ? '' : (reasoningEffort as ReasoningEffort),
      };
      await updateLlmConfig(update);

      // Refresh the per-provider key status + cached system status after save.
      const statuses = await refreshApiKeyStatus();
      setApiKey('');
      setHasStoredApiKey(
        statuses.some((s) => s.provider === llmProviderToKeyProvider(provider) && s.configured)
      );
      await refreshStatus();

      setStatus('saved');
      setTimeout(() => setStatus('idle'), 2000);
    } catch (err) {
      console.error('Failed to save config', err);
      setError((err as Error).message || t('settings.errors.unableToSaveConfiguration'));
      setStatus('error');
    }
  };

  // Test connection with current form values (pre-save testing)
  const handleTestConnection = async () => {
    setStatus('testing');
    setError(null);
    setHealthCheck(null);

    try {
      if (requiresApiBase && !apiBase.trim()) {
        setHealthCheck({
          healthy: false,
          provider,
          model,
          error: t('settings.errors.baseUrlRequired', { provider: providerInfo.name }),
        });
        setStatus('idle');
        return;
      }

      // Build config from current form values
      const testConfig: LLMConfigUpdate = {
        provider,
        model: model.trim() || providerInfo.defaultModel,
        api_base: apiBase.trim() || null,
        reasoning_effort: reasoningEffort === 'auto' ? '' : (reasoningEffort as ReasoningEffort),
      };

      // Send the user-typed key if present (for any provider, required or
      // optional). If blank, omit the field so the backend falls back to
      // the stored key for that provider.
      if (apiKey.trim()) {
        testConfig.api_key = apiKey.trim();
      }

      const result = await testLlmConnection(testConfig);
      setHealthCheck(result);
      setStatus('idle');
    } catch (err) {
      console.error('Failed to test connection', err);
      setHealthCheck({ healthy: false, provider, model, error: (err as Error).message });
      setStatus('idle');
    }
  };

  // Update feature config
  const handleFeatureConfigChange = async (
    key: 'enable_cover_letter' | 'enable_outreach_message' | 'enable_interview_prep',
    value: boolean
  ) => {
    setFeatureConfigLoading(true);
    try {
      const updated = await updateFeatureConfig({ [key]: value });
      setEnableCoverLetter(updated.enable_cover_letter);
      setEnableOutreach(updated.enable_outreach_message);
      setEnableInterviewPrep(updated.enable_interview_prep);
    } catch (err) {
      console.error('Failed to update feature config', err);
      // Revert on error
      if (key === 'enable_cover_letter') {
        setEnableCoverLetter(!value);
      } else if (key === 'enable_outreach_message') {
        setEnableOutreach(!value);
      } else {
        setEnableInterviewPrep(!value);
      }
    } finally {
      setFeatureConfigLoading(false);
    }
  };

  const handleFeaturePromptSave = async (
    field: 'cover_letter_prompt' | 'outreach_message_prompt' | 'parse_resume_prompt',
    value: string
  ) => {
    setFeaturePromptSaving(field);
    // Only clear the error for the field being saved; keep errors on the
    // other field visible until the user addresses them.
    setFeaturePromptError((prev) => (prev?.field === field ? null : prev));
    try {
      const update: FeaturePromptsUpdate = { [field]: value };
      const fresh = await updateFeaturePrompts(update);
      setCoverLetterPrompt(fresh.cover_letter_prompt);
      setOutreachPrompt(fresh.outreach_message_prompt);
      setParseResumePrompt(fresh.parse_resume_prompt);
    } catch (err) {
      if (err instanceof FeaturePromptsError) {
        setFeaturePromptError({ field: err.detail.field, missing: err.detail.missing });
      } else {
        setError((err as Error).message);
      }
    } finally {
      setFeaturePromptSaving(null);
    }
  };

  const handlePromptConfigChange = async (value: string) => {
    setPromptConfigLoading(true);
    setError(null);
    try {
      const updated = await updatePromptConfig({ default_prompt_id: value });
      setDefaultPromptId(updated.default_prompt_id);
      if (updated.prompt_options?.length) {
        setPromptOptions(updated.prompt_options);
      }
    } catch (err) {
      console.error('Failed to update prompt config', err);
      setError((err as Error).message || t('settings.errors.unableToSaveConfiguration'));
    } finally {
      setPromptConfigLoading(false);
    }
  };

  // Handle Clear API Keys
  const handleClearApiKeys = async () => {
    setIsResetting(true);
    try {
      await clearAllApiKeys();

      // The encrypted store is now empty for every provider.
      await refreshApiKeyStatus();
      // Refetch full LLM config to ensure local state is synced with backend
      const llmConfig = await fetchLlmConfig().catch(() => null);
      if (llmConfig) {
        setProvider(llmConfig.provider || 'openai');
        setModel(llmConfig.model || PROVIDER_INFO['openai'].defaultModel);
        setApiBase(llmConfig.api_base || '');
        setReasoningEffort(llmConfig.reasoning_effort ?? 'auto');
      }
      setApiKey('');
      setHasStoredApiKey(false);

      setHealthCheck(null);
      // Refresh status
      await refreshStatus();
      setError(null);
      setSuccessDialogMessage({
        title: t('common.success'),
        description: t('common.keysCleared'),
      });
      setShowSuccessDialog(true);
    } catch (err) {
      console.error('Failed to clear API keys', err);
      setError(t('settings.errors.failedToClearApiKeys'));
    } finally {
      setIsResetting(false);
      setShowClearApiKeysDialog(false);
    }
  };

  // Handle Reset Database
  const handleResetDatabase = async () => {
    setIsResetting(true);
    try {
      await resetDatabase();

      // Clear all related localStorage keys. Routed through safeStorage so a
      // context where storage throws (enterprise policy, iframe) cannot abort
      // the reset flow *after* the server-side wipe has already succeeded.
      safeStorage.remove('master_resume_id');
      safeStorage.remove('resume_builder_draft');
      try {
        Object.keys(localStorage)
          .filter(
            (key) =>
              key.startsWith(RESUME_DRAFT_STORAGE_PREFIX) ||
              key.startsWith(ATTACHMENT_DRAFT_STORAGE_PREFIX)
          )
          .forEach((key) => safeStorage.remove(key));
      } catch {
        // Enumerating localStorage can throw for the same reasons; the scoped
        // drafts simply stay until their TTL expires.
      }
      safeStorage.remove('resume_builder_settings');
      safeStorage.remove('resume_matcher_content_language');
      safeStorage.remove('resume_matcher_ui_language');

      // Refresh status to show empty counts
      await refreshStatus();
      // Clear health check as context is lost
      setHealthCheck(null);
      setError(null);
      setSuccessDialogMessage({
        title: t('common.success'),
        description: t('common.databaseReset'),
      });
      setShowSuccessDialog(true);
    } catch (err) {
      console.error('Failed to reset database', err);
      setError(t('settings.errors.failedToResetDatabase'));
    } finally {
      setIsResetting(false);
      setShowResetDatabaseDialog(false);
    }
  };

  // Format last fetched time for display
  const formatLastFetched = () => {
    if (!lastFetched) return t('settings.systemStatus.lastFetched.never');
    const now = new Date();
    const diff = Math.floor((now.getTime() - lastFetched.getTime()) / 1000);
    if (diff < 60) return t('settings.systemStatus.lastFetched.justNow');
    if (diff < 3600)
      return t('settings.systemStatus.lastFetched.minutesAgo', { minutes: Math.floor(diff / 60) });
    return t('settings.systemStatus.lastFetched.hoursAgo', { hours: Math.floor(diff / 3600) });
  };

  const requiresApiKey = providerInfo.requiresKey ?? true;
  const requiresApiBase = providerInfo.requiresBaseUrl ?? false;
  // M-04: provider-specific base-URL copy comes from the message catalogs, not
  // English literals in PROVIDER_INFO — otherwise this whole block reverted to
  // English inside an otherwise fully-translated settings page.
  const baseUrlKey = providerInfo.baseUrlI18nKey;
  const baseUrlLabel = baseUrlKey
    ? t(`settings.llmConfiguration.${baseUrlKey}BaseUrlLabel`)
    : t('settings.llmConfiguration.baseUrlLabel');
  const baseUrlPlaceholder =
    providerInfo.baseUrlPlaceholder ?? t('settings.llmConfiguration.baseUrlPlaceholder');
  const baseUrlDescription = baseUrlKey
    ? t(`settings.llmConfiguration.${baseUrlKey}BaseUrlDescription`)
    : t('settings.llmConfiguration.baseUrlDescription');

  return (
    <div data-testid="settings-workbench" className="min-h-full w-full bg-background text-ink">
      <PageHeader
        eyebrow={t('nav.settings')}
        title={t('settings.title')}
        description={t('settings.subtitle')}
        index="04"
        actions={
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center justify-center gap-2 border border-border bg-background px-4 font-mono text-xs font-medium uppercase tracking-wide shadow-sw-sm hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-secondary hover:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            {t('common.back')}
          </Link>
        }
      />

      <SettingsSectionNav />

      <main className="w-full px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pb-24 lg:pt-10">
        {!statusLoading && systemStatus && !systemStatus.llm_configured && (
          <div role="alert" className="mb-10 border border-warning bg-warning/10 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 bg-warning" />
              <div>
                <p className="font-mono text-sm font-bold uppercase tracking-wider text-warning-strong">
                  {t('settings.setupRequired.title')}
                </p>
                <p className="mt-2 max-w-4xl font-sans text-sm leading-6 text-foreground">
                  {t('settings.setupRequired.description')}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-16 md:space-y-20">
          <section id={sectionAnchorId(SETTINGS_SECTION_IDS[0])} className={SETTINGS_SECTION_CLASS}>
            <SectionHeading
              index="01"
              title={t('settings.systemStatus.title')}
              action={
                <>
                  {lastFetched && (
                    <span className="flex items-center gap-2 font-mono text-xs text-steel-grey">
                      <Clock aria-hidden="true" className="h-3 w-3" />
                      {formatLastFetched()}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={refreshStatus}
                    disabled={statusLoading}
                    className="gap-1 text-xs"
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={`h-3 w-3 ${statusLoading ? 'animate-spin' : ''}`}
                    />
                    {t('settings.systemStatus.refresh')}
                  </Button>
                </>
              }
            />

            {statusLoading ? (
              <div className="flex min-h-28 items-center gap-3 border border-border bg-background p-5">
                <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-steel-grey" />
                <span className="font-mono text-xs uppercase tracking-wider text-steel-grey">
                  {t('settings.footer.status.checking')}
                </span>
              </div>
            ) : !systemStatus ? (
              <div role="alert" className="border border-destructive bg-destructive/10 p-5">
                <p className="font-mono text-sm font-bold uppercase tracking-wider text-destructive-strong">
                  {t('settings.systemStatus.unableToConnect')}
                </p>
                <p className="mt-2 break-words font-mono text-xs leading-5 text-ink-soft">
                  {t('settings.systemStatus.expectedAt', { apiUrl: API_URL })}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={refreshStatus}
                  className="mt-4 gap-1 text-xs"
                >
                  <RefreshCw aria-hidden="true" className="h-3 w-3" />
                  {t('common.retry')}
                </Button>
              </div>
            ) : (
              <dl
                data-testid="settings-status-grid"
                aria-label={t('settings.systemStatus.title')}
                className="grid grid-cols-2 border-l border-t border-border md:grid-cols-3 xl:grid-cols-6"
              >
                <StatusMetric
                  label={t('settings.statusCards.llm')}
                  value={
                    systemStatus.llm_healthy
                      ? t('settings.statusValues.healthy')
                      : t('settings.statusValues.offline')
                  }
                  indicator={systemStatus.llm_healthy ? 'success' : 'danger'}
                />
                <StatusMetric
                  label={t('settings.statusCards.database')}
                  value={t('settings.statusValues.connected')}
                  indicator="success"
                />
                <StatusMetric
                  label={t('settings.statusCards.resumes')}
                  value={systemStatus.database_stats.total_resumes}
                />
                <StatusMetric
                  label={t('settings.statusCards.jobs')}
                  value={systemStatus.database_stats.total_jobs}
                />
                <StatusMetric
                  label={t('settings.statusCards.improvements')}
                  value={systemStatus.database_stats.total_improvements}
                />
                <StatusMetric
                  label={t('settings.statusCards.masterResume')}
                  value={
                    systemStatus.has_master_resume
                      ? t('settings.statusValues.configured')
                      : t('settings.statusValues.notSet')
                  }
                  indicator={systemStatus.has_master_resume ? 'success' : 'warning'}
                />
              </dl>
            )}
          </section>

          <section id={sectionAnchorId(SETTINGS_SECTION_IDS[1])} className={SETTINGS_SECTION_CLASS}>
            <SectionHeading index="02" title={t('settings.llmConfigurationTitle')} />

            <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
              <div className="space-y-3 lg:col-span-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Label id="llm-provider-label">{t('settings.providerLabel')}</Label>
                  <p className="font-mono text-xs uppercase tracking-wide text-steel-grey">
                    {t('settings.llmConfiguration.selectedProvider', {
                      provider: providerInfo.name,
                    })}
                  </p>
                </div>
                <div
                  role="group"
                  aria-labelledby="llm-provider-label"
                  className="grid grid-cols-3 gap-2 xl:grid-cols-9"
                >
                  {PROVIDERS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={provider === p}
                      onClick={() => handleProviderChange(p)}
                      className={`${SEGMENTED_BUTTON_BASE} ${
                        provider === p ? SEGMENTED_BUTTON_ACTIVE : SEGMENTED_BUTTON_INACTIVE
                      }`}
                    >
                      {PROVIDER_INFO[p].name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="block" htmlFor="model">
                  {t('settings.llmConfiguration.modelLabel')}
                </Label>
                <Input
                  id="model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={providerInfo.defaultModel}
                  className="bg-background font-mono"
                />
                <p className="font-mono text-xs leading-5 text-steel-grey">
                  {t('settings.llmConfiguration.defaultModel', {
                    model: providerInfo.defaultModel,
                  })}
                </p>
              </div>

              {/* The key field stays enabled for optional-key providers so secured
                  local servers and hosted compatible proxies can still authenticate.
                  Save-time validation only requires a value when the provider does. */}
              <div className="space-y-2">
                <Label className="block" htmlFor="apiKey">
                  {t('settings.llmConfiguration.apiKeyLabel')}{' '}
                  {!requiresApiKey && (
                    <span className="text-steel-grey">
                      {t('settings.llmConfiguration.apiKeyOptional')}
                    </span>
                  )}
                </Label>
                <Input
                  id="apiKey"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    requiresApiKey
                      ? t('settings.llmConfiguration.apiKeyPlaceholder')
                      : t('settings.llmConfiguration.apiKeyOptionalPlaceholder')
                  }
                  className="bg-background font-mono"
                />
                {hasStoredApiKey && !apiKey && (
                  <p className="font-mono text-xs uppercase leading-5 tracking-wide text-steel-grey">
                    {t('settings.llmConfiguration.leaveBlankToKeepExistingKey')}
                  </p>
                )}
              </div>

              {/* Each provider owns an encrypted key; switching providers never
                  wipes another provider's saved value. Only masked keys render. */}
              {apiKeyStatuses.some((s) => s.configured) && (
                <div className="border border-border bg-paper-tint lg:col-span-2">
                  <p className="px-4 py-3 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
                    {t('settings.apiKeys.savedTitle')}
                  </p>
                  <ul>
                    {apiKeyStatuses
                      .filter((s) => s.configured)
                      .map((s) => (
                        <li
                          key={s.provider}
                          className="flex flex-col gap-3 border-t border-border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <CheckCircle2
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-success-strong"
                            />
                            <span className="font-sans font-medium">
                              {API_KEY_PROVIDER_INFO[s.provider]?.name ?? s.provider}
                            </span>
                            <span className="break-all font-mono text-xs text-steel-grey">
                              {s.masked_key}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setKeyToDelete(s.provider)}
                            className="min-h-8 shrink-0 self-start px-2 font-mono text-xs uppercase tracking-wide text-destructive-strong hover:bg-destructive/10 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:self-auto"
                            aria-label={t('settings.apiKeys.deleteAria', {
                              provider: API_KEY_PROVIDER_INFO[s.provider]?.name ?? s.provider,
                            })}
                          >
                            {t('common.delete')}
                          </button>
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <Label className="block" htmlFor="apiBase">
                  {baseUrlLabel}{' '}
                  {requiresApiBase && <span className="text-destructive-strong">*</span>}
                </Label>
                <Input
                  id="apiBase"
                  value={apiBase}
                  onChange={(e) => setApiBase(e.target.value)}
                  placeholder={baseUrlPlaceholder}
                  className="bg-background font-mono"
                />
                <p className="font-sans text-sm leading-6 text-steel-grey">{baseUrlDescription}</p>
              </div>

              <div className="space-y-2">
                <Dropdown
                  label={t('settings.llmConfiguration.reasoningEffortLabel')}
                  value={reasoningEffort}
                  onChange={(value) => setReasoningEffort(value as ReasoningEffort | 'auto')}
                  options={[
                    {
                      id: 'auto',
                      label: t('settings.llmConfiguration.reasoningEffortAuto'),
                      description: t('settings.llmConfiguration.reasoningEffortAutoDesc'),
                    },
                    { id: 'minimal', label: t('settings.llmConfiguration.reasoningEffortMinimal') },
                    { id: 'low', label: t('settings.llmConfiguration.reasoningEffortLow') },
                    { id: 'medium', label: t('settings.llmConfiguration.reasoningEffortMedium') },
                    { id: 'high', label: t('settings.llmConfiguration.reasoningEffortHigh') },
                  ]}
                />
                <p className="font-sans text-sm leading-6 text-steel-grey">
                  {t('settings.llmConfiguration.reasoningEffortDescription')}
                </p>
              </div>

              <div className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row lg:col-span-2">
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={status === 'saving' || status === 'loading'}
                  className="sm:flex-1"
                >
                  {status === 'saving' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : status === 'saved' ? (
                    <>
                      <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                      {t('common.success')}
                    </>
                  ) : (
                    <>
                      <Save aria-hidden="true" className="h-4 w-4" />
                      {t('common.save')}
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTestConnection}
                  disabled={status === 'testing' || status === 'saving'}
                  className="sm:min-w-56"
                >
                  {status === 'testing' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Activity aria-hidden="true" className="h-4 w-4" />
                      {t('settings.llmConfiguration.testConnection')}
                    </>
                  )}
                </Button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="border border-destructive bg-destructive/10 p-4 lg:col-span-2"
                >
                  <p className="break-words font-mono text-xs leading-5 text-destructive-strong">
                    {t('settings.llmConfiguration.errorPrefix', { error })}
                  </p>
                </div>
              )}

              {healthCheck && (
                <div
                  role={healthCheck.healthy ? 'status' : 'alert'}
                  className={`break-words border p-4 sm:p-5 lg:col-span-2 ${
                    healthCheck.healthy
                      ? 'border-success bg-success/10'
                      : 'border-destructive bg-destructive/10'
                  }`}
                >
                  <div className="mb-2 flex items-center gap-2">
                    {healthCheck.healthy ? (
                      <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-success-strong" />
                    ) : (
                      <XCircle aria-hidden="true" className="h-5 w-5 text-destructive-strong" />
                    )}
                    <span className="font-mono text-sm font-bold uppercase tracking-wide">
                      {healthCheck.healthy
                        ? t('settings.llmConfiguration.connectionSuccessful')
                        : t('settings.llmConfiguration.connectionFailed')}
                    </span>
                  </div>
                  <p className="font-mono text-xs leading-5 text-ink-soft">
                    {t('settings.llmConfiguration.connectionDetails', {
                      provider: healthCheck.provider,
                      model: healthCheck.model,
                    })}
                  </p>
                  {healthCheckError && (
                    <p className="mt-2 break-words font-mono text-xs leading-5 text-destructive-strong">
                      {healthCheckError}
                    </p>
                  )}
                  {healthCheckWarning && (
                    <p className="mt-2 break-words font-mono text-xs leading-5 text-warning-strong">
                      {healthCheckWarning}
                    </p>
                  )}
                  {healthDetailItems.length > 0 && (
                    <div className="mt-4 space-y-4">
                      {healthDetailItems.map((item) =>
                        item.key === 'reasoningContent' ? (
                          <details key={item.key} className="group">
                            <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-ink-soft hover:text-foreground">
                              {item.label}
                            </summary>
                            <pre className="mt-2 whitespace-pre-wrap break-words border border-border bg-background p-3 font-mono text-xs leading-5 text-ink-soft">
                              {item.value}
                            </pre>
                          </details>
                        ) : (
                          <div key={item.key}>
                            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-soft">
                              {item.label}
                            </p>
                            <pre className="mt-2 whitespace-pre-wrap break-words border border-border bg-background p-3 font-mono text-xs leading-5 text-ink-soft">
                              {item.value}
                            </pre>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section id={sectionAnchorId(SETTINGS_SECTION_IDS[2])} className={SETTINGS_SECTION_CLASS}>
            <SectionHeading index="03" title={t('settings.contentGeneration.title')} />

            <p className="max-w-4xl font-sans text-sm leading-6 text-ink-soft">
              {t('settings.contentGeneration.description')}
            </p>

            <div className="border-y border-border">
              <div className="border-b border-border">
                <ToggleSwitch
                  className="border-0"
                  checked={enableCoverLetter}
                  onCheckedChange={(checked) => {
                    setEnableCoverLetter(checked);
                    handleFeatureConfigChange('enable_cover_letter', checked);
                  }}
                  label={t('settings.contentGeneration.coverLetter.label')}
                  description={t('settings.contentGeneration.coverLetter.description')}
                  disabled={featureConfigLoading}
                />
                {enableCoverLetter && (
                  <div className="space-y-3 border-t border-border px-4 py-6 sm:ml-12 sm:pl-6">
                    <Label className="block" htmlFor="coverLetterPrompt">
                      {t('settings.contentGeneration.customPromptLabel')}
                    </Label>
                    <textarea
                      id="coverLetterPrompt"
                      rows={8}
                      value={coverLetterPrompt}
                      onChange={(e) => setCoverLetterPrompt(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder={coverLetterDefault}
                      className="min-h-40 w-full resize-y border border-border bg-background p-3 font-mono text-xs leading-5 focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <p className="font-sans text-sm leading-6 text-steel-grey">
                      {t('settings.contentGeneration.customPromptHelp')}
                    </p>
                    {featurePromptError?.field === 'cover_letter_prompt' && (
                      <p
                        role="alert"
                        className="break-words font-mono text-xs text-destructive-strong"
                      >
                        {t('settings.contentGeneration.customPromptErrorMissing', {
                          missing: featurePromptError.missing.join(', '),
                        })}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          handleFeaturePromptSave('cover_letter_prompt', coverLetterPrompt)
                        }
                        disabled={featurePromptSaving === 'cover_letter_prompt'}
                      >
                        {featurePromptSaving === 'cover_letter_prompt' ? (
                          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                        ) : (
                          t('common.save')
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleFeaturePromptSave('cover_letter_prompt', '')}
                        disabled={featurePromptSaving === 'cover_letter_prompt'}
                      >
                        {t('settings.contentGeneration.customPromptResetButton')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="border-b border-border">
                <ToggleSwitch
                  className="border-0"
                  checked={enableOutreach}
                  onCheckedChange={(checked) => {
                    setEnableOutreach(checked);
                    handleFeatureConfigChange('enable_outreach_message', checked);
                  }}
                  label={t('settings.contentGeneration.outreachMessage.label')}
                  description={t('settings.contentGeneration.outreachMessage.description')}
                  disabled={featureConfigLoading}
                />
                {enableOutreach && (
                  <div className="space-y-3 border-t border-border px-4 py-6 sm:ml-12 sm:pl-6">
                    <Label className="block" htmlFor="outreachPrompt">
                      {t('settings.contentGeneration.customPromptLabel')}
                    </Label>
                    <textarea
                      id="outreachPrompt"
                      rows={8}
                      value={outreachPrompt}
                      onChange={(e) => setOutreachPrompt(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder={outreachDefault}
                      className="min-h-40 w-full resize-y border border-border bg-background p-3 font-mono text-xs leading-5 focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <p className="font-sans text-sm leading-6 text-steel-grey">
                      {t('settings.contentGeneration.customPromptHelp')}
                    </p>
                    {featurePromptError?.field === 'outreach_message_prompt' && (
                      <p
                        role="alert"
                        className="break-words font-mono text-xs text-destructive-strong"
                      >
                        {t('settings.contentGeneration.customPromptErrorMissing', {
                          missing: featurePromptError.missing.join(', '),
                        })}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          handleFeaturePromptSave('outreach_message_prompt', outreachPrompt)
                        }
                        disabled={featurePromptSaving === 'outreach_message_prompt'}
                      >
                        {featurePromptSaving === 'outreach_message_prompt' ? (
                          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                        ) : (
                          t('common.save')
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleFeaturePromptSave('outreach_message_prompt', '')}
                        disabled={featurePromptSaving === 'outreach_message_prompt'}
                      >
                        {t('settings.contentGeneration.customPromptResetButton')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <ToggleSwitch
                className="border-0"
                checked={enableInterviewPrep}
                onCheckedChange={(checked) => {
                  setEnableInterviewPrep(checked);
                  handleFeatureConfigChange('enable_interview_prep', checked);
                }}
                label={t('settings.contentGeneration.interviewPrep.label')}
                description={t('settings.contentGeneration.interviewPrep.description')}
                disabled={featureConfigLoading}
              />
            </div>

            <div className="space-y-3 border-t border-border pt-6">
              <Label className="block" htmlFor="parseResumePrompt">
                {t('settings.contentGeneration.parseResumePrompt.label')}
              </Label>
              <p className="max-w-4xl font-sans text-sm leading-6 text-ink-soft">
                {t('settings.contentGeneration.parseResumePrompt.description')}
              </p>
              <textarea
                id="parseResumePrompt"
                rows={8}
                value={parseResumePrompt}
                onChange={(e) => setParseResumePrompt(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder={parseResumeDefault}
                className="min-h-40 w-full resize-y border border-border bg-background p-3 font-mono text-xs leading-5 focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <p className="max-w-4xl font-sans text-sm leading-6 text-steel-grey">
                {t('settings.contentGeneration.parseResumePrompt.help')}
              </p>
              {featurePromptError?.field === 'parse_resume_prompt' && (
                <p role="alert" className="break-words font-mono text-xs text-destructive-strong">
                  {t('settings.contentGeneration.customPromptErrorMissing', {
                    missing: featurePromptError.missing.join(', '),
                  })}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleFeaturePromptSave('parse_resume_prompt', parseResumePrompt)}
                  disabled={featurePromptSaving === 'parse_resume_prompt'}
                >
                  {featurePromptSaving === 'parse_resume_prompt' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    t('common.save')
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleFeaturePromptSave('parse_resume_prompt', '')}
                  disabled={featurePromptSaving === 'parse_resume_prompt'}
                >
                  {t('settings.contentGeneration.customPromptResetButton')}
                </Button>
              </div>
            </div>

            <div className="border-t border-border pt-6">
              <Dropdown
                className="max-w-3xl"
                options={localizedPromptOptions}
                value={defaultPromptId}
                onChange={handlePromptConfigChange}
                label={t('settings.promptSettings.title')}
                description={t('settings.promptSettings.description')}
                disabled={promptConfigLoading}
              />
            </div>
          </section>

          <section id={sectionAnchorId(SETTINGS_SECTION_IDS[3])} className={SETTINGS_SECTION_CLASS}>
            <SectionHeading
              index="04"
              title={`${t('settings.uiLanguage')} & ${t('settings.contentLanguage')}`}
            />

            <div className="grid gap-10 xl:grid-cols-12">
              <div className="min-w-0 border-t border-border pt-5 xl:col-span-5">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
                  {t('settings.uiLanguage')}
                </h3>
                <p className="mt-2 font-sans text-sm leading-6 text-ink-soft">
                  {t('settings.uiLanguageDescription')}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
                  {supportedLanguages.map((lang) => (
                    <button
                      key={`ui-${lang}`}
                      type="button"
                      aria-label={languageNames[lang]}
                      aria-pressed={uiLanguage === lang}
                      onClick={() => setUiLanguage(lang as Locale)}
                      disabled={languageLoading}
                      className={`flex items-center justify-between gap-2 text-left ${SEGMENTED_BUTTON_BASE} ${
                        uiLanguage === lang ? SEGMENTED_BUTTON_ACTIVE : SEGMENTED_BUTTON_INACTIVE
                      }`}
                    >
                      <span>{languageNames[lang]}</span>
                      <span aria-hidden="true" className="text-[10px] opacity-70">
                        {lang.toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0 border-t border-border pt-5 xl:col-span-7">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
                  {t('settings.contentLanguage')}
                </h3>
                <p className="mt-2 font-sans text-sm leading-6 text-ink-soft">
                  {t('settings.contentLanguageDescription')}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
                  {supportedLanguages.map((lang) => (
                    <button
                      key={`content-${lang}`}
                      type="button"
                      aria-label={languageNames[lang]}
                      aria-pressed={contentLanguage === lang}
                      onClick={() => setContentLanguage(lang as SupportedLanguage)}
                      disabled={languageLoading}
                      className={`flex items-center justify-between gap-2 text-left ${SEGMENTED_BUTTON_BASE} ${
                        contentLanguage === lang
                          ? SEGMENTED_BUTTON_ACTIVE
                          : SEGMENTED_BUTTON_INACTIVE
                      }`}
                    >
                      <span>{languageNames[lang]}</span>
                      <span aria-hidden="true" className="text-[10px] opacity-70">
                        {lang.toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section id={sectionAnchorId(SETTINGS_SECTION_IDS[4])} className={SETTINGS_SECTION_CLASS}>
            <SectionHeading index="05" title={t('settings.dangerZone')} danger />

            <div className="border border-destructive bg-destructive/10">
              <div className="grid gap-5 border-b border-destructive p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div>
                  <h3 className="font-serif text-xl font-bold text-destructive-strong">
                    {t('settings.clearApiKeys')}
                  </h3>
                  <p className="mt-2 max-w-3xl font-sans text-sm leading-6 text-destructive-strong">
                    {t('settings.clearApiKeysDescription')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full border-destructive text-destructive-strong hover:bg-destructive/10 hover:text-destructive-strong md:w-auto"
                  onClick={() => setShowClearApiKeysDialog(true)}
                  disabled={isResetting}
                >
                  <Key aria-hidden="true" className="h-4 w-4" />
                  {t('settings.clearApiKeys')}
                </Button>
              </div>

              <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div>
                  <h3 className="font-serif text-xl font-bold text-destructive-strong">
                    {t('settings.resetDatabase')}
                  </h3>
                  <p className="mt-2 max-w-3xl font-sans text-sm leading-6 text-destructive-strong">
                    {t('settings.resetDatabaseDescription')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  className="w-full md:w-auto"
                  onClick={() => setShowResetDatabaseDialog(true)}
                  disabled={isResetting}
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  {t('settings.resetDatabase')}
                </Button>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="flex flex-col gap-4 border-t border-border bg-secondary px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
        <div className="flex items-center gap-2">
          <Image src="/logo.svg" alt="Resume Matcher" width={20} height={20} className="h-5 w-5" />
          <span className="font-mono text-xs text-steel-grey">
            {getVersionString().toUpperCase()}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {statusLoading ? (
            <>
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin text-steel-grey" />
              <span className="font-mono text-xs text-steel-grey">
                {t('settings.footer.status.checking')}
              </span>
            </>
          ) : systemStatus ? (
            <>
              <span
                aria-hidden="true"
                className={`h-3 w-3 ${systemStatus.status === 'ready' ? 'bg-success' : 'bg-warning'}`}
              />
              <span className="font-mono text-xs font-bold text-ink">
                {systemStatus.status === 'ready'
                  ? t('settings.footer.status.ready')
                  : t('settings.footer.status.setupRequired')}
              </span>
            </>
          ) : (
            <span className="font-mono text-xs text-steel-grey">
              {t('settings.footer.status.offline')}
            </span>
          )}
        </div>
      </footer>

      <ConfirmDialog
        open={keyToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setKeyToDelete(null);
        }}
        title={t('settings.apiKeys.deleteConfirmTitle')}
        description={t('settings.apiKeys.deleteConfirmDescription', {
          provider: keyToDelete ? (API_KEY_PROVIDER_INFO[keyToDelete]?.name ?? keyToDelete) : '',
        })}
        confirmLabel={t('common.delete')}
        variant="warning"
        onConfirm={() => {
          if (keyToDelete) void handleDeleteApiKey(keyToDelete);
        }}
      />

      <ConfirmDialog
        open={showClearApiKeysDialog}
        onOpenChange={setShowClearApiKeysDialog}
        title={t('confirmations.clearApiKeys')}
        description={t('confirmations.clearApiKeysDescription')}
        confirmLabel={t('common.delete')}
        variant="warning"
        onConfirm={handleClearApiKeys}
      />

      <ConfirmDialog
        open={showResetDatabaseDialog}
        onOpenChange={setShowResetDatabaseDialog}
        title={t('confirmations.resetDatabase')}
        description={t('confirmations.resetDatabaseDescription')}
        confirmLabel={t('common.reset')}
        variant="danger"
        onConfirm={handleResetDatabase}
      />

      <ConfirmDialog
        open={showSuccessDialog}
        onOpenChange={setShowSuccessDialog}
        title={successMessage.title}
        description={successMessage.description}
        confirmLabel={t('common.close')}
        showCancelButton={false}
        variant="success"
        onConfirm={() => setShowSuccessDialog(false)}
      />
    </div>
  );
}
