'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down';
import { useTranslations } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface DropdownOption {
  id: string;
  label: string;
  description?: string;
}

interface DropdownProps {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Dropdown({
  options,
  value,
  onChange,
  label,
  description,
  disabled = false,
  className = '',
}: DropdownProps) {
  const { t } = useTranslations();
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();
  const selectedOption = options.find((option) => option.id === value);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value)
  );

  const openMenu = (index = selectedIndex) => {
    if (disabled || options.length === 0) {
      setIsOpen(false);
      return;
    }
    setActiveIndex(Math.min(Math.max(index, 0), options.length - 1));
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, isOpen]);

  const selectOption = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.id);
    closeMenu(true);
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      // A menu inside a modal owns this Escape; never close the parent dialog.
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`} ref={containerRef}>
      {label && (
        <span className="block font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
          {label}
        </span>
      )}
      {description && <p className="font-sans text-sm leading-6 text-ink-soft">{description}</p>}

      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => (isOpen ? closeMenu() : openMenu())}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              openMenu(event.key === 'ArrowUp' ? options.length - 1 : selectedIndex);
            }
          }}
          disabled={disabled}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-controls={isOpen ? menuId : undefined}
          aria-label={label}
          className="flex min-h-14 w-full items-center justify-between border border-border bg-background px-4 py-3 text-left font-mono text-sm shadow-sw-sm transition-[transform,box-shadow] duration-150 hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="min-w-0 flex-1">
            {selectedOption ? (
              <>
                <span className="block truncate font-bold text-ink">{selectedOption.label}</span>
                {selectedOption.description && (
                  <span className="mt-1 block truncate font-sans text-xs font-normal text-ink-soft">
                    {selectedOption.description}
                  </span>
                )}
              </>
            ) : (
              <span className="text-steel-grey">{t('common.selectOption')}</span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'ml-3 h-4 w-4 shrink-0 transition-transform duration-150',
              isOpen && 'rotate-180'
            )}
          />
        </button>

        {isOpen && (
          <div
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={handleMenuKeyDown}
            className="absolute left-0 right-0 top-full z-50 mt-1 border border-border bg-background shadow-sw-default"
          >
            <div className="max-h-64 overflow-y-auto">
              {options.map((option, index) => (
                <button
                  key={option.id}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={option.id === value}
                  tabIndex={index === activeIndex ? 0 : -1}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => selectOption(index)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selectOption(index);
                    }
                  }}
                  className={cn(
                    'flex min-h-12 w-full items-start justify-between gap-3 border-b border-border px-4 py-3 text-left font-mono last:border-b-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-primary',
                    index === activeIndex ? 'bg-secondary' : 'bg-background',
                    option.id === value && 'text-primary-strong'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{option.label}</span>
                    {option.description && (
                      <span className="mt-1 block font-sans text-xs leading-5 text-ink-soft">
                        {option.description}
                      </span>
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1 h-3 w-3 shrink-0 border border-border',
                      option.id === value ? 'bg-primary' : 'bg-transparent'
                    )}
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
