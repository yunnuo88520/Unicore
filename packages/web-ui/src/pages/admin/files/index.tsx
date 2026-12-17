// Author: yunnuo <ymz@ebox.vip>
// Description: Platform file governance: catalog views plus asynchronous storage migration control.
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Upload } from 'lucide-react';
import type { FileCatalogEntry } from '@unicore/sdk';
import { Button, ConfirmDialog, PageHeader, TabsPrimitive, useMessage } from '@unicore/ui';
import { canAction } from '../../../permissions';
import { defineMessages, t, useLocale } from '../../../i18n';
import { DataTablePagination, DataTableToolbar, selectionDeleteAction, useDataTableSelection } from '../../../components/data-table';
import { FileUploadDialog } from '../../../file-upload-dialog';
import { useRouteSearch, type PageProps } from '../../../router';
import { FileDetailDrawer } from './file-detail-drawer';
import { FilePreviewModal } from './file-preview-modal';
import { FilesGrid } from './files-grid';
import { FilesTable, fileTableFeatures } from './files-table';
import { FilesFilters, FilesViewSwitch } from './files-toolbar';
import { MigrationPanel } from './migration-panel';

const tabMessages = defineMessages([
  { id: 'catalog', label: '文件列表' },
  { id: 'migration', label: '存储迁移' },
] as const);
type TabKey = (typeof tabMessages)[number]['id'];

export function AdminFilesPage({ client, metadata }: PageProps) {
  useLocale();
  const catalog = client.fileCatalog;
  const storage = client.storage;
  if (!catalog || !storage) return <p role="alert" className="text-sm text-danger">{t('文件管理服务不可用')}</p>;
  return <FileGovernance client={client} metadata={metadata} />;
}

function FileGovernance({ client, metadata }: Pick<PageProps, 'client' | 'metadata'>) {
  const navigate = useNavigate();
  const search = useRouteSearch<{ tab?: string }>();
  const cache = useQueryClient();
  const message = useMessage();
  const migrations = client.storageMigrations;
  const tab: TabKey = search.tab === 'migration' && migrations ? 'migration' : 'catalog';
  const [uploadOpen, setUploadOpen] = useState(false);
  const canUpload = canAction(metadata, 'createMultipartUpload');
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ['file-catalog'] });
    void cache.invalidateQueries({ queryKey: ['migration-summary'] });
  };
  const change = (next: TabKey) => void navigate({ to: '/files', search: { tab: next }, replace: true });
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={t('文件管理')} description={t('查看与管理全实例私有文件：筛选、预览、删除，以及本地与云存储之间的异步迁移。')}
      actions={tab === 'catalog' && canUpload && <Button variant="primary" onClick={() => setUploadOpen(true)}><Upload size={15} />{t('上传文件')}</Button>} />
    <TabsPrimitive.Root value={tab} onValueChange={value => change(value as TabKey)}>
      <TabsPrimitive.List aria-label={t('文件管理视图')} className="mb-5">
        {tabMessages.map(item => <TabsPrimitive.Trigger key={item.id} value={item.id}>{t(item.label)}</TabsPrimitive.Trigger>)}
      </TabsPrimitive.List>
      <TabsPrimitive.Content value="catalog" forceMount hidden={tab !== 'catalog'} className="flex min-w-0 flex-col data-[state=inactive]:hidden">
        <FileCatalogPanel client={client} metadata={metadata} />
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="migration" forceMount hidden={tab !== 'migration'} className="flex min-w-0 flex-col data-[state=inactive]:hidden">
        {migrations ? <MigrationPanel client={client} canWrite={canAction(metadata, 'createStorageMigration')} />
          : <p role="alert" className="text-sm text-muted">{t('此运行形态不提供存储迁移。')}</p>}
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
    {uploadOpen && <FileUploadDialog client={client} title={t('上传文件')} onClose={() => setUploadOpen(false)} onUploaded={() => { setUploadOpen(false); message.success(t('文件上传完成')); refresh(); }} />}
  </div>;
}

function FileCatalogPanel({ client, metadata }: Pick<PageProps, 'client' | 'metadata'>) {
  const message = useMessage();
  const cache = useQueryClient();
  const catalog = client.fileCatalog!;
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(trimmed), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const [locationID, setLocationID] = useState('');
  const [purpose, setPurpose] = useState('');
  const [type, setType] = useState('');
  const [view, setView] = useState<'table' | 'grid'>('table');
  const [bulkDelete, setBulkDelete] = useState<FileCatalogEntry[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FileCatalogEntry | null>(null);
  const [preview, setPreview] = useState<{ entry: FileCatalogEntry; url?: string } | null>(null);
  const [detail, setDetail] = useState<FileCatalogEntry | null>(null);
  const locations = useQuery({ queryKey: ['storage-locations'], queryFn: () => client.storage!.storageLocations() });
  const listLocation = locationID === 'legacy-brand' ? 'legacy-brand' : locationID || undefined;
  const list = useQuery({
    queryKey: ['file-catalog', { search: debouncedSearch, page, locationID: listLocation, purpose, type }],
    queryFn: () => catalog.catalog({ search: debouncedSearch || undefined, page, location_id: listLocation, purpose: purpose || undefined, type: type || undefined }),
    placeholderData: keepPreviousData,
  });
  const entries = list.data?.items ?? [];
  const canModify = canAction(metadata, 'deleteCatalogFile');
  const rowSelection = useDataTableSelection(fileTableFeatures, {
    rows: entries,
    getKey: entry => entry.file.file_id,
    isSelectable: entry => entry.file.capabilities.delete,
    labels: {
      selectAll: t('选择本页可删除文件'),
      selectRow: entry => t('选择文件 {{name}}', { name: entry.file.original_name }),
    },
  });
  const previewLink = useQuery({
    queryKey: ['file-preview-link', preview?.entry.file.file_id, preview?.entry.etag],
    queryFn: () => catalog.access(preview!.entry.file.file_id, 'inline'),
    enabled: !!preview,
    staleTime: 4 * 60 * 1000,
  });
  const download = useMutation({
    mutationFn: (entry: FileCatalogEntry) => catalog.access(entry.file.file_id),
    onSuccess: (result, entry) => {
      const link = document.createElement('a');
      link.href = result.url;
      link.rel = 'noreferrer';
      link.download = entry.file.original_name;
      document.body.append(link);
      link.click();
      link.remove();
    },
    onError: error => message.error(error instanceof Error ? error.message : t('下载失败，请重试')),
  });
  const remove = useMutation({
    mutationFn: async (entry: FileCatalogEntry) => catalog.deleteFile(entry.file.file_id),
    onSuccess: (_data, entry) => { message.success(t('文件已删除')); setConfirmDelete(null); rowSelection.remove(entry.file.file_id); refresh(); },
  });
  const removeMany = useMutation({
    mutationFn: async (ids: string[]) => {
      const failures: string[] = [];
      for (const id of ids) {
        try { await catalog.deleteFile(id); } catch { failures.push(id); }
      }
      return failures;
    },
    onSuccess: (failures, ids) => {
      if (failures.length) message.open({ type: 'warning', content: t('删除完成，{{count}} 个文件失败', { count: failures.length }), duration: 6000 });
      else message.success(t('文件已删除'));
      const failed = new Set(failures);
      rowSelection.removeMany(ids.filter(id => !failed.has(id)));
      setBulkDelete(null);
      refresh();
    },
  });
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ['file-catalog'] });
    void cache.invalidateQueries({ queryKey: ['migration-summary'] });
  };
  const openPreview = (entry: FileCatalogEntry) => setPreview({ entry });
  const locations_ = locations.data?.items;
  const bulkActions = canModify ? [selectionDeleteAction({
    label: t('批量删除'),
    disabled: removeMany.isPending,
    onSelect: () => setBulkDelete([...rowSelection.selected]),
  })] : [];
  const tableSelection = canModify ? { ...rowSelection.selection, actions: bulkActions } : undefined;
  const resetPage = (apply: (value: string) => void) => (value: string) => { apply(value); setPage(1); rowSelection.clear(); };
  return <div className="flex min-w-0 flex-col gap-4">
    <DataTableToolbar
      search={{ label: t('搜索文件'), placeholder: t('文件名、文件 ID 或上传者'), value: search, maxLength: 200, onChange: value => { setSearch(value); setPage(1); rowSelection.clear(); }, onSubmit: () => { setDebouncedSearch(search.trim()); setPage(1); } }}
      actions={<FilesViewSwitch view={view} onView={next => { setView(next); rowSelection.clear(); }} />}>
      <FilesFilters locationID={locationID} onLocation={resetPage(setLocationID)}
        purpose={purpose} onPurpose={resetPage(setPurpose)}
        type={type} onType={resetPage(setType)} locations={locations_} />
    </DataTableToolbar>
    {view === 'table'
      ? <FilesTable entries={entries} locations={locations_} catalog={catalog} pending={list.isPending} busy={list.isFetching} error={list.error ? { message: list.error.message } : null}
          onRetry={() => void list.refetch()} selectionColumn={canModify ? rowSelection.column : undefined} selection={tableSelection}
          onPreview={openPreview} onDetail={setDetail} onDelete={setConfirmDelete} onDownload={entry => download.mutate(entry)} />
      : <FilesGrid entries={entries} catalog={catalog} pending={list.isPending} busy={list.isFetching} error={list.error ? { message: list.error.message } : null}
          onRetry={() => void list.refetch()} onPreview={openPreview} onDetail={setDetail} onDelete={setConfirmDelete} onDownload={entry => download.mutate(entry)} />}
    <DataTablePagination page={page} pageSize={list.data?.page_size ?? 20} total={list.data?.total ?? 0} onPageChange={setPage} disabled={list.isFetching || removeMany.isPending} />
    {preview && <FilePreviewModal entry={preview.entry} url={previewLink.data?.url} onClose={() => setPreview(null)} onDownload={entry => download.mutate(entry)} />}
    {detail && <FileDetailDrawer entry={detail} locations={locations_} catalog={catalog} onClose={() => setDetail(null)} onPreview={openPreview} onDownload={entry => download.mutate(entry)} onDelete={setConfirmDelete} />}
    {confirmDelete && <ConfirmDialog danger title={t('删除文件')} description={t('确定删除文件“{{name}}”？删除后无法恢复。', { name: confirmDelete.file.original_name })} confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={remove.isPending} onConfirm={() => remove.mutate(confirmDelete)} onCancel={() => setConfirmDelete(null)} />}
    {bulkDelete && <ConfirmDialog danger title={t('删除文件')} description={t('确定删除选中的 {{count}} 个文件？删除后无法恢复。', { count: bulkDelete.length })} confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={removeMany.isPending} onConfirm={() => removeMany.mutate(bulkDelete.map(entry => entry.file.file_id))} onCancel={() => setBulkDelete(null)} />}
  </div>;
}
