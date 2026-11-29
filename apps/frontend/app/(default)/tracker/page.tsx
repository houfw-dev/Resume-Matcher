'use client';

import { KanbanBoard } from '@/components/tracker/kanban-board';

export default function TrackerPage() {
  return (
    <main className="flex w-full flex-col bg-background lg:h-[calc(100dvh-72px)] lg:overflow-hidden">
      <KanbanBoard />
    </main>
  );
}
