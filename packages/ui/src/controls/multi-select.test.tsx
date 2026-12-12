// Author: yunnuo <ymz@ebox.vip>
// Description: Multi-choice keyboard selection never submits a parent form and preserves values through filtering.
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MultiSelect } from './multi-select';

it('searches and selects multiple options with the keyboard without submitting the form', async () => {
  const submit = vi.fn(event => event.preventDefault());
  function Demo() {
    const [value, setValue] = useState(['first']);
    return <form onSubmit={submit}><MultiSelect label="Roles" value={value} onValueChange={setValue} options={[{ value: 'first', label: 'First' }, { value: 'second', label: 'Second' }, { value: 'blocked', label: 'Blocked', disabled: true }]} /><button type="submit">Save</button></form>;
  }
  render(<Demo />);
  const trigger = screen.getByRole('combobox', { name: 'Roles' });
  trigger.focus();
  await userEvent.keyboard('{ArrowDown}');
  const search = screen.getByRole('textbox', { name: /Search options|搜索选项/ });
  expect(search).toHaveFocus();
  await userEvent.type(search, 'Second');
  await userEvent.keyboard('{Enter}');
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByRole('option', { name: 'Second' })).toHaveAttribute('aria-selected', 'false');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByRole('option', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveTextContent('First');
  expect(trigger).toHaveTextContent('Second');
  expect(submit).not.toHaveBeenCalled();
});

it('keeps disabled items unassignable and allows an explicit clear', async () => {
  const change = vi.fn();
  render(<MultiSelect label="Positions" value={['first']} onValueChange={change} options={[{ value: 'first', label: 'First' }, { value: 'blocked', label: 'Blocked', disabled: true }]} />);
  await userEvent.click(screen.getByRole('combobox'));
  await userEvent.click(screen.getByRole('option', { name: 'Blocked' }));
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Clear selection|清除选择/ }));
  expect(change).toHaveBeenCalledWith([]);
});

it('shows failed loading with a retry and leaves the saved selection intact', async () => {
  const retry = vi.fn(); const change = vi.fn();
  render(<MultiSelect label="Roles" value={['retained']} options={[{ value: 'retained', label: 'Retained' }]} onValueChange={change} error="Directory unavailable" onRetry={retry} />);
  await userEvent.click(screen.getByRole('combobox'));
  expect(screen.getByRole('alert')).toHaveTextContent('Directory unavailable');
  await userEvent.click(screen.getByRole('button', { name: /Retry|重试/ }));
  expect(retry).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
});
