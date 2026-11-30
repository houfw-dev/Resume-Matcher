'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import Plus from 'lucide-react/dist/esm/icons/plus';
import Settings from 'lucide-react/dist/esm/icons/settings';
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import ChevronLeft from 'lucide-react/dist/esm/icons/chevron-left';
import ChevronRight from 'lucide-react/dist/esm/icons/chevron-right';
import { Button } from '@/components/ui/button';
import { useTranslations } from '@/lib/i18n';
import {
  listApplications,
  updateApplication,
  bulkUpdateStatus,
  bulkDeleteApplications,
  APPLICATION_STATUS_ORDER,
  type Application,
  type ApplicationColumns,
  type ApplicationStatus,
} from '@/lib/api/tracker';
import { KanbanColumn } from './kanban-column';
import { BulkActionBar } from './bulk-action-bar';
import { CardDetailModal } from './card-detail-modal';
import { ManualAddApplicationDialog } from './manual-add-application-dialog';
import { planMove } from './reorder';
import { ManageColumnsDialog } from './manage-columns-dialog';
import {
  readHiddenStatuses,
  toggleHiddenStatus,
  writeHiddenStatuses,
} from '@/lib/utils/tracker-column-visibility';
import { countApplications, filterColumnsByResume } from '@/lib/utils/tracker-resume-filter';

function emptyColumns(): ApplicationColumns {
  return APPLICATION_STATUS_ORDER.reduce((acc, status) => {
    acc[status] = [];
    return acc;
  }, {} as ApplicationColumns);
}

export function KanbanBoard() {
  const { t } = useTranslations();
  // useSearchParams requires a Suspense boundary (static-render bail-out).
  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="flex flex-1 items-center gap-3 px-4 py-8 font-mono text-xs uppercase tracking-wide text-ink-soft md:px-8"
        >
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
          {t('common.loading')}
        </div>
      }
    >
      <KanbanBoardContent />
    </Suspense>
  );
}

function KanbanBoardContent() {
  const { t } = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  // `/tracker?resume=<id>` deep link from the resume viewer. An empty
  // `?resume=` is treated as absent so no card can match a blank id.
  const focusResumeId = searchParams.get('resume') || null;
  const isFilterActive = focusResumeId !== null;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const [columns, setColumns] = useState<ApplicationColumns>(emptyColumns);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [manualAddOpen, setManualAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [hiddenStatuses, setHiddenStatuses] = useState<Set<ApplicationStatus>>(() =>
    readHiddenStatuses()
  );

  // Persist on an actual change only — an effect keyed on the state would also
  // write the just-read value straight back on mount.
  const handleToggleStatus = (status: ApplicationStatus) => {
    const next = toggleHiddenStatus(hiddenStatuses, status);
    // Refused (last visible stage): identical instance, nothing to store.
    if (next === hiddenStatuses) return;
    setHiddenStatuses(next);
    writeHiddenStatuses(next);
  };

  // Horizontal-scroll affordance: the seven stages overflow the canvas, so we
  // track whether more columns sit off-screen and surface controls + a stage
  // rail so no section is ever silently lost beyond the edge.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const load = async () => {
    try {
      const data = await listApplications();
      // Ensure all seven keys exist even if the server omits an empty one.
      setColumns({ ...emptyColumns(), ...data.columns });
      setError(null);
    } catch {
      setError(t('tracker.errors.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allCards: Application[] = useMemo(
    () => APPLICATION_STATUS_ORDER.flatMap((status) => columns[status]),
    [columns]
  );

  const visibleStatuses = useMemo(
    () => APPLICATION_STATUS_ORDER.filter((status) => !hiddenStatuses.has(status)),
    [hiddenStatuses]
  );

  // Master resume ids that back more than one card → "shared resume" badge.
  const sharedResumeIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of allCards) {
      if (card.master_resume_id) {
        counts.set(card.master_resume_id, (counts.get(card.master_resume_id) ?? 0) + 1);
      }
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id));
  }, [allCards]);

  const isEmpty = allCards.length === 0;

  // Resume-focused view (?resume=): filter every column while keeping the full
  // board in state so drag math and shared-resume badges stay authoritative.
  const displayColumns = useMemo(
    () => filterColumnsByResume(columns, focusResumeId),
    [columns, focusResumeId]
  );
  const visibleCount = useMemo(() => countApplications(displayColumns), [displayColumns]);
  const isFilteredEmpty = isFilterActive && !isEmpty && visibleCount === 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Board width is driven by the seven fixed-width columns, so we only need to
    // (re)attach when the board appears — not on every card-list change.
    const sync = () => {
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(Math.ceil(el.scrollLeft + el.clientWidth) < el.scrollWidth - 4);
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      el.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [loading, isEmpty, isFilteredEmpty, visibleCount]);

  const scrollByColumn = (direction: 1 | -1) => {
    scrollRef.current?.scrollBy({ left: direction * 320, behavior: 'smooth' });
  };

  const scrollToColumn = (status: ApplicationStatus) => {
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-column="${status}"]`)
      ?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    // In a filtered view the visible indices differ from the authoritative
    // column positions, so reordering is disabled (grips are disabled too).
    if (isFilterActive) return;
    const plan = planMove(columns, String(active.id), String(over.id));
    if (!plan) return;

    // Optimistic update. If the server rejects the move we re-load authoritative
    // state from the server rather than reverting to a captured snapshot, which
    // could be stale if another move/refresh landed in the meantime.
    setColumns(plan.next);
    updateApplication(String(active.id), { status: plan.status, position: plan.position }).catch(
      async () => {
        // Re-sync authoritative state, THEN show a generic failure message:
        // load() clears the error on success, so set it afterwards to keep it
        // visible. Never echo raw backend error text (it could leak secrets).
        await load();
        setError(t('tracker.errors.moveFailed'));
      }
    );
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(id)) nextSet.delete(id);
      else nextSet.add(id);
      return nextSet;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkMove = async (status: ApplicationStatus) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      await bulkUpdateStatus(ids, status);
      clearSelection();
      await load();
    } catch {
      setError(t('tracker.errors.moveFailed'));
    }
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      await bulkDeleteApplications(ids);
      clearSelection();
      await load();
    } catch {
      setError(t('tracker.errors.deleteFailed'));
    }
  };

  const showScrollControls = visibleCount > 0 && (canScrollLeft || canScrollRight);

  return (
    <div className="flex w-full flex-col lg:min-h-0 lg:flex-1">
      <header className="flex shrink-0 flex-col gap-6 border-b border-border px-4 py-6 md:px-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-serif text-4xl font-bold leading-tight tracking-tight text-ink md:text-5xl">
            {t('tracker.title')}
          </h1>
          <p className="mt-2 max-w-xl font-sans text-sm leading-6 text-ink-soft md:text-base">
            {t('tracker.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:justify-end">
          <Button
            variant="outline"
            onClick={() => setManageOpen(true)}
            className="order-2 min-h-11 flex-1 sm:flex-none md:order-1 lg:min-h-10"
          >
            <Settings aria-hidden="true" className="h-4 w-4" />
            {t('tracker.manage')}
          </Button>
          {showScrollControls && (
            <div className="order-3 flex items-center md:order-2">
              <button
                type="button"
                aria-label={t('tracker.scroll.prev')}
                onClick={() => scrollByColumn(-1)}
                disabled={!canScrollLeft}
                className="flex h-11 w-11 items-center justify-center border border-border bg-background text-ink shadow-sw-xs hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-secondary hover:shadow-none focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-30 lg:h-10 lg:w-10"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={t('tracker.scroll.next')}
                onClick={() => scrollByColumn(1)}
                disabled={!canScrollRight}
                className="-ml-px flex h-11 w-11 items-center justify-center border border-border bg-background text-ink shadow-sw-xs hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-secondary hover:shadow-none focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-30 lg:h-10 lg:w-10"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )}
          <Button
            onClick={() => setManualAddOpen(true)}
            className="order-1 min-h-11 w-full sm:w-auto md:order-3 lg:min-h-10"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('tracker.addApplication')}
          </Button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-3 font-mono text-xs uppercase tracking-wide text-destructive-strong md:px-8"
        >
          <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-destructive" />
          {error}
        </div>
      )}

      {isFilterActive && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-paper-tint px-4 py-3 md:px-8">
          <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-wide text-ink">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
            {t('tracker.filter.banner')}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/tracker')}
            className="min-h-11 sm:min-h-8"
          >
            {t('tracker.filter.clear')}
          </Button>
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="shrink-0 border-b border-border bg-paper-tint px-4 py-3 md:px-8">
          <BulkActionBar
            selectedCount={selectedIds.size}
            onMove={handleBulkMove}
            onDelete={handleBulkDelete}
            onClear={clearSelection}
          />
        </div>
      )}

      {/* Board — flexes to fill the remaining canvas height; columns scroll
          horizontally as a group and vertically within each stage. */}
      <div className="flex flex-col lg:min-h-0 lg:flex-1">
        {loading ? (
          <div
            role="status"
            className="flex flex-1 items-center gap-3 px-4 py-8 font-mono text-xs uppercase tracking-wide text-ink-soft md:px-8"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
            {t('common.loading')}
          </div>
        ) : isEmpty ? (
          <div className="flex flex-1 flex-col px-4 py-12 md:px-8 md:py-16">
            <div className="max-w-xl border-t border-border pt-6">
              <p className="font-serif text-2xl font-bold leading-tight text-ink md:text-3xl">
                {t('tracker.empty.title')}
              </p>
              <p className="mt-3 max-w-lg font-sans text-sm leading-6 text-ink-soft">
                {t('tracker.empty.description')}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => setManualAddOpen(true)}
                  className="min-h-11"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {t('tracker.addApplication')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => router.push('/dashboard')}
                  className="min-h-11"
                >
                  {t('tracker.empty.goDashboard')}
                </Button>
              </div>
            </div>
          </div>
        ) : isFilteredEmpty ? (
          <div className="flex flex-1 flex-col px-4 py-12 md:px-8 md:py-16">
            <div className="max-w-xl border-t border-primary pt-6">
              <p className="font-serif text-2xl font-bold leading-tight text-ink md:text-3xl">
                {t('tracker.filter.emptyTitle')}
              </p>
              <p className="mt-3 max-w-lg font-sans text-sm leading-6 text-ink-soft">
                {t('tracker.filter.emptyDescription')}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => setManualAddOpen(true)}
                  className="min-h-11"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {t('tracker.addApplication')}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragEnd={handleDragEnd}
          >
            <div ref={scrollRef} className="flex overflow-x-auto lg:min-h-0 lg:flex-1">
              {visibleStatuses.map((status, index) => (
                <div
                  key={status}
                  data-column={status}
                  className={`flex w-80 shrink-0 ${
                    index < visibleStatuses.length - 1 ? 'border-r border-border' : ''
                  }`}
                >
                  <KanbanColumn
                    status={status}
                    applications={displayColumns[status]}
                    selectedIds={selectedIds}
                    sharedResumeIds={sharedResumeIds}
                    onToggleSelect={toggleSelect}
                    onOpen={setOpenCardId}
                    dragDisabled={isFilterActive}
                  />
                </div>
              ))}
            </div>
          </DndContext>
        )}
      </div>

      {/* Stage rail — an always-visible map of every stage (with counts) so
          off-screen sections are never lost; click a stage to jump to it. */}
      {visibleCount > 0 && (
        <nav
          aria-label={t('tracker.title')}
          className="shrink-0 overflow-x-auto border-t border-border bg-paper-tint px-4 py-3 md:px-8"
        >
          <div className="flex min-w-max items-center gap-4">
            {canScrollRight && (
              <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wide text-primary-strong">
                {t('tracker.scroll.hint')}
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
            )}
            <div className="flex items-stretch border border-border bg-background shadow-sw-xs">
              {visibleStatuses.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => scrollToColumn(status)}
                  className="flex min-h-11 shrink-0 items-center gap-2 border-r border-border px-3 py-2 font-mono text-[11px] uppercase tracking-wide text-ink last:border-r-0 hover:bg-secondary focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:min-h-9"
                >
                  {t(`tracker.columns.${status}`)}
                  <span className="font-bold tabular-nums text-ink-soft">
                    {displayColumns[status].length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </nav>
      )}

      <CardDetailModal
        applicationId={openCardId}
        open={openCardId !== null}
        onOpenChange={(open) => {
          if (!open) setOpenCardId(null);
        }}
        onUpdated={load}
      />

      <ManualAddApplicationDialog
        open={manualAddOpen}
        onOpenChange={setManualAddOpen}
        onCreated={load}
      />

      <ManageColumnsDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        hiddenStatuses={hiddenStatuses}
        onToggle={handleToggleStatus}
      />
    </div>
  );
}
