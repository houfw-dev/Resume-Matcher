'use client';

import { SwissGrid } from '@/components/home/swiss-grid';
import { ResumeUploadDialog } from '@/components/dashboard/resume-upload-dialog';
import { MasterResumeChoiceDialog } from '@/components/dashboard/master-resume-choice-dialog';
import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Card, CardTitle, CardDescription } from '@/components/ui/card';
import Link from 'next/link';
import { useTranslations } from '@/lib/i18n';

// Optimized Imports for Performance (No Barrel Imports)
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import AlertCircle from 'lucide-react/dist/esm/icons/alert-circle';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw';
import Plus from 'lucide-react/dist/esm/icons/plus';
import Settings from 'lucide-react/dist/esm/icons/settings';
import AlertTriangle from 'lucide-react/dist/esm/icons/alert-triangle';
import UploadCloud from 'lucide-react/dist/esm/icons/upload-cloud';

import { ResumeImportWorkspace } from '@/components/dashboard/resume-import-workspace';

import {
  fetchResume,
  fetchResumeList,
  deleteResume,
  retryProcessing,
  fetchJobDescription,
  type ResumeListItem,
} from '@/lib/api/resume';
import { useStatusCache } from '@/lib/context/status-cache';
import { hasMeaningfulResumeContent } from '@/lib/utils/resume-content';
import { getProcessingStatusLabelKey } from '@/lib/utils/resume-status';

type ProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed' | 'loading';

export default function DashboardPage() {
  const { t, locale } = useTranslations();
  const [masterResumeId, setMasterResumeId] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>('loading');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [listError, setListError] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [tailoredResumes, setTailoredResumes] = useState<ResumeListItem[]>([]);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isMasterChoiceDialogOpen, setIsMasterChoiceDialogOpen] = useState(false);
  const [isImportWorkspaceOpen, setIsImportWorkspaceOpen] = useState(false);
  const router = useRouter();

  // Status cache for optimistic counter updates and LLM status check
  const {
    status: systemStatus,
    isLoading: statusLoading,
    incrementResumes,
    decrementResumes,
    setHasMasterResume,
  } = useStatusCache();

  // Request id guard for concurrent loadTailoredResumes invocations
  const loadRequestIdRef = useRef(0);
  const statusRequestIdRef = useRef(0);
  const retryMasterRef = useRef<string | null>(null);
  const pollAttemptsRef = useRef(0);
  const [statusRevision, setStatusRevision] = useState(0);
  const activeMasterIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  // Lightweight in-memory cache for job snippets to avoid N+1 refetches
  const jobSnippetCacheRef = useRef<Record<string, string>>({});

  // Check if LLM is configured (API key is set)
  const isLlmConfigured = !statusLoading && systemStatus?.llm_configured;

  const isTailorEnabled =
    Boolean(masterResumeId) && processingStatus === 'ready' && isLlmConfigured;

  const formatDate = (value: string) => {
    if (!value) return t('common.unknown');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t('common.unknown');

    // Intl resolves plain language tags itself; the old ternary silently sent
    // ko/fr/pt to en-US. Every other call site already passes `locale` directly.
    return date.toLocaleDateString(locale, {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
  };

  const adoptMasterResume = useCallback((resumeId: string | null) => {
    if (activeMasterIdRef.current !== resumeId) {
      statusRequestIdRef.current += 1;
      retryMasterRef.current = null;
      pollAttemptsRef.current = 0;
      setIsRetrying(false);
    }
    activeMasterIdRef.current = resumeId;
    setMasterResumeId(resumeId);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadRequestIdRef.current += 1;
      statusRequestIdRef.current += 1;
    };
  }, []);

  const checkResumeStatus = useCallback(
    async (resumeId: string, background = false) => {
      if (
        !mountedRef.current ||
        activeMasterIdRef.current !== resumeId ||
        retryMasterRef.current === resumeId
      )
        return;
      if (!background) pollAttemptsRef.current = 0;
      const requestId = ++statusRequestIdRef.current;
      const isCurrent = () =>
        mountedRef.current &&
        requestId === statusRequestIdRef.current &&
        activeMasterIdRef.current === resumeId;
      try {
        if (!background) setProcessingStatus('loading');
        const data = await fetchResume(resumeId);
        if (!isCurrent()) return;
        const savedStatus = data.raw_resume?.processing_status || 'pending';
        // Older backend versions accepted `{}` as a valid ResumeData object.
        // Surface that legacy state as failed so users can retry it safely.
        const status =
          savedStatus === 'ready' && !hasMeaningfulResumeContent(data.processed_resume)
            ? 'failed'
            : savedStatus;
        setProcessingStatus(status as ProcessingStatus);
      } catch (err: unknown) {
        if (!isCurrent()) return;
        console.error('Failed to check resume status:', err);
        // If resume not found (404), clear the stale localStorage
        if (err instanceof Error && err.message.includes('404')) {
          localStorage.removeItem('master_resume_id');
          adoptMasterResume(null);
          return;
        }
        setProcessingStatus('failed');
      } finally {
        if (isCurrent()) setStatusRevision((version) => version + 1);
      }
    },
    [adoptMasterResume]
  );

  useEffect(() => {
    const storedId = localStorage.getItem('master_resume_id');
    if (storedId) {
      adoptMasterResume(storedId);
      checkResumeStatus(storedId);
    }
  }, [adoptMasterResume, checkResumeStatus]);

  // A bounded backoff preserves the processing label and never overlaps requests.
  // Focus or an explicit refresh starts a fresh observation window.
  useEffect(() => {
    if (
      !masterResumeId ||
      isRetrying ||
      !['pending', 'processing'].includes(processingStatus) ||
      pollAttemptsRef.current >= 12
    )
      return;
    const requestId = statusRequestIdRef.current;
    const delay = Math.min(30_000, 3_000 * 2 ** pollAttemptsRef.current);
    const timer = window.setTimeout(() => {
      if (requestId !== statusRequestIdRef.current || document.hidden) return;
      pollAttemptsRef.current += 1;
      void checkResumeStatus(masterResumeId, true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [masterResumeId, processingStatus, isRetrying, statusRevision, checkResumeStatus]);

  const loadTailoredResumes = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === loadRequestIdRef.current;
    try {
      setListError(false);
      const data = await fetchResumeList(true);
      if (!isCurrent()) return;
      const masterFromList = data.find((r) => r.is_master);
      const storedId = localStorage.getItem('master_resume_id');
      const resolvedMasterId = masterFromList?.resume_id || storedId;

      if (resolvedMasterId) {
        localStorage.setItem('master_resume_id', resolvedMasterId);
        adoptMasterResume(resolvedMasterId);
        checkResumeStatus(resolvedMasterId);
      } else {
        localStorage.removeItem('master_resume_id');
        adoptMasterResume(null);
      }

      const filtered = data.filter((r) => r.resume_id !== resolvedMasterId);
      setTailoredResumes(filtered);

      // Only fetch job descriptions for resumes that are actually tailored
      // (identified by having a non-null parent_id). This avoids N+1 calls
      // for untailored resumes.
      const tailoredWithParent = filtered.filter((r) => r.parent_id);

      // Fetch job description snippets for tailored resumes in parallel and attach to state
      // Use a small in-memory cache to avoid re-fetching the same snippet repeatedly.
      const jobSnippets: Record<string, string> = {};
      await Promise.all(
        tailoredWithParent.map(async (r) => {
          // Use cached snippet when available
          if (jobSnippetCacheRef.current[r.resume_id]) {
            jobSnippets[r.resume_id] = jobSnippetCacheRef.current[r.resume_id];
            return;
          }
          try {
            const jd = await fetchJobDescription(r.resume_id);
            const snippet = (jd?.content || '').slice(0, 80);
            if (isCurrent()) jobSnippetCacheRef.current[r.resume_id] = snippet;
            jobSnippets[r.resume_id] = snippet;
          } catch {
            // ignore missing job descriptions and cache empty result
            if (isCurrent()) jobSnippetCacheRef.current[r.resume_id] = '';
            jobSnippets[r.resume_id] = '';
          }
        })
      );

      // Only apply results if this invocation is the latest (prevents stale overwrite)
      if (isCurrent()) {
        setTailoredResumes((prev) =>
          prev.map((r) => ({ ...r, jobSnippet: jobSnippets[r.resume_id] || '' }))
        );
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error('Failed to load tailored resumes:', err);
      setListError(true);
    }
  }, [adoptMasterResume, checkResumeStatus]);

  useEffect(() => {
    loadTailoredResumes();
  }, [loadTailoredResumes]);

  // Refresh list when window gains focus (e.g., returning from viewer after delete)
  useEffect(() => {
    const handleFocus = () => {
      loadTailoredResumes();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadTailoredResumes, checkResumeStatus]);

  const handleUploadComplete = (resumeId: string) => {
    loadRequestIdRef.current += 1;
    void loadTailoredResumes();
    localStorage.setItem('master_resume_id', resumeId);
    adoptMasterResume(resumeId);
    // Check status after upload completes
    checkResumeStatus(resumeId);
    // Update cached counters
    incrementResumes();
    setHasMasterResume(true);
  };

  const handleChooseUpload = () => {
    setIsMasterChoiceDialogOpen(false);
    setIsUploadDialogOpen(true);
  };

  const handleChooseWizard = () => {
    setIsMasterChoiceDialogOpen(false);
    router.push('/resume-wizard');
  };

  const handleInitializeMasterKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsMasterChoiceDialogOpen(true);
    }
  };

  const handleRetryProcessing = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!masterResumeId || retryMasterRef.current === masterResumeId) return;
    const resumeId = masterResumeId;
    retryMasterRef.current = resumeId;
    const requestId = ++statusRequestIdRef.current;
    const isCurrent = () =>
      mountedRef.current &&
      requestId === statusRequestIdRef.current &&
      activeMasterIdRef.current === resumeId;
    setIsRetrying(true);
    setProcessingStatus('loading');
    try {
      const result = await retryProcessing(resumeId);
      if (!isCurrent()) return;
      if (result.processing_status === 'ready') {
        setProcessingStatus('ready');
      } else if (
        result.processing_status === 'processing' ||
        result.processing_status === 'pending'
      ) {
        pollAttemptsRef.current = 0;
        setProcessingStatus(result.processing_status);
      } else {
        setProcessingStatus('failed');
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error('Retry processing failed:', err);
      if (err instanceof Error && err.message.includes('status 404')) {
        localStorage.removeItem('master_resume_id');
        adoptMasterResume(null);
        setHasMasterResume(false);
        return;
      }
      setProcessingStatus('failed');
    } finally {
      if (isCurrent()) {
        retryMasterRef.current = null;
        setIsRetrying(false);
      }
    }
  };

  const handleDeleteAndReupload = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowDeleteDialog(true);
  };

  const confirmDeleteAndReupload = async () => {
    if (!masterResumeId) return;
    const resumeId = masterResumeId;
    loadRequestIdRef.current += 1;
    try {
      setDeleteError(false);
      await deleteResume(resumeId);
      if (!mountedRef.current || activeMasterIdRef.current !== resumeId) return;
      decrementResumes();
      setHasMasterResume(false);
      localStorage.removeItem('master_resume_id');
      adoptMasterResume(null);
      setProcessingStatus('loading');
      setIsUploadDialogOpen(true);
      await loadTailoredResumes();
    } catch (err) {
      if (!mountedRef.current || activeMasterIdRef.current !== resumeId) return;
      console.error('Failed to delete resume:', err);
      setShowDeleteDialog(false);
      setDeleteError(true);
    }
  };

  const getStatusDisplay = () => {
    // 'loading' is a frontend-only pre-poll state; the four backend statuses
    // share one label map with the tailored-card grid.
    if (processingStatus === 'loading') {
      return {
        text: t('dashboard.status.checking'),
        color: 'text-ink-soft',
        indicator: 'bg-steel-grey',
      };
    }
    switch (processingStatus) {
      case 'processing':
        return {
          text: t(getProcessingStatusLabelKey(processingStatus)),
          color: 'text-primary-strong',
          indicator: 'bg-primary',
        };
      case 'ready':
        return {
          text: t(getProcessingStatusLabelKey(processingStatus)),
          color: 'text-success-strong',
          indicator: 'bg-success',
        };
      case 'failed':
        return {
          text: t(getProcessingStatusLabelKey(processingStatus)),
          color: 'text-destructive-strong',
          indicator: 'bg-destructive',
        };
      default:
        return {
          text: t(getProcessingStatusLabelKey(processingStatus)),
          color: 'text-ink-soft',
          indicator: 'bg-steel-grey',
        };
    }
  };

  const getTailoredStatusStyle = (status: ResumeListItem['processing_status']) => {
    switch (status) {
      case 'ready':
        return { color: 'text-success-strong', indicator: 'bg-success' };
      case 'processing':
        return { color: 'text-primary-strong', indicator: 'bg-primary' };
      case 'failed':
        return { color: 'text-destructive-strong', indicator: 'bg-destructive' };
      default:
        return { color: 'text-ink-soft', indicator: 'bg-steel-grey' };
    }
  };

  const dashboardCardClass =
    'rounded-xl border-border bg-transparent shadow-none transition-[transform,background-color] duration-150 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
  const dashboardCardLinkClass =
    'absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary';

  const openImportWorkspace = () => setIsImportWorkspaceOpen(true);

  const handleImportCardKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsImportWorkspaceOpen(true);
    }
  };

  // Resume and module actions stay in the page header, even for long indexes.
  const footerActionClass =
    'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-2 text-center font-mono text-xs font-bold uppercase tracking-wide shadow-sw-sm transition-none hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 disabled:shadow-none sm:w-auto';

  const footerActions = (
    <>
      <button
        type="button"
        onClick={openImportWorkspace}
        onKeyDown={handleImportCardKeyDown}
        className={`${footerActionClass} bg-background text-foreground`}
        aria-label={t('importWorkspace.cta')}
      >
        <UploadCloud aria-hidden="true" className="h-4 w-4" />
        {t('importWorkspace.cta')}
      </button>
      <button
        type="button"
        onClick={() => router.push('/tailor')}
        disabled={!isTailorEnabled}
        className={`${footerActionClass} bg-primary text-white`}
        aria-label={t('dashboard.createResume')}
        aria-describedby={!isTailorEnabled ? 'create-resume-disabled-reason' : undefined}
        title={
          isTailorEnabled ? t('dashboard.createResume') : t('dashboard.initializeMasterResume')
        }
      >
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('dashboard.createResume')}
      </button>
      {!isTailorEnabled && (
        <p
          id="create-resume-disabled-reason"
          className="w-full font-sans text-xs leading-5 text-ink-soft lg:text-right"
        >
          {t('dashboard.initializeMasterResume')}
        </p>
      )}
    </>
  );

  const listErrorAlert = listError ? (
    <div
      role="alert"
      className="border-b border-destructive bg-destructive/10 px-5 py-5 text-ink sm:px-8 xl:px-12"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-strong" />
        <div>
          <p className="font-mono text-sm font-bold uppercase text-destructive-strong">
            {t('dashboard.errors.loadFailed')}
          </p>
          <Button className="mt-4" variant="outline" onClick={loadTailoredResumes}>
            <RefreshCw className="h-4 w-4" />
            {t('common.retry')}
          </Button>
        </div>
      </div>
    </div>
  ) : null;
  return (
    <div>
      <SwissGrid
        footerActions={footerActions}
        banner={
          <>
            {listErrorAlert}
            {masterResumeId && !isLlmConfigured && !statusLoading && (
              <div className="flex flex-col gap-4 border-b border-warning bg-warning/10 px-5 py-5 text-ink sm:flex-row sm:items-center sm:justify-between sm:px-8 xl:px-12">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 h-5 w-5 shrink-0 text-warning-strong"
                  />
                  <div>
                    <p className="font-mono text-sm font-bold uppercase tracking-wider">
                      {t('dashboard.llmNotConfiguredTitle')}
                    </p>
                    <p className="mt-1 font-sans text-sm leading-6">
                      {t('dashboard.llmNotConfiguredMessage')}
                    </p>
                  </div>
                </div>
                <Link href="/settings" className={`${footerActionClass} bg-background`}>
                  <Settings aria-hidden="true" className="h-4 w-4" />
                  {t('nav.settings')}
                </Link>
              </div>
            )}
          </>
        }
      >
        {/* 1. Master Resume Logic */}
        {listError && !masterResumeId && tailoredResumes.length === 0 ? null : !masterResumeId ? (
          // LLM Not Configured or Upload State
          !isLlmConfigured && !statusLoading ? (
            <>
              <Link href="/settings" className="block h-full @3xl:col-span-2 @5xl:col-span-3">
                <Card
                  variant="interactive"
                  className={`${dashboardCardClass} h-full min-h-64 border-warning bg-warning/10`}
                >
                  <div className="flex-1 flex flex-col justify-between">
                    <div className="mb-4 flex h-14 w-14 items-center justify-center border border-warning bg-canvas">
                      <AlertTriangle className="w-7 h-7 text-warning-strong" />
                    </div>
                    <div>
                      <CardTitle className="text-lg uppercase text-warning-strong mb-2">
                        {t('dashboard.setupRequiredTitle')}
                      </CardTitle>
                      <CardDescription className="text-warning-strong text-xs">
                        {t('dashboard.setupRequiredMessage')}
                      </CardDescription>
                      <div className="flex items-center gap-2 mt-4 text-warning-strong group-hover:text-amber-900">
                        <Settings className="w-4 h-4" />
                        <span className="font-mono text-xs font-bold uppercase">
                          {t('nav.goToSettings')}
                        </span>
                      </div>
                    </div>
                  </div>
                </Card>
              </Link>
            </>
          ) : (
            <>
              <Card
                variant="interactive"
                className={`${dashboardCardClass} min-h-64 @3xl:col-span-2 @5xl:col-span-3 hover:bg-primary hover:text-canvas`}
                role="button"
                tabIndex={0}
                aria-label={t('dashboard.initializeMasterResume')}
                onClick={() => setIsMasterChoiceDialogOpen(true)}
                onKeyDown={handleInitializeMasterKeyDown}
              >
                <div className="flex-1 flex flex-col justify-between pointer-events-none">
                  <div className="w-14 h-14 border border-current flex items-center justify-center mb-4">
                    <span className="text-2xl leading-none relative top-[-2px]">+</span>
                  </div>
                  <div>
                    <CardTitle className="text-xl uppercase">
                      {t('dashboard.initializeMasterResume')}
                    </CardTitle>
                    <CardDescription className="mt-2 text-current">
                      {'// '}
                      {t('dashboard.initializeSequence')}
                    </CardDescription>
                  </div>
                </div>
              </Card>
              <MasterResumeChoiceDialog
                open={isMasterChoiceDialogOpen}
                onOpenChange={setIsMasterChoiceDialogOpen}
                onChooseUpload={handleChooseUpload}
                onChooseWizard={handleChooseWizard}
              />
              <ResumeUploadDialog
                open={isUploadDialogOpen}
                onOpenChange={setIsUploadDialogOpen}
                onUploadComplete={handleUploadComplete}
                trigger={
                  <button type="button" className="hidden" tabIndex={-1} aria-hidden="true" />
                }
              />
            </>
          )
        ) : (
          // Master Resume Exists
          <Card
            variant="interactive"
            noPadding
            className={`${dashboardCardClass} mb-8 border bg-secondary shadow-sw-default`}
          >
            <div className="grid gap-6 p-6 md:grid-cols-[auto_minmax(0,1fr)] md:p-8">
              <div
                aria-hidden="true"
                className="flex h-20 w-20 items-center justify-center border border-border bg-primary font-mono text-3xl font-bold text-white shadow-sw-sm"
              >
                M
              </div>
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary-strong">
                  01 / {t('dashboard.preview')}
                </p>
                <CardTitle className="mt-3 text-4xl md:text-5xl">
                  {t('dashboard.masterResume')}
                </CardTitle>
                <CardDescription className="mt-3 max-w-2xl font-sans text-base leading-7 text-ink-soft">
                  {t('dashboard.subtitle')}
                </CardDescription>

                <div className="mt-6 flex flex-col gap-4 border-t border-border pt-4 font-mono text-xs uppercase text-ink">
                  <div
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    className="flex items-center gap-2"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-3 w-3 shrink-0 ${getStatusDisplay().indicator}`}
                    />
                    {t('dashboard.statusLine', { status: getStatusDisplay().text })}
                  </div>
                  {(processingStatus === 'failed' || processingStatus === 'processing') && (
                    <div className="relative z-20 flex flex-wrap gap-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 rounded-xl border-border px-4 text-xs"
                        onClick={handleRetryProcessing}
                        disabled={isRetrying}
                      >
                        {isRetrying ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                        {isRetrying
                          ? t('dashboard.retryingProcessing')
                          : t('dashboard.retryProcessing')}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11 rounded-xl border-destructive px-4 text-xs text-destructive-strong hover:bg-destructive/10"
                        onClick={handleDeleteAndReupload}
                      >
                        {t('dashboard.deleteAndReupload')}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <Link
              href={`/resumes/${masterResumeId}`}
              aria-label={t('dashboard.masterResume')}
              className={dashboardCardLinkClass}
            />
          </Card>
        )}

        {/* 2. Tailored Resumes */}
        {tailoredResumes.map((resume, index) => {
          const title =
            resume.title || resume.jobSnippet || resume.filename || t('dashboard.tailoredResume');
          const statusStyle = getTailoredStatusStyle(resume.processing_status);
          return (
            <Card
              key={resume.resume_id}
              variant="interactive"
              noPadding
              className={`${dashboardCardClass} border-0 border-b`}
            >
              <div className="grid flex-1 gap-4 px-1 py-6 md:grid-cols-[3rem_minmax(0,1fr)_12rem] md:items-center md:gap-6 md:px-4">
                <span
                  aria-hidden="true"
                  className="font-mono text-xs font-bold tabular-nums text-steel-grey"
                >
                  {String(index + 2).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <div className="mb-2 flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
                    <span
                      aria-hidden="true"
                      className={`h-3 w-3 shrink-0 ${statusStyle.indicator}`}
                    />
                    {t(getProcessingStatusLabelKey(resume.processing_status))}
                  </div>
                  <CardTitle className="font-serif text-2xl font-semibold leading-tight [overflow-wrap:anywhere] md:text-3xl">
                    {title}
                  </CardTitle>
                  {resume.jobSnippet && resume.title && (
                    <p className="mt-2 line-clamp-2 max-w-2xl font-sans text-sm leading-6 text-ink-soft">
                      {resume.jobSnippet}
                    </p>
                  )}
                </div>
                <CardDescription className="font-mono text-xs uppercase text-ink-soft md:text-right">
                  {t('dashboard.edited', {
                    date: formatDate(resume.updated_at || resume.created_at),
                  })}
                </CardDescription>
              </div>
              <Link
                href={`/resumes/${resume.resume_id}`}
                aria-label={title}
                className={dashboardCardLinkClass}
              />
            </Card>
          );
        })}

        <ConfirmDialog
          open={showDeleteDialog}
          onOpenChange={setShowDeleteDialog}
          title={t('confirmations.deleteMasterResumeTitle')}
          description={t('confirmations.deleteMasterResumeDescription')}
          confirmLabel={t('dashboard.deleteAndReupload')}
          cancelLabel={t('confirmations.keepResumeCancelLabel')}
          onConfirm={confirmDeleteAndReupload}
          variant="danger"
        />

        <ConfirmDialog
          open={deleteError}
          onOpenChange={setDeleteError}
          title={t('common.error')}
          description={t('dashboard.errors.deleteFailed')}
          confirmLabel={t('common.retry')}
          cancelLabel={t('common.cancel')}
          onConfirm={confirmDeleteAndReupload}
          onCancel={() => setDeleteError(false)}
          variant="danger"
        />
      </SwissGrid>

      {/* Conditional mount: closing discards workspace-only state/polls. */}
      {isImportWorkspaceOpen && (
        <ResumeImportWorkspace
          open
          onClose={() => setIsImportWorkspaceOpen(false)}
          onResumeMutated={() => void loadTailoredResumes()}
        />
      )}
    </div>
  );
}
