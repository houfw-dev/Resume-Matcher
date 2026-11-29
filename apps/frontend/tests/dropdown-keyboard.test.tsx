import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dropdown } from '@/components/ui/dropdown';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({ t: (key: string) => key, locale: 'en' }),
}));

const options = [
  { id: 'a', label: 'Alpha', description: 'First option' },
  { id: 'b', label: 'Beta', description: 'Second option' },
  { id: 'c', label: 'Gamma', description: 'Third option' },
];

function renderDropdown(onChange = vi.fn()) {
  render(<Dropdown label="Choose" options={options} value="a" onChange={onChange} />);
  return onChange;
}

describe('Dropdown keyboard interaction', () => {
  it('opens with ArrowDown, supports Home/End and commits with Enter', () => {
    const onChange = renderDropdown();
    const trigger = screen.getByRole('button', { name: 'Choose' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });

    const menu = screen.getByRole('menu', { name: 'Choose' });
    expect(screen.getByRole('menuitemradio', { name: /Alpha/ })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'End' });
    const gamma = screen.getByRole('menuitemradio', { name: /Gamma/ });
    expect(gamma).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(screen.getByRole('menuitemradio', { name: /Alpha/ })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    const beta = screen.getByRole('menuitemradio', { name: /Beta/ });
    fireEvent.keyDown(beta, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on Escape without changing the selection and restores trigger focus', () => {
    const onChange = renderDropdown();
    const trigger = screen.getByRole('button', { name: 'Choose' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('does not close a parent dialog when Escape dismisses the menu', () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Dialog</DialogTitle>
          <Dropdown label="Choose" options={options} value="a" onChange={vi.fn()} />
        </DialogContent>
      </Dialog>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('does not open while disabled', () => {
    render(<Dropdown label="Choose" options={options} value="a" onChange={vi.fn()} disabled />);
    const trigger = screen.getByRole('button', { name: 'Choose' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
