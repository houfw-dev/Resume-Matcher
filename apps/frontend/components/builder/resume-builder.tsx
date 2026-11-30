'use client';

import React, { useState, useEffect, Suspense, useCallback, useMemo, useRef } from 'react';
import Image from 'next/image';
import { useSearchParams, useRouter } from 'next/navigation';
import { type ResumeData, type SectionMeta } from '@/components/dashboard/resume-component';
import { ResumeForm } from './resume-form';
import { FormattingControls } from './formatting-controls';
import { CoverLetterEditor } from './cover-letter-editor';
import { OutreachEditor } from './outreach-editor';
import { CoverLetterPreview } from './cover-letter-preview';
import { OutreachPreview } from './outreach-preview';
import { GeneratePrompt } from './generate-prompt';
import { InterviewPrepView } from './interview-prep-view';
import { Button } from '@/components/ui/button';
import { RetroTabs, type Tab } from '@/components/ui/retro-tabs';
import { ConfirmDialog, type ConfirmDialogProps } from '@/components/ui/confirm-dialog';
import { useToast, type ToastVariant } from '@/components/ui/toast';
import { JobDescriptionTextarea } from '@/components/common/job-description-textarea';
import { Label } from '@/components/ui/label';
import {
  Download,
  Save,
  AlertTriangle,
  ArrowLeft,
  RotateCcw,
  Copy,
  Check,
  Sparkles,
  Loader2,
  Wand2,
} from 'lucide-react';
import {
  useResumePreview,
  type InterviewPrepData,
} from '@/components/common/resume_previewer_context';
import { PaginatedPreview } from '@/components/preview';
import {
  downloadResumePdf,
  downloadResumeDocx,
  downloadCoverLetterPdf,
  downloadOutreachPdf,
  downloadInterviewPrepPdf,
  downloadJdMatchPdf,
  getResumePdfUrl,
  getResumeDocxUrl,
  getCoverLetterPdfUrl,
  getOutreachPdfUrl,
  getInterviewPrepPdfUrl,
  getJdMatchPdfUrl,
  fetchResume,
  updateResume,
  updateCoverLetter,
  updateOutreachMessage,
  generateCoverLetter,
  generateOutreachMessage,
  generateInterviewPrep,
  fetchJobDescription,
} from '@/lib/api/resume';
import { JDComparisonView } from './jd-comparison-view';
import { RegenerateWizard } from './regenerate-wizard';
import { useRegenerateWizard } from '@/hooks/use-regenerate-wizard';
import { FineTuneWizardView } from './fine-tune/fine-tune-wizard';
import { useFineTuneWizard } from '@/hooks/use-fine-tune-wizard';
import type { FineTuneCustomModule, FineTuneEntryOption } from './fine-tune/fine-tune-dialog';
import { useTranslations } from '@/lib/i18n';
import { type TemplateSettings } from '@/lib/types/template-settings';
import {
  loadScopedTemplateSettings,
  storeScopedTemplateSettings,
} from '@/lib/utils/template-settings-storage';
import { withLocalizedDefaultSections } from '@/lib/utils/section-helpers';
import { useLanguage } from '@/lib/context/language-context';
import {
  buildResumeFactFilename,
  buildResumeFilename,
  downloadBlobAsFile,
  openUrlInNewTab,
} from '@/lib/utils/download';
import { normalizeResumeForRender, normalizeResumeForSave } from '@/lib/utils/resume-normalization';
import {
  hasSectionContent,
  parseSectionKeyParam,
  type DefaultSectionKey,
} from '@/lib/utils/section-order';
import { isValidTargetToken } from '@/lib/utils/fine-tune-scope';
import { mergedEntryRegions } from '@/lib/utils/description-regions';
import {
  buildResumeDraft,
  getResumeDraftStorageKey,
  LEGACY_RESUME_DRAFT_STORAGE_KEY,
  parseResumeDraft,
  isResumeDataShape,
  safeStorage,
  shouldPromptForDraftRestore,
  type ResumeDraftEnvelope,
} from '@/lib/utils/resume-draft-storage';
import type { RegenerateItemInput } from '@/lib/api/enrichment';
import { clearResumeWizardCompletion } from '@/lib/utils/resume-wizard-storage';
import {
  clearAttachmentDraft,
  readAttachmentDraft,
  writeAttachmentDraft,
  type AttachmentDraftEnvelope,
} from '@/lib/utils/attachment-draft-storage';

type TabId = 'resume' | 'cover-letter' | 'outreach' | 'interview-prep' | 'jd-match';
type JobContextStatus = 'idle' | 'loading' | 'available' | 'missing';

const TAB_IDS: TabId[] = ['resume', 'cover-letter', 'outreach', 'interview-prep', 'jd-match'];
const RESUME_AUTOSAVE_DEBOUNCE_MS = 2500;
const RESUME_AUTOSAVE_MAX_WAIT_MS = 12000;
// Floor for the computed delay. Without it, once an unsynced streak exceeds the
// max wait the delay pins to 0 and every keystroke schedules an immediate
// full-document PATCH.
// This floor deliberately wins over the remaining max-wait budget, so a save
// can land up to MIN_DELAY after MAX_WAIT elapses. MAX_WAIT is a target for
// how long edits may stay unsynced, not a hard deadline — dropping the floor
// to honour it exactly is what produced one PATCH per keystroke.
const RESUME_AUTOSAVE_MIN_DELAY_MS = 500;

type Translate = (key: string, params?: Record<string, string | number>) => string;

const getTabFromSearchParams = (searchParams: Pick<URLSearchParams, 'get'>): TabId => {
  const tab = searchParams.get('tab');
  return TAB_IDS.includes(tab as TabId) ? (tab as TabId) : 'resume';
};

const buildInitialData = (t: Translate): ResumeData => ({
  personalInfo: {
    name: t('builder.personalInfoForm.placeholders.name'),
    title: t('builder.personalInfoForm.placeholders.title'),
    email: t('builder.personalInfoForm.placeholders.email'),
    phone: t('builder.personalInfoForm.placeholders.phone'),
    location: t('builder.personalInfoForm.placeholders.location'),
    website: t('builder.personalInfoForm.placeholders.website'),
    linkedin: t('builder.personalInfoForm.placeholders.linkedin'),
    github: t('builder.personalInfoForm.placeholders.github'),
  },
  summary: t('builder.placeholders.summary'),
  workExperience: [],
  education: [],
  personalProjects: [],
  additional: {
    technicalSkills: [],
    languages: [],
    certificationsTraining: [],
    awards: [],
  },
});

type StoredResumeDraft = ResumeDraftEnvelope & { storageKey: string };

const withStorageKey = (
  draft: ResumeDraftEnvelope | null,
  storageKey: string
): StoredResumeDraft | null => {
  return draft ? { ...draft, storageKey } : null;
};

const readStoredResumeDraft = (resumeId: string | null): StoredResumeDraft | null => {
  const scopedKey = getResumeDraftStorageKey(resumeId);
  const scopedDraft = withStorageKey(
    parseResumeDraft(safeStorage.get(scopedKey), resumeId),
    scopedKey
  );
  if (scopedDraft) {
    return scopedDraft;
  }

  const legacyDraft = withStorageKey(
    parseResumeDraft(safeStorage.get(LEGACY_RESUME_DRAFT_STORAGE_KEY), resumeId, Date.now(), {
      allowLegacyPlainData: !resumeId,
    }),
    LEGACY_RESUME_DRAFT_STORAGE_KEY
  );

  return legacyDraft;
};

const writeStoredResumeDraft = (resumeId: string | null, data: ResumeData): boolean => {
  try {
    return safeStorage.set(
      getResumeDraftStorageKey(resumeId),
      JSON.stringify(buildResumeDraft(resumeId, data))
    );
  } catch {
    return false;
  }
};

const clearStoredResumeDraft = (resumeId: string | null): void => {
  // Only clear this resume's own scoped key. Removing the legacy key here too
  // would destroy a pre-upgrade draft for a *different* (new, unsaved) resume,
  // which the read path deliberately only surfaces when there is no resumeId.
  safeStorage.remove(getResumeDraftStorageKey(resumeId));
};

const clearResumeDraftStorageKey = (storageKey: string): void => {
  safeStorage.remove(storageKey);
};

const ResumeBuilderContent = () => {
  const { t } = useTranslations();
  const { uiLanguage, contentLanguage } = useLanguage();
  const { toast } = useToast();

  // Acknowledgment feedback (save/download outcomes, guard warnings, errors)
  // is non-blocking: the Swiss toast auto-dismisses and never steals focus.
  // ConfirmDialog stays reserved for real decisions (reset/leave/regenerate).
  const showNotification = useCallback(
    (
      description: string,
      variant: NonNullable<ConfirmDialogProps['variant']> = 'default',
      title?: string
    ) => {
      const toastVariant: ToastVariant =
        variant === 'danger' ? 'error' : variant === 'default' ? 'info' : variant;
      toast({ description, title, variant: toastVariant });
    },
    [toast]
  );

  const initialData = useMemo(() => buildInitialData(t), [t]);
  const [resumeData, setResumeData] = useState<ResumeData>(() => initialData);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedData, setLastSavedData] = useState<ResumeData>(() => initialData);
  const [isSaving, setIsSaving] = useState(false);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<number | null>(null);
  const [pendingDraftRestore, setPendingDraftRestore] = useState<StoredResumeDraft | null>(null);
  const [pendingAttachmentDraftRestore, setPendingAttachmentDraftRestore] =
    useState<AttachmentDraftEnvelope | null>(null);
  const [showLeaveWithLocalDraftDialog, setShowLeaveWithLocalDraftDialog] = useState(false);
  // Reset discards every unsaved edit; gate it behind a confirmation so an
  // accidental click cannot wipe work in progress.
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [hasCurrentLocalDraft, setHasCurrentLocalDraft] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [loadingState, setLoadingState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const searchParams = useSearchParams();
  const router = useRouter();
  const resumeId = searchParams.get('id');
  // Each saved resume owns its template/typography settings under a
  // per-resume localStorage scope; a document without an id yet (new resume)
  // reads/writes the legacy global key instead.
  const [templateSettings, setTemplateSettings] = useState<TemplateSettings>(() =>
    loadScopedTemplateSettings(resumeId)
  );
  const { improvedData } = useResumePreview();
  const improvedPreview = improvedData?.data?.resume_preview;
  const improvedCoverLetter = improvedData?.data?.cover_letter;
  const improvedOutreach = improvedData?.data?.outreach_message;
  const improvedInterviewPrep = improvedData?.data?.interview_prep ?? null;
  // Monotonic edit counter. It is deliberately never reset: two savers can be
  // in flight (a queued manual flush behind an autosave), and resetting it to 0
  // on whichever finishes first invalidated the other's captured baseline, so a
  // save that actually succeeded reported failure. "Everything is synced" is
  // now `editVersionRef === syncedVersionRef`, which no other saver can forge.
  const editVersionRef = useRef(0);
  const syncedVersionRef = useRef(0);
  const resumeSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const unsyncedSinceRef = useRef<number | null>(null);
  const documentIsActiveRef = useRef(true);

  useEffect(() => {
    documentIsActiveRef.current = true;
    return () => {
      documentIsActiveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (resumeId || hasUnsavedChanges || improvedPreview) {
      return;
    }
    const savedDraft = readStoredResumeDraft(null);
    if (savedDraft) {
      return;
    }
    setResumeData(initialData);
    setLastSavedData(initialData);
  }, [initialData, resumeId, hasUnsavedChanges, improvedPreview]);

  // Tab state
  const [activeTab, setActiveTab] = useState<TabId>(() => getTabFromSearchParams(searchParams));

  useEffect(() => {
    setActiveTab(getTabFromSearchParams(searchParams));
  }, [searchParams]);

  // Deep-link focus from the diagnosis report (?section=): ResumeForm scrolls
  // to and briefly highlights the canonical block. Unknown values parse to
  // null, so stale/hand-crafted links degrade to a normal builder open.
  const [focusSectionKey, setFocusSectionKey] = useState<DefaultSectionKey | null>(() =>
    parseSectionKeyParam(searchParams.get('section'))
  );

  useEffect(() => {
    setFocusSectionKey(parseSectionKeyParam(searchParams.get('section')));
  }, [searchParams]);

  // Cover letter & outreach state
  const [coverLetter, setCoverLetter] = useState('');
  const [outreachMessage, setOutreachMessage] = useState('');
  const [interviewPrep, setInterviewPrep] = useState<InterviewPrepData | null>(null);
  const [isCoverLetterSaving, setIsCoverLetterSaving] = useState(false);
  const [isOutreachSaving, setIsOutreachSaving] = useState(false);
  const [hasUnsavedCoverLetter, setHasUnsavedCoverLetter] = useState(false);
  const [hasUnsavedOutreach, setHasUnsavedOutreach] = useState(false);
  const [hasCurrentAttachmentDraft, setHasCurrentAttachmentDraft] = useState(false);
  const hasCurrentRecoveryDraft =
    (!hasUnsavedChanges || hasCurrentLocalDraft) &&
    (!(hasUnsavedCoverLetter || hasUnsavedOutreach) || hasCurrentAttachmentDraft);
  const attachmentValuesRef = useRef({ coverLetter: '', outreachMessage: '' });
  const attachmentBaselinesRef = useRef({ coverLetter: '', outreachMessage: '' });
  const coverLetterEditVersionRef = useRef(0);
  const outreachEditVersionRef = useRef(0);
  const coverLetterSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const coverLetterSaveCountRef = useRef(0);
  const outreachSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const outreachSaveCountRef = useRef(0);
  const [isCopied, setIsCopied] = useState(false);
  const [resumeTitle, setResumeTitle] = useState<string | null>(null);

  // On-demand generation state
  const [isTailoredResume, setIsTailoredResume] = useState(false);
  const [isGeneratingCoverLetter, setIsGeneratingCoverLetter] = useState(false);
  const [isGeneratingOutreach, setIsGeneratingOutreach] = useState(false);
  const [isGeneratingInterviewPrep, setIsGeneratingInterviewPrep] = useState(false);
  const [interviewPrepError, setInterviewPrepError] = useState<string | null>(null);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState<
    'cover-letter' | 'outreach' | 'interview-prep' | null
  >(null);
  // Ad-hoc JD for role-targeted generation on standalone (non-tailored) resumes.
  const [standaloneGenerationJd, setStandaloneGenerationJd] = useState('');

  // JD comparison state
  const [jobDescription, setJobDescription] = useState<string | null>(null);
  const [jobContextStatus, setJobContextStatus] = useState<JobContextStatus>('idle');

  // AI Regenerate wizard
  const regenerateWizard = useRegenerateWizard({
    resumeId: resumeId || '',
    outputLanguage: contentLanguage,
    onSuccess: async () => {
      // Reload resume data after applying changes
      if (!resumeId) {
        return;
      }

      try {
        const data = await fetchResume(resumeId);
        // Update resume title for downloads
        setResumeTitle(data.title ?? null);
        if (data.processed_resume) {
          setResumeData(data.processed_resume as ResumeData);
          setLastSavedData(data.processed_resume as ResumeData);
          setHasUnsavedChanges(false);
          syncedVersionRef.current = editVersionRef.current;
          unsyncedSinceRef.current = null;
        }
      } catch (error) {
        console.error('Failed to reload resume after applying regenerated changes:', error);
        showNotification(t('builder.alerts.reloadFailed'), 'danger');
        throw error;
      }
    },
    onError: (errorMessage) => {
      if (/network|fetch/i.test(errorMessage) || errorMessage.includes('Failed to fetch')) {
        console.warn('Network error during regeneration or apply:', errorMessage);
        showNotification(t('builder.regenerate.errors.networkError'), 'danger');
        return;
      }

      if (/resume content changed|uniquely matched|please regenerate/i.test(errorMessage)) {
        console.warn('Regenerated changes were based on a stale resume snapshot:', errorMessage);
        showNotification(t('builder.regenerate.errors.resumeChanged'), 'danger');
        return;
      }

      if (/generate/i.test(errorMessage)) {
        console.warn('Generation failed:', errorMessage);
        showNotification(t('builder.regenerate.errors.generationFailed'), 'danger');
        return;
      }

      console.error('Error during regeneration or applying regenerated changes:', errorMessage);
      showNotification(t('builder.regenerate.errors.applyFailed'), 'danger');
    },
  });

  // AI Fine-tune wizard (job-less; grounded in original upload + parsed data)
  const fineTuneWizard = useFineTuneWizard({
    resumeId: resumeId || '',
    outputLanguage: contentLanguage,
    onApplied: async ({ mode, resumeId: resultId }) => {
      if (mode === 'copy') {
        router.push(`/resumes/${resultId}`);
        return;
      }
      if (!resumeId) return;
      try {
        const data = await fetchResume(resumeId);
        setResumeTitle(data.title ?? null);
        if (data.processed_resume) {
          setResumeData(data.processed_resume as ResumeData);
          setLastSavedData(data.processed_resume as ResumeData);
          setHasUnsavedChanges(false);
          syncedVersionRef.current = editVersionRef.current;
          unsyncedSinceRef.current = null;
        }
        showNotification(t('fineTune.toast.overwritten'), 'success');
      } catch (error) {
        console.error('Failed to reload resume after fine-tuning:', error);
        showNotification(t('builder.alerts.reloadFailed'), 'danger');
        throw error;
      }
    },
    onError: (errorMessage) => {
      if (/network|fetch/i.test(errorMessage) || errorMessage.includes('Failed to fetch')) {
        showNotification(t('fineTune.errors.networkError'), 'danger');
        return;
      }
      if (/changed after preview|retry preview|already in progress|expired/i.test(errorMessage)) {
        showNotification(t('fineTune.errors.resumeChanged'), 'danger');
        return;
      }
      if (/fine-tune generation failed|failed to fine-tune/i.test(errorMessage)) {
        showNotification(t('fineTune.errors.generationFailed'), 'danger');
        return;
      }
      console.error('Fine-tune failed:', errorMessage);
      showNotification(t('fineTune.errors.confirmFailed'), 'danger');
    },
  });

  const canonicalResumeDataForPreview = useMemo(
    () => normalizeResumeForRender(resumeData),
    [resumeData]
  );

  // Build regenerate items from canonical resume data so apply checks match the saved snapshot.
  const experienceItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (canonicalResumeDataForPreview.workExperience || []).map((exp, idx) => ({
      item_id: `exp_${idx}`,
      item_type: 'experience' as const,
      title: exp.title ?? '',
      subtitle: exp.company || undefined,
      current_content: Array.isArray(exp.description) ? exp.description : [],
    }));
  }, [canonicalResumeDataForPreview.workExperience]);

  const projectItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (canonicalResumeDataForPreview.personalProjects || []).map((proj, idx) => ({
      item_id: `proj_${idx}`,
      item_type: 'project' as const,
      title: proj.name ?? '',
      subtitle: proj.role || undefined,
      current_content: Array.isArray(proj.description) ? proj.description : [],
    }));
  }, [canonicalResumeDataForPreview.personalProjects]);

  const skillsItemForRegenerate: RegenerateItemInput | null = useMemo(() => {
    const skills = canonicalResumeDataForPreview.additional?.technicalSkills;
    if (skills && skills.length > 0) {
      return {
        item_id: 'skills',
        item_type: 'skills' as const,
        title: t('builder.regenerate.selectDialog.skills'),
        current_content: skills,
      };
    }
    return null;
  }, [canonicalResumeDataForPreview.additional?.technicalSkills, t]);
  // Fine-tune selection data, derived from the same canonical (saved) sequence
  // as the regenerate items so work_N/project_# indices match the backend.
  const fineTuneExperienceEntries: FineTuneEntryOption[] = useMemo(
    () =>
      (canonicalResumeDataForPreview.workExperience || []).map((exp) => ({
        title: exp.title ?? '',
        subtitle: exp.company || undefined,
        // Indices run over the same canonical (saved) sequence the backend
        // scope gate uses, so work_N:<region> tokens line up exactly.
        regions: Array.from(mergedEntryRegions('work', exp).keys()),
      })),
    [canonicalResumeDataForPreview.workExperience]
  );

  const fineTuneProjectEntries: FineTuneEntryOption[] = useMemo(
    () =>
      (canonicalResumeDataForPreview.personalProjects || []).map((project) => ({
        title: project.name ?? '',
        subtitle: project.role || undefined,
        regions: Array.from(mergedEntryRegions('project', project).keys()),
      })),
    [canonicalResumeDataForPreview.personalProjects]
  );

  // Module rows are content-driven: empty built-in modules are hidden, and
  // every non-empty custom section is listed separately under its real
  // heading. Content checks reuse hasSectionContent (meaningful text, not
  // bare array length); missing meta rows get a stub (built-ins only).
  const fineTuneModules = useMemo(() => {
    const data = canonicalResumeDataForPreview;
    const metaRows = data.sectionMeta ?? [];
    const defaultHasContent = (key: string): boolean => {
      const meta: SectionMeta = metaRows.find((row) => row.key === key && row.isDefault) ?? {
        id: key,
        key,
        displayName: key,
        sectionType: 'text',
        isDefault: true,
        isVisible: true,
        order: 0,
      };
      return hasSectionContent(meta, data);
    };
    const customModules: FineTuneCustomModule[] = metaRows
      .filter((meta) => !meta.isDefault && hasSectionContent(meta, data))
      .map((meta) => ({ key: meta.key, displayName: meta.displayName }));
    return {
      hasSummary: defaultHasContent('summary'),
      hasWorkExperience: defaultHasContent('workExperience'),
      hasEducation: defaultHasContent('education'),
      hasProjects: defaultHasContent('personalProjects'),
      hasAdditional: defaultHasContent('additional'),
      customModules,
    };
  }, [canonicalResumeDataForPreview]);

  const handleStartFineTune = async (presetTargets?: string[]) => {
    const didSave = await flushResumeChanges(true);
    if (didSave) {
      fineTuneWizard.open(presetTargets);
    }
  };

  const handleFineTuneSection = (sectionId: string) => {
    // Default section ids equal backend tokens; custom sections pass their
    // own custom_<key> token. Anything outside the grammar is ignored.
    if (!isValidTargetToken(sectionId)) return;
    void handleStartFineTune([sectionId]);
  };

  const localizedResumeDataForPreview = useMemo(
    () => withLocalizedDefaultSections(canonicalResumeDataForPreview, t),
    [canonicalResumeDataForPreview, t]
  );

  // Persist template/typography edits under the ACTIVE resume's own key, so
  // customizing one resume never changes the template of the others. The
  // editor remounts at the document boundary (ResumeBuilderDocument keys
  // ResumeBuilderContent by resume id), which makes resumeId constant for the
  // lifetime of this instance — the per-resume load happens once in the
  // useState initializer above; resumes without a scoped choice inherit the
  // legacy global choice through the scoped reader's fallback.
  useEffect(() => {
    storeScopedTemplateSettings(resumeId, templateSettings);
  }, [resumeId, templateSettings]);

  // Warn user before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges || hasUnsavedCoverLetter || hasUnsavedOutreach) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, hasUnsavedCoverLetter, hasUnsavedOutreach]);

  useEffect(() => {
    // P0: without this, navigating from resume A to resume B before A's GET
    // resolves lets A's response land under B's id — and because the response
    // also flips loadingState to 'loaded', autosave then writes A's content
    // into B. Every state write below is gated on the effect still being
    // current. (The JD effect below already did this; this one did not.)
    let cancelled = false;

    const loadResumeData = async () => {
      if (cancelled) return;
      setLoadingState('loading');
      setPendingDraftRestore(null);
      setPendingAttachmentDraftRestore(null);

      // Priority 1: Fetch from API if ID is in URL (most reliable)
      if (resumeId) {
        try {
          const data = await fetchResume(resumeId);
          if (cancelled) return;
          // Prefer processed_resume if available
          const status = data.raw_resume?.processing_status;
          if (
            status === 'processing' ||
            status === 'failed' ||
            (status === 'pending' && !isResumeDataShape(data.processed_resume))
          ) {
            setLoadingState('error');
            return;
          }
          let serverData: ResumeData | null = null;
          if (isResumeDataShape(data.processed_resume)) {
            serverData = data.processed_resume;
          } else if (data.raw_resume?.content) {
            try {
              const parsed: unknown = JSON.parse(data.raw_resume.content);
              if (isResumeDataShape(parsed)) serverData = parsed;
            } catch {
              // Raw content may still be markdown instead of structured JSON.
            }
          }
          if (!serverData) {
            // Preserve drafts until a usable server baseline has been read.
            setLoadingState('error');
            return;
          }
          // Track if this is a tailored resume (has parent_id)
          setIsTailoredResume(Boolean(data.parent_id));
          // Store resume title for downloads
          setResumeTitle(data.title ?? null);
          // These values belong to this resume. Explicitly applying empty values
          // prevents the preceding document's attachment from surviving a switch.
          const serverCoverLetter = data.cover_letter ?? '';
          const serverOutreachMessage = data.outreach_message ?? '';
          setCoverLetter(serverCoverLetter);
          setOutreachMessage(serverOutreachMessage);
          attachmentValuesRef.current = {
            coverLetter: serverCoverLetter,
            outreachMessage: serverOutreachMessage,
          };
          attachmentBaselinesRef.current = attachmentValuesRef.current;
          setHasUnsavedCoverLetter(false);
          setHasUnsavedOutreach(false);
          const attachmentDraft = readAttachmentDraft(resumeId);
          if (
            attachmentDraft &&
            (attachmentDraft.coverLetter !== serverCoverLetter ||
              attachmentDraft.outreachMessage !== serverOutreachMessage)
          ) {
            setPendingAttachmentDraftRestore(attachmentDraft);
          } else {
            clearAttachmentDraft(resumeId);
          }
          setInterviewPrep(data.interview_prep ?? null);
          setInterviewPrepError(null);
          const localDraft = readStoredResumeDraft(resumeId);
          setResumeData(serverData);
          setLastSavedData(serverData);
          setHasUnsavedChanges(false);
          setHasCurrentLocalDraft(false);
          syncedVersionRef.current = editVersionRef.current;
          unsyncedSinceRef.current = null;
          setAutoSaveError(null);
          if (shouldPromptForDraftRestore(localDraft, serverData)) {
            setPendingDraftRestore(localDraft);
          } else {
            clearStoredResumeDraft(resumeId);
          }
          setLoadingState('loaded');
          return;
        } catch (err) {
          if (cancelled) return;
          // Do NOT fall through to the localStorage draft restore below. That
          // path sets hasUnsavedChanges=true, which arms autosave and would
          // PATCH a stale draft over a server copy we failed to read and
          // therefore know nothing about. Surface the failure instead.
          console.error('Failed to load resume from API:', err);
          setLoadingState('error');
          return;
        }
      }

      // Priority 2: Improved Data from Context (Tailor Flow)
      if (improvedPreview) {
        setIsTailoredResume(Boolean(improvedData?.data?.resume_id && improvedData.data.job_id));
        setResumeData(improvedPreview);
        setLastSavedData(improvedPreview);
        const contextCoverLetter = improvedCoverLetter ?? '';
        const contextOutreach = improvedOutreach ?? '';
        setCoverLetter(contextCoverLetter);
        setOutreachMessage(contextOutreach);
        attachmentValuesRef.current = {
          coverLetter: contextCoverLetter,
          outreachMessage: contextOutreach,
        };
        attachmentBaselinesRef.current = attachmentValuesRef.current;
        setHasUnsavedCoverLetter(false);
        setHasUnsavedOutreach(false);
        setInterviewPrep(improvedInterviewPrep);
        setInterviewPrepError(null);
        // Persist to localStorage as backup
        setHasCurrentLocalDraft(writeStoredResumeDraft(resumeId, improvedPreview));
        setLoadingState('loaded');
        return;
      }

      // Priority 3: Restore from localStorage (browser refresh recovery)
      const savedDraft = readStoredResumeDraft(resumeId);
      if (savedDraft) {
        setPendingDraftRestore(savedDraft);
        setLoadingState('loaded');
        return;
      }

      // Fallback: Use initial data
      setLoadingState('loaded');
    };

    loadResumeData();

    return () => {
      cancelled = true;
    };
  }, [
    improvedData?.data?.job_id,
    improvedData?.data?.resume_id,
    improvedPreview,
    improvedCoverLetter,
    improvedOutreach,
    improvedInterviewPrep,
    resumeId,
  ]);

  useEffect(() => {
    // Scheduling navigation cannot acknowledge that the created resume opened.
    // This identity-keyed builder retires recovery only after its validated
    // server baseline is available; failed or abandoned loads retain it.
    if (resumeId && loadingState === 'loaded') clearResumeWizardCompletion(resumeId);
  }, [resumeId, loadingState]);

  // Fetch job description when we have a tailored resume
  useEffect(() => {
    let cancelled = false;

    const loadJobDescription = async () => {
      if (isTailoredResume && resumeId) {
        setJobDescription(null);
        setJobContextStatus('loading');
        try {
          const data = await fetchJobDescription(resumeId);
          if (!cancelled) {
            setJobDescription(data.content);
            setJobContextStatus('available');
          }
        } catch (err) {
          // JD might not be available for older resumes
          if (!cancelled) {
            console.warn('Could not fetch job description:', err);
            setJobDescription(null);
            setJobContextStatus('missing');
          }
        }
      } else {
        // Clear job description when switching to non-tailored resume
        setJobDescription(null);
        setJobContextStatus('idle');
      }
    };

    loadJobDescription();
    return () => {
      cancelled = true;
    };
  }, [isTailoredResume, resumeId]);

  const handleUpdate = useCallback(
    (newData: ResumeData) => {
      editVersionRef.current += 1;
      unsyncedSinceRef.current ??= Date.now();
      setResumeData(newData);
      setHasUnsavedChanges(true);
      setAutoSaveError(null);
      // Auto-save draft to localStorage
      setHasCurrentLocalDraft(writeStoredResumeDraft(resumeId, newData));
    },
    [resumeId]
  );

  const handleSettingsChange = useCallback((newSettings: TemplateSettings) => {
    setTemplateSettings(newSettings);
  }, []);

  const queueResumeSave = useCallback(
    (editorData: ResumeData) => {
      if (!resumeId) {
        return Promise.reject(new Error('Resume ID is required to save.'));
      }

      const canonicalPayload = normalizeResumeForSave(editorData);
      const runSave = resumeSaveQueueRef.current
        .catch(() => {
          // Keep the queue alive after a failed save so the next edit can still persist.
        })
        .then(() => {
          if (!documentIsActiveRef.current) {
            throw new DOMException('Editor closed', 'AbortError');
          }
          return updateResume(resumeId, canonicalPayload);
        });

      resumeSaveQueueRef.current = runSave.then(
        () => undefined,
        () => undefined
      );

      return runSave.then((response) => ({ response, canonicalPayload }));
    },
    [resumeId]
  );

  useEffect(() => {
    if (
      !resumeId ||
      // Never PATCH before the server copy has been read. Until then resumeData
      // still holds i18n placeholders, and a full-document replace would
      // overwrite the real resume with them.
      loadingState !== 'loaded' ||
      !hasUnsavedChanges ||
      isSaving ||
      isAutoSaving ||
      autoSaveError ||
      regenerateWizard.step !== 'idle'
    ) {
      return;
    }

    const versionAtSchedule = editVersionRef.current;
    const editorSnapshot = resumeData;
    const elapsedSinceStreakStart = unsyncedSinceRef.current
      ? Date.now() - unsyncedSinceRef.current
      : 0;
    const saveDelay = Math.max(
      RESUME_AUTOSAVE_MIN_DELAY_MS,
      Math.min(RESUME_AUTOSAVE_DEBOUNCE_MS, RESUME_AUTOSAVE_MAX_WAIT_MS - elapsedSinceStreakStart)
    );
    const timerId = window.setTimeout(async () => {
      setIsAutoSaving(true);
      // Restart the max-wait window on EVERY attempt, not only on attempts
      // whose version check happens to match. Otherwise a single edit landing
      // mid-flight leaves this marker set forever, the computed delay pins to
      // its floor, and every subsequent keystroke schedules another PATCH.
      unsyncedSinceRef.current = Date.now();
      try {
        const { response, canonicalPayload } = await queueResumeSave(editorSnapshot);
        if (!documentIsActiveRef.current) return;
        // Prefer the server's copy: it may rewrite the payload (e.g. aligning
        // descriptionStyles), and comparing a stale client payload against the
        // server state would surface a spurious draft-recovery prompt on reload.
        setLastSavedData((response?.processed_resume as ResumeData) ?? canonicalPayload);
        setLastAutoSavedAt(Date.now());
        setAutoSaveError(null);

        if (editVersionRef.current === versionAtSchedule) {
          setHasUnsavedChanges(false);
          syncedVersionRef.current = versionAtSchedule;
          unsyncedSinceRef.current = null;
          clearStoredResumeDraft(resumeId);
          setHasCurrentLocalDraft(false);
        }
      } catch (error) {
        if (!documentIsActiveRef.current) return;
        console.error('Failed to auto-save resume:', error);
        setAutoSaveError(t('builder.alerts.autoSaveFailed'));
      } finally {
        if (documentIsActiveRef.current) setIsAutoSaving(false);
      }
    }, saveDelay);

    return () => window.clearTimeout(timerId);
  }, [
    autoSaveError,
    hasUnsavedChanges,
    isAutoSaving,
    isSaving,
    loadingState,
    queueResumeSave,
    regenerateWizard.step,
    resumeData,
    resumeId,
    t,
  ]);

  const flushResumeChanges = useCallback(
    async (showErrorDialog = true): Promise<boolean> => {
      if (!resumeId || (!hasUnsavedChanges && !autoSaveError)) {
        return true;
      }

      // Same guard as the autosave effect. Gating only autosave left the
      // manual Save button able to issue the identical destructive
      // full-document PATCH while the initial fetch was still in flight,
      // replacing a real resume with i18n placeholders.
      if (loadingState !== 'loaded') {
        return false;
      }

      try {
        setIsSaving(true);
        const versionAtFlush = editVersionRef.current;
        const editorSnapshot = resumeData;
        const { response, canonicalPayload } = await queueResumeSave(editorSnapshot);
        if (!documentIsActiveRef.current) return false;
        setLastSavedData((response?.processed_resume as ResumeData) ?? canonicalPayload);
        setAutoSaveError(null);

        // Compare against syncedVersionRef, not a zeroed counter: an autosave
        // completing ahead of this queued save used to reset the baseline and
        // make a successful PATCH look like a failure to the caller.
        syncedVersionRef.current = Math.max(syncedVersionRef.current, versionAtFlush);
        if (editVersionRef.current === syncedVersionRef.current) {
          setHasUnsavedChanges(false);
          unsyncedSinceRef.current = null;
          setLastAutoSavedAt(Date.now());
          clearStoredResumeDraft(resumeId);
          setHasCurrentLocalDraft(false);
          return true;
        }

        return false;
      } catch (error) {
        if (!documentIsActiveRef.current) return false;
        console.error('Failed to save resume:', error);
        setAutoSaveError(t('builder.alerts.autoSaveFailed'));
        if (showErrorDialog) {
          showNotification(t('builder.alerts.saveFailed'), 'danger');
        }
        return false;
      } finally {
        if (documentIsActiveRef.current) setIsSaving(false);
      }
    },
    [
      autoSaveError,
      hasUnsavedChanges,
      loadingState,
      queueResumeSave,
      resumeData,
      resumeId,
      showNotification,
      t,
    ]
  );

  const handleSave = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.saveNotAvailable'), 'warning');
      return;
    }
    await flushResumeChanges(true);
  };

  const handleReset = () => {
    const saveInFlight = isSaving || isAutoSaving;
    setResumeData(lastSavedData);

    // Bump the version so any save already in flight cannot claim the reset
    // state as synced when it lands — its captured baseline is now stale.
    editVersionRef.current += 1;

    if (saveInFlight) {
      // That in-flight PATCH is carrying the edits we just discarded, so the
      // server is about to hold content the editor no longer shows. Stay dirty
      // and let autosave push the reset state, converging the two. Marking this
      // clean is what left the discarded text on the server silently.
      setHasUnsavedChanges(true);
      unsyncedSinceRef.current = Date.now();
      setHasCurrentLocalDraft(writeStoredResumeDraft(resumeId, lastSavedData));
    } else {
      setHasUnsavedChanges(false);
      syncedVersionRef.current = editVersionRef.current;
      unsyncedSinceRef.current = null;
      clearStoredResumeDraft(resumeId);
      setHasCurrentLocalDraft(false);
    }

    setAutoSaveError(null);
  };

  const handleRestoreLocalDraft = () => {
    if (!pendingDraftRestore) return;
    editVersionRef.current += 1;
    unsyncedSinceRef.current = Date.now();
    setResumeData(pendingDraftRestore.data);
    setHasUnsavedChanges(true);
    setAutoSaveError(null);
    const didWriteScopedDraft = writeStoredResumeDraft(resumeId, pendingDraftRestore.data);
    setHasCurrentLocalDraft(
      didWriteScopedDraft ||
        JSON.stringify(readStoredResumeDraft(resumeId)?.data) ===
          JSON.stringify(pendingDraftRestore.data)
    );
    if (
      didWriteScopedDraft &&
      pendingDraftRestore.storageKey !== getResumeDraftStorageKey(resumeId)
    ) {
      clearResumeDraftStorageKey(pendingDraftRestore.storageKey);
    }
    setPendingDraftRestore(null);
  };

  const handleRestorePendingDrafts = () => {
    handleRestoreLocalDraft();
    handleRestoreAttachmentDraft();
  };

  const handleKeepServerDraft = () => {
    if (pendingDraftRestore) {
      clearResumeDraftStorageKey(pendingDraftRestore.storageKey);
    } else {
      clearStoredResumeDraft(resumeId);
    }
    setPendingDraftRestore(null);
    setHasCurrentLocalDraft(false);
    if (resumeId && pendingAttachmentDraftRestore) {
      clearAttachmentDraft(resumeId);
    }
    setPendingAttachmentDraftRestore(null);
    setHasCurrentAttachmentDraft(false);
  };

  const persistAttachmentDraft = (
    values = attachmentValuesRef.current,
    baselines = attachmentBaselinesRef.current
  ) => {
    if (!resumeId) return;
    if (
      values.coverLetter === baselines.coverLetter &&
      values.outreachMessage === baselines.outreachMessage
    ) {
      clearAttachmentDraft(resumeId);
      setHasCurrentAttachmentDraft(false);
      return;
    }
    const didWrite = writeAttachmentDraft(resumeId, values.coverLetter, values.outreachMessage);
    const existing = didWrite ? null : readAttachmentDraft(resumeId);
    setHasCurrentAttachmentDraft(
      didWrite ||
        Boolean(
          existing &&
          existing.coverLetter === values.coverLetter &&
          existing.outreachMessage === values.outreachMessage
        )
    );
  };

  const handleCoverLetterChange = (value: string) => {
    coverLetterEditVersionRef.current += 1;
    const values = { ...attachmentValuesRef.current, coverLetter: value };
    attachmentValuesRef.current = values;
    setCoverLetter(value);
    setHasUnsavedCoverLetter(value !== attachmentBaselinesRef.current.coverLetter);
    persistAttachmentDraft(values);
  };

  const handleOutreachChange = (value: string) => {
    outreachEditVersionRef.current += 1;
    const values = { ...attachmentValuesRef.current, outreachMessage: value };
    attachmentValuesRef.current = values;
    setOutreachMessage(value);
    setHasUnsavedOutreach(value !== attachmentBaselinesRef.current.outreachMessage);
    persistAttachmentDraft(values);
  };

  const handleRestoreAttachmentDraft = () => {
    if (!pendingAttachmentDraftRestore) return;
    const values = {
      coverLetter: pendingAttachmentDraftRestore.coverLetter,
      outreachMessage: pendingAttachmentDraftRestore.outreachMessage,
    };
    coverLetterEditVersionRef.current += 1;
    outreachEditVersionRef.current += 1;
    attachmentValuesRef.current = values;
    setCoverLetter(values.coverLetter);
    setOutreachMessage(values.outreachMessage);
    setHasUnsavedCoverLetter(values.coverLetter !== attachmentBaselinesRef.current.coverLetter);
    setHasUnsavedOutreach(
      values.outreachMessage !== attachmentBaselinesRef.current.outreachMessage
    );
    persistAttachmentDraft(values);
    setPendingAttachmentDraftRestore(null);
  };

  const getCompanyFromTitle = (title: string | null | undefined): string | null => {
    if (!title) return null;
    const atIdx = title.lastIndexOf(' @ ');
    return atIdx !== -1 ? title.substring(atIdx + 3).trim() : null;
  };

  const handleBackToDashboard = async () => {
    const resumeDidSave = await flushResumeChanges(true);
    const attachmentsDidSave = await flushAttachmentChanges();
    if (resumeDidSave && attachmentsDidSave) {
      router.push('/dashboard');
    } else {
      setShowLeaveWithLocalDraftDialog(true);
    }
  };

  const handleLeaveWithLocalDraft = () => {
    setShowLeaveWithLocalDraftDialog(false);
    router.push('/dashboard');
  };

  const handleStartRegenerate = async () => {
    const didSave = await flushResumeChanges(true);
    if (didSave) {
      regenerateWizard.startRegenerate();
    }
  };

  const handleDownload = async (kind: 'pdf' | 'docx' = 'pdf') => {
    if (!resumeId) {
      showNotification(t('builder.alerts.downloadNotAvailable'), 'warning');
      return;
    }
    const didSave = await flushResumeChanges(true);
    if (!didSave) {
      return;
    }
    try {
      setIsDownloading(true);
      const blob =
        kind === 'pdf'
          ? await downloadResumePdf(resumeId, templateSettings, uiLanguage)
          : // DOCX chrome follows the content language (server auto-detect).
            await downloadResumeDocx(resumeId);
      // Filename: 姓名-年龄-工作年限-学历-求职意向 (same rule for PDF and Word).
      const personalInfo = resumeData.personalInfo;
      const educationLevel =
        personalInfo?.educationLevel?.trim() ||
        resumeData.education?.find((edu) => edu.degree?.trim())?.degree?.trim() ||
        null;
      const filename = buildResumeFactFilename(
        {
          name: personalInfo?.name,
          age: personalInfo?.age,
          workYears: personalInfo?.workYears,
          educationLevel,
          title: personalInfo?.title,
        },
        resumeId,
        kind
      );
      downloadBlobAsFile(blob, filename);
      showNotification(t('builder.alerts.downloadSuccess'), 'success');
    } catch (error) {
      console.error(`Failed to download resume ${kind}:`, error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl =
          kind === 'pdf'
            ? getResumePdfUrl(resumeId, templateSettings, uiLanguage)
            : getResumeDocxUrl(resumeId);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      let errorMessage = t('builder.alerts.downloadFailed');
      if (error instanceof Error && error.message) {
        errorMessage = `${t('builder.alerts.downloadFailed')}: ${error.message}`;
      }
      showNotification(errorMessage, 'danger');
    } finally {
      setIsDownloading(false);
    }
  };

  // Cover letter handlers
  const queueAttachmentWrite = <T,>(
    queue: React.RefObject<Promise<void>>,
    action: () => Promise<T>
  ): Promise<T> => {
    const operation = queue.current.then(() => {
      if (!documentIsActiveRef.current) throw new DOMException('Editor closed', 'AbortError');
      return action();
    });
    queue.current = operation.then(
      () => undefined,
      () => undefined
    );
    return operation;
  };

  const handleSaveCoverLetter = async (
    showSuccess = true,
    showFailure = true
  ): Promise<boolean> => {
    if (!resumeId || loadingState !== 'loaded') return false;
    const activeResumeId = resumeId;
    try {
      coverLetterSaveCountRef.current += 1;
      setIsCoverLetterSaving(true);
      // A prior generation or newer edit can replace the value while this save waits.
      const { savedContent, savedVersion } = await queueAttachmentWrite(
        coverLetterSaveQueueRef,
        async () => {
          const savedContent = attachmentValuesRef.current.coverLetter;
          const savedVersion = coverLetterEditVersionRef.current;
          await updateCoverLetter(activeResumeId, savedContent);
          return { savedContent, savedVersion };
        }
      );
      if (!documentIsActiveRef.current) return false;
      const baselines = { ...attachmentBaselinesRef.current, coverLetter: savedContent };
      attachmentBaselinesRef.current = baselines;
      const isStillCurrent =
        savedVersion === coverLetterEditVersionRef.current &&
        attachmentValuesRef.current.coverLetter === savedContent;
      setHasUnsavedCoverLetter(!isStillCurrent);
      persistAttachmentDraft(attachmentValuesRef.current, baselines);
      if (showSuccess) {
        showNotification(t('builder.alerts.coverLetterSaveSuccess'), 'success');
      }
      return true;
    } catch (error) {
      if (!documentIsActiveRef.current) return false;
      console.error('Failed to save cover letter:', error);
      persistAttachmentDraft();
      if (showFailure) {
        showNotification(t('builder.alerts.coverLetterSaveFailed'), 'danger');
      }
      return false;
    } finally {
      coverLetterSaveCountRef.current = Math.max(0, coverLetterSaveCountRef.current - 1);
      if (documentIsActiveRef.current) {
        setIsCoverLetterSaving(coverLetterSaveCountRef.current > 0);
      }
    }
  };

  const flushCoverLetterForExport = async (showFailure = true): Promise<boolean> => {
    while (documentIsActiveRef.current) {
      await coverLetterSaveQueueRef.current;
      if (!documentIsActiveRef.current) return false;
      if (attachmentValuesRef.current.coverLetter === attachmentBaselinesRef.current.coverLetter) {
        return true;
      }
      if (!(await handleSaveCoverLetter(false, showFailure))) {
        return false;
      }
    }
    return false;
  };

  const flushOutreachForExport = async (showFailure = true): Promise<boolean> => {
    while (documentIsActiveRef.current) {
      await outreachSaveQueueRef.current;
      if (!documentIsActiveRef.current) return false;
      if (
        attachmentValuesRef.current.outreachMessage ===
        attachmentBaselinesRef.current.outreachMessage
      ) {
        return true;
      }
      if (!(await handleSaveOutreach(false, showFailure))) {
        return false;
      }
    }
    return false;
  };

  const flushAttachmentChanges = async (): Promise<boolean> => {
    while (documentIsActiveRef.current) {
      if (!(await flushCoverLetterForExport(false))) return false;
      await outreachSaveQueueRef.current;
      if (!documentIsActiveRef.current) return false;
      if (
        attachmentValuesRef.current.outreachMessage !==
        attachmentBaselinesRef.current.outreachMessage
      ) {
        if (!(await handleSaveOutreach(false, false))) return false;
        continue;
      }
      if (attachmentValuesRef.current.coverLetter === attachmentBaselinesRef.current.coverLetter)
        return true;
    }
    return false;
  };

  const handleDownloadCoverLetter = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.coverLetterDownloadRequiresResume'), 'warning');
      return;
    }
    if (!coverLetter) {
      showNotification(t('builder.alerts.coverLetterMissing'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      if (!(await flushCoverLetterForExport())) {
        return;
      }
      const blob = await downloadCoverLetterPdf(resumeId, templateSettings.pageSize, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'cover-letter');
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download cover letter:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getCoverLetterPdfUrl(resumeId, templateSettings.pageSize, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.coverLetterDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadOutreach = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.outreachDownloadRequiresResume'), 'warning');
      return;
    }
    if (!outreachMessage) {
      showNotification(t('builder.alerts.outreachMissing'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      if (!(await flushOutreachForExport())) {
        return;
      }
      const blob = await downloadOutreachPdf(resumeId, templateSettings.pageSize, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'outreach');
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download outreach message:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getOutreachPdfUrl(resumeId, templateSettings.pageSize, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.outreachDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadInterviewPrep = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.interviewPrepDownloadRequiresContent'), 'warning');
      return;
    }
    if (!interviewPrep) {
      showNotification(t('builder.alerts.interviewPrepDownloadRequiresContent'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      const blob = await downloadInterviewPrepPdf(resumeId, templateSettings.pageSize, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'interview-prep');
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download interview preparation:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getInterviewPrepPdfUrl(resumeId, templateSettings.pageSize, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.interviewPrepDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadJdMatch = async () => {
    if (!resumeId || !jobDescription) {
      showNotification(t('builder.alerts.jdMatchDownloadRequiresContext'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      const blob = await downloadJdMatchPdf(resumeId, templateSettings.pageSize, uiLanguage);
      const company = getCompanyFromTitle(resumeTitle);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const filename = buildResumeFilename(userName, company, resumeId, 'jd-match');
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download JD match:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getJdMatchPdfUrl(resumeId, templateSettings.pageSize, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.jdMatchDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  // Outreach handlers
  async function handleSaveOutreach(showSuccess = true, showFailure = true): Promise<boolean> {
    if (!resumeId || loadingState !== 'loaded') return false;
    const activeResumeId = resumeId;
    try {
      outreachSaveCountRef.current += 1;
      setIsOutreachSaving(true);
      const { savedContent, savedVersion } = await queueAttachmentWrite(
        outreachSaveQueueRef,
        async () => {
          const savedContent = attachmentValuesRef.current.outreachMessage;
          const savedVersion = outreachEditVersionRef.current;
          await updateOutreachMessage(activeResumeId, savedContent);
          return { savedContent, savedVersion };
        }
      );
      if (!documentIsActiveRef.current) return false;
      const baselines = { ...attachmentBaselinesRef.current, outreachMessage: savedContent };
      attachmentBaselinesRef.current = baselines;
      const isStillCurrent =
        savedVersion === outreachEditVersionRef.current &&
        attachmentValuesRef.current.outreachMessage === savedContent;
      setHasUnsavedOutreach(!isStillCurrent);
      persistAttachmentDraft(attachmentValuesRef.current, baselines);
      if (showSuccess) {
        showNotification(t('builder.alerts.outreachSaveSuccess'), 'success');
      }
      return true;
    } catch (error) {
      if (!documentIsActiveRef.current) return false;
      console.error('Failed to save outreach message:', error);
      persistAttachmentDraft();
      if (showFailure) {
        showNotification(t('builder.alerts.outreachSaveFailed'), 'danger');
      }
      return false;
    } finally {
      outreachSaveCountRef.current = Math.max(0, outreachSaveCountRef.current - 1);
      if (documentIsActiveRef.current) setIsOutreachSaving(outreachSaveCountRef.current > 0);
    }
  }

  const handleCopyOutreach = async () => {
    try {
      await navigator.clipboard.writeText(outreachMessage);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  // On-demand generation handlers
  const doGenerateCoverLetter = async (jobDescription = '') => {
    if (!resumeId || loadingState !== 'loaded') return;
    const activeResumeId = resumeId;
    const startingEditVersion = coverLetterEditVersionRef.current;
    setIsGeneratingCoverLetter(true);
    setShowRegenerateDialog(null);
    try {
      const content = await queueAttachmentWrite(coverLetterSaveQueueRef, () =>
        generateCoverLetter(activeResumeId, jobDescription)
      );
      if (!documentIsActiveRef.current) return;
      attachmentBaselinesRef.current = {
        ...attachmentBaselinesRef.current,
        coverLetter: content,
      };
      // Generation persisted this baseline, but subsequent user edits retain priority.
      if (startingEditVersion === coverLetterEditVersionRef.current) {
        coverLetterEditVersionRef.current += 1;
        setCoverLetter(content);
        attachmentValuesRef.current = { ...attachmentValuesRef.current, coverLetter: content };
      }
      setHasUnsavedCoverLetter(attachmentValuesRef.current.coverLetter !== content);
      persistAttachmentDraft();
    } catch (error) {
      if (!documentIsActiveRef.current) return;
      console.error('Failed to generate cover letter:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.coverLetterGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      if (documentIsActiveRef.current) setIsGeneratingCoverLetter(false);
    }
  };

  const handleGenerateCoverLetter = (useJobDescription = false) => {
    if (!resumeId || loadingState !== 'loaded') return;
    const requestedJd = useJobDescription ? standaloneGenerationJd.trim() : '';
    // If content exists, show confirmation dialog; its JD textarea is the
    // authoritative input at confirm time.
    if (coverLetter) {
      setShowRegenerateDialog('cover-letter');
      return;
    }
    doGenerateCoverLetter(requestedJd);
  };

  const doGenerateOutreach = async (jobDescription = '') => {
    if (!resumeId || loadingState !== 'loaded') return;
    const activeResumeId = resumeId;
    const startingEditVersion = outreachEditVersionRef.current;
    setIsGeneratingOutreach(true);
    setShowRegenerateDialog(null);
    try {
      const content = await queueAttachmentWrite(outreachSaveQueueRef, () =>
        generateOutreachMessage(activeResumeId, jobDescription)
      );
      if (!documentIsActiveRef.current) return;
      attachmentBaselinesRef.current = {
        ...attachmentBaselinesRef.current,
        outreachMessage: content,
      };
      if (startingEditVersion === outreachEditVersionRef.current) {
        outreachEditVersionRef.current += 1;
        setOutreachMessage(content);
        attachmentValuesRef.current = { ...attachmentValuesRef.current, outreachMessage: content };
      }
      setHasUnsavedOutreach(attachmentValuesRef.current.outreachMessage !== content);
      persistAttachmentDraft();
    } catch (error) {
      if (!documentIsActiveRef.current) return;
      console.error('Failed to generate outreach message:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.outreachGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      if (documentIsActiveRef.current) setIsGeneratingOutreach(false);
    }
  };

  const handleGenerateOutreach = (useJobDescription = false) => {
    if (!resumeId || loadingState !== 'loaded') return;
    const requestedJd = useJobDescription ? standaloneGenerationJd.trim() : '';
    // If content exists, show confirmation dialog; its JD textarea is the
    // authoritative input at confirm time.
    if (outreachMessage) {
      setShowRegenerateDialog('outreach');
      return;
    }
    doGenerateOutreach(requestedJd);
  };

  // Standalone resumes generate resume-only preparation; tailored resumes
  // additionally require their stored job context to be available.
  const canGenerateInterviewPrep =
    Boolean(resumeId) &&
    loadingState === 'loaded' &&
    (!isTailoredResume || jobContextStatus === 'available');

  const interviewPrepUnavailableMessage = !resumeId
    ? t('interviewPrep.saveRequiredDescription')
    : jobContextStatus === 'loading'
      ? t('interviewPrep.loadingContextDescription')
      : jobContextStatus === 'missing'
        ? t('interviewPrep.missingContextDescription')
        : null;

  // Empty attachment tabs collapse the two-column split into one centered
  // full-width generation card; interview prep is read-only, so it stays
  // full-width even after content exists.
  const isAttachmentEmptyState =
    (activeTab === 'cover-letter' && !coverLetter) ||
    (activeTab === 'outreach' && !outreachMessage) ||
    (activeTab === 'interview-prep' && !interviewPrep);
  const isFullWidthLayout = isAttachmentEmptyState || activeTab === 'interview-prep';

  const previewTabs: Tab[] = [
    { id: 'resume', label: t('builder.previewTabs.resume') },
    // Content tabs stay enabled with no stored content: the empty state
    // renders the full-width GeneratePrompt entry instead of the split view.
    { id: 'cover-letter', label: t('builder.previewTabs.coverLetter') },
    { id: 'outreach', label: t('builder.previewTabs.outreach') },
    { id: 'interview-prep', label: t('builder.previewTabs.interviewPrep') },
    {
      id: 'jd-match',
      label: t('builder.previewTabs.jdMatch'),
      disabled: !jobDescription,
    },
  ];

  const handlePreviewTabChange = (nextTab: string) => {
    if (!TAB_IDS.includes(nextTab as TabId)) return;
    setActiveTab(nextTab as TabId);
    // Tabs are shareable document views. Preserve the resume, section deep link
    // and any other valid query values while creating a browser history entry.
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('tab', nextTab);
    router.push(`/builder?${nextParams.toString()}`, { scroll: false });
  };

  const doGenerateInterviewPrep = async (jobDescription = '') => {
    if (!canGenerateInterviewPrep || !resumeId) return;
    const activeResumeId = resumeId;
    setIsGeneratingInterviewPrep(true);
    setInterviewPrepError(null);
    setShowRegenerateDialog(null);
    try {
      const content = await generateInterviewPrep(activeResumeId, jobDescription);
      if (!documentIsActiveRef.current) return;
      setInterviewPrep(content);
    } catch (error) {
      if (!documentIsActiveRef.current) return;
      console.error('Failed to generate interview preparation:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      // The view renders this error in its own persistent inline bar; a
      // second modal/toast for the same message was duplicate noise.
      setInterviewPrepError(
        t('builder.alerts.interviewPrepGenerateFailed', { error: errorMessage })
      );
    } finally {
      if (documentIsActiveRef.current) setIsGeneratingInterviewPrep(false);
    }
  };

  const handleGenerateInterviewPrep = (useJobDescription = false) => {
    if (!canGenerateInterviewPrep) return;
    const requestedJd = useJobDescription ? standaloneGenerationJd.trim() : '';
    if (interviewPrep) {
      setShowRegenerateDialog('interview-prep');
      return;
    }
    doGenerateInterviewPrep(requestedJd);
  };

  const regenerateDialogContentTitle =
    showRegenerateDialog === 'cover-letter'
      ? t('coverLetter.title')
      : showRegenerateDialog === 'outreach'
        ? t('outreach.title')
        : t('interviewPrep.title');

  const regenerateDialogConfirmLabel =
    showRegenerateDialog === 'cover-letter'
      ? t('coverLetter.regenerate')
      : showRegenerateDialog === 'outreach'
        ? t('outreach.regenerate')
        : t('interviewPrep.regenerate');

  const handleConfirmRegenerate = () => {
    // The dialog's JD textarea is only rendered for standalone resumes; for
    // tailored resumes this stays "" and the backend resolves the stored job.
    const requestedJd = standaloneGenerationJd.trim();
    if (showRegenerateDialog === 'cover-letter') {
      doGenerateCoverLetter(requestedJd);
    } else if (showRegenerateDialog === 'outreach') {
      doGenerateOutreach(requestedJd);
    } else if (showRegenerateDialog === 'interview-prep') {
      doGenerateInterviewPrep(requestedJd);
    }
  };

  const resumeSaveStatus = (() => {
    if (isSaving || isAutoSaving) {
      return { label: t('builder.autoSave.saving'), tone: 'blue' as const };
    }
    if (autoSaveError) {
      return { label: autoSaveError, tone: 'red' as const };
    }
    if (hasUnsavedChanges) {
      return hasCurrentLocalDraft
        ? { label: t('builder.autoSave.localDraft'), tone: 'amber' as const }
        : { label: t('builder.autoSave.localDraftUnavailable'), tone: 'red' as const };
    }
    if (resumeId && lastAutoSavedAt) {
      return { label: t('builder.autoSave.saved'), tone: 'green' as const };
    }
    return null;
  })();

  // Swiss tokens rather than raw Tailwind palette classes, matching the tone
  // set used by StatCard in diff-preview-modal.tsx (L-09).
  const resumeSaveStatusStyles = {
    amber: 'border-warning bg-warning/10 text-warning-strong',
    blue: 'border-primary bg-primary/10 text-primary-strong',
    green: 'border-success bg-success/10 text-success-strong',
    red: 'border-destructive bg-destructive/10 text-destructive-strong',
  };
  const ResumeSaveStatusIcon = resumeSaveStatus?.tone === 'green' ? Check : AlertTriangle;

  return (
    <main className="w-full bg-background lg:flex lg:h-[calc(100dvh-4.5rem)] lg:justify-center lg:overflow-hidden">
      {/* Full-width workspace below the shared focus-mode header. */}
      <div className="flex w-full flex-col bg-background lg:h-full lg:min-h-0">
        {/* Header Section */}
        <div className="border-b border-border bg-background px-5 py-4 no-print md:px-6">
          {/* Guarded exit, document identity and a wrapping action rail. */}
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div>
              <Button variant="link" onClick={handleBackToDashboard} className="mb-2 -ml-1">
                <ArrowLeft className="w-4 h-4" />
                {t('nav.backToDashboard')}
              </Button>
              <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-foreground md:text-4xl">
                {t('nav.builder')}
              </h1>
              <div className="mt-3 flex items-center gap-3">
                <p className="text-sm font-mono text-primary-strong uppercase tracking-wide font-bold">
                  {'// '}
                  {resumeId ? t('builder.editMode') : t('builder.createAndPreview')}
                </p>
                {resumeSaveStatus && (
                  <span
                    className={`flex items-center gap-1 text-xs font-mono px-2 py-1 border ${resumeSaveStatusStyles[resumeSaveStatus.tone]}`}
                  >
                    <ResumeSaveStatusIcon className="w-3 h-3" />
                    {resumeSaveStatus.label}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 xl:max-w-4xl xl:justify-end">
              {/* Resume tab actions */}
              {activeTab === 'resume' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleStartRegenerate}
                    disabled={!resumeId || isSaving}
                  >
                    <Sparkles className="w-4 h-4" />
                    {t('builder.regenerate.buttonLabel')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleStartFineTune()}
                    disabled={!resumeId || isSaving}
                  >
                    <Wand2 className="w-4 h-4" />
                    {t('fineTune.buttonLabel')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowResetDialog(true)}
                    disabled={!hasUnsavedChanges}
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('common.reset')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSave}
                    disabled={!resumeId || isSaving || loadingState !== 'loaded'}
                  >
                    <Save className="w-4 h-4" />
                    {isSaving
                      ? t('common.saving')
                      : autoSaveError
                        ? t('builder.autoSave.retrySave')
                        : hasUnsavedChanges
                          ? t('builder.autoSave.saveNow')
                          : t('builder.autoSave.savedButton')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => void handleDownload('pdf')}
                    disabled={!resumeId || isDownloading || loadingState !== 'loaded'}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('dashboard.downloadPdf')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDownload('docx')}
                    disabled={!resumeId || isDownloading || loadingState !== 'loaded'}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('resumeViewer.downloadWord')}
                  </Button>
                </>
              )}

              {/* Cover letter tab actions */}
              {activeTab === 'cover-letter' && coverLetter && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGenerateCoverLetter(false)}
                    disabled={isGeneratingCoverLetter}
                  >
                    {isGeneratingCoverLetter ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {t('coverLetter.regenerate')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={handleDownloadCoverLetter}
                    disabled={!resumeId || isDownloading}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('common.download')}
                  </Button>
                </>
              )}

              {/* Outreach tab actions */}
              {activeTab === 'outreach' && outreachMessage && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGenerateOutreach(false)}
                    disabled={isGeneratingOutreach}
                  >
                    {isGeneratingOutreach ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {t('outreach.regenerate')}
                  </Button>
                  <Button variant="success" size="sm" onClick={handleCopyOutreach}>
                    {isCopied ? (
                      <>
                        <Check className="w-4 h-4" />
                        {t('outreach.copied')}
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        {t('outreach.copyToClipboard')}
                      </>
                    )}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={handleDownloadOutreach}
                    disabled={!resumeId || isDownloading}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('common.download')}
                  </Button>
                </>
              )}

              {/* Interview prep tab actions */}
              {activeTab === 'interview-prep' && interviewPrep && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGenerateInterviewPrep(false)}
                    disabled={!canGenerateInterviewPrep || isGeneratingInterviewPrep}
                  >
                    {isGeneratingInterviewPrep ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {t('interviewPrep.regenerate')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={handleDownloadInterviewPrep}
                    disabled={!resumeId || isDownloading}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('common.download')}
                  </Button>
                </>
              )}

              {/* JD match tab actions */}
              {activeTab === 'jd-match' && jobDescription && (
                <Button
                  variant="success"
                  size="sm"
                  onClick={handleDownloadJdMatch}
                  disabled={!resumeId || isDownloading}
                >
                  <Download className="w-4 h-4" />
                  {isDownloading ? t('common.generating') : t('common.download')}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Full-width layout: single generation card for empty attachment
            tabs, and the read-only interview prep document once generated. */}
        {isFullWidthLayout ? (
          <div className="bg-secondary flex flex-col flex-1 min-h-0 no-print">
            {/* Tabs Header */}
            <div className="shrink-0 bg-background">
              <RetroTabs
                tabs={previewTabs}
                activeTab={activeTab}
                onTabChange={handlePreviewTabChange}
                panelId="builder-document-panel"
              />
            </div>

            <div
              id="builder-document-panel"
              role="tabpanel"
              aria-labelledby={`builder-document-panel-tab-${activeTab}`}
              className="flex-1 overflow-y-auto"
            >
              {activeTab === 'cover-letter' && (
                <GeneratePrompt
                  type="cover-letter"
                  isGenerating={isGeneratingCoverLetter}
                  onGenerate={handleGenerateCoverLetter}
                  showJobDescription={!isTailoredResume}
                  jobDescription={standaloneGenerationJd}
                  onJobDescriptionChange={setStandaloneGenerationJd}
                  onGenerateWithJobDescription={() => handleGenerateCoverLetter(true)}
                />
              )}
              {activeTab === 'outreach' && (
                <GeneratePrompt
                  type="outreach"
                  isGenerating={isGeneratingOutreach}
                  onGenerate={handleGenerateOutreach}
                  showJobDescription={!isTailoredResume}
                  jobDescription={standaloneGenerationJd}
                  onJobDescriptionChange={setStandaloneGenerationJd}
                  onGenerateWithJobDescription={() => handleGenerateOutreach(true)}
                />
              )}
              {activeTab === 'interview-prep' && (
                <InterviewPrepView
                  interviewPrep={interviewPrep}
                  isGenerating={isGeneratingInterviewPrep}
                  error={interviewPrepError}
                  onGenerate={handleGenerateInterviewPrep}
                  isTailoredResume={isTailoredResume}
                  canGenerate={canGenerateInterviewPrep}
                  unavailableMessage={interviewPrepUnavailableMessage}
                  showJobDescription={!isTailoredResume}
                  jobDescription={standaloneGenerationJd}
                  onJobDescriptionChange={setStandaloneGenerationJd}
                  onGenerateWithJobDescription={() => handleGenerateInterviewPrep(true)}
                />
              )}
            </div>
          </div>
        ) : (
          /* Two-column layout: editor | preview */
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-border lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* Left Panel: Editor */}
            <div className="overflow-y-auto bg-background p-5 no-print md:p-6">
              <div className="w-full space-y-6">
                <div className="flex items-center gap-2 border-b border-border pb-2">
                  <div className="w-3 h-3 bg-primary"></div>
                  <h2 className="font-mono text-lg font-bold uppercase tracking-wider">
                    {activeTab === 'resume' && t('builder.leftPanel.editorPanel')}
                    {activeTab === 'cover-letter' && t('builder.leftPanel.coverLetterEditor')}
                    {activeTab === 'outreach' && t('builder.leftPanel.outreachEditor')}
                    {activeTab === 'jd-match' && t('builder.leftPanel.jdMatchAnalysis')}
                  </h2>
                </div>

                {/* Resume Editor */}
                {activeTab === 'resume' &&
                  (loadingState === 'error' ? (
                    <div
                      role="alert"
                      className="border border-destructive bg-destructive/10 p-4 font-mono text-xs text-destructive-strong"
                    >
                      {t('builder.alerts.loadFailed')}
                    </div>
                  ) : (
                    <>
                      <FormattingControls
                        settings={templateSettings}
                        onChange={handleSettingsChange}
                      />
                      <ResumeForm
                        resumeData={resumeData}
                        onUpdate={handleUpdate}
                        onFineTuneSection={handleFineTuneSection}
                        focusSectionKey={focusSectionKey}
                      />
                    </>
                  ))}

                {/* Cover Letter Editor — empty states render full-width below */}
                {activeTab === 'cover-letter' && coverLetter && (
                  <CoverLetterEditor
                    content={coverLetter}
                    onChange={handleCoverLetterChange}
                    onSave={handleSaveCoverLetter}
                    isSaving={isCoverLetterSaving}
                  />
                )}

                {/* Outreach Editor — empty states render full-width below */}
                {activeTab === 'outreach' && outreachMessage && (
                  <OutreachEditor
                    content={outreachMessage}
                    onChange={handleOutreachChange}
                    onSave={handleSaveOutreach}
                    isSaving={isOutreachSaving}
                  />
                )}

                {/* JD Match Info Panel */}
                {activeTab === 'jd-match' && (
                  <div className="space-y-4">
                    <div className="border border-border bg-card p-4">
                      <h3 className="font-mono text-sm font-bold uppercase mb-2">
                        {t('builder.jdMatch.aboutTitle')}
                      </h3>
                      <p className="text-sm text-ink-soft leading-relaxed">
                        {t('builder.jdMatch.aboutDescription')}
                      </p>
                    </div>

                    <div className="border border-border bg-background p-4">
                      <h3 className="font-mono text-sm font-bold uppercase mb-2">
                        {t('builder.jdMatch.highlightedKeywordsTitle')}
                      </h3>
                      <p className="text-sm text-ink-soft leading-relaxed">
                        {(() => {
                          const template = t(
                            'builder.jdMatch.highlightedKeywordsDescriptionTemplate'
                          );
                          const parts = template.split('__COLOR__');
                          if (parts.length < 2) return template;
                          return (
                            <>
                              {parts[0]}
                              <mark className="bg-warning/20 px-1">
                                {t('builder.jdMatch.highlightColor')}
                              </mark>
                              {parts.slice(1).join('__COLOR__')}
                            </>
                          );
                        })()}
                      </p>
                    </div>

                    <div className="border border-border bg-card p-4">
                      <h3 className="font-mono text-sm font-bold uppercase mb-2">
                        {t('builder.jdMatch.tipsTitle')}
                      </h3>
                      <ul className="text-sm text-ink-soft space-y-1 list-disc list-inside">
                        <li>{t('builder.jdMatch.tips.items.addMissingKeywords')}</li>
                        <li>{t('builder.jdMatch.tips.items.focusTechnicalSkills')}</li>
                        <li>{t('builder.jdMatch.tips.items.matchActionVerbs')}</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Panel: Preview with Tabs */}
            <div className="bg-secondary overflow-hidden flex flex-col no-print">
              {/* Tabs Header */}
              <div className="shrink-0 bg-background">
                <RetroTabs
                  tabs={previewTabs}
                  activeTab={activeTab}
                  onTabChange={handlePreviewTabChange}
                  panelId="builder-document-panel"
                />
              </div>

              {/* Preview Content */}
              <div
                id="builder-document-panel"
                role="tabpanel"
                aria-labelledby={`builder-document-panel-tab-${activeTab}`}
                className="flex-1 overflow-y-auto"
              >
                {/* Resume Preview */}
                {activeTab === 'resume' && (
                  <PaginatedPreview
                    resumeData={localizedResumeDataForPreview}
                    settings={templateSettings}
                  />
                )}

                {/* Cover Letter Preview — empty states render full-width above */}
                {activeTab === 'cover-letter' && coverLetter && resumeData.personalInfo && (
                  <div className="p-6">
                    <CoverLetterPreview
                      content={coverLetter}
                      personalInfo={resumeData.personalInfo}
                      pageSize={templateSettings.pageSize}
                    />
                  </div>
                )}

                {/* Outreach Preview — empty states render full-width above */}
                {activeTab === 'outreach' && outreachMessage && (
                  <div className="p-6">
                    <OutreachPreview content={outreachMessage} />
                  </div>
                )}

                {/* JD Match Comparison */}
                {activeTab === 'jd-match' && jobDescription && (
                  <JDComparisonView jobDescription={jobDescription} resumeData={resumeData} />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background px-5 py-3 font-mono text-xs text-ink-soft no-print">
          <span className="uppercase font-bold flex items-center gap-2">
            <Image
              src="/logo.svg"
              alt="Resume Matcher"
              width={20}
              height={20}
              className="w-5 h-5"
            />
            {t('builder.footer.moduleLabel')}
          </span>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-success"></div>
              <span className="uppercase">
                {templateSettings.template === 'swiss-single' ||
                templateSettings.template === 'modern' ||
                templateSettings.template === 'latex' ||
                templateSettings.template === 'clean'
                  ? t('builder.footer.singleColumn')
                  : t('builder.footer.twoColumn')}
              </span>
            </div>
            <span className="text-steel-grey">|</span>
            <span className="uppercase">
              {templateSettings.pageSize === 'A4' ? 'A4' : t('builder.pageSize.usLetter')}
            </span>
          </div>
        </div>
      </div>

      {/* Regenerate Confirmation Dialog */}
      <ConfirmDialog
        open={showRegenerateDialog !== null}
        onOpenChange={(open) => !open && setShowRegenerateDialog(null)}
        title={t('builder.regenerateDialog.title', {
          title: regenerateDialogContentTitle,
        })}
        description={t('builder.regenerateDialog.description', {
          title: regenerateDialogContentTitle,
        })}
        confirmLabel={regenerateDialogConfirmLabel}
        cancelLabel={t('common.cancel')}
        variant="warning"
        onConfirm={handleConfirmRegenerate}
      >
        {!isTailoredResume && (
          <div className="border border-border bg-card">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-secondary">
              <Label htmlFor="regenerate-job-description" className="text-sm">
                {t('builder.generatePrompt.jobDescriptionLabel')}
              </Label>
              <span className="font-mono text-xs uppercase text-steel-grey">
                {t('common.optional')}
              </span>
            </div>
            <div className="p-3">
              <JobDescriptionTextarea
                id="regenerate-job-description"
                value={standaloneGenerationJd}
                onValueChange={setStandaloneGenerationJd}
                placeholder={t('builder.generatePrompt.jobDescriptionPlaceholder')}
                className="min-h-[140px] resize-y"
              />
              <p className="font-mono text-xs text-steel-grey mt-2 text-right">
                {t('tailor.charactersCount', { count: standaloneGenerationJd.length })}
              </p>
            </div>
          </div>
        )}
      </ConfirmDialog>

      {/* Local Draft Recovery Dialog */}
      <ConfirmDialog
        open={pendingDraftRestore !== null || pendingAttachmentDraftRestore !== null}
        onOpenChange={() => undefined}
        title={t('builder.draftRecovery.title')}
        description={t(
          resumeId ? 'builder.draftRecovery.description' : 'builder.draftRecovery.newDescription'
        )}
        confirmLabel={t('builder.draftRecovery.restoreDraft')}
        cancelLabel={t(resumeId ? 'builder.draftRecovery.useServer' : 'builder.discardChanges')}
        variant="warning"
        closeOnConfirm={false}
        onConfirm={handleRestorePendingDrafts}
        onCancel={handleKeepServerDraft}
      />

      {/* Leave With Local Draft Dialog */}
      <ConfirmDialog
        open={showLeaveWithLocalDraftDialog}
        onOpenChange={setShowLeaveWithLocalDraftDialog}
        title={t(
          hasCurrentRecoveryDraft
            ? 'builder.leaveWithLocalDraft.title'
            : 'builder.leaveWithoutDraft.title'
        )}
        description={t(
          hasCurrentRecoveryDraft
            ? 'builder.leaveWithLocalDraft.description'
            : 'builder.leaveWithoutDraft.description'
        )}
        confirmLabel={t(
          hasCurrentRecoveryDraft
            ? 'builder.leaveWithLocalDraft.leave'
            : 'builder.leaveWithoutDraft.leave'
        )}
        cancelLabel={t(
          hasCurrentRecoveryDraft
            ? 'builder.leaveWithLocalDraft.stay'
            : 'builder.leaveWithoutDraft.stay'
        )}
        variant="warning"
        onConfirm={handleLeaveWithLocalDraft}
      />

      {/* Reset / discard unsaved changes confirmation */}
      <ConfirmDialog
        open={showResetDialog}
        onOpenChange={setShowResetDialog}
        title={t('confirmations.discardChanges')}
        description={t('confirmations.discardChangesDescription')}
        confirmLabel={t('builder.discardChanges')}
        cancelLabel={t('common.cancel')}
        variant="warning"
        onConfirm={handleReset}
      />

      {/* AI Regenerate Wizard */}
      <RegenerateWizard
        step={regenerateWizard.step}
        onStepChange={regenerateWizard.setStep}
        experienceItems={experienceItemsForRegenerate}
        projectItems={projectItemsForRegenerate}
        skillsItem={skillsItemForRegenerate}
        selectedItems={regenerateWizard.selectedItems}
        onSelectionChange={regenerateWizard.setSelectedItems}
        instruction={regenerateWizard.instruction}
        onInstructionChange={regenerateWizard.setInstruction}
        regeneratedItems={regenerateWizard.regeneratedItems}
        regenerateErrors={regenerateWizard.regenerateErrors}
        isGenerating={regenerateWizard.isGenerating}
        isApplying={regenerateWizard.isApplying}
        needsRefresh={regenerateWizard.needsRefresh}
        error={regenerateWizard.error}
        onGenerate={regenerateWizard.generate}
        onAccept={regenerateWizard.acceptChanges}
        onReject={regenerateWizard.rejectAndRegenerate}
        onClose={regenerateWizard.reset}
      />

      {/* AI Fine-tune Wizard */}
      <FineTuneWizardView
        wizard={fineTuneWizard}
        experienceEntries={fineTuneExperienceEntries}
        projectEntries={fineTuneProjectEntries}
        hasSummary={fineTuneModules.hasSummary}
        hasWorkExperience={fineTuneModules.hasWorkExperience}
        hasEducation={fineTuneModules.hasEducation}
        hasProjects={fineTuneModules.hasProjects}
        hasAdditional={fineTuneModules.hasAdditional}
        customModules={fineTuneModules.customModules}
        settings={templateSettings}
      />
    </main>
  );
};

const ResumeBuilderDocument = () => {
  const searchParams = useSearchParams();
  // Query-only navigation can retain this page. Remount the editor at the
  // document boundary so every baseline, queue and draft belongs to one ID.
  return <ResumeBuilderContent key={searchParams.get('id') ?? 'new'} />;
};

export const ResumeBuilder = () => {
  const { t } = useTranslations();
  return (
    <Suspense fallback={<div>{t('common.loading')}</div>}>
      <ResumeBuilderDocument />
    </Suspense>
  );
};
