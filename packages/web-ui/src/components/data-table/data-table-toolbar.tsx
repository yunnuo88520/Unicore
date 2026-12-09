// Author: yunnuo <ymz@ebox.vip>
// Description: Standard list toolbar: search field, filter slot, primary actions and the persisted column-visibility menu.
import { SearchField } from '@unicore/ui/controls';
import type { ReactNode } from 'react';
import { Settings2 } from 'lucide-react';
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t } from '../../i18n';
import type { ColumnMenuEntry } from '../../column-visibility';

export type DataTableSearch = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** When provided the field submits on Enter and renders a submit button. */
  onSubmit?: () => void;
  maxLength?: number;
};

export type DataTableToolbarProps = {
  search?: DataTableSearch;
  /** Result summary shown on the leading edge: a muted label beside the current count. */
  summary?: { label: ReactNode; value: ReactNode };
  /** Inline filter controls placed alongside search; also accepts `children` for compatibility. */
  filters?: ReactNode;
  /** Filter controls rendered alongside search. */
  children?: ReactNode;
  /** Primary toolbar actions pinned to the trailing edge, before the column menu; selected-row bulk actions belong to the shared floating bar. */
  actions?: ReactNode;
  columnMenu?: { entries: readonly ColumnMenuEntry[]; onToggle: (id: string, visible: boolean) => void };
  className?: string;
};

/** Column visibility menu fed by `useColumnVisibility().menu`; hiding stays a display choice. */
export function DataTableColumnMenu({ entries, onToggle }: { entries: readonly ColumnMenuEntry[]; onToggle: (id: string, visible: boolean) => void }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" aria-label={t('列设置')}><Settings2 size={15} aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-40">
      <DropdownMenuLabel>{t('显示列')}</DropdownMenuLabel>
      {entries.map(column => <DropdownMenuItem key={column.id} onSelect={event => event.preventDefault()}>
        <Checkbox checked={column.visible} onChange={value => onToggle(column.id, value)} aria-label={column.label}>{column.label}</Checkbox>
      </DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function DataTableToolbar({ search, summary, filters, children, actions, columnMenu, className }: DataTableToolbarProps) {
  const field = search && <div className="flex w-full min-w-0 items-center sm:w-64 sm:max-w-xs">
    <SearchField label={search.label} maxLength={search.maxLength ?? 128} autoComplete="off" value={search.value} onValueChange={search.onChange} className="min-w-0 flex-1 [&_input]:h-9" />
  </div>;
  const searchNode = search?.onSubmit
    ? <form className="contents" onSubmit={event => { event.preventDefault(); search.onSubmit?.(); }}>{field}</form>
    : field;
  const filterContent = <>{filters}{children}</>;
  const hasFilters = filters != null || children != null;
  const hasTrailing = actions != null || columnMenu != null;
  return <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2.5', className)} data-slot="data-table-toolbar">
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
      {summary && <div className="flex shrink-0 items-center gap-2 border-e border-line pe-3 max-sm:w-full max-sm:border-e-0 max-sm:pe-0">
        <span className="whitespace-nowrap text-xs text-muted">{summary.label}</span>
        <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">{summary.value}</span>
      </div>}
      {searchNode}
      {hasFilters && <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full [&_[data-slot=select-trigger]]:h-9 [&_[data-slot=select-trigger]]:max-sm:w-full [&_[data-slot=select-trigger]]:sm:w-auto [&_[data-slot=select-trigger]]:sm:min-w-36 [&_[data-slot=select-trigger]]:sm:max-w-56">
        {filterContent}
      </div>}
    </div>
    {hasTrailing && <div className="ms-auto flex shrink-0 flex-wrap items-center justify-end gap-2 max-sm:w-full">
      {actions}
      {columnMenu && <DataTableColumnMenu entries={columnMenu.entries} onToggle={columnMenu.onToggle} />}
    </div>}
  </div>;
}
