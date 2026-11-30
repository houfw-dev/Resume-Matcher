'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface Tab {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface RetroTabsProps {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  className?: string;
  /** Anchor navigation keeps button/nav semantics instead of impersonating tabs. */
  navigation?: boolean;
  /** Optional tabpanel controlled by every tab in a single-view workspace. */
  panelId?: string;
}

/** Swiss tabs with roving focus and familiar arrow/Home/End keyboard controls. */
export const RetroTabs: React.FC<RetroTabsProps> = ({
  tabs,
  activeTab,
  onTabChange,
  className,
  navigation = false,
  panelId,
}) => {
  const baseId = React.useId();
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const activeEnabled = tabs.some((tab) => tab.id === activeTab && !tab.disabled);
  const firstEnabledIndex = tabs.findIndex((tab) => !tab.disabled);

  const moveFocus = (index: number, direction?: 1 | -1) => {
    if (tabs.length === 0) return;
    const step = direction ?? (index < 0 ? -1 : 1);
    let nextIndex = index;
    for (let count = 0; count < tabs.length; count += 1) {
      const normalizedIndex = (nextIndex + tabs.length) % tabs.length;
      const tab = tabs[normalizedIndex];
      if (tab && !tab.disabled) {
        buttonRefs.current[normalizedIndex]?.focus();
        onTabChange(tab.id);
        return;
      }
      nextIndex += step;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (navigation) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(index + 1, 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(index - 1, -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(0, 1);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(tabs.length - 1, -1);
    }
  };

  return (
    <div
      role={navigation ? undefined : 'tablist'}
      className={cn('flex gap-0 overflow-x-auto border-b border-border', className)}
    >
      {tabs.map((tab, index) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            id={panelId ? `${panelId}-tab-${tab.id}` : `${baseId}-${tab.id}`}
            type="button"
            role={navigation ? undefined : 'tab'}
            aria-selected={navigation ? undefined : isActive}
            aria-current={navigation && isActive ? 'location' : undefined}
            aria-controls={navigation ? undefined : panelId}
            tabIndex={
              navigation ||
              (isActive && !tab.disabled) ||
              (!activeEnabled && index === firstEnabledIndex)
                ? 0
                : -1
            }
            disabled={tab.disabled}
            onClick={() => !tab.disabled && onTabChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'min-h-11 shrink-0 border-r border-border px-4 font-mono text-xs font-bold uppercase tracking-wider',
              'focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-primary',
              'last:border-r-0 disabled:cursor-not-allowed disabled:opacity-40',
              isActive
                ? 'bg-primary text-white'
                : 'bg-background text-ink-soft hover:bg-secondary hover:text-ink'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};
