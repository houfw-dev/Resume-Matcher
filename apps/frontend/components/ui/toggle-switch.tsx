'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Swiss International Style Toggle Switch Component
 *
 * Design Principles:
 * - Square corners (rounded-none on container, pill shape for toggle)
 * - High contrast states
 * - Clear label and description
 */

export interface ToggleSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  className,
}) => {
  const labelId = React.useId();

  const handleToggle = () => {
    if (!disabled) {
      onCheckedChange(!checked);
    }
  };

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 border-y border-black bg-background px-0 py-5',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      <div className="flex-1 mr-4">
        <div id={labelId} className="font-mono text-sm font-bold uppercase tracking-wider">
          {label}
        </div>
        {description && (
          <p
            id={`${labelId}-description`}
            className="mt-2 font-sans text-sm leading-6 text-ink-soft"
          >
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-describedby={description ? `${labelId}-description` : undefined}
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={handleToggle}
        className={cn(
          'relative inline-flex h-6 w-12 shrink-0 cursor-pointer items-center before:absolute before:-inset-2.5 before:content-[""]',
          'border-2 border-black transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
          'disabled:cursor-not-allowed',
          checked ? 'bg-primary' : 'bg-paper-tint'
        )}
      >
        <span
          className={cn(
            'pointer-events-none block h-4 w-4 bg-white border border-black',
            'transition-transform duration-200',
            checked ? 'translate-x-6' : 'translate-x-1'
          )}
        />
      </button>
    </div>
  );
};
