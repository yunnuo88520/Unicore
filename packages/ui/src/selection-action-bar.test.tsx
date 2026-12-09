// Author: yunnuo <ymz@ebox.vip>
// Description: Floating selection bar behavior: count, clear, action descriptors and disabled states.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Archive, Trash2 } from 'lucide-react';
import { expect, it, vi } from 'vitest';
import { SelectionActionBar } from './selection-action-bar';

it('stays absent without a selection and renders the live count when active', () => {
  const empty = render(<SelectionActionBar count={0} onClear={() => {}} />);
  expect(empty.container).toBeEmptyDOMElement();
  empty.unmount();

  render(<SelectionActionBar count={3} onClear={() => {}} />);
  expect(screen.getByRole('region', { name: '批量操作' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('3');
  expect(screen.getByRole('status')).toHaveTextContent('项已选择');
});

it('clears selection and invokes feature actions through descriptors', async () => {
  const onClear = vi.fn();
  const onArchive = vi.fn();
  const onDelete = vi.fn();
  render(<SelectionActionBar count={2} onClear={onClear} actions={[
    { id: 'archive', label: '归档', icon: Archive, onSelect: onArchive },
    { id: 'delete', label: '删除选中项', icon: Trash2, variant: 'danger', onSelect: onDelete },
  ]} />);
  await userEvent.click(screen.getByRole('button', { name: '取消选择' }));
  await userEvent.click(screen.getByRole('button', { name: '归档' }));
  await userEvent.click(screen.getByRole('button', { name: '删除选中项' }));
  expect(onClear).toHaveBeenCalledOnce();
  expect(onArchive).toHaveBeenCalledOnce();
  expect(onDelete).toHaveBeenCalledOnce();
});

it('supports visible labels and host extra controls', () => {
  render(<SelectionActionBar count={1} onClear={() => {}} actions={[{ id: 'open', label: '打开详情', showLabel: true, onSelect: () => {} }]} extra={<button type="button">更多</button>} />);
  expect(screen.getByRole('button', { name: '打开详情' })).toHaveTextContent('打开详情');
  expect(screen.getByRole('button', { name: '更多' })).toBeInTheDocument();
});

it('disables every control while the host batch mutation is busy', () => {
  render(<SelectionActionBar count={1} busy onClear={() => {}} actions={[{ id: 'delete', label: '删除选中项', pending: true, onSelect: () => {} }]} />);
  expect(screen.getByRole('button', { name: '取消选择' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '删除选中项' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '删除选中项' })).toHaveAttribute('aria-busy', 'true');
});

it('aligns content with the shell navigation space when requested', () => {
  const { container, rerender } = render(<SelectionActionBar count={1} onClear={() => {}} align="content" />);
  const layer = container.querySelector('[data-slot="selection-action-bar-layer"]');
  expect(layer?.getAttribute('style')).toContain('--shell-navigation-space');
  expect(layer?.getAttribute('style')).toContain('padding-inline-start');
  rerender(<SelectionActionBar count={1} onClear={() => {}} />);
  expect(layer?.getAttribute('style') ?? '').not.toContain('--shell-navigation-space');
});
