'use client';

import type { ATSScore } from '@/components/common/resume_previewer_context';
import { useTranslations } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface ATSScoreCardProps {
  atsScore: ATSScore;
}

const SUB_SCORE_LABEL_KEYS: Record<string, string> = {
  keyword_match: 'tailor.ats.keyword_match',
  skills_coverage: 'tailor.ats.skills_coverage',
  section_completeness: 'tailor.ats.section_completeness',
};

function scoreTone(value: number): string {
  if (value >= 80) return 'bg-success';
  if (value >= 60) return 'bg-warning';
  return 'bg-destructive';
}

function clampScore(value: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 100) : 0;
}

function formatScore(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : '—';
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const normalized = clampScore(value);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={normalized}
      className="h-3 w-full border border-border bg-secondary"
    >
      <div
        aria-hidden="true"
        className={cn('h-full border-r border-border', scoreTone(normalized))}
        style={{ width: `${normalized}%` }}
      />
    </div>
  );
}

function SubScoreRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-2 border-t border-border py-3 sm:grid-cols-[minmax(0,1fr)_4rem] sm:items-center">
      <div className="flex items-center justify-between gap-3">
        <span className="font-sans text-sm text-ink">{label}</span>
        <span className="font-mono text-sm font-bold tabular-nums text-ink sm:hidden">
          {formatScore(value)}%
        </span>
      </div>
      <div className="sm:col-span-2">
        <ScoreBar label={label} value={value} />
      </div>
      <span className="hidden text-right font-mono text-sm font-bold tabular-nums text-ink sm:col-start-2 sm:row-start-1 sm:block">
        {formatScore(value)}%
      </span>
    </div>
  );
}

export function ATSScoreCard({ atsScore }: ATSScoreCardProps) {
  const { t } = useTranslations();
  const { overall_score, sub_scores, missing_keywords, injectable_keywords, recommendations } =
    atsScore;

  return (
    <section aria-label={t('tailor.ats.title')} className="border-t border-border pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary-strong">
            ATS / {t('tailor.matchScore')}
          </p>
          <h3 className="mt-2 font-serif text-2xl font-bold tracking-tight text-ink">
            {t('tailor.ats.title')}
          </h3>
        </div>
        <p className="flex items-end gap-2 font-mono text-ink">
          <span className="text-4xl font-bold leading-none tabular-nums">
            {formatScore(overall_score)}
          </span>
          <span className="pb-1 text-sm text-ink-soft">/100</span>
        </p>
      </div>

      <div className="mt-5">
        <ScoreBar label={t('tailor.matchScore')} value={overall_score} />
      </div>

      <div className="mt-4 border-b border-border">
        {Object.entries(sub_scores).map(([key, value]) => {
          const labelKey = SUB_SCORE_LABEL_KEYS[key];
          return (
            <SubScoreRow
              key={key}
              label={labelKey ? t(labelKey) : key.replaceAll('_', ' ')}
              value={value}
            />
          );
        })}
      </div>

      {missing_keywords.length > 0 && (
        <div className="mt-6">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
            {t('tailor.ats.missingKeywords')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {missing_keywords.map((keyword, index) => (
              <span
                key={`missing-${index}-${keyword}`}
                className="inline-flex items-center gap-2 border border-border bg-background px-2 py-1 font-mono text-xs text-ink"
              >
                <span aria-hidden="true" className="h-2 w-2 bg-destructive" />
                {keyword}
              </span>
            ))}
          </div>
        </div>
      )}

      {injectable_keywords.length > 0 && (
        <div className="mt-6">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
            {t('tailor.ats.injectableKeywords')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {injectable_keywords.map((keyword, index) => (
              <span
                key={`injectable-${index}-${keyword}`}
                className="inline-flex items-center gap-2 border border-border bg-background px-2 py-1 font-mono text-xs text-ink"
              >
                <span aria-hidden="true" className="h-2 w-2 bg-primary" />
                {keyword}
              </span>
            ))}
          </div>
        </div>
      )}

      {recommendations.length > 0 && (
        <div className="mt-6">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
            {t('tailor.ats.recommendations')}
          </p>
          <ol className="mt-3 space-y-3">
            {recommendations.map((tip, index) => (
              <li
                key={`rec-${index}-${tip.slice(0, 30)}`}
                className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 font-sans text-sm leading-6 text-ink"
              >
                <span
                  aria-hidden="true"
                  className="font-mono text-xs font-bold text-primary-strong"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
