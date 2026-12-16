// Author: yunnuo <ymz@ebox.vip>
// Description: Opinionated page-level archetypes (ListPageShell, FormPageShell) combining PageHeader, DataTable, forms, and loading/error states.
import { isValidElement, type FormEventHandler, type ReactNode } from 'react';
import type { RowData, TableFeatures } from '@tanstack/react-table';
import { RotateCcw } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  ControlLabelProvider,
  PageContainer,
  PageHeader,
  Skeleton,
  type PageContainerProps,
} from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t, useLocale } from '../i18n';
import {
  DataTable,
  DataTablePagination,
  DataTableToolbar,
  type DataTablePaginationProps,
  type DataTableProps,
  type DataTableToolbarProps,
} from './data-table';

function isToolbarProps(value: DataTableToolbarProps | ReactNode): value is DataTableToolbarProps {
  return typeof value === 'object' && value !== null && !isValidElement(value) && ('search' in value || 'filters' in value || 'actions' in value || 'columnMenu' in value || 'children' in value);
}

export type ListPageShellProps<TFeatures extends TableFeatures, TData extends RowData> = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Optional summary strip, status banner, or tabs placed between PageHeader and the list. */
  beforeTable?: ReactNode;
  /** Standard DataTableToolbar props or a custom toolbar element. */
  toolbar?: DataTableToolbarProps | ReactNode;
  /** Standard DataTable props; omit when rendering a custom view (e.g. grid/table switcher) via `children`. */
  table?: DataTableProps<TFeatures, TData>;
  /** Custom list body when not using the standard single `table` prop. */
  children?: ReactNode;
  pagination?: DataTablePaginationProps;
  footer?: ReactNode;
  overlays?: ReactNode;
  width?: PageContainerProps['width'];
  className?: string;
};

/** Canonical list page layout: PageHeader -> optional beforeTable -> Toolbar + Table + Pagination -> overlays. */
export function ListPageShell<TFeatures extends TableFeatures, TData extends RowData>({
  title,
  description,
  actions,
  beforeTable,
  toolbar,
  table,
  children,
  pagination,
  footer,
  overlays,
  width = 'default',
  className,
}: ListPageShellProps<TFeatures, TData>) {
  useLocale();
  const standardToolbar = isToolbarProps(toolbar);
  const toolbarNode = standardToolbar
    ? <DataTableToolbar {...toolbar} actions={actions ? <>{toolbar.actions}{actions}</> : toolbar.actions} />
    : toolbar;
  return <PageContainer width={width} gap="md" className={className} data-shell="list-page">
    <PageHeader title={title} description={description} actions={standardToolbar ? undefined : actions} />
    {beforeTable}
    <div className="flex min-w-0 flex-col gap-4">
      {toolbarNode}
      {table ? <DataTable {...table} /> : children}
      {pagination && <DataTablePagination {...pagination} />}
      {footer}
    </div>
    {overlays}
  </PageContainer>;
}

export type FormPageShellProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Decorative identity mark beside the page heading; must be aria-hidden. */
  icon?: ReactNode;
  /** Defaults to `form` (max-w-5xl); settings pages pass `wide` to use a centered 96rem canvas. */
  width?: PageContainerProps['width'];
  pending?: boolean;
  error?: { message: string } | null;
  onRetry?: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  busy?: boolean;
  /** Optional status banner rendered above the form sections (e.g. service health or endpoint bar). */
  banner?: ReactNode;
  /** Bottom action row rendered inside the form (usually FormActionsBar). */
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** Canonical configuration/form page layout: bounded width, stacked labels, unified loading/error cards and section rhythm. */
export function FormPageShell({
  title,
  description,
  actions,
  icon,
  width = 'form',
  pending = false,
  error,
  onRetry,
  onSubmit,
  busy = false,
  banner,
  footer,
  children,
  className,
}: FormPageShellProps) {
  useLocale();
  const body = pending
    ? <Card variant="outlined">
        <CardContent className="flex flex-col gap-4 p-5 sm:p-6" role="status" aria-label={t('正在加载…')}>
          <Skeleton className="h-5 w-40" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        </CardContent>
      </Card>
    : error
      ? <Card variant="outlined">
          <CardContent className="flex flex-col items-start gap-3 p-5 sm:p-6" role="alert">
            <p className="text-sm text-danger">{t(error.message)}</p>
            {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}><RotateCcw size={14} />{t('重试')}</Button>}
          </CardContent>
        </Card>
      : <ControlLabelProvider layout="stacked">
          {banner}
          {onSubmit
            ? <form onSubmit={onSubmit} aria-busy={busy || undefined} className="flex min-w-0 flex-col gap-6">
                {children}
                {footer}
              </form>
            : <div className="flex min-w-0 flex-col gap-6">
                {children}
                {footer}
              </div>}
        </ControlLabelProvider>;
  return <PageContainer width={width} gap="md" className={cn(className)} data-shell="form-page">
    <PageHeader title={title} description={description} actions={actions} icon={icon} />
    {body}
  </PageContainer>;
}
