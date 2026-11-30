'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import GripVertical from 'lucide-react/dist/esm/icons/grip-vertical';
import Layers from 'lucide-react/dist/esm/icons/layers';
import FileText from 'lucide-react/dist/esm/icons/file-text';
import { useTranslations } from '@/lib/i18n';
import { formatLocaleDate } from '@/lib/utils/format-date';
import type { Application } from '@/lib/api/tracker';

interface ApplicationCardProps {
  application: Application;
  selected: boolean;
  sharedResume: boolean;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
  /** Filtered/focused board views hide drag affordances — position math only
   *  holds for the unfiltered column, so reordering is disabled there. */
  dragDisabled?: boolean;
}

export function ApplicationCard({
  application,
  selected,
  sharedResume,
  onToggleSelect,
  onOpen,
  dragDisabled = false,
}: ApplicationCardProps) {
  const { t, locale } = useTranslations();
  const router = useRouter();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: application.application_id,
    disabled: dragDisabled,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const company = application.company?.trim();
  const role = application.role?.trim();

  const handleViewResume = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    router.push(`/resumes/${encodeURIComponent(application.resume_id)}`);
  };

  return (
    <div ref={setNodeRef} style={style}>
      <article
        className={`rounded-none border border-black bg-background p-3 ${
          selected ? 'shadow-sw-sm ring-2 ring-primary' : 'shadow-sw-xs'
        }`}
      >
        <div className="flex items-start">
          <label className="-ml-1 -mt-1 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center md:h-8 md:w-8">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggleSelect(application.application_id)}
              onClick={(e) => e.stopPropagation()}
              aria-label={t('tracker.card.selectAria')}
              className="h-4 w-4 shrink-0 cursor-pointer rounded-none border-black accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            />
          </label>

          <button
            type="button"
            onClick={() => onOpen(application.application_id)}
            className="min-w-0 flex-1 rounded-none px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <span className="block break-words font-sans text-base font-semibold leading-5 text-ink">
              {company || t('tracker.card.companyUnknown')}
            </span>
            <span className="mt-1 block break-words font-sans text-sm leading-5 text-ink-soft">
              {role || t('tracker.card.roleUnknown')}
            </span>
          </button>

          <button
            type="button"
            className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-none text-steel-grey hover:bg-paper-tint hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30 md:h-8 md:w-8"
            aria-label={t('tracker.card.dragAria')}
            disabled={dragDisabled}
            {...(dragDisabled ? {} : attributes)}
            {...(dragDisabled ? {} : listeners)}
          >
            <GripVertical aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black pt-3">
          {application.applied_at && (
            <time
              dateTime={application.applied_at}
              className="font-mono text-[11px] uppercase tracking-wide text-ink"
            >
              {formatLocaleDate(application.applied_at, locale)}
            </time>
          )}
          {sharedResume && (
            <span className="inline-flex items-center gap-1 border border-black bg-paper-tint px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
              <Layers aria-hidden="true" className="h-3 w-3" />
              {t('tracker.card.sharedResume')}
            </span>
          )}

          {/* Reverse link to the applied resume. The detail modal owns the
              /builder edit path; this is the read-only viewer entry. */}
          <button
            type="button"
            onClick={handleViewResume}
            className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-none border border-black bg-background px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-ink shadow-sw-xs hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-secondary hover:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:min-h-8"
          >
            <FileText aria-hidden="true" className="h-3.5 w-3.5" />
            {t('tracker.card.viewResume')}
          </button>
        </div>
      </article>
    </div>
  );
}
