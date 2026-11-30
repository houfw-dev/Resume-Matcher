'use client';

import React, { useState } from 'react';
import X from 'lucide-react/dist/esm/icons/x';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2';
import { Button } from '@/components/ui/button';
import { Dropdown } from '@/components/ui/dropdown';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useTranslations } from '@/lib/i18n';
import { APPLICATION_STATUS_ORDER, type ApplicationStatus } from '@/lib/api/tracker';

interface BulkActionBarProps {
  selectedCount: number;
  onMove: (status: ApplicationStatus) => void;
  onDelete: () => void;
  onClear: () => void;
}

export function BulkActionBar({ selectedCount, onMove, onDelete, onClear }: BulkActionBarProps) {
  const { t } = useTranslations();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const moveOptions = [
    { id: '', label: t('tracker.bulk.moveTo') },
    ...APPLICATION_STATUS_ORDER.map((status) => ({
      id: status,
      label: t(`tracker.columns.${status}`),
    })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex items-center gap-2 font-mono text-sm font-bold uppercase tracking-wide text-ink">
        <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
        {t('tracker.bulk.selected', { count: String(selectedCount) })}
      </span>

      <div className="w-full sm:w-52">
        <Dropdown
          options={moveOptions}
          value=""
          onChange={(value) => {
            if (value) onMove(value as ApplicationStatus);
          }}
        />
      </div>

      <Button
        variant="destructive"
        size="sm"
        onClick={() => setConfirmDelete(true)}
        className="min-h-11 sm:min-h-8"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        {t('common.delete')}
      </Button>

      <Button variant="outline" size="sm" onClick={onClear} className="min-h-11 sm:min-h-8">
        <X aria-hidden="true" className="h-4 w-4" />
        {t('tracker.bulk.clear')}
      </Button>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('tracker.bulk.deleteConfirmTitle')}
        description={t('tracker.bulk.deleteConfirmDescription', { count: String(selectedCount) })}
        confirmLabel={t('common.delete')}
        variant="warning"
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete();
        }}
      />
    </div>
  );
}
