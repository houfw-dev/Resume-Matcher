'use client';

import type { ResumeData } from '@/components/dashboard/resume-component';
import { useTranslations } from '@/lib/i18n';

interface LivePreviewProps {
  resumeData: ResumeData;
  inferredSkills: string[];
}

function dedupeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const skill of skills) {
    const trimmed = skill.trim();
    // Locale-invariant casing (matches the backend's casefold) — toLocaleLowerCase
    // would diverge in some locales (e.g. Turkish dotted/dotless I).
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique;
}

export function LivePreview({ resumeData, inferredSkills }: LivePreviewProps) {
  const { t } = useTranslations();
  const personalInfo = resumeData.personalInfo ?? {};
  const experience = resumeData.workExperience ?? [];
  const projects = resumeData.personalProjects ?? [];
  const education = resumeData.education ?? [];
  const technicalSkills = resumeData.additional?.technicalSkills ?? [];
  const skills = dedupeSkills([...technicalSkills, ...inferredSkills]);
  const inferredKeys = new Set(inferredSkills.map((s) => s.trim().toLowerCase()));

  const hasAnyContent =
    Boolean(personalInfo.name?.trim()) ||
    experience.length > 0 ||
    projects.length > 0 ||
    education.length > 0 ||
    skills.length > 0;

  return (
    <aside
      aria-label={t('resumeWizard.preview.label')}
      className="min-w-0 border-t border-border bg-secondary lg:sticky lg:top-[72px] lg:col-span-4 lg:max-h-[calc(100dvh-72px)] lg:self-start lg:overflow-y-auto lg:border-l lg:border-t-0"
    >
      <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
        <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-ink" />
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
          {t('resumeWizard.preview.label')}
        </p>
      </div>

      <div className="px-5 py-6 sm:px-6 sm:py-8">
        {!hasAnyContent ? (
          <p className="max-w-sm font-sans text-sm leading-6 text-ink-soft">
            {t('resumeWizard.preview.empty')}
          </p>
        ) : (
          <div className="space-y-6">
            <div>
              <h2 className="break-words font-serif text-3xl font-bold leading-tight tracking-tight">
                {personalInfo.name?.trim() || t('resumeWizard.preview.unnamed')}
              </h2>
              {personalInfo.title?.trim() && (
                <p className="mt-1 font-sans text-sm leading-6 text-ink-soft">
                  {personalInfo.title}
                </p>
              )}
            </div>

            {experience.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-2 font-mono text-xs font-bold uppercase tracking-wider">
                  {t('resumeWizard.preview.experience')}
                </h3>
                {experience.map((item) => (
                  <div key={item.id} className="mt-3">
                    <p className="font-sans text-sm font-bold leading-6">
                      {[item.title, item.company].filter(Boolean).join(' · ')}
                    </p>
                    {item.years?.trim() && (
                      <p className="mt-1 font-mono text-xs text-steel-grey">{item.years}</p>
                    )}
                    <ul className="mt-2 list-none space-y-1">
                      {(item.description ?? []).map((line, index) => (
                        <li key={index} className="font-sans text-sm leading-6 text-ink-soft">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )}

            {projects.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-2 font-mono text-xs font-bold uppercase tracking-wider">
                  {t('resumeWizard.preview.projects')}
                </h3>
                {projects.map((item) => (
                  <p key={item.id} className="mt-3 font-sans text-sm font-bold leading-6">
                    {item.name}
                  </p>
                ))}
              </section>
            )}

            {education.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-2 font-mono text-xs font-bold uppercase tracking-wider">
                  {t('resumeWizard.preview.education')}
                </h3>
                {education.map((item) => (
                  <p key={item.id} className="mt-3 font-sans text-sm leading-6">
                    {[item.degree, item.institution].filter(Boolean).join(' · ')}
                  </p>
                ))}
              </section>
            )}

            {skills.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-2 font-mono text-xs font-bold uppercase tracking-wider">
                  {t('resumeWizard.preview.skills')}
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((skill) => {
                    const isNew = inferredKeys.has(skill.toLowerCase());
                    return (
                      <span
                        key={skill}
                        className={
                          isNew
                            ? 'max-w-full break-words border border-success bg-background px-2 py-1 font-mono text-xs text-ink'
                            : 'max-w-full break-words border border-border bg-background px-2 py-1 font-mono text-xs'
                        }
                      >
                        {skill}
                        {isNew && <span aria-hidden="true"> ✓</span>}
                      </span>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
