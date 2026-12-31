// Author: yunnuo <ymz@ebox.vip>
// Description: SimpleSelect exposes the label and placeholder through aria semantics.
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SimpleSelect } from './select';

it('renders the trigger with localized label and current selection', () => {
  render(<SimpleSelect label="存储类型" placeholder="请选择" value="local" onChange={() => {}} options={[{ value: 'local', label: '本地磁盘' }]} />);
  const trigger = screen.getByRole('combobox');
  expect(trigger).toHaveAccessibleName('存储类型');
  expect(trigger).toHaveTextContent('本地磁盘');
  expect(trigger).toHaveClass('border-line-strong', 'bg-surface');
  expect(trigger).toHaveClass('h-9');
});

it('keeps field labeling, required state and help when a large option set becomes searchable', () => {
  render(<><span id="choice-label">Recipient</span><p id="choice-help">Select a delivery address</p><SimpleSelect
    value="" onChange={() => {}} placeholder="Select recipient" aria-labelledby="choice-label" aria-describedby="choice-help" aria-required="true"
    options={Array.from({ length: 21 }, (_, i) => ({ value: String(i), label: `Recipient ${i}` }))}
  /></>);
  const control = screen.getByRole('combobox', { name: 'Recipient' });
  expect(control).toHaveAttribute('placeholder', 'Select recipient');
  expect(control).toHaveAttribute('aria-required', 'true');
  expect(control).toHaveAccessibleDescription('Select a delivery address');
  expect(control).toHaveClass('h-9');
});

it('disabled trigger cannot be opened', () => {
  render(<SimpleSelect label="状态" value="on" disabled onChange={() => {}} options={[{ value: 'on', label: '开启' }]} />);
  expect(screen.getByRole('combobox')).toBeDisabled();
});

it('supports inline auto-width variant for toolbars', () => {
  render(<SimpleSelect label="筛选" width="auto" value="all" onChange={() => {}} options={[{ value: 'all', label: '全部类型' }]} />);
  const trigger = screen.getByRole('combobox');
  expect(trigger).toHaveClass('w-auto');
  expect(trigger).not.toHaveClass('w-full');
});
