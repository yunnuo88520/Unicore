// Author: yunnuo <ymz@ebox.vip>
// Description: Searchable dictionary directory and paginated item management with revision-checked edits, status and sorting.
import { FloatingError } from '@unicore/ui/message';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { BookMarked, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { AppError, type Bootstrap, type DictionaryCreateInput, type DictionaryDetail, type DictionaryItemEntry, type DictionarySummary, type DictionaryUpdateInput, type WebClient } from '@unicore/sdk';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Alert, Button, ConfirmDialog, FormDrawer, Input, SimpleSelect, Skeleton, Switch, TableDragHandle, Textarea, useMessage, useTableRowDrag } from '@unicore/ui';
import { SearchField } from '@unicore/ui/controls';
import { cn } from '@unicore/ui/cn';
import { t, useLocale } from '../../i18n';
import { usePermissions } from '../../permissions';
import { ListPageShell } from '../../components/page-shells';
import { DataTable, DataTablePagination, DataTableToolbar, useDataTableSelection } from '../../components/data-table';
import type { PageProps } from '../../router';

const EMPTY_TYPES: DictionarySummary[] = [];
const features = tableFeatures({ rowPaginationFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, DictionaryItemEntry>();
type ItemChange = { base: DictionaryDetail; items: DictionaryItemEntry[] };
type ItemEditor = { base: DictionaryDetail; item: DictionaryItemEntry | null };
type ItemConfirmation = ItemChange & { title: string; description: string; danger?: boolean };
type ItemMeta = {
  writable: boolean; pending: boolean;
  drag: ReturnType<typeof useTableRowDrag<{ id: string }>>;
  onEdit: (item: DictionaryItemEntry) => void;
  onRemove: (item: DictionaryItemEntry) => void;
  onToggle: (item: DictionaryItemEntry) => void;
};
const columns = helper.columns([
  helper.display({ id: 'drag', header: () => <span className="sr-only">{t('拖拽排序')}</span>, cell: info => {
    const meta = info.table.options.meta as ItemMeta;
    return meta.writable && <TableDragHandle {...meta.drag.handleProps(info.row.original.id)} label={t('排序 {{name}}', { name: info.row.original.label })} hint={t('拖动排序，或用上下方向键调整。')} />;
  } }),
  helper.accessor('label', { header: () => t('显示标签'), cell: info => <span className="flex min-w-0 flex-col gap-1">
    <strong className="truncate font-medium" title={info.getValue()}>{info.getValue()}</strong>
    <span className="break-all text-sm text-muted sm:hidden">{info.row.original.value}</span>
  </span> }),
  helper.accessor('value', { header: () => t('值'), cell: info => <span className="block truncate text-muted" title={info.getValue()}>{info.getValue()}</span> }),
  helper.accessor('remark', { header: () => t('备注'), cell: info => <span className="block truncate text-muted" title={info.getValue()}>{info.getValue() || '—'}</span> }),
  helper.accessor('sort', { header: () => t('排序'), cell: info => <span className="tabular-nums text-muted">{info.getValue()}</span> }),
  helper.accessor('status', { header: () => t('状态'), cell: info => {
    const item = info.row.original; const meta = info.table.options.meta as ItemMeta;
    return <Switch showStateText={false} checked={item.status === 'active'} disabled={!meta.writable || meta.pending}
      aria-label={t('启用字典项 {{name}}', { name: item.label })} onChange={() => meta.onToggle(item)} />;
  } }),
  helper.display({ id: 'actions', header: () => t('操作'), cell: info => {
    const meta = info.table.options.meta as ItemMeta; const item = info.row.original;
    return meta.writable && <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" className="max-sm:size-8 max-sm:p-0" disabled={meta.pending} aria-label={t('编辑字典项 {{name}}', { name: item.label })} onClick={() => meta.onEdit(item)}><Pencil size={14} /><span className="max-sm:sr-only">{t('编辑')}</span></Button>
      <Button variant="ghost" size="sm" className="max-sm:size-8 max-sm:p-0" disabled={meta.pending} aria-label={t('删除字典项 {{name}}', { name: item.label })} onClick={() => meta.onRemove(item)}><Trash2 size={14} /><span className="max-sm:sr-only">{t('删除')}</span></Button>
    </div>;
  } }),
]);

export function AdminDictionariesPage({ client, metadata }: PageProps) {
  if (!client.web) return null;
  return <DictionaryPanel metadata={metadata} web={client.web} />;
}

function DictionaryPanel({ web, metadata }: { web: WebClient; metadata: Bootstrap }) {
  useLocale();
  const { can } = usePermissions(metadata);
  const cache = useQueryClient(); const message = useMessage();
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DictionarySummary | null>(null);
  const [removing, setRemoving] = useState<DictionarySummary | null>(null);
  const list = useQuery({ queryKey: ['dictionaries'], queryFn: () => web.dictionaries() });
  const types = list.data?.items ?? EMPTY_TYPES;
  const active = types.find(type => type.id === selected) ?? types[0];
  const detail = useQuery({ queryKey: ['dictionary', active?.id], queryFn: () => web.dictionary(active!.id), enabled: !!active });
  const needle = search.trim().toLowerCase();
  const visibleTypes = types.filter(type => `${type.name} ${type.code}`.toLowerCase().includes(needle));
  const remove = useMutation({ mutationFn: (type: DictionarySummary) => web.deleteDictionary(type.id), onSuccess: (_result, type) => {
    message.success(t('字典类型已删除')); setRemoving(null);
    cache.removeQueries({ queryKey: ['dictionary', type.id] });
    void cache.invalidateQueries({ queryKey: ['dictionaries'] });
  } });
  const refresh = () => { void list.refetch(); if (active) void detail.refetch(); };
  return <ListPageShell title={t('数据字典')} actions={<>
    <Button variant="secondary" aria-label={t('刷新字典')} disabled={list.isFetching || detail.isFetching || remove.isPending} onClick={refresh}><RotateCw size={15} />{t('刷新')}</Button>
  </>} overlays={<>
    {creating && <DictionaryCreateDialog web={web} onClose={() => setCreating(false)} onCreated={id => { setSelected(id); setSearch(''); void cache.invalidateQueries({ queryKey: ['dictionaries'] }); }} />}
    {editing && <DictionaryEditDialog web={web} entry={editing} onClose={() => setEditing(null)} onSaved={() => { void cache.invalidateQueries({ queryKey: ['dictionaries'] }); void cache.invalidateQueries({ queryKey: ['dictionary', editing.id] }); }} />}
    {removing && <ConfirmDialog danger title={t('删除字典类型')} description={t('确定删除「{{name}}」？该类型下的 {{count}} 个字典项将一并删除。', { name: removing.name, count: removing.item_count })}
      confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={remove.isPending} onConfirm={() => remove.mutate(removing)} onCancel={() => setRemoving(null)} />}
  </>}>
    <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[clamp(18rem,27%,23rem)_minmax(0,1fr)]">
      {list.isError && list.data && <FloatingError action={<Button variant="secondary" size="sm" pending={list.isFetching} onClick={() => void list.refetch()}>{t('重试')}</Button>}>{t(list.error.message)}</FloatingError>}
      <aside aria-label={t('字典目录')} className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-lg border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">{t('字典类型')}</h2>
          {can('createDictionary') && <Button size="sm" onClick={() => setCreating(true)}><Plus size={14} />{t('新增类型')}</Button>}
        </div>
        <SearchField label={t('搜索字典名称或编码')} value={search} onValueChange={setSearch} maxLength={128} />
        {list.isPending ? <div role="status" aria-label={t('正在加载字典类型…')} className="flex flex-col gap-2 p-1">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div>
          : list.isError && !list.data ? <Alert variant="danger" action={<Button variant="secondary" size="sm" onClick={() => void list.refetch()}>{t('重试')}</Button>}>{t(list.error.message)}</Alert>
          : <nav aria-label={t('字典类型')} className="flex max-h-48 flex-col gap-1 overflow-y-auto lg:max-h-[calc(100dvh-15rem)]">
            {visibleTypes.map(type => <button key={type.id} type="button" aria-pressed={active?.id === type.id} onClick={() => setSelected(type.id)}
              className={cn('flex min-w-0 items-center gap-3 rounded-md px-3 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-focus', active?.id === type.id ? 'bg-surface-alt text-ink' : 'text-muted hover:bg-surface-hover hover:text-ink')}>
              <span className="flex min-w-0 flex-1 flex-col gap-1"><strong className="truncate text-sm font-medium" title={type.name}>{type.name}</strong><span className="truncate text-xs text-muted" title={type.code}>{type.code}</span></span>
              <span className="text-xs tabular-nums text-muted">{type.item_count}</span>
            </button>)}
            {!visibleTypes.length && <p className="px-3 py-6 text-center text-sm text-muted">{types.length ? t('没有匹配的字典') : t('暂无字典类型，先新建一个。')}</p>}
          </nav>}
        {active && (can('updateDictionary') || can('deleteDictionary')) && <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {can('updateDictionary') && <Button variant="ghost" size="sm" disabled={remove.isPending} onClick={() => setEditing(active)}><Pencil size={14} />{t('编辑类型')}</Button>}
          {can('deleteDictionary') && <Button variant="ghost" size="sm" disabled={remove.isPending} onClick={() => setRemoving(active)}><Trash2 size={14} />{t('删除类型')}</Button>}
        </div>}
      </aside>
      <section aria-label={t('字典项')} className="flex min-w-0 flex-col gap-4">
        {active && <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1"><h2 className="truncate text-base font-semibold" title={active.name}>{active.name}</h2><p className="break-all text-sm text-muted">{active.code}</p>{active.description && <p className="break-words text-sm text-muted">{active.description}</p>}</div>
        </div>}
        {detail.isError && detail.data && <FloatingError action={<Button variant="secondary" size="sm" pending={detail.isFetching} onClick={() => void detail.refetch()}>{t('重试')}</Button>}>{t(detail.error.message)}</FloatingError>}
        {active ? detail.isPending ? <DictionaryItemsSkeleton /> : detail.isError && !detail.data ? <Alert variant="danger" action={<Button variant="secondary" onClick={() => void detail.refetch()}>{t('重试')}</Button>}>{t(detail.error.message)}</Alert>
          : detail.data && <DictionaryItems key={active.id} web={web} detail={detail.data} writable={can('replaceDictionaryItems')} refreshing={detail.isFetching} onRefresh={() => void detail.refetch()} />
          : list.isPending ? <DictionaryItemsSkeleton /> : <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line p-6 text-center"><BookMarked size={24} className="text-subtle" /><strong className="text-sm">{t('尚未选择字典类型')}</strong><span className="text-sm text-muted">{t('从左侧选择一个类型，或新建字典类型后维护其条目。')}</span></div>}
      </section>
    </div>
  </ListPageShell>;
}

function DictionaryItemsSkeleton() {
  return <div role="status" aria-label={t('正在读取字典…')} className="flex min-w-0 flex-col gap-4"><div className="flex justify-between gap-3"><Skeleton className="h-9 w-48" /><Skeleton className="h-9 w-28" /></div><div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface"><Skeleton className="m-3 h-5 w-3/4" />{Array.from({ length: 5 }, (_, index) => <div key={index} className="border-t border-line p-4"><Skeleton className="h-5 w-full" /></div>)}</div></div>;
}

function DictionaryItems({ web, detail, writable, refreshing, onRefresh }: { web: WebClient; detail: DictionaryDetail; writable: boolean; refreshing: boolean; onRefresh: () => void }) {
  useLocale();
  const cache = useQueryClient(); const message = useMessage();
  const [search, setSearch] = useState(''); const [status, setStatus] = useState('');
  const [pageState, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
  const [editor, setEditor] = useState<ItemEditor | null>(null);
  const [confirmation, setConfirmation] = useState<ItemConfirmation | null>(null);
  const [conflict, setConflict] = useState(false);
  const needle = search.trim().toLowerCase();
  const items = useMemo(() => detail.items.filter(item => (!status || item.status === status) && (!needle || `${item.label} ${item.value} ${item.remark}`.toLowerCase().includes(needle))), [detail.items, needle, status]);
  const pagination = { ...pageState, pageIndex: Math.min(pageState.pageIndex, Math.max(0, Math.ceil(items.length / pageState.pageSize) - 1)) };
  const pageItems = items.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize);
  const selection = useDataTableSelection(features, { rows: pageItems, getKey: item => item.id, isSelectable: () => writable,
    labels: { selectAll: t('选择当前页字典项'), selectRow: item => t('选择字典项 {{name}}', { name: item.label }) } });
  useEffect(() => { selection.clear(); }, [detail.revision, selection.clear]);
  const save = useMutation({ mutationFn: ({ base, items: next }: ItemChange) => web.replaceDictionaryItems(base.id, { items: next, expected_revision: base.revision }),
    onSuccess: result => {
      cache.setQueryData(['dictionary', detail.id], result);
      void cache.invalidateQueries({ queryKey: ['dictionaries'] });
      selection.clear(); setConflict(false); setConfirmation(null); message.success(t('字典项已保存'));
    }, onError: error => {
      if (error instanceof AppError && error.code === 'ENTITY_CONFLICT') { setConfirmation(null); setConflict(true); }
      else if (!editor) message.error(t(error.message));
    },
  });
  const busy = save.isPending || refreshing;
  const submit = (change: ItemChange) => save.mutate(change);
  const resetPage = () => { setPagination(current => ({ ...current, pageIndex: 0 })); selection.clear(); };
  const canMove = (id: string, direction: -1 | 1) => {
    const index = detail.items.findIndex(item => item.id === id);
    return !needle && !status && index >= 0 && index + direction >= 0 && index + direction < detail.items.length;
  };
  const reorder = (id: string, targetId: string, position: 'before' | 'after') => {
    if (id === targetId) return;
    const next = [...detail.items]; const from = next.findIndex(item => item.id === id);
    if (from < 0) return;
    const [source] = next.splice(from, 1); const at = next.findIndex(item => item.id === targetId);
    if (at < 0) return;
    next.splice(at + (position === 'after' ? 1 : 0), 0, source!);
    submit({ base: detail, items: next.map((item, index) => ({ ...item, sort: index + 1 })) });
  };
  const move = (id: string, direction: -1 | 1) => {
    if (!canMove(id, direction)) return;
    const index = detail.items.findIndex(item => item.id === id);
    reorder(id, detail.items[index + direction]!.id, direction === -1 ? 'before' : 'after');
  };
  const drag = useTableRowDrag<{ id: string }>({ disabled: !writable || busy || !!needle || !!status,
    canDrop: (id, target, position) => id !== target.id && position !== 'inside' && detail.items.some(item => item.id === id) && detail.items.some(item => item.id === target.id),
    onDrop: (id, target, position) => { if (position !== 'inside') reorder(id, target.id, position); }, onKeyboardMove: move,
  });
  const remove = (item: DictionaryItemEntry) => setConfirmation({ base: detail, items: detail.items.filter(row => row.id !== item.id), title: t('删除字典项'), danger: true, description: t('确定删除字典项「{{name}}」？', { name: item.label }) });
  const bulk = (action: 'active' | 'disabled' | 'delete') => {
    const selected = selection.selectedKeys;
    setConfirmation({ base: detail, items: action === 'delete' ? detail.items.filter(item => !selected.has(item.id)) : detail.items.map(item => selected.has(item.id) ? { ...item, status: action } : item),
      title: t(action === 'delete' ? '删除选中字典项' : action === 'active' ? '启用选中字典项' : '禁用选中字典项'), danger: action === 'delete', description: t('将修改选中的 {{count}} 个字典项。', { count: selected.size }) });
  };
  const table = useTable({ features, columns: writable ? [selection.column, ...columns] : columns.filter(column => column.id !== 'drag' && column.id !== 'actions'), data: items,
    state: { pagination }, autoResetPageIndex: false, onPaginationChange: next => { setPagination(next); selection.clear(); },
    meta: { writable, pending: busy, drag, onEdit: item => setEditor({ base: detail, item }), onRemove: remove,
      onToggle: item => submit({ base: detail, items: detail.items.map(row => row.id === item.id ? { ...row, status: row.status === 'active' ? 'disabled' : 'active' } : row) }) } satisfies ItemMeta,
  });
  return <>
    {conflict && !editor && !confirmation && <FloatingError action={<Button variant="secondary" size="sm" disabled={busy} onClick={() => { selection.clear(); setConfirmation(null); setConflict(false); onRefresh(); }}>{t('刷新')}</Button>}>{t('字典项已发生变化，请刷新后重新编辑。')}</FloatingError>}
    <DataTableToolbar search={{ label: t('搜索字典项'), placeholder: t('搜索标签、值或备注'), value: search, onChange: value => { setSearch(value); resetPage(); } }}
      filters={<SimpleSelect aria-label={t('筛选状态')} value={status} onChange={value => { setStatus(value); resetPage(); }} options={[{ value: '', label: t('全部状态') }, { value: 'active', label: t('已启用') }, { value: 'disabled', label: t('已禁用') }]} />}
      actions={writable && <Button size="sm" disabled={busy || detail.items.length >= 512} onClick={() => setEditor({ base: detail, item: null })}><Plus size={14} />{t('新增字典项')}</Button>} />
    <DataTable table={table} busy={busy} className="table-fixed sm:min-w-[680px] max-sm:[&_td]:px-2 max-sm:[&_th]:px-2"
      columnClassNames={{ selection: 'w-10', drag: 'w-9 max-sm:w-8', label: 'sm:w-[24%]', value: 'w-[20%]', sort: 'w-16', status: 'w-16', actions: 'w-36 max-sm:w-20' }} compactHiddenColumns={['value', 'remark', 'sort']}
      rowProps={row => ({ ...drag.rowProps({ id: row.original.id }), className: cn(drag.dragId === row.original.id && 'opacity-50', drag.dropHint?.id === row.original.id && (drag.dropHint.mode === 'before' ? 'border-t-2 border-t-accent' : 'border-b-2 border-b-accent')) })}
      empty={{ title: needle || status ? t('没有匹配的字典项') : t('暂无字典项') }}
      selection={writable ? { ...selection.selection, busy, actions: [
        { id: 'enable', label: t('启用'), onSelect: () => bulk('active'), disabled: busy },
        { id: 'disable', label: t('禁用'), onSelect: () => bulk('disabled'), disabled: busy },
        { id: 'delete', label: t('删除'), variant: 'danger', onSelect: () => bulk('delete'), disabled: busy },
      ] } : undefined} />
    <DataTablePagination table={table} total={items.length} disabled={busy} onPageSizeChange={pageSize => { setPagination({ pageIndex: 0, pageSize }); selection.clear(); }} />
    {editor && <DictionaryItemDialog editor={editor} conflict={conflict} onClose={() => {
      setEditor(null);
      if (conflict) { setConflict(false); selection.clear(); onRefresh(); }
    }} onSave={async items => { await save.mutateAsync({ base: editor.base, items }); setEditor(null); }} />}
    {confirmation && <ConfirmDialog title={confirmation.title} description={confirmation.description} danger={confirmation.danger} confirmLabel={t('确认')} cancelLabel={t('取消')} pending={save.isPending}
      onConfirm={() => submit(confirmation)} onCancel={() => setConfirmation(null)} />}
  </>;
}

function DictionaryItemDialog({ editor, conflict, onClose, onSave }: { editor: ItemEditor; conflict: boolean; onClose: () => void; onSave: (items: DictionaryItemEntry[]) => Promise<void> }) {
  useLocale();
  const [confirmReload, setConfirmReload] = useState(false);
  const form = useAppForm<DictionaryItemEntry>({ schema: 'DictionaryItemEntry', defaultValues: editor.item ?? { id: '', label: '', value: '', remark: '', sort: Math.min(2147483647, Math.max(0, ...editor.base.items.map(item => item.sort)) + 1), status: 'active' },
    onSubmit: async values => {
      if (conflict) return;
      const item = { ...values, label: values.label.trim(), value: values.value.trim() };
      if (!item.label) { form.setError('label', { message: t('请输入标签') }); return; }
      if (!item.value) { form.setError('value', { message: t('请输入字典值') }); return; }
      if (editor.base.items.some(row => row.id !== editor.item?.id && row.value === item.value)) { form.setError('value', { message: t('同一字典内的值不能重复') }); return; }
      const items = editor.item ? editor.base.items.map(row => row.id === editor.item!.id ? item : row) : [...editor.base.items, item];
      try { await onSave(items); } catch (error) {
        if (!(error instanceof AppError && error.code === 'ENTITY_CONFLICT')) form.applyServerError(error);
      }
    },
  });
  return <FormDrawer title={editor.item ? t('编辑字典项') : t('新增字典项')} pending={form.formState.isSubmitting} onClose={onClose}>
    {conflict && <FloatingError action={<Button type="button" variant="secondary" size="sm" onClick={() => setConfirmReload(true)}>{t('刷新')}</Button>}>
      {t('字典项已发生变化，请刷新后重新编辑。')}
    </FloatingError>}
    {confirmReload && <ConfirmDialog title={t('刷新')} description={t('重新读取会丢弃当前草稿，是否继续？')} confirmLabel={t('确认刷新')} cancelLabel={t('保留草稿')} onConfirm={onClose} onCancel={() => setConfirmReload(false)} />}
    <AppForm form={form} layout="panel"><AppFormBody>
      <AppField name="label" label={t('显示标签')}><Input required maxLength={80} autoComplete="off" /></AppField>
      <AppField name="value" label={t('值')}><Input required maxLength={128} autoComplete="off" /></AppField>
      <AppField name="remark" label={t('备注')}><Textarea maxLength={200} rows={3} /></AppField>
      <AppField name="sort" label={t('排序')} rules={{ valueAsNumber: true }}><Input type="number" min={0} max={2147483647} required /></AppField>
      <AppControllerField name="status" label={t('启用')}>{({ value, onChange, ...field }) => <Switch {...field} showStateText={false} checked={value === 'active'} onChange={checked => onChange(checked ? 'active' : 'disabled')} />}</AppControllerField>
    </AppFormBody><AppFormFooter><Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button><Button type="submit" disabled={conflict} pending={form.formState.isSubmitting}>{t('保存')}</Button></AppFormFooter></AppForm>
  </FormDrawer>;
}

function DictionaryCreateDialog({ web, onClose, onCreated }: { web: WebClient; onClose: () => void; onCreated: (id: string) => void }) {
  useLocale(); const message = useMessage();
  const form = useAppForm<DictionaryCreateInput>({ schema: 'DictionaryCreateInput', defaultValues: { code: '', name: '', description: '' }, onSubmit: async values => {
    if (!values.name.trim()) { form.setError('name', { message: t('请输入名称') }); return; }
    try { const created = await web.createDictionary(values); message.success(t('字典类型已创建')); onCreated(created.id); onClose(); } catch (error) { form.applyServerError(error); }
  } });
  return <FormDrawer title={t('新增字典')} onClose={onClose} pending={form.formState.isSubmitting}><AppForm form={form} layout="panel"><AppFormBody>
    <AppField name="name" label={t('字典名称')}><Input required maxLength={80} autoComplete="off" /></AppField>
    <AppField name="code" label={t('类型编码')} hint={t('小写字母开头，仅含小写字母、数字与下划线；创建后不可修改。')}><Input required minLength={2} maxLength={64} autoComplete="off" placeholder="order_status" /></AppField>
    <AppField name="description" label={t('描述（可选）')}><Textarea maxLength={200} rows={3} /></AppField>
  </AppFormBody><AppFormFooter><Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button><Button type="submit" pending={form.formState.isSubmitting}>{t('创建')}</Button></AppFormFooter></AppForm></FormDrawer>;
}

function DictionaryEditDialog({ web, entry, onClose, onSaved }: { web: WebClient; entry: DictionarySummary; onClose: () => void; onSaved: () => void }) {
  useLocale(); const message = useMessage();
  const form = useAppForm<DictionaryUpdateInput>({ schema: 'DictionaryUpdateInput', defaultValues: { name: entry.name, description: entry.description }, onSubmit: async values => {
    if (!values.name.trim()) { form.setError('name', { message: t('请输入名称') }); return; }
    try { await web.updateDictionary(entry.id, values); message.success(t('字典类型已更新')); onSaved(); onClose(); } catch (error) { form.applyServerError(error); }
  } });
  return <FormDrawer title={t('编辑字典类型')} onClose={onClose} pending={form.formState.isSubmitting}><AppForm form={form} layout="panel"><AppFormBody>
    <AppField name="name" label={t('字典名称')}><Input required maxLength={80} autoComplete="off" /></AppField>
    <div className="flex flex-col gap-2"><span className="text-sm font-medium">{t('类型编码')}</span><p className="break-all text-sm text-muted">{entry.code}</p><p className="text-xs text-muted">{t('类型编码创建后不可修改。')}</p></div>
    <AppField name="description" label={t('描述（可选）')}><Textarea maxLength={200} rows={3} /></AppField>
  </AppFormBody><AppFormFooter><Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button><Button type="submit" pending={form.formState.isSubmitting}>{t('保存')}</Button></AppFormFooter></AppForm></FormDrawer>;
}
