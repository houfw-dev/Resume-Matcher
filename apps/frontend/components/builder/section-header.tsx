'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Trash2, Eye, EyeOff, Pencil, Check, X, Lock, Wand2 } from 'lucide-react';
import type { SectionMeta } from '@/components/dashboard/resume-component';
import { useTranslations } from '@/lib/i18n';

interface SectionHeaderProps {
  section: SectionMeta;
  onRename?: (newName: string) => void;
  /** Return a localized error string when the name is invalid, null otherwise. */
  validateName?: (name: string) => string | null;
  onDelete: () => void;
  onToggleVisibility: () => void;
  canDelete: boolean;
  /**
   * Built-in blocks are always listed in the builder: their visibility is
   * locked on, so the eye toggle is not rendered (empty optional blocks are
   * hidden downstream at render/save time instead of by the user).
   */
  visibilityLocked?: boolean;
  /** When provided, shows an "AI fine-tune this module" button. */
  onFineTune?: () => void;
  children?: React.ReactNode;
}

/**
 * SectionHeader Component
 *
 * Provides controls for section management:
 * - Custom-section rename (default block titles are locked)
 * - Delete button with confirmation (custom) / hide (default)
 * - Visibility toggle
 *
 * Section ORDER is fixed by the canonical ordering rule — no reorder
 * controls are rendered.
 */
export const SectionHeader: React.FC<SectionHeaderProps> = ({
  section,
  onRename,
  validateName,
  onDelete,
  onToggleVisibility,
  canDelete,
  visibilityLocked = false,
  onFineTune,
  children,
}) => {
  const { t } = useTranslations();
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState(section.displayName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleStartEdit = () => {
    setEditedName(section.displayName);
    setNameError(null);
    setIsEditing(true);
  };

  const handleNameChange = (value: string) => {
    setEditedName(value);
    setNameError(validateName ? validateName(value) : null);
  };

  const canSave = editedName.trim().length > 0 && !nameError;

  const handleSaveEdit = () => {
    if (!canSave || !onRename) return;
    onRename(editedName.trim());
    setIsEditing(false);
  };

  const handleCancelEdit = () => {
    setEditedName(section.displayName);
    setNameError(null);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && canSave) {
      handleSaveEdit();
    } else if (e.key === 'Escape') {
      handleCancelEdit();
    }
  };

  // Reset edit state when the section is renamed elsewhere / remounted.
  useEffect(() => {
    if (!isEditing) setEditedName(section.displayName);
  }, [section.displayName, isEditing]);

  const handleDeleteClick = () => {
    if (section.isDefault) {
      // For default sections, just toggle visibility
      onToggleVisibility();
    } else {
      // For custom sections, show confirmation
      setShowDeleteConfirm(true);
    }
  };

  const isPersonalInfo = section.id === 'personalInfo';
  const isHidden = !section.isVisible;
  const titleLocked = section.isDefault;

  return (
    <div
      className={`space-y-0 border p-6 bg-card shadow-sw-default ${
        isHidden ? 'border-dashed border-steel-grey opacity-60' : 'border-border'
      }`}
    >
      {/* Section Header */}
      <div className="flex justify-between items-center border-b border-border pb-2 mb-4">
        {/* Section Name (custom sections editable; defaults locked) */}
        <div className="flex items-center gap-2">
          {isEditing ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1">
                <Input
                  value={editedName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="h-8 w-48 rounded-xl border-border font-serif text-lg font-bold"
                  autoFocus
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-success-strong hover:text-success-strong hover:bg-success/10"
                  onClick={handleSaveEdit}
                  disabled={!canSave}
                  aria-label={t('common.save')}
                  title={t('common.save')}
                >
                  <Check className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-steel-grey hover:text-ink-soft hover:bg-paper-tint"
                  onClick={handleCancelEdit}
                  aria-label={t('common.cancel')}
                  title={t('common.cancel')}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
              {nameError && (
                <p className="font-mono text-xs text-destructive-strong">{nameError}</p>
              )}
            </div>
          ) : (
            <>
              <h3 className="font-serif text-xl font-bold">{section.displayName}</h3>
              {titleLocked ? (
                <span
                  role="img"
                  aria-label={t('builder.sectionHeader.titleLocked')}
                  title={t('builder.sectionHeader.titleLocked')}
                  className="inline-flex text-steel-grey"
                >
                  <Lock className="w-3 h-3" />
                </span>
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  // Visible 24×24 (matches the small inline pencil aesthetic
                  // next to the section title), but the touch area is
                  // extended to 44×44 via -inset-[10px] to meet WCAG 2.5.8.
                  className="h-6 w-6 text-steel-grey hover:text-ink-soft before:-inset-[10px]"
                  onClick={handleStartEdit}
                  aria-label={t('builder.sectionHeader.renameSection')}
                  title={t('builder.sectionHeader.renameSection')}
                >
                  <Pencil className="w-3 h-3" />
                </Button>
              )}
              {!section.isDefault && (
                <span className="font-mono text-[10px] uppercase tracking-wider text-steel-grey bg-paper-tint px-1.5 py-0.5 border border-paper-tint">
                  {t('builder.sectionHeader.customTag')}
                </span>
              )}
              {isHidden && (
                <span className="font-mono text-[10px] uppercase tracking-wider text-warning-strong bg-card px-1.5 py-0.5 border border-warning">
                  {t('builder.sectionHeader.hiddenFromPdfTag')}
                </span>
              )}
            </>
          )}
        </div>

        {/* Section Controls */}
        <div className="flex items-center gap-1">
          {onFineTune && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-primary-strong hover:text-blue-800"
              onClick={onFineTune}
              aria-label={t('fineTune.sectionButtonLabel')}
              title={t('fineTune.sectionButtonLabel')}
            >
              <Wand2 className="w-4 h-4" />
            </Button>
          )}

          {/* Visibility Toggle. The parent container already applies
              opacity-60 when hidden (line above), which carries the visual
              "faded" cue for the hidden state. Built-in blocks lock
              visibility on — the builder always lists them. */}
          {!isPersonalInfo && !visibilityLocked && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-steel-grey"
              onClick={onToggleVisibility}
              aria-label={
                section.isVisible
                  ? t('builder.sectionHeader.hideSection')
                  : t('builder.sectionHeader.showSection')
              }
              aria-pressed={!section.isVisible}
              title={
                section.isVisible
                  ? t('builder.sectionHeader.hideSection')
                  : t('builder.sectionHeader.showSection')
              }
            >
              {section.isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </Button>
          )}

          {/* Delete / Hide */}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive-strong hover:text-destructive-strong hover:bg-destructive/10"
              onClick={handleDeleteClick}
              aria-label={
                section.isDefault
                  ? section.isVisible
                    ? t('builder.sectionHeader.hideSection')
                    : t('builder.sectionHeader.showSection')
                  : t('builder.sectionHeader.deleteSection')
              }
              title={
                section.isDefault
                  ? section.isVisible
                    ? t('builder.sectionHeader.hideSection')
                    : t('builder.sectionHeader.showSection')
                  : t('builder.sectionHeader.deleteSection')
              }
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Section Content */}
      {children}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={t('builder.sectionHeader.deleteTitle')}
        description={t('builder.sectionHeader.deleteDescription', { name: section.displayName })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        variant="danger"
        onConfirm={onDelete}
      />
    </div>
  );
};
