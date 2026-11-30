'use client';

import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useTranslations } from '@/lib/i18n';
import type { ResumeWizardProgress, ResumeWizardStep } from '@/lib/api/resume-wizard';

interface QuestionCardProps {
  step: ResumeWizardStep;
  question: string;
  sectionLabel: string;
  progress: ResumeWizardProgress;
  answer: string;
  onAnswerChange: (value: string) => void;
  canGoBack: boolean;
  isBusy: boolean;
  onContinue: () => void;
  onSkip: () => void;
  onBack: () => void;
  onReview: () => void;
  onFinalize: () => void;
  onKeepAdding: () => void;
  warnings: string[];
  /** AI's "you have enough to finish" signal — surfaces a ready hint on question steps. */
  isComplete?: boolean;
  /** Whether the draft can be finalized (e.g. has a name); gates the Create button. */
  canFinalize?: boolean;
}

export function QuestionCard({
  step,
  question,
  sectionLabel,
  progress,
  answer,
  onAnswerChange,
  canGoBack,
  isBusy,
  onContinue,
  onSkip,
  onBack,
  onReview,
  onFinalize,
  onKeepAdding,
  warnings,
  isComplete = false,
  canFinalize = true,
}: QuestionCardProps) {
  const { t } = useTranslations();
  const isReview = step === 'review';
  const isQuestion = step === 'question';
  const canContinue = answer.trim().length > 0 && !isBusy;
  const totalSegments = Math.max(progress.total, 1);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Repo pattern: never let Enter bubble to a parent form/dialog.
    if (event.key !== 'Enter') return;
    event.stopPropagation();
    // Enter submits, Shift+Enter inserts a newline.
    if (!event.shiftKey) {
      event.preventDefault();
      if (canContinue) onContinue();
    }
  };

  return (
    <section className="min-h-full bg-background">
      <div className="border-b border-border bg-secondary px-5 py-4 sm:px-8 xl:px-12">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              {sectionLabel}
            </p>
          </div>
          <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-steel-grey">
            {progress.current} / {totalSegments}
          </span>
        </div>
        <div
          className="mt-3 flex gap-1"
          role="progressbar"
          aria-label={sectionLabel}
          aria-valuemin={0}
          aria-valuemax={totalSegments}
          aria-valuenow={progress.current}
          aria-valuetext={`${progress.current} / ${totalSegments}`}
        >
          {Array.from({ length: totalSegments }).map((_, index) => (
            <span
              aria-hidden="true"
              key={index}
              className={
                index < progress.current
                  ? 'h-2 flex-1 border border-border bg-ink'
                  : 'h-2 flex-1 border border-border bg-background'
              }
            />
          ))}
        </div>
      </div>

      <div className="grid gap-8 px-5 py-8 sm:px-8 sm:py-10 xl:px-12 xl:py-12">
        <h2 className="max-w-4xl text-balance font-serif text-4xl font-bold leading-[1.1] tracking-tight md:text-5xl">
          {question}
        </h2>

        {isReview ? (
          warnings.length > 0 && (
            <ul className="max-w-3xl border border-border bg-background">
              {warnings.map((warning, index) => (
                <li
                  key={index}
                  className="border-b border-border px-4 py-3 font-sans text-sm leading-6 text-ink-soft last:border-b-0"
                >
                  {warning}
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className="grid max-w-4xl gap-3">
            <label
              htmlFor="resume-wizard-answer"
              className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft"
            >
              {t('resumeWizard.answerLabel')}
            </label>
            <Textarea
              id="resume-wizard-answer"
              value={answer}
              onChange={(event) => onAnswerChange(event.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isBusy}
              className="min-h-52 resize-y bg-background p-4 font-sans text-base leading-7 md:min-h-64"
            />
          </div>
        )}

        {isQuestion && isComplete && (
          <p className="flex max-w-3xl items-start gap-3 font-mono text-xs font-bold uppercase leading-5 tracking-wider text-ink">
            <span aria-hidden="true" className="mt-1 inline-block h-3 w-3 shrink-0 bg-success" />
            {t('resumeWizard.readyHint')}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t border-border px-5 py-5 sm:flex-row sm:flex-wrap sm:items-center sm:px-8 xl:px-12">
        {isReview ? (
          <>
            <Button
              type="button"
              variant="success"
              size="lg"
              onClick={onFinalize}
              disabled={isBusy || !canFinalize}
              className="w-full sm:w-auto"
            >
              {isBusy ? t('common.saving') : t('resumeWizard.actions.create')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onKeepAdding}
              disabled={isBusy}
              className="w-full sm:w-auto"
            >
              {t('resumeWizard.actions.keepAdding')}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="lg"
              onClick={onContinue}
              disabled={!canContinue}
              className="w-full sm:w-auto"
            >
              {isBusy ? t('common.loading') : t('resumeWizard.actions.continue')}
            </Button>
            {isQuestion && (
              <Button
                type="button"
                variant="outline"
                onClick={onSkip}
                disabled={isBusy}
                className="w-full sm:w-auto"
              >
                {t('resumeWizard.actions.skip')}
              </Button>
            )}
            {isQuestion && (
              <Button
                type="button"
                variant="outline"
                onClick={onReview}
                disabled={isBusy}
                className="w-full sm:w-auto"
              >
                {t('resumeWizard.actions.review')}
              </Button>
            )}
            {isQuestion && canGoBack && (
              <Button
                type="button"
                variant="ghost"
                onClick={onBack}
                disabled={isBusy}
                className="w-full sm:ml-auto sm:w-auto"
              >
                {t('resumeWizard.actions.back')}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
