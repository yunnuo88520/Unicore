// Author: yunnuo <ymz@ebox.vip>
// Description: Shared table selection semantics: selectable rows, indeterminate headers, persistence and the floating bar.
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createColumnHelper, type ColumnDef, tableFeatures, useTable } from '@tanstack/react-table';
import { expect, it, vi } from 'vitest';
import { DataTable, selectionDeleteAction, useDataTableSelection } from './index';

type Row = { id: string; name: string; locked?: boolean };
const features = tableFeatures({});
const helper = createColumnHelper<typeof features, Row>();
const ROWS: Row[] = [
  { id: 'a', name: 'alpha' },
  { id: 'b', name: 'beta' },
  { id: 'c', name: 'locked', locked: true },
];
const labels = { selectAll: '选择本页可用行', selectRow: (row: Row) => `选择 ${row.name}` };

it('selects only eligible rows and reports partial state', () => {
  const { result } = renderHook(() => useDataTableSelection(features, {
    rows: ROWS,
    getKey: row => row.id,
    isSelectable: row => !row.locked,
    labels,
  }));
  act(() => result.current.selectAll(true));
  expect(result.current.selected.map(row => row.id)).toEqual(['a', 'b']);
  expect(result.current.count).toBe(2);
  expect(result.current.allSelected).toBe(true);
  expect(result.current.someSelected).toBe(false);
  act(() => result.current.toggle(ROWS[0], false));
  expect(result.current.count).toBe(1);
  expect(result.current.allSelected).toBe(false);
  expect(result.current.someSelected).toBe(true);
  act(() => result.current.toggle(ROWS[2], true));
  expect(result.current.isSelected('c')).toBe(false);
  act(() => result.current.clear());
  expect(result.current.count).toBe(0);
});

it('retains selected records across page changes until the host clears them', () => {
  const first = ROWS.slice(0, 2);
  const second = ROWS.slice(2);
  const { result, rerender } = renderHook(({ rows }) => useDataTableSelection(features, {
    rows,
    getKey: row => row.id,
    isSelectable: row => !row.locked,
    labels,
  }), { initialProps: { rows: first } });
  act(() => result.current.selectAll(true));
  expect(result.current.count).toBe(2);
  rerender({ rows: second });
  expect(result.current.count).toBe(2);
  act(() => result.current.selectAll(false));
  expect(result.current.count).toBe(2);
  act(() => result.current.clear());
  expect(result.current.count).toBe(0);
});

function SelectionHarness({ onDelete }: { onDelete: () => void }) {
  const selection = useDataTableSelection(features, {
    rows: ROWS,
    getKey: row => row.id,
    isSelectable: row => !row.locked,
    labels,
  });
  const columns: ColumnDef<typeof features, Row, unknown>[] = [
    selection.column,
    helper.accessor('name', { header: () => '名称', cell: info => info.getValue() }) as unknown as ColumnDef<typeof features, Row, unknown>,
  ];
  const table = useTable({ features, columns, data: ROWS });
  return <DataTable table={table} selection={{
    ...selection.selection,
    actions: [selectionDeleteAction({ label: '删除选中项', onSelect: onDelete })],
  }} />;
}

it('binds the shared bar to the selection column and highlights selected rows', async () => {
  const onDelete = vi.fn();
  render(<SelectionHarness onDelete={onDelete} />);
  expect(screen.queryByRole('region', { name: '批量操作' })).not.toBeInTheDocument();
  const selectAll = screen.getByRole('checkbox', { name: '选择本页可用行' });
  await userEvent.click(selectAll);
  expect(screen.getByRole('status')).toHaveTextContent('2');
  expect(screen.getByRole('checkbox', { name: '选择 locked' })).toBeDisabled();
  expect(screen.getByRole('cell', { name: 'alpha' }).closest('tr')).toHaveAttribute('data-state', 'selected');
  expect(screen.getByRole('cell', { name: 'locked' }).closest('tr')).not.toHaveAttribute('data-state');
  const bar = screen.getByRole('region', { name: '批量操作' });
  expect(bar.closest('table')).toBeNull();
  expect(screen.getByRole('checkbox', { name: '选择本页可用行' })).toHaveAttribute('aria-checked', 'true');
  await userEvent.click(screen.getByRole('checkbox', { name: '选择 alpha' }));
  expect(screen.getByRole('checkbox', { name: '选择本页可用行' })).toHaveAttribute('aria-checked', 'mixed');
  await userEvent.click(screen.getByRole('button', { name: '删除选中项' }));
  expect(onDelete).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole('button', { name: '取消选择' }));
  expect(screen.queryByRole('region', { name: '批量操作' })).not.toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'beta' }).closest('tr')).not.toHaveAttribute('data-state');
});

it('builds the standard destructive action for feature hosts', () => {
  const action = selectionDeleteAction({ label: '批量删除', onSelect: () => {} });
  expect(action).toMatchObject({ id: 'delete', label: '批量删除', variant: 'danger', icon: expect.anything() });
});
