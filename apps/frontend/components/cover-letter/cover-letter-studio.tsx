'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left';
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import Save from 'lucide-react/dist/esm/icons/save';
import Download from 'lucide-react/dist/esm/icons/download';
import Copy from 'lucide-react/dist/esm/icons/copy';
import Check from 'lucide-react/dist/esm/icons/check';
import AlertCircle from 'lucide-react/dist/esm/icons/alert-circle';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useTranslations } from '@/lib/i18n';
import { useLanguage } from '@/lib/context/language-context';
import type { ResumeData } from '@/components/dashboard/resume-component';
import {
  fetchResume,
  generateCoverLetterFromResume,
  updateCoverLetter,
  downloadCoverLetterPdf,
  getCoverLetterPdfUrl,
} from '@/lib/api/resume';
import { buildResumeFilename, downloadBlobAsFile, openUrlInNewTab } from '@/lib/utils/download';

export interface CoverLetterStudioProps {
  resumeId: string;
}

export function CoverLetterStudio({ resumeId }: CoverLetterStudioProps) {
  const { t } = useTranslations();
  // Keep the latest translator reachable without retriggering the load effect:
  // test doubles (and some render paths) hand back a fresh `t` each render,
  // which would otherwise refetch and overwrite unsaved generated content.
  const translationsRef = React.useRef(t);
  React.useLayoutEffect(() => {
    translationsRef.current = t;
  }, [t]);
  const router = useRouter();
  const { uiLanguage } = useLanguage();

  const [resumeData, setResumeData] = React.useState<ResumeData | null>(null);
  const [jobDescription, setJobDescription] = React.useState('');
  const [content, setContent] = React.useState('');
  const [baseline, setBaseline] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(true);
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const data = await fetchResume(resumeId);
        if (!active) return;
        setResumeData((data.processed_resume as ResumeData | null) ?? null);
        const existing = data.cover_letter ?? '';
        setContent(existing);
        setBaseline(existing);
      } catch (err) {
        console.error('Failed to load resume for cover letter:', err);
        if (active) setError(translationsRef.current('coverLetter.studio.errors.loadFailed'));
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [resumeId]);

  const isDirty = content !== baseline;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') e.stopPropagation();
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    setSaved(false);
    try {
      const generated = await generateCoverLetterFromResume(resumeId, jobDescription.trim());
      setContent(generated);
      // The backend persists the generated letter, so it is the new baseline.
      setBaseline(generated);
    } catch (err) {
      console.error('Failed to generate cover letter:', err);
      setError(t('coverLetter.studio.errors.generateFailed'));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!isDirty || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await updateCoverLetter(resumeId, content);
      setBaseline(content);
      setSaved(true);
    } catch (err) {
      console.error('Failed to save cover letter:', err);
      setError(t('coverLetter.studio.errors.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = async () => {
    if (!content.trim()) {
      setError(t('coverLetter.studio.errors.emptyContent'));
      return;
    }
    setIsDownloading(true);
    setError(null);
    try {
      const blob = await downloadCoverLetterPdf(resumeId, 'A4', uiLanguage);
      const name = resumeData?.personalInfo?.name ?? null;
      downloadBlobAsFile(blob, buildResumeFilename(name, null, resumeId, 'cover-letter'));
    } catch (err) {
      console.error('Failed to download cover letter PDF:', err);
      if (err instanceof TypeError && err.message.includes('Failed to fetch')) {
        const fallbackUrl = getCoverLetterPdfUrl(resumeId, 'A4', uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          setError(t('common.popupBlocked', { url: fallbackUrl }));
        }
        return;
      }
      setError(t('coverLetter.studio.errors.downloadFailed'));
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCopy = async () => {
    if (!content.trim()) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy cover letter:', err);
      setError(t('coverLetter.studio.copyError'));
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background">
        <Loader2 className="w-10 h-10 animate-spin text-primary-strong mb-4" />
        <p className="font-mono text-sm font-bold uppercase text-primary-strong">
          {t('common.loading')}
        </p>
      </div>
    );
  }

  const wordCount = content
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  return (
    <main className="min-h-[calc(100dvh-7rem)] bg-background font-sans text-ink lg:min-h-[calc(100dvh-4.5rem)]">
      <PageHeader
        eyebrow={t('coverLetter.studio.jobDescriptionLabel')}
        title={t('coverLetter.title')}
        description={t('coverLetter.editor.tip')}
        index="04"
        actions={
          <Button variant="ghost" onClick={() => router.push(`/resumes/${resumeId}`)}>
            <ArrowLeft className="h-4 w-4" />
            {t('coverLetter.studio.backToResume')}
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 border-b border-destructive bg-destructive/10 px-5 py-4 sm:px-8 xl:px-12"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-strong" />
          <p className="font-sans text-sm leading-6 text-destructive-strong">{error}</p>
        </div>
      )}

      <div className="grid lg:grid-cols-12">
        <section
          aria-label={t('coverLetter.studio.jobDescriptionLabel')}
          className="flex min-w-0 flex-col lg:col-span-5 lg:border-r lg:border-border"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary px-5 py-4 sm:px-8">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
              <Label
                htmlFor="cover-letter-jd"
                className="font-mono text-xs font-bold uppercase tracking-wider"
              >
                {t('coverLetter.studio.jobDescriptionLabel')}
              </Label>
            </div>
            <span className="font-mono text-xs uppercase tracking-wider text-steel-grey">
              {t('common.optional')}
            </span>
          </div>
          <div className="flex flex-1 flex-col px-5 py-6 sm:px-8 sm:py-8">
            <p className="max-w-xl font-sans text-sm leading-6 text-ink-soft">
              {t('coverLetter.studio.jobDescriptionHint')}
            </p>
            <Textarea
              id="cover-letter-jd"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('coverLetter.studio.jobDescriptionPlaceholder')}
              className="mt-4 min-h-[320px] flex-1 resize-y bg-background p-4 font-sans text-base leading-7 lg:min-h-[440px]"
            />
            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <Button
                onClick={handleGenerate}
                disabled={isGenerating}
                size="lg"
                className="w-full sm:w-auto"
              >
                {isGenerating && <Loader2 className="h-4 w-4 animate-spin" />}
                {isGenerating
                  ? t('common.generating')
                  : content
                    ? t('coverLetter.regenerate')
                    : t('coverLetter.generate')}
              </Button>
              <p className="font-mono text-xs tabular-nums text-steel-grey sm:text-right">
                {t('tailor.charactersCount', { count: jobDescription.length })}
              </p>
            </div>
          </div>
        </section>

        <section
          aria-label={t('coverLetter.studio.resultLabel')}
          className="flex min-w-0 flex-col border-t border-border lg:col-span-7 lg:border-t-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary px-5 py-4 sm:px-8 xl:px-12">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-ink" />
              <Label
                htmlFor="cover-letter-content"
                className="font-mono text-xs font-bold uppercase tracking-wider"
              >
                {t('coverLetter.studio.resultLabel')}
              </Label>
            </div>
            <span className="font-mono text-xs tabular-nums text-steel-grey">
              {t('builder.contentStats.wordsChars', {
                wordCount,
                charCount: content.length,
              })}
            </span>
          </div>
          <div className="flex flex-1 flex-col px-5 py-6 sm:px-8 sm:py-8 xl:px-12">
            <Textarea
              id="cover-letter-content"
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setSaved(false);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('coverLetter.studio.emptyResult')}
              className="min-h-[360px] flex-1 resize-y bg-background p-4 font-sans text-base leading-7 lg:min-h-[440px]"
            />
          </div>
          <div className="border-t border-border px-5 py-5 sm:px-8 xl:px-12">
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                onClick={handleSave}
                disabled={!isDirty || isSaving}
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {isSaving ? t('common.saving') : t('common.save')}
              </Button>
              <Button
                variant="outline"
                onClick={handleDownload}
                disabled={isDownloading || !content.trim()}
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {isDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {t('dashboard.downloadPdf')}
              </Button>
              <Button
                variant="ghost"
                onClick={handleCopy}
                disabled={!content.trim()}
                className="min-h-11 w-full whitespace-normal sm:w-auto"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? t('coverLetter.copied') : t('coverLetter.copyToClipboard')}
              </Button>
              {saved && !isDirty && (
                <span
                  role="status"
                  className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink sm:ml-auto"
                >
                  <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-success" />
                  {t('coverLetter.studio.saved')}
                </span>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
