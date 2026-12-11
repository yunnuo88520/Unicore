// Author: yunnuo <ymz@ebox.vip>
// Description: Shared table footer with the result count, page size and numbered navigation.
import { useEffect } from 'react';
import { SimpleSelect } from '@unicore/ui';
import { Pagination } from '@unicore/ui/controls';
import { cn } from '@unicore/ui/cn';
import { t, useLocale } from '../../i18n';

/** Structural view of a TanStack pagination instance, independent of its other features. */
export type DataTablePager = {
  state: { pagination: { pageIndex: number; pageSize: number } };
  getPageCount(): number;
  getRowCount(): number;
  setPageIndex(index: number): void;
};

export type DataTablePaginationProps = {
  table?: DataTablePager;
  /** Server-side mode uses a one-based page index. */
  page?: number;
  pageSize?: number;
  /** Actual result count. Required for a manually paginated table unless rowCount is set. */
  total?: number;
  onPageChange?: (page: number) => void;
  /** Enables changing the page size. The caller also resets to the first page. */
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: readonly number[];
  disabled?: boolean;
  className?: string;
};

export function DataTablePagination({ table, page, pageSize, total, onPageChange, onPageSizeChange, pageSizeOptions = [10, 20, 50, 100], disabled = false, className }: DataTablePaginationProps) {
  const locale = useLocale();
  const current = table ? table.state.pagination.pageIndex + 1 : page ?? 1;
  const size = table ? table.state.pagination.pageSize : pageSize ?? 20;
  const rowCount = Math.max(0, total ?? table?.getRowCount() ?? 0);
  const pageCount = Math.max(1, total != null ? Math.ceil(rowCount / size) : table?.getPageCount() ?? Math.ceil(rowCount / size));
  const sizes = [...new Set([...pageSizeOptions, size])].sort((a, b) => a - b);
  useEffect(() => {
    // A deletion or an old URL can leave the query beyond the last page.
    // Wait for fresh totals before correcting it; placeholder totals are busy.
    if (!disabled && current > pageCount) {
      if (table) table.setPageIndex(pageCount - 1);
      else onPageChange?.(pageCount);
    }
  }, [current, pageCount, disabled, table, onPageChange]);
  const changePage = (next: number) => table ? table.setPageIndex(next - 1) : onPageChange?.(next);
  return <div data-slot="data-table-pagination" className={cn('flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 text-sm text-muted', className)}>
    <span className="whitespace-nowrap tabular-nums">{t('共 {{count}} 条', { count: new Intl.NumberFormat(locale).format(rowCount) })}</span>
    <SimpleSelect aria-label={t('每页条数')} className="h-8 w-auto min-w-24" value={String(size)} disabled={disabled || !onPageSizeChange}
      onChange={value => onPageSizeChange?.(Number(value))}
      options={sizes.map(option => ({ value: String(option), label: t('{{count}} 条/页', { count: option }) }))} />
    <Pagination current={current} total={pageCount} onPageChange={changePage} disabled={disabled} />
  </div>;
}
