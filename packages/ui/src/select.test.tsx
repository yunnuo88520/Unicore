// Author: yunnuo <ymz@ebox.vip>
// Description: SimpleSelect exposes the label and placeholder through aria semantics.
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SimpleSelect } from './select';
import userEvent from '@testing-library/user-event';
import { MultiSelect } from './controls/multi-select';
import { DatePicker } from './calendar/date-picker';
import { Cascader } from './controls/advanced-fields';

it('insets the clear action beside the arrow after automatic combobox conversion', () => {
  const options = Array.from({ length: 21 }, (_, i) => ({ label: `Item ${i}`, value: String(i) }));
  render(<SimpleSelect value="1" onChange={() => {}} options={options} />);
  expect(screen.getByRole('button')).toHaveClass('inset-y-1', 'end-8');
  expect(screen.getByRole('combobox').parentElement?.querySelector('svg.lucide-chevron-down')).toBeTruthy();
});

it('keeps read-only triggers focusable without opening or accepting typeahead', async () => {
  const user = userEvent.setup();
  const options = [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }];
  const fail = () => { throw Error('unexpected edit'); };
  const { container } = render(<><SimpleSelect readOnly value="a" options={options} onChange={fail} />
    <SimpleSelect readOnly value="a" options={options} presentation="combobox" onChange={fail} />
    <MultiSelect readOnly label="Multi" value={[]} options={options} onValueChange={fail} />
    <Cascader readOnly label="Path" options={options} onValueChange={fail} /><DatePicker readOnly onChange={fail} /></>);
  const controls = container.querySelectorAll<HTMLElement>('[aria-readonly=true]');
  expect(controls).toHaveLength(5);
  for (const trigger of controls) {
    await user.click(trigger); expect(trigger).toHaveFocus();
    await user.keyboard('b{ArrowDown}{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveClass('aria-readonly:bg-surface-hover', 'aria-expanded:ring-focus/15');
  }
});

it('renders the trigger with localized label and current selection', () => {
  render(<SimpleSelect label="存储类型" placeholder="请选择" value="local" onChange={() => {}} options={[{ value: 'local', label: '本地磁盘' }]} />);
  const trigger = screen.getByRole('combobox');
  expect(trigger).toHaveAccessibleName('存储类型');
  expect(trigger).toHaveTextContent('本地磁盘');
  expect(trigger).toHaveClass('border-line-strong', 'bg-surface', 'focus-visible:border-focus', 'focus-visible:ring-focus/15');
});

it('disabled trigger cannot be opened', () => {
  render(<SimpleSelect label="状态" value="on" disabled onChange={() => {}} options={[{ value: 'on', label: '开启' }]} />);
  expect(screen.getByRole('combobox')).toBeDisabled();
});

it('keeps the external name and placeholder when a long list becomes searchable', () => {
  const options = Array.from({ length: 21 }, (_, i) => ({ label: `Item ${i}`, value: String(i) }));
  render(<><span id="item-label">Item</span><SimpleSelect aria-labelledby="item-label" placeholder="Find an item" value="" onChange={() => {}} options={options} /></>);
  expect(screen.getByRole('combobox', { name: 'Item' })).toHaveAttribute('placeholder', 'Find an item');
});

it('supports inline auto-width variant for toolbars', () => {
  render(<SimpleSelect label="筛选" width="auto" value="all" onChange={() => {}} options={[{ value: 'all', label: '全部类型' }]} />);
  const trigger = screen.getByRole('combobox');
  expect(trigger).toHaveClass('w-auto');
  expect(trigger).not.toHaveClass('w-full');
});
