'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useTranslations } from '@/lib/i18n';
import type { Application, ApplicationStatus } from '@/lib/api/tracker';
import { ApplicationCard } from './application-card';

interface KanbanColumnProps {
  status: ApplicationStatus;
  applications: Application[];
  selectedIds: Set<string>;
  sharedResumeIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
  dragDisabled?: boolean;
}

export function KanbanColumn({
  status,
  applications,
  selectedIds,
  sharedResumeIds,
  onToggleSelect,
  onOpen,
  dragDisabled = false,
}: KanbanColumnProps) {
  const { t } = useTranslations();
  // Droppable wrapper so EMPTY columns still accept a dropped card. The id is
  // namespaced ("column:<status>") to disambiguate from card ids.
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` });

  return (
    <section
      className="flex w-full flex-col px-3 py-4 lg:h-full"
      aria-labelledby={`column-${status}`}
    >
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3 border-b-2 border-black px-1 pb-2">
        <h2
          id={`column-${status}`}
          className="font-mono text-xs font-bold uppercase tracking-wider text-ink"
        >
          {t(`tracker.columns.${status}`)}
        </h2>
        <span className="font-mono text-xs font-bold tabular-nums text-ink">
          {String(applications.length).padStart(2, '0')}
        </span>
      </div>

      <SortableContext
        items={applications.map((a) => a.application_id)}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setNodeRef}
          className={`flex min-h-24 flex-col gap-3 overflow-visible p-1 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto ${
            isOver ? 'bg-paper-tint outline outline-1 outline-primary' : ''
          }`}
        >
          {applications.length === 0 ? (
            <p className="px-2 py-6 text-left font-mono text-[11px] uppercase tracking-wide text-ink-soft">
              {t('tracker.columns.empty')}
            </p>
          ) : (
            applications.map((application) => (
              <ApplicationCard
                key={application.application_id}
                application={application}
                selected={selectedIds.has(application.application_id)}
                sharedResume={
                  application.master_resume_id !== null &&
                  sharedResumeIds.has(application.master_resume_id)
                }
                onToggleSelect={onToggleSelect}
                onOpen={onOpen}
                dragDisabled={dragDisabled}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
}
