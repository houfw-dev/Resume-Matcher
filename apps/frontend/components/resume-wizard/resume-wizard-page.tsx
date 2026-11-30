'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import PenLine from 'lucide-react/dist/esm/icons/pen-line';
import Target from 'lucide-react/dist/esm/icons/target';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/ui/page-header';
import { useStatusCache } from '@/lib/context/status-cache';
import { useTranslations } from '@/lib/i18n';
import {
  clearResumeWizardDraft,
  readResumeWizardCompletion,
  writeResumeWizardCompletion,
  readResumeWizardDraft,
  writeResumeWizardDraft,
} from '@/lib/utils/resume-wizard-storage';
import {
  createInitialResumeWizardState,
  finalizeResumeWizard,
  postResumeWizardTurn,
  type ResumeWizardSection,
  type ResumeWizardState,
} from '@/lib/api';
import { LivePreview } from './live-preview';
import { QuestionCard } from './question-card';

const MASTER_RESUME_KEY = 'master_resume_id';
/** First section still missing content (matches the backend gap heuristic); falls
 *  back to 'skills' (its additional.* merge is the broadest catch-all). */
function firstGapSection(data: ResumeWizardState['resume_data']): ResumeWizardSection {
  if (!data.workExperience?.length) return 'workExperience';
  if (!data.education?.length) return 'education';
  if (!data.personalProjects?.length) return 'personalProjects';
  return 'skills';
}

export function ResumeWizardPage() {
  const { t } = useTranslations();
  const router = useRouter();
  const { incrementResumes, setHasMasterResume } = useStatusCache();
  const [state, setState] = useState<ResumeWizardState>(() => createInitialResumeWizardState());
  const [answer, setAnswer] = useState('');
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [createdResumeId, setCreatedResumeId] = useState<string | null>(null);
  const [draftStorageUnavailable, setDraftStorageUnavailable] = useState(false);
  const [showLeaveWithoutDraftDialog, setShowLeaveWithoutDraftDialog] = useState(false);

  useEffect(() => {
    const completedId = readResumeWizardCompletion();
    if (completedId) {
      setCreatedResumeId(completedId);
      setState((current) => ({ ...current, step: 'complete' }));
    } else {
      const saved = readResumeWizardDraft();
      if (saved) setState(saved);
    }
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded || state.step === 'complete') return;
    setDraftStorageUnavailable(!writeResumeWizardDraft(state));
  }, [isLoaded, state]);

  useEffect(() => {
    if (!draftStorageUnavailable) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [draftStorageUnavailable]);

  const sectionLabel = t(`resumeWizard.sections.${state.current_question.section}`);

  const runTurn = async (
    action: 'answer' | 'skip' | 'back' | 'review',
    errorTranslationKey: string,
    withAnswer: boolean
  ) => {
    setErrorKey(null);
    setIsBusy(true);
    try {
      const response = await postResumeWizardTurn({
        state,
        action,
        ...(withAnswer ? { answer: { text: answer.trim() } } : {}),
      });
      setState(response.state);
      setAnswer('');
    } catch {
      setErrorKey(errorTranslationKey);
    } finally {
      setIsBusy(false);
    }
  };

  const handleContinue = () => {
    if (answer.trim().length === 0 || isBusy) return;
    void runTurn('answer', 'resumeWizard.errors.turnFailed', true);
  };
  const handleSkip = () => void runTurn('skip', 'resumeWizard.errors.turnFailed', false);
  const handleBack = () => void runTurn('back', 'resumeWizard.errors.turnFailed', false);
  const handleReview = () => void runTurn('review', 'resumeWizard.errors.turnFailed', false);
  const handleKeepAdding = () =>
    setState((current) => ({
      ...current,
      step: 'question',
      // Target the next content gap so the answer actually merges — the `review`
      // section is a no-op in the backend merge and would silently drop the answer.
      current_question: {
        text: t('resumeWizard.keepAddingPrompt'),
        section: firstGapSection(current.resume_data),
      },
    }));

  const handleRetryDraftBackup = () => {
    setDraftStorageUnavailable(!writeResumeWizardDraft(state));
  };

  const handleBackToDashboard = () => {
    if (draftStorageUnavailable) {
      setShowLeaveWithoutDraftDialog(true);
      return;
    }
    router.push('/dashboard');
  };

  const handleFinalize = async () => {
    if (createdResumeId || isBusy) return;
    setErrorKey(null);
    setIsBusy(true);
    let response;
    try {
      response = await finalizeResumeWizard(state);
      if (!response.resume_id) {
        throw new Error('Finalize returned no resume id');
      }
    } catch {
      setErrorKey('resumeWizard.errors.finalizeFailed');
      setIsBusy(false);
      return;
    }

    const resumeId = response.resume_id;
    setCreatedResumeId(resumeId);
    setDraftStorageUnavailable(false);
    setShowLeaveWithoutDraftDialog(false);
    setState((current) => ({ ...current, step: 'complete' }));
    try {
      localStorage.setItem(MASTER_RESUME_KEY, response.resume_id);
    } catch {
      // The server commit is authoritative; a blocked browser cache must not
      // turn an acknowledged creation back into a retryable create action.
    }
    if (!clearResumeWizardDraft()) writeResumeWizardCompletion(resumeId);
    try {
      incrementResumes();
      setHasMasterResume(true);
    } catch {
      // Status cache is derived UI state. The created resume remains committed.
    }
    try {
      router.push(`/builder?id=${resumeId}`);
    } catch {
      setErrorKey('resumeWizard.errors.createdNavigationFailed');
    }
    setIsBusy(false);
  };

  const handleOpenCreated = () => {
    if (!createdResumeId) return;
    try {
      router.push(`/builder?id=${createdResumeId}`);
    } catch {
      setErrorKey('resumeWizard.errors.createdNavigationFailed');
    }
  };

  // Second next-step on the completion receipt: jump straight into tailoring
  // with the new resume preselected (?source= is the tailor deep-link contract
  // shared with the resume viewer). Same navigation-failure guard as the
  // builder CTA so a thrown push leaves the user on the recovery receipt.
  const handleTailorCreated = () => {
    if (!createdResumeId) return;
    try {
      router.push(`/tailor?source=${encodeURIComponent(createdResumeId)}`);
    } catch {
      setErrorKey('resumeWizard.errors.createdNavigationFailed');
    }
  };

  return (
    <main className="min-h-[calc(100dvh-7rem)] bg-background font-sans text-ink lg:min-h-[calc(100dvh-4.5rem)]">
      <PageHeader
        eyebrow={t('resumeWizard.entry.kicker')}
        title={t('resumeWizard.title')}
        description={t('resumeWizard.entry.wizard.description')}
        index="03"
        actions={
          <Button type="button" variant="ghost" onClick={handleBackToDashboard}>
            {t('resumeWizard.actions.backToDashboard')}
          </Button>
        }
      />

      {draftStorageUnavailable && state.step !== 'complete' && (
        <div
          className="border-b border-warning bg-warning/10 px-5 py-4 sm:px-8 xl:px-12"
          role="alert"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm font-bold uppercase tracking-wider text-warning-strong">
                {t('resumeWizard.draftStorageUnavailable.title')}
              </p>
              <p className="mt-1 font-sans text-sm leading-6">
                {t('resumeWizard.draftStorageUnavailable.description')}
              </p>
            </div>
            <Button
              type="button"
              variant="warning"
              className="shrink-0 self-start"
              onClick={handleRetryDraftBackup}
            >
              {t('resumeWizard.actions.retryDraftBackup')}
            </Button>
          </div>
        </div>
      )}

      {errorKey && (
        <div
          className="border-b border-destructive bg-destructive/10 px-5 py-4 sm:px-8 xl:px-12"
          role="alert"
        >
          <p className="font-mono text-sm font-bold uppercase tracking-wider text-destructive-strong">
            {t('common.error')}
          </p>
          <p className="mt-1 font-sans text-sm leading-6">{t(errorKey)}</p>
        </div>
      )}

      <div className="grid lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {state.step === 'complete' && createdResumeId ? (
            <section className="px-5 py-8 sm:px-8 sm:py-12 xl:px-12 xl:py-16">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-success" />
                <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  {t('resumeWizard.sections.review')}
                </p>
              </div>
              <h2 className="mt-6 max-w-3xl font-serif text-4xl font-bold leading-tight tracking-tight">
                {t('resumeWizard.created.title')}
              </h2>
              <p className="mt-4 max-w-2xl font-sans text-base leading-7 text-ink-soft">
                {t('resumeWizard.created.description')}
              </p>
              <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:flex-wrap">
                <Button type="button" onClick={handleOpenCreated}>
                  <PenLine className="h-4 w-4" />
                  {t('resumeWizard.actions.openCreated')}
                </Button>
                <Button type="button" variant="outline" onClick={handleTailorCreated}>
                  <Target className="h-4 w-4" />
                  {t('resumeWizard.actions.tailorCreated')}
                </Button>
              </div>
            </section>
          ) : (
            <QuestionCard
              step={state.step === 'complete' ? 'review' : state.step}
              question={state.current_question.text}
              sectionLabel={sectionLabel}
              progress={state.progress}
              answer={answer}
              onAnswerChange={setAnswer}
              canGoBack={state.history.length > 0}
              isBusy={isBusy}
              onContinue={handleContinue}
              onSkip={handleSkip}
              onBack={handleBack}
              onReview={handleReview}
              onFinalize={handleFinalize}
              onKeepAdding={handleKeepAdding}
              warnings={state.warnings}
              isComplete={state.is_complete}
              canFinalize={Boolean(state.resume_data.personalInfo?.name?.trim())}
            />
          )}
        </div>

        <LivePreview resumeData={state.resume_data} inferredSkills={state.inferred_skills} />
      </div>

      <ConfirmDialog
        open={showLeaveWithoutDraftDialog}
        onOpenChange={setShowLeaveWithoutDraftDialog}
        title={t('resumeWizard.leaveWithoutDraft.title')}
        description={t('resumeWizard.leaveWithoutDraft.description')}
        confirmLabel={t('resumeWizard.actions.leaveWithoutSaving')}
        cancelLabel={t('resumeWizard.actions.stay')}
        variant="warning"
        onConfirm={() => router.push('/dashboard')}
      />
    </main>
  );
}
