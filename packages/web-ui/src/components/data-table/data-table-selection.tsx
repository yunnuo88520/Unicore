// Author: yunnuo <ymz@ebox.vip>
// Description: Controlled row selection for the shared table kit: selection column, floating actions and generic row records.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { type CellContext, type ColumnDef, type RowData, type TableFeatures } from '@tanstack/react-table';
import { Trash2 } from 'lucide-react';
import { Checkbox, SelectionActionBar, type SelectionAction } from '@unicore/ui';
import { t } from '../../i18n';

export type DataTableSelectionAction = SelectionAction;

export type DataTableSelection<TData> = {
  count: number;
  onClear: () => void;
  actions?: readonly DataTableSelectionAction[];
  /** Host-specific controls rendered after the standard action descriptors. */
  extra?: ReactNode;
  busy?: boolean;
  label?: string;
  clearLabel?: string;
  /** Workspace lists align with the content column; standalone surfaces may keep viewport centering. */
  align?: 'viewport' | 'content';
  /** Selected stable row keys; also drives the selected-row surface. */
  selectedKeys?: ReadonlySet<string>;
  getRowKey?: (row: TData) => string;
};

export type DataTableSelectionLabels<TData> = {
  selectAll: string;
  selectRow: (row: TData) => string;
};

export type UseDataTableSelectionOptions<TData extends RowData> = {
  rows: readonly TData[];
  getKey: (row: TData) => string;
  isSelectable?: (row: TData) => boolean;
  labels: DataTableSelectionLabels<TData>;
};

export type UseDataTableSelectionResult<TFeatures extends TableFeatures, TData extends RowData> = {
  column: ColumnDef<TFeatures, TData, unknown>;
  selection: DataTableSelection<TData>;
  selected: readonly TData[];
  selectedKeys: ReadonlySet<string>;
  count: number;
  clear: () => void;
  remove: (key: string) => void;
  removeMany: (keys: Iterable<string>) => void;
  selectAll: (checked: boolean) => void;
  toggle: (row: TData, checked: boolean) => void;
  isSelected: (key: string) => boolean;
  allSelected: boolean;
  someSelected: boolean;
};

const allSelectable = () => true;

/**
 * Keeps selected row records page-owned so feature payloads (IDs, versions, capabilities)
 * survive while the table kit supplies the standard column, count and floating bar.
 */
export function useDataTableSelection<TFeatures extends TableFeatures, TData extends RowData>(
  features: TFeatures,
  { rows, getKey, isSelectable = allSelectable, labels }: UseDataTableSelectionOptions<TData>,
): UseDataTableSelectionResult<TFeatures, TData> {
  const [records, setRecords] = useState<Map<string, TData>>(() => new Map());
  const selected = useMemo(() => [...records.values()], [records]);
  const selectedKeys = useMemo(() => new Set(records.keys()), [records]);
  const selectableRows = useMemo(() => rows.filter(row => isSelectable(row)), [rows, isSelectable]);
  const allSelected = selectableRows.length > 0 && selectableRows.every(row => records.has(getKey(row)));
  const someSelected = !allSelected && selectableRows.some(row => records.has(getKey(row)));
  const clear = useCallback(() => setRecords(new Map()), []);
  const remove = useCallback((key: string) => setRecords(current => {
    if (!current.has(key)) return current;
    const next = new Map(current);
    next.delete(key);
    return next;
  }), []);
  const removeMany = useCallback((keys: Iterable<string>) => setRecords(current => {
    const next = new Map(current);
    let changed = false;
    for (const key of keys) if (next.delete(key)) changed = true;
    return changed ? next : current;
  }), []);
  const selectAll = useCallback((checked: boolean) => {
    const selectable = rows.filter(row => isSelectable(row));
    setRecords(current => {
      const next = new Map(current);
      if (checked) for (const row of selectable) next.set(getKey(row), row);
      else for (const row of selectable) next.delete(getKey(row));
      return next;
    });
  }, [rows, getKey, isSelectable]);
  const toggle = useCallback((row: TData, checked: boolean) => {
    if (checked && !isSelectable(row)) return;
    setRecords(current => {
      const next = new Map(current);
      if (checked) next.set(getKey(row), row);
      else next.delete(getKey(row));
      return next;
    });
  }, [getKey, isSelectable]);
  const isSelected = useCallback((key: string) => records.has(key), [records]);
  const column = useMemo(() => ({
    id: 'selection',
    header: () => <Checkbox
      aria-label={labels.selectAll}
      checked={allSelected ? true : someSelected ? 'indeterminate' : false}
      disabled={selectableRows.length === 0}
      onChange={selectAll}
    />,
    cell: (info: CellContext<TFeatures, TData, unknown>) => {
      const row = info.row.original;
      return <Checkbox
        aria-label={labels.selectRow(row)}
        checked={isSelected(getKey(row))}
        disabled={!isSelectable(row)}
        onChange={checked => toggle(row, checked)}
      />;
    },
  }) as unknown as ColumnDef<TFeatures, TData, unknown>, [allSelected, someSelected, labels.selectAll, labels.selectRow, selectableRows.length, getKey, isSelected, isSelectable, selectAll, toggle]);
  const selection = useMemo<DataTableSelection<TData>>(() => ({
    count: records.size,
    onClear: clear,
    selectedKeys,
    getRowKey: getKey,
  }), [records.size, clear, selectedKeys, getKey]);
  return { column, selection, selected, selectedKeys, count: records.size, clear, remove, removeMany, selectAll, toggle, isSelected, allSelected, someSelected };
}

/** Adapter from the data-table selection contract to the shared floating action bar. */
export function DataTableSelectionBar<TData extends RowData>({ selection }: { selection: DataTableSelection<TData> }) {
  return <SelectionActionBar
    count={selection.count}
    onClear={selection.onClear}
    actions={selection.actions}
    extra={selection.extra}
    busy={selection.busy}
    label={selection.label}
    clearLabel={selection.clearLabel}
    align={selection.align ?? 'content'}
  />;
}

/** Standard red delete action; the host still owns permission, confirmation, mutation and result feedback. */
export function selectionDeleteAction({ id = 'delete', label = t('删除选中项'), onSelect, disabled, pending, showLabel }: {
  id?: string;
  label?: string;
  onSelect: () => void;
  disabled?: boolean;
  pending?: boolean;
  showLabel?: boolean;
}): DataTableSelectionAction {
  return { id, label, icon: Trash2, variant: 'danger', onSelect, disabled, pending, showLabel };
}
