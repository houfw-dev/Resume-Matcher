'use client';

import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { JobDescriptionTextarea } from '@/components/common/job-description-textarea';
import { useResumePreview } from '@/components/common/resume_previewer_context';
import type { ImprovedResult } from '@/components/common/resume_previewer_context';
import type { ResumeData } from '@/components/dashboard/resume-component';
import {
  uploadJobDescriptions,
  previewImproveResume,
  confirmImproveResume,
  fetchResumeList,
  type ResumeListItem,
} from '@/lib/api/resume';
import { fetchPromptConfig, type PromptOption } from '@/lib/api/config';
import { getPreviewErrorMessage } from '@/lib/utils/preview-error';
import { selectTailorSource } from '@/lib/utils/tailor-source';
import { Dropdown } from '@/components/ui/dropdown';
import { PageHeader } from '@/components/ui/page-header';
import { useStatusCache } from '@/lib/context/status-cache';
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left';
import AlertTriangle from 'lucide-react/dist/esm/icons/alert-triangle';
import Settings from 'lucide-react/dist/esm/icons/settings';
import { useTranslations } from '@/lib/i18n';
import { DiffPreviewModal } from '@/components/tailor/diff-preview-modal';
import { ATSScoreCard } from '@/components/tailor/ats-score-card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useOperationOwner } from '@/hooks/use-operation-owner';
import { useAbortController } from '@/hooks/use-abort-controller';
import { isAbortError } from '@/lib/utils/abort';

function TailorPageContent() {
  const { t } = useTranslations();
  const { begin, isCurrent, invalidate } = useOperationOwner('tailor');
  const { getSignal, abort } = useAbortController();
  const confirmedResponses = useRef(new WeakMap<ImprovedResult, ImprovedResult>());
  const countedResumes = useRef(new Set<string>());
  const confirmationBusy = useRef(false);
  const [jobDescription, setJobDescription] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceResumeId, setSourceResumeId] = useState<string | null>(null);
  const [sourceOptions, setSourceOptions] = useState<ResumeListItem[]>([]);
  const [promptOptions, setPromptOptions] = useState<PromptOption[]>([]);
  const [selectedPromptId, setSelectedPromptId] = useState('keywords');
  const [promptLoading, setPromptLoading] = useState(false);
  const hasUserSelectedPrompt = useRef(false);
  const missingDiffConfirmInFlight = useRef(false);

  // Diff preview modal state
  const [showDiffModal, setShowDiffModal] = useState(false);
  const [pendingResult, setPendingResult] = useState<ImprovedResult | null>(null);
  const [diffConfirmError, setDiffConfirmError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState(false);
  const [showMissingDiffDialog, setShowMissingDiffDialog] = useState(false);
  const [missingDiffResult, setMissingDiffResult] = useState<ImprovedResult | null>(null);
  const [missingDiffError, setMissingDiffError] = useState<string | null>(null);

  // Elapsed timer for long operations
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setElapsed(0);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { setImprovedData } = useResumePreview();
  const {
    status: systemStatus,
    isLoading: statusLoading,
    incrementJobs,
    incrementImprovements,
    incrementResumes,
  } = useStatusCache();

  // Check if LLM is configured
  const isLlmConfigured = !statusLoading && systemStatus?.llm_configured;

  // Any master/standalone resume (parent_id NULL, ready) is an eligible
  // tailoring source. Selection priority: ?source= query param → master →
  // localStorage master → first eligible resume; none → back to dashboard.
  useEffect(() => {
    let cancelled = false;
    const requestedSource = searchParams.get('source');

    const loadSources = async () => {
      try {
        const list = await fetchResumeList(true);
        if (cancelled) return;
        const { eligible, selectedId } = selectTailorSource(
          list,
          requestedSource,
          localStorage.getItem('master_resume_id')
        );
        setSourceOptions(eligible);
        if (!selectedId) {
          router.push('/dashboard');
          return;
        }
        setSourceResumeId(selectedId);
      } catch (err) {
        // Network failure: preserve the old master-only fallback rather than
        // blocking a user whose master id is still cached locally.
        console.error('Failed to load tailoring source resumes', err);
        if (cancelled) return;
        const storedId = localStorage.getItem('master_resume_id');
        if (!storedId) {
          router.push('/dashboard');
        } else {
          setSourceResumeId(storedId);
        }
      }
    };

    loadSources();
    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  useEffect(() => {
    let cancelled = false;

    const loadPromptConfig = async () => {
      setPromptLoading(true);
      try {
        const config = await fetchPromptConfig();
        if (!cancelled) {
          setPromptOptions(config.prompt_options || []);
          if (!hasUserSelectedPrompt.current) {
            setSelectedPromptId(config.default_prompt_id || 'keywords');
          }
        }
      } catch (err) {
        console.error('Failed to load prompt config', err);
      } finally {
        if (!cancelled) {
          setPromptLoading(false);
        }
      }
    };

    loadPromptConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  const buildConfirmPayload = (result: ImprovedResult) => {
    if (!sourceResumeId) {
      throw new Error('Master resume ID is missing.');
    }
    const resumePreview = result.data.resume_preview;
    if (!resumePreview || typeof resumePreview !== 'object' || Array.isArray(resumePreview)) {
      throw new Error('Resume preview data is invalid.');
    }
    const previewRecord = resumePreview as unknown as Record<string, unknown>;
    if (
      !previewRecord.personalInfo ||
      typeof previewRecord.personalInfo !== 'object' ||
      Array.isArray(previewRecord.personalInfo)
    ) {
      throw new Error('Resume preview data is invalid.');
    }
    return {
      resume_id: sourceResumeId,
      job_id: result.data.job_id,
      preview_id: result.data.preview_id ?? null,
      improved_data: resumePreview as ResumeData,
      improvements:
        result.data.improvements?.map((item) => ({
          suggestion: item.suggestion,
          lineNumber: typeof item.lineNumber === 'number' ? item.lineNumber : null,
        })) ?? [],
    };
  };

  const confirmAndNavigate = async (result: ImprovedResult, token: number) => {
    let confirmed = confirmedResponses.current.get(result);
    if (!confirmed) {
      const expiresAt = Date.parse(result.data.preview_expires_at ?? '');
      if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
        throw new Error('Preview expired');
      }
      confirmed = await confirmImproveResume(buildConfirmPayload(result));
      // Acknowledgement is durable even if a later client effect fails.
      confirmedResponses.current.set(result, confirmed);
    }
    if (!isCurrent(token)) return;
    const newResumeId = confirmed?.data?.resume_id;
    if (newResumeId && !countedResumes.current.has(newResumeId)) {
      countedResumes.current.add(newResumeId);
      incrementImprovements();
      incrementResumes();
    }
    setImprovedData(confirmed);
    router.push(newResumeId ? `/resumes/${newResumeId}` : '/builder');
  };

  const offerFreshPreview = (failure: unknown): boolean => {
    if (!(failure instanceof Error) || !/preview expired|status (400|409)\b/i.test(failure.message))
      return false;
    invalidate();
    confirmationBusy.current = false;
    missingDiffConfirmInFlight.current = false;
    setIsConfirming(false);
    setIsLoading(false);
    setShowDiffModal(false);
    setShowMissingDiffDialog(false);
    setPendingResult(null);
    setMissingDiffResult(null);
    setDiffConfirmError(null);
    setMissingDiffError(null);
    setError(t('tailor.errors.previewUnavailable'));
    setShowRegenerateDialog(true);
    return true;
  };

  const getGenerateValidationError = (trimmedDescription: string) => {
    if (!trimmedDescription) return null;
    if (trimmedDescription.length < 50) {
      return t('tailor.errors.jobDescriptionTooShort');
    }
    return null;
  };

  const runGenerate = async (resumeId: string, description: string, token: number) => {
    // One controller spans the upload + preview legs so a single Cancel stops
    // whichever leg is in flight.
    const signal = getSignal();
    try {
      // 1. Upload Job Description
      // The API expects an array of strings
      const jobId = await uploadJobDescriptions([description], resumeId, signal);
      if (!isCurrent(token)) return;
      incrementJobs(); // Update cached counter

      // 2. Preview Resume
      const result = await previewImproveResume(resumeId, jobId, selectedPromptId, signal);
      if (!isCurrent(token)) return;

      if (!result?.data?.diff_summary || !result?.data?.detailed_changes) {
        console.warn('Diff data missing for tailor preview; requesting user confirmation.');
        setDiffConfirmError(null);
        setPendingResult(null);
        setShowDiffModal(false);
        setMissingDiffError(null);
        setMissingDiffResult(result);
        setShowMissingDiffDialog(true);
        return;
      }

      // 3. Show diff preview modal
      setDiffConfirmError(null);
      setMissingDiffError(null);
      setPendingResult(result);
      setShowDiffModal(true);
    } catch (err) {
      // User-initiated cancel: stay silent on the form instead of surfacing
      // the AbortError as a failure (handleCancel resets the loading state).
      if (isAbortError(err)) return;
      if (!isCurrent(token)) return;
      console.error(err);
      setError(getPreviewErrorMessage(err, t));
    }
  };

  const handleGenerate = async () => {
    const trimmedDescription = jobDescription.trim();
    if (!trimmedDescription || !sourceResumeId) return;
    const validationError = getGenerateValidationError(trimmedDescription);
    if (validationError) {
      setError(validationError);
      return;
    }
    const resumeId = sourceResumeId;
    const token = begin();
    if (token === null) return;
    setIsLoading(true);
    setError(null);
    startTimer();
    try {
      await runGenerate(resumeId, trimmedDescription, token);
    } finally {
      if (isCurrent(token)) {
        setIsLoading(false);
        stopTimer();
      }
    }
  };

  // Explicit user cancel: abort the in-flight upload/preview and retire the
  // operation token so the rejected continuation cannot touch state. No error
  // banner — stopping a job you asked to stop is not a failure.
  const handleCancel = () => {
    abort();
    invalidate();
    setIsLoading(false);
    stopTimer();
    setError(null);
  };

  // User confirms changes
  const handleConfirmChanges = async () => {
    if (!pendingResult || confirmationBusy.current) return;
    const token = begin();
    if (token === null) return;
    confirmationBusy.current = true;

    setIsConfirming(true);
    setError(null);
    setDiffConfirmError(null);

    try {
      await confirmAndNavigate(pendingResult, token);
      if (!isCurrent(token)) return;
      setShowDiffModal(false);
      setPendingResult(null);
    } catch (err) {
      if (!isCurrent(token)) return;
      console.error(err);
      if (offerFreshPreview(err)) return;
      const errorMessage = t('tailor.errors.failedToConfirm');
      setError(errorMessage);
      setDiffConfirmError(errorMessage);
    } finally {
      if (isCurrent(token)) {
        confirmationBusy.current = false;
        setIsConfirming(false);
      }
    }
  };

  // User rejects changes
  const handleRejectChanges = () => {
    if (confirmationBusy.current) return;
    invalidate();
    confirmationBusy.current = false;
    setIsConfirming(false);
    setShowDiffModal(false);
    setPendingResult(null);
    setDiffConfirmError(null);
    setShowRegenerateDialog(true);
  };

  const handleCloseDiffModal = () => {
    if (confirmationBusy.current) return;
    invalidate();
    confirmationBusy.current = false;
    setIsConfirming(false);
    setShowDiffModal(false);
    setPendingResult(null);
    setDiffConfirmError(null);
  };

  const handleCloseMissingDiffDialog = () => {
    invalidate();
    setIsLoading(false);
    setShowMissingDiffDialog(false);
    setMissingDiffResult(null);
    setMissingDiffError(null);
    missingDiffConfirmInFlight.current = false;
  };

  const handleMissingDiffConfirm = async () => {
    if (!missingDiffResult || isLoading || missingDiffConfirmInFlight.current) return;
    const token = begin();
    if (token === null) return;
    missingDiffConfirmInFlight.current = true;
    setIsLoading(true);
    setError(null);
    setMissingDiffError(null);
    try {
      await confirmAndNavigate(missingDiffResult, token);
      if (!isCurrent(token)) return;
      handleCloseMissingDiffDialog();
    } catch (err) {
      if (!isCurrent(token)) return;
      console.error(err);
      if (offerFreshPreview(err)) return;
      const errorMessage = t('tailor.errors.failedToConfirm');
      setError(errorMessage);
      setMissingDiffError(errorMessage);
    } finally {
      if (isCurrent(token)) {
        missingDiffConfirmInFlight.current = false;
        setIsLoading(false);
      }
    }
  };

  const handleRegenerateConfirm = async () => {
    setShowRegenerateDialog(false);
    const trimmedDescription = jobDescription.trim();
    if (!trimmedDescription || !sourceResumeId) return;
    const validationError = getGenerateValidationError(trimmedDescription);
    if (validationError) {
      setError(validationError);
      return;
    }
    const resumeId = sourceResumeId;
    const token = begin();
    if (token === null) return;
    setIsLoading(true);
    setError(null);
    startTimer();
    try {
      await runGenerate(resumeId, trimmedDescription, token);
    } finally {
      if (isCurrent(token)) {
        setIsLoading(false);
        stopTimer();
      }
    }
  };

  return (
    <main className="min-h-[calc(100dvh-7rem)] w-full bg-background font-sans text-ink lg:min-h-[calc(100dvh-4.5rem)]">
      <PageHeader
        eyebrow={t('tailor.pasteJobDescriptionBelow')}
        title={t('tailor.heroTitle')}
        description={t('tailor.subtitle')}
        index="02"
        actions={
          <Button variant="ghost" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
            {t('common.back')}
          </Button>
        }
      />

      {!statusLoading && !isLlmConfigured && (
        <div className="border-b-2 border-warning bg-orange-100 px-5 py-4 sm:px-8 xl:px-12">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-700" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm font-bold uppercase tracking-wider text-orange-700">
                {t('tailor.setupRequiredTitle')}
              </p>
              <p className="mt-1 font-sans text-sm leading-6 text-ink">
                {t('tailor.noApiKeyMessage')}
              </p>
            </div>
            <Link
              href="/settings"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-orange-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Settings className="h-4 w-4" />
              {t('tailor.configureApiKey')}
            </Link>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12">
        <section aria-label={t('tailor.pasteJobDescription')} className="min-w-0 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black bg-secondary px-5 py-4 sm:px-8 xl:px-12">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider">
                {t('tailor.pasteJobDescription')}
              </h2>
            </div>
            <span
              className={`font-mono text-xs tabular-nums ${
                jobDescription.trim().length > 0 && jobDescription.trim().length < 50
                  ? 'font-bold text-ink'
                  : 'text-steel-grey'
              }`}
            >
              {t('tailor.charactersCount', { count: jobDescription.length })}
            </span>
          </div>

          <div className="px-5 py-6 sm:px-8 sm:py-8 xl:px-12 xl:pb-12">
            <JobDescriptionTextarea
              id="tailor-job-description"
              aria-label={t('tailor.pasteJobDescription')}
              placeholder={t('tailor.jobDescriptionPlaceholder')}
              className="min-h-[320px] resize-y border-black bg-background p-4 font-sans text-base leading-7 focus-visible:border-primary lg:min-h-[400px]"
              value={jobDescription}
              onValueChange={setJobDescription}
              disabled={isLoading}
            />

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 border-2 border-destructive bg-red-100 p-4 font-sans text-sm text-destructive"
              >
                <span aria-hidden="true" className="font-mono font-bold">
                  !
                </span>
                <span>{error}</span>
              </div>
            )}

            <div className="mt-6 flex flex-col items-stretch gap-4 sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                size="lg"
                onClick={handleGenerate}
                disabled={isLoading || statusLoading || !jobDescription.trim() || !isLlmConfigured}
                className="w-full sm:w-auto"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {t('common.processing')}
                    {elapsed > 0 && (
                      <span className="ml-2 font-mono text-xs tabular-nums opacity-70">
                        {elapsed}s
                      </span>
                    )}
                  </>
                ) : statusLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {t('common.checking')}
                  </>
                ) : !isLlmConfigured ? (
                  t('tailor.configureApiKeyFirst')
                ) : (
                  t('tailor.generateTailored')
                )}
              </Button>

              {/* Only the generation phase is cancelable: while a diff/missing-diff
                  dialog is open, isLoading may describe a confirmation save instead,
                  whose controller belongs to an already-finished request. */}
              {isLoading && !showDiffModal && !showMissingDiffDialog && !showRegenerateDialog && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleCancel}
                  className="w-full sm:w-auto"
                >
                  {t('common.cancel')}
                </Button>
              )}
            </div>
          </div>
        </section>

        <aside
          aria-label={t('tailor.selectResume')}
          className="min-w-0 border-t border-black bg-secondary lg:col-span-4 lg:border-l lg:border-t-0"
        >
          <div className="border-b border-black px-5 py-4 sm:px-8">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-ink" />
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider">
                {t('tailor.selectResume')} / {t('tailor.promptLabel')}
              </h2>
            </div>
          </div>
          <div className="grid gap-8 px-5 py-6 sm:px-8 sm:py-8 xl:pb-12">
            <Dropdown
              options={sourceOptions.map((item) => ({
                id: item.resume_id,
                label: item.title?.trim() || item.filename || item.resume_id,
                description: item.is_master
                  ? t('tailor.sourceMaster')
                  : t('tailor.sourceStandalone'),
              }))}
              value={sourceResumeId ?? ''}
              onChange={(value) => setSourceResumeId(value)}
              label={t('tailor.selectResume')}
              description={t('tailor.sourceDescription')}
              disabled={isLoading || sourceOptions.length === 0}
            />

            <Dropdown
              options={
                promptOptions.length > 0
                  ? promptOptions.map((opt) => ({
                      id: opt.id,
                      label: t(`tailor.promptOptions.${opt.id}.label`),
                      description: t(`tailor.promptOptions.${opt.id}.description`),
                    }))
                  : [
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
                    ]
              }
              value={selectedPromptId}
              onChange={(value) => {
                hasUserSelectedPrompt.current = true;
                setSelectedPromptId(value);
              }}
              label={t('tailor.promptLabel')}
              description={t('tailor.promptDescription')}
              disabled={isLoading || promptLoading}
            />
          </div>
        </aside>
      </div>

      {/* ATS Score Breakdown — shown once a preview result is available */}
      {pendingResult?.data?.ats_score && (
        <div className="border-t border-black px-5 py-6 sm:px-8 xl:px-12">
          <ATSScoreCard atsScore={pendingResult.data.ats_score} />
        </div>
      )}

      {/* Diff preview modal */}
      {showDiffModal && pendingResult && (
        <DiffPreviewModal
          isOpen={showDiffModal}
          isConfirming={isConfirming}
          onClose={handleCloseDiffModal}
          onReject={handleRejectChanges}
          onConfirm={handleConfirmChanges}
          diffSummary={pendingResult?.data?.diff_summary}
          detailedChanges={pendingResult?.data?.detailed_changes}
          errorMessage={diffConfirmError ?? undefined}
        />
      )}

      <ConfirmDialog
        open={showRegenerateDialog}
        onOpenChange={setShowRegenerateDialog}
        title={t('tailor.regenerateDialog.title')}
        description={t('tailor.regenerateDialog.description')}
        confirmLabel={t('tailor.regenerateDialog.confirmLabel')}
        cancelLabel={t('common.cancel')}
        variant="warning"
        onConfirm={handleRegenerateConfirm}
      />

      <ConfirmDialog
        open={showMissingDiffDialog}
        onOpenChange={(open) => {
          if (!open && !missingDiffConfirmInFlight.current) {
            handleCloseMissingDiffDialog();
          }
        }}
        title={t('tailor.missingDiffDialog.title')}
        description={t('tailor.missingDiffDialog.description')}
        confirmLabel={t('tailor.missingDiffDialog.confirmLabel')}
        cancelLabel={t('common.cancel')}
        variant="warning"
        closeOnConfirm={false}
        onConfirm={handleMissingDiffConfirm}
        onCancel={() => {
          if (!missingDiffConfirmInFlight.current) handleCloseMissingDiffDialog();
        }}
        confirmDisabled={isLoading || !missingDiffResult}
        cancelDisabled={isLoading}
        errorMessage={missingDiffError ?? undefined}
      />
    </main>
  );
}

export default function TailorPage() {
  const { t } = useTranslations();
  return (
    <Suspense fallback={<div className="p-8 font-mono text-sm">{t('common.loading')}</div>}>
      <TailorPageContent />
    </Suspense>
  );
}
