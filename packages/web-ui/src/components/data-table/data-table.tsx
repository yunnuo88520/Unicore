// Author: yunnuo <ymz@ebox.vip>
// Description: Standard data table renderer: one header/body loop, per-column skeleton loading, busy progress hairline, error retry and icon empty state; wide tables scroll with the action column pinned (see ADR-0065).
import { Fragment, type HTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { RotateCcw } from 'lucide-react';
import { flexRender, type Cell, type Row, type RowData, type Table as TableInstance, type TableFeatures } from '@tanstack/react-table';
import { Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t } from '../../i18n';
import { DataTableSelectionBar, type DataTableSelection } from './data-table-selection';

export type DataTableEmptyProps = { icon?: LucideIcon; title: string; hint?: string; action?: ReactNode };

/** Rich empty state rendered inside the table body when a query returns no rows. */
export function DataTableEmpty({ icon: Icon, title, hint, action }: DataTableEmptyProps) {
  return <span className="flex flex-col items-center gap-1.5 py-2">
    {Icon && <Icon size={24} className="text-subtle" aria-hidden="true" />}
    <strong className="text-sm text-ink">{title}</strong>
    {hint && <span className="text-xs text-muted">{hint}</span>}
    {action}
  </span>;
}

// Column visibility is a per-page feature: when the instance carries it, hidden
// columns must drop out of the render; otherwise the core cell list is complete.
type VisibilityRow<TFeatures extends TableFeatures, TData extends RowData> = Row<TFeatures, TData> & { getVisibleCells?: () => Array<Cell<TFeatures, TData>> };

const cellsOf = <TFeatures extends TableFeatures, TData extends RowData>(row: Row<TFeatures, TData>): Array<Cell<TFeatures, TData>> => {
  const cells = (row as VisibilityRow<TFeatures, TData>).getVisibleCells?.() ?? row.getAllCells();
  return cells as Array<Cell<TFeatures, TData>>;
};

const SKELETON_WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/6', 'w-2/5'] as const;

// Sorting is a per-page feature: announce the direction only when the column
// carries the API, leaving plain instances untouched.
type SortableColumn = { getIsSorted?: () => false | 'asc' | 'desc' };

const ariaSortOf = (column: unknown): 'ascending' | 'descending' | undefined => {
  const getIsSorted = (column as SortableColumn).getIsSorted;
  const sorted = typeof getIsSorted === 'function' ? getIsSorted.call(column) : false;
  return sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined;
};

export type DataTableProps<TFeatures extends TableFeatures, TData extends RowData> = {
  table: TableInstance<TFeatures, TData>;
  /** The list query is loading its first page; renders per-column skeleton rows. */
  pending?: boolean;
  /** A background refetch is running; keeps rows visible with a subtle progress hairline. */
  busy?: boolean;
  /** The list query failed; renders an alert with a retry action while preserving any placeholder rows. */
  error?: { message: string } | null;
  onRetry?: () => void;
  /** Shown when the query succeeded without rows. */
  empty?: DataTableEmptyProps;
  /** Extra content (expandable details, sub-rows) rendered under one data row. */
  afterRow?: (row: Row<TFeatures, TData>) => ReactNode;
  /** Attach shared row drag/drop props or other accessible row behaviors. */
  rowProps?: (row: Row<TFeatures, TData>) => HTMLAttributes<HTMLTableRowElement>;
  pendingRows?: number;
  /** Passed to the inner <table>; use for min-width on dense tables. */
  className?: string;
  /** Passed to the bordered scroll wrapper. */
  wrapperClassName?: string;
  /** Columns omitted below sm when their content is included in a compact cell. */
  compactHiddenColumns?: readonly string[];
  /** Shared header/cell layout by stable column ID, including responsive widths and alignment. */
  columnClassNames?: Readonly<Record<string, string>>;
  /** Inline actions align with data columns; a compact trailing menu aligns to the end. */
  actionLayout?: 'inline' | 'menu';
  /** Row selection presentation; the floating bar stays outside the table flow and disappears at zero count. */
  selection?: DataTableSelection<TData>;
};

export function DataTable<TFeatures extends TableFeatures, TData extends RowData>({
  table, pending = false, busy = false, error, onRetry, empty, afterRow, rowProps, pendingRows = 5, className, wrapperClassName, compactHiddenColumns, columnClassNames, actionLayout = 'inline', selection,
}: DataTableProps<TFeatures, TData>) {
  const columnClass = (id: string) => cn(
    id === 'selection' && 'w-12 max-sm:w-10',
    id === 'actions' && ['w-px whitespace-nowrap', actionLayout === 'menu' ? 'text-end' : 'text-start'],
    columnClassNames?.[id],
    compactHiddenColumns?.includes(id) && 'max-sm:hidden',
  );
  const leafHeaders = (table.getHeaderGroups().at(-1)?.headers ?? []).filter(header => !header.isPlaceholder);
  const rows = pending ? [] : table.getRowModel().rows;
  const hasRows = rows.length > 0;
  const emptyState = !pending && !error && !hasRows;
  const retryButton = onRetry && (
    <Button variant="secondary" size="sm" pending={busy} onClick={onRetry}>
      {!busy && <RotateCcw size={13} />}
      {t('重试')}
    </Button>
  );
  // Empty and zero-row failed states render beside the horizontal scroller: narrow
  // surfaces keep the message centered in view while wide tables scroll.
  const emptyBlock = error && !pending && !hasRows
    ? <div role="alert" className="flex min-h-28 flex-wrap items-center justify-center gap-3 px-4 py-6">
        <span className="text-sm text-danger">{t(error.message)}</span>
        {retryButton}
      </div>
    : emptyState
      ? <div className="flex min-h-40 justify-center px-4 py-8"><DataTableEmpty icon={empty?.icon} title={empty?.title ?? t('暂无数据')} hint={empty?.hint} action={empty?.action} /></div>
      : null;
  const rowSelected = (row: Row<TFeatures, TData>) => {
    if (!selection?.selectedKeys || !selection.getRowKey) return false;
    return selection.selectedKeys.has(selection.getRowKey(row.original));
  };
  const showBusyBar = busy && !pending;
  const showBusyOverlay = showBusyBar && hasRows && !error;
  return <>
    <div className={cn('ui-data-table relative min-w-0 overflow-hidden rounded-lg border border-line bg-surface', wrapperClassName)} aria-busy={pending || busy || undefined}>
      {showBusyBar && <div aria-hidden="true" data-slot="data-table-busy" className="ui-busy-bar" />}
      {error && hasRows && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-danger-line bg-danger-soft/70 px-4 py-2 text-sm text-danger">
          <span>{t(error.message)}</span>
          {retryButton}
        </div>
      )}
      {emptyBlock ?? <div className="relative">
        <Table className={className}>
          <TableHeader>
            {table.getHeaderGroups().map(group => <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map(header => <TableHead key={header.id} data-column={header.column.id} className={columnClass(header.column.id)} aria-sort={ariaSortOf(header.column)}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</TableHead>)}
            </TableRow>)}
          </TableHeader>
          <TableBody className={cn(showBusyBar && 'opacity-55 transition-opacity duration-150')}>
            {pending
              ? Array.from({ length: pendingRows }, (_, rowIndex) => <TableRow key={rowIndex} className="hover:bg-transparent">
                  {leafHeaders.length
                    ? leafHeaders.map((header, colIndex) => {
                        const colId = header.column.id;
                        return <TableCell key={header.id} data-column={colId} className={columnClass(colId)}>
                          {colId === 'selection'
                            ? <Skeleton className="size-4 rounded-sm" />
                            : colId === 'actions'
                              ? <Skeleton className={cn('h-6 w-12 rounded-md', actionLayout === 'menu' && 'ms-auto w-7')} />
                              : <Skeleton className={cn('h-4', SKELETON_WIDTHS[(rowIndex + colIndex) % SKELETON_WIDTHS.length])} />}
                        </TableCell>;
                      })
                    : <TableCell><Skeleton className={cn('h-4', SKELETON_WIDTHS[rowIndex % SKELETON_WIDTHS.length])} /></TableCell>}
                </TableRow>)
              : rows.map(row => <Fragment key={row.id}>
                      <TableRow {...rowProps?.(row)} data-state={rowSelected(row) ? 'selected' : undefined}>
                        {cellsOf(row).map(cell => <TableCell key={cell.id} data-column={cell.column.id} className={columnClass(cell.column.id)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}
                      </TableRow>
                      {afterRow?.(row)}
                    </Fragment>)}
          </TableBody>
        </Table>
        {showBusyOverlay && (
          <div data-slot="data-table-overlay" className="absolute inset-0 z-10 flex items-center justify-center bg-surface/45 backdrop-blur-[1px]">
            <div role="status" className="flex items-center gap-2.5 rounded-full border border-line bg-surface/95 px-3.5 py-2 shadow-floating">
              <span className="ui-bounce-dots" aria-hidden="true"><span /><span /><span /><span /></span>
              <span className="sr-only">{t('正在加载…')}</span>
            </div>
          </div>
        )}
      </div>}
    </div>
    {selection && <DataTableSelectionBar selection={selection} />}
  </>;
}
