import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RetroTabs, type Tab } from '@/components/ui/retro-tabs';

const tabs: Tab[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta', disabled: true },
  { id: 'c', label: 'Gamma' },
  { id: 'd', label: 'Delta', disabled: true },
];

function TabsHarness() {
  const [active, setActive] = useState('a');
  return (
    <>
      <RetroTabs tabs={tabs} activeTab={active} onTabChange={setActive} panelId="documents" />
      <div id="documents" role="tabpanel">
        Active panel
      </div>
    </>
  );
}

describe('RetroTabs', () => {
  it('uses tab semantics, roving focus and arrow keys that skip disabled tabs', () => {
    render(<TabsHarness />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    expect(alpha).toHaveAttribute('aria-selected', 'true');
    expect(alpha).toHaveAttribute('aria-controls', 'documents');

    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    const gamma = screen.getByRole('tab', { name: 'Gamma' });
    expect(gamma).toHaveAttribute('aria-selected', 'true');
    expect(gamma).toHaveFocus();
    expect(alpha).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(gamma, { key: 'Home' });
    expect(alpha).toHaveFocus();
    expect(alpha).toHaveAttribute('aria-selected', 'true');
    // End must skip a disabled final item and choose the last enabled tab.
    fireEvent.keyDown(alpha, { key: 'End' });
    expect(gamma).toHaveFocus();
    expect(gamma).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(gamma, { key: 'ArrowLeft' });
    expect(alpha).toHaveFocus();
    fireEvent.keyDown(alpha, { key: 'ArrowLeft' });
    expect(gamma).toHaveFocus();
  });

  it('keeps a keyboard dock when the restored active tab is disabled', () => {
    const onTabChange = vi.fn();
    render(<RetroTabs tabs={tabs} activeTab="b" onTabChange={onTabChange} />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    expect(alpha).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Beta' })).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    expect(onTabChange).toHaveBeenCalledWith('c');
  });

  it('keeps anchor navigation as ordinary buttons with current-location semantics', () => {
    const onTabChange = vi.fn();
    render(<RetroTabs navigation tabs={tabs} activeTab="a" onTabChange={onTabChange} />);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    const alpha = screen.getByRole('button', { name: 'Alpha' });
    expect(alpha).toHaveAttribute('aria-current', 'location');
    expect(alpha).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    expect(onTabChange).not.toHaveBeenCalled();
    fireEvent.click(alpha);
    expect(onTabChange).toHaveBeenCalledWith('a');
  });
});
