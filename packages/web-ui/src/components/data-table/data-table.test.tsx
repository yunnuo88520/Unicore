// Author: yunnuo <ymz@ebox.vip>
// Description: Data table kit semantics: state rendering, column-visibility cells, pagination modes, toolbar search and menus.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { columnVisibilityFeature, createColumnHelper, tableFeatures, useTable, type ColumnDef, type TableFeatures } from '@tanstack/react-table';
import { DataTable, DataTablePagination, DataTableRowActions, DataTableSortHeader, DataTableToolbar, type DataTablePager, type DataTableProps } from './index';

type Row = { name: string; count: number; active: boolean };

const ROWS: Row[] = [{ name: 'alpha', count: 1, active: true }, { name: 'beta', count: 2, active: false }];

const coreFeatures = tableFeatures({});
const coreHelper = createColumnHelper<typeof coreFeatures, Row>();
const coreColumns = coreHelper.columns([
  coreHelper.accessor('name', { header: () => '名称', cell: info => info.getValue() }),
  coreHelper.accessor('count', { header: () => '数量', cell: info => String(info.getValue()) }),
]);

const visibilityFeatures = tableFeatures({ columnVisibilityFeature });
const visibilityHelper = createColumnHelper<typeof visibilityFeatures, Row>();
const visibilityColumns = visibilityHelper.columns([
  visibilityHelper.accessor('name', { header: () => '名称', cell: info => info.getValue() }),
  visibilityHelper.accessor('count', { header: () => '数量', cell: info => String(info.getValue()) }),
  visibilityHelper.accessor('active', { header: () => '状态', cell: info => String(info.getValue()) }),
]);

function CoreTable({ rows, ...props }: Omit<Partial<DataTableProps<typeof coreFeatures, Row>>, 'table'> & { rows?: Row[] }) {
  const table = useTable({ features: coreFeatures, columns: coreColumns, data: rows ?? [] });
  return <DataTable table={table} {...props} />;
}

function VisibilityTable({ hidden }: { hidden: Record<string, boolean> }) {
  const table = useTable({ features: visibilityFeatures, columns: visibilityColumns, data: ROWS, state: { columnVisibility: hidden } });
  return <DataTable table={table} />;
}

it('renders skeleton rows while pending, rows when ready and the empty state without data', () => {
  const pending = render(<CoreTable rows={ROWS} pending />);
  expect(pending.container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  expect(screen.queryByText('alpha')).not.toBeInTheDocument();
  pending.unmount();

  render(<CoreTable rows={ROWS} />);
  expect(screen.getByRole('cell', { name: 'alpha' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '数量' })).toBeInTheDocument();
});

it('keeps loading skeletons aligned to the visible columns', () => {
  const helper = createColumnHelper<typeof visibilityFeatures, Row>();
  const grouped: ColumnDef<typeof visibilityFeatures, Row, unknown>[] = [
    { header: '详情', columns: [
      helper.accessor('name', { header: '名称', cell: info => info.getValue() }),
      helper.accessor('count', { header: '数量', cell: info => String(info.getValue()) }),
      helper.accessor('active', { header: '状态', cell: info => String(info.getValue()) }),
    ] } as unknown as ColumnDef<typeof visibilityFeatures, Row, unknown>,
  ];
  function GroupedTable() {
    const table = useTable({ features: visibilityFeatures, columns: grouped, data: ROWS, state: { columnVisibility: { count: false } } });
    return <DataTable table={table} pending />;
  }
  render(<GroupedTable />);
  expect(screen.getByRole('columnheader', { name: '名称' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: '数量' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '状态' })).toBeInTheDocument();
  expect(screen.getAllByRole('row').at(-1)?.querySelectorAll('td')).toHaveLength(2);
});

it('renders a busy progress hairline, loading overlay and preserves placeholder rows on refetch errors', () => {
  const onRetry = vi.fn();
  const view = render(<CoreTable rows={ROWS} busy />);
  expect(view.container.querySelector('[data-slot="data-table-busy"]')).toBeInTheDocument();
  expect(view.container.querySelector('[data-slot="data-table-overlay"]')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'alpha' })).toBeInTheDocument();

  view.rerender(<CoreTable rows={ROWS} busy error={{ message: '翻页加载失败' }} onRetry={onRetry} />);
  expect(view.container.querySelector('[data-slot="data-table-busy"]')).toBeInTheDocument();
  expect(view.container.querySelector('[data-slot="data-table-overlay"]')).not.toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'alpha' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('翻页加载失败');
  expect(screen.getByRole('button', { name: '重试' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '重试' })).toHaveAttribute('aria-busy', 'true');
});

it('renders the empty state with icon title and hint', () => {
  render(<CoreTable rows={[]} empty={{ title: '暂无访问令牌', hint: '创建后开始使用' }} />);
  expect(screen.getByText('暂无访问令牌')).toBeInTheDocument();
  expect(screen.getByText('创建后开始使用')).toBeInTheDocument();
});

it('reports query errors with a retry action', async () => {
  const onRetry = vi.fn();
  render(<CoreTable rows={[]} error={{ message: '无法读取访问令牌' }} onRetry={onRetry} />);
  expect(screen.getByRole('alert')).toHaveTextContent('无法读取访问令牌');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

it('drops hidden columns when the instance carries the visibility feature', () => {
  render(<VisibilityTable hidden={{ count: false }} />);
  expect(screen.getByRole('columnheader', { name: '名称' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: '数量' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('row')).toHaveLength(3); // header + two body rows
});

it('marks the standard wrapper and action column for the pinned-actions surface (ADR-0065)', () => {
  const actionsColumns = coreHelper.columns([
    ...coreColumns,
    coreHelper.display({ id: 'actions', header: () => '操作', cell: info => <button type="button">{`编辑 ${info.row.original.name}`}</button> }),
  ]);
  function ActionsTable() {
    const table = useTable({ features: coreFeatures, columns: actionsColumns, data: ROWS });
    return <DataTable table={table} />;
  }
  const view = render(<ActionsTable />);
  expect(view.container.querySelector('.ui-data-table')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '操作' })).toHaveAttribute('data-column', 'actions');
  expect(screen.getByRole('button', { name: '编辑 alpha' }).closest('td')).toHaveAttribute('data-column', 'actions');
  // jsdom lays nothing out, so the overflow flag that gates the pinned divider stays unset.
  expect(view.container.querySelector('[data-x-scrollable]')).not.toBeInTheDocument();
});

it('shows the actual result count, numbered pages and working server pagination', async () => {
  const onPageChange = vi.fn();
  const onPageSizeChange = vi.fn();
  const view = render(<DataTablePagination page={2} pageSize={20} total={45} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />);
  expect(screen.getByText('共 45 条')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '第 2 页' })).toHaveAttribute('aria-current', 'page');
  await userEvent.click(screen.getByRole('button', { name: '上一页' }));
  expect(onPageChange).toHaveBeenLastCalledWith(1);
  await userEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(onPageChange).toHaveBeenLastCalledWith(3);
  await userEvent.click(screen.getByRole('button', { name: '第 1 页' }));
  expect(onPageChange).toHaveBeenLastCalledWith(1);
  await userEvent.click(screen.getByRole('combobox', { name: '每页条数' }));
  await userEvent.click(screen.getByRole('option', { name: '50 条/页' }));
  expect(onPageSizeChange).toHaveBeenCalledExactlyOnceWith(50);
  view.rerender(<DataTablePagination page={1} pageSize={20} total={45} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} disabled />);
  expect(screen.getByRole('button', { name: '上一页' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '第 2 页' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: '每页条数' })).toBeDisabled();
});

it('retains a valid first page and disabled navigation for empty and single-page results', () => {
  const view = render(<DataTablePagination page={1} pageSize={20} total={0} onPageChange={() => {}} />);
  expect(screen.getByText('共 0 条')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '第 1 页' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('button', { name: '上一页' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();
  // A fixed backend page size stays visible without advertising an unsupported action.
  expect(screen.getByRole('combobox', { name: '每页条数' })).toBeDisabled();
  view.rerender(<DataTablePagination page={1} pageSize={20} total={1} onPageChange={() => {}} onPageSizeChange={() => {}} />);
  expect(screen.getByText('共 1 条')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: '每页条数' })).toBeEnabled();
});

it('recovers an out-of-range page only after the result count is fresh', () => {
  const onPageChange = vi.fn();
  const view = render(<DataTablePagination page={9} pageSize={20} total={45} onPageChange={onPageChange} disabled />);
  expect(onPageChange).not.toHaveBeenCalled();
  view.rerender(<DataTablePagination page={9} pageSize={20} total={45} onPageChange={onPageChange} />);
  expect(onPageChange).toHaveBeenCalledExactlyOnceWith(3);
});

it('binds numbered navigation to the table and preserves the real row count', async () => {
  const setPageIndex = vi.fn();
  const pager: DataTablePager = {
    state: { pagination: { pageIndex: 1, pageSize: 20 } },
    getPageCount: () => 4,
    getRowCount: () => 67,
    setPageIndex,
  };
  const view = render(<DataTablePagination table={pager} />);
  expect(screen.getByText('共 67 条')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '第 2 页' })).toHaveAttribute('aria-current', 'page');
  await userEvent.click(screen.getByRole('button', { name: '上一页' }));
  await userEvent.click(screen.getByRole('button', { name: '下一页' }));
  await userEvent.click(screen.getByRole('button', { name: '第 4 页' }));
  expect(setPageIndex.mock.calls).toEqual([[0], [2], [3]]);
  view.rerender(<DataTablePagination table={pager} total={76} />);
  expect(screen.getByText('共 76 条')).toBeInTheDocument();
});

it('keeps sortable headers wired to the column toggle', async () => {
  const onToggle = vi.fn();
  render(<DataTableSortHeader label="时间" sorted="asc" onToggle={onToggle} />);
  await userEvent.click(screen.getByRole('button', { name: '时间' }));
  expect(onToggle).toHaveBeenCalledOnce();
});

it('search submits through the toolbar and column menus report toggles', async () => {
  const onSubmit = vi.fn();
  const onToggle = vi.fn();
  render(<DataTableToolbar search={{ label: '搜索访问令牌', placeholder: '搜索名称或备注', value: 'api', onChange: () => {}, onSubmit }}
    columnMenu={{ entries: [{ id: 'name', label: '名称', visible: true }, { id: 'count', label: '数量', visible: false }], onToggle }} />);
  const input = screen.getByRole('searchbox', { name: '搜索访问令牌' });
  await userEvent.type(input, '{Enter}');
  expect(onSubmit).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole('button', { name: '列设置' }));
  await userEvent.click(screen.getByRole('checkbox', { name: '名称' }));
  expect(onToggle).toHaveBeenCalledWith('name', false);
});

it('hides row actions without items and fires selected actions through the menu', async () => {
  const onSelect = vi.fn();
  const empty = render(<DataTableRowActions label="行操作" items={[]} />);
  expect(empty.container).toBeEmptyDOMElement();
  empty.unmount();
  render(<DataTableRowActions label="操作 alpha" items={[{ label: '续期', onSelect }, { label: '作废', onSelect, danger: true }]} />);
  await userEvent.click(screen.getByRole('button', { name: '操作 alpha' }));
  await userEvent.click(screen.getByRole('menuitem', { name: '作废' }));
  expect(onSelect).toHaveBeenCalledOnce();
});

it('keeps disabled menu actions unavailable while permitting other actions', async () => {
  const edit = vi.fn();
  const remove = vi.fn();
  render(<DataTableRowActions label="更多操作" items={[{ label: '编辑', onSelect: edit, disabled: true }, { label: '删除', danger: true, onSelect: remove }]} />);
  await userEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(screen.getByRole('menuitem', { name: '编辑' })).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(screen.getByRole('menuitem', { name: '删除' }));
  expect(edit).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
});
