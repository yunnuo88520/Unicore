// Author: yunnuo <ymz@ebox.vip>
// Description: Thumbnail grid alternative for scanning uploads visually, with parity for pending, busy, error and empty states.
import { FloatingError } from '@unicore/ui/message';
import { Download, Eye, File as FilePlaceholderIcon, Info, RotateCcw, Trash2 } from 'lucide-react';
import type { FileCatalogEntry, FileCatalogClient } from '@unicore/sdk';
import { Alert, Badge, Button, EmptyState, Skeleton } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t } from '../../../i18n';
import { FileThumb } from './file-thumb';
import { formatSize, stateLabel } from './shared';

export function FilesGrid({
  entries,
  catalog,
  pending = false,
  busy = false,
  error,
  onRetry,
  onPreview,
  onDetail,
  onDelete,
  onDownload,
}: {
  entries: FileCatalogEntry[];
  catalog: FileCatalogClient;
  pending?: boolean;
  busy?: boolean;
  error?: { message: string } | null;
  onRetry?: () => void;
  onPreview: (entry: FileCatalogEntry) => void;
  onDetail: (entry: FileCatalogEntry) => void;
  onDelete: (entry: FileCatalogEntry) => void;
  onDownload: (entry: FileCatalogEntry) => void;
}) {
  if (pending) {
    return (
      <div role="status" aria-busy="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <span className="sr-only">{t('正在加载…')}</span>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-2.5">
            <Skeleton className="aspect-4/3 w-full rounded-md" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ))}
      </div>
    );
  }
  const retryButton = onRetry && (
    <Button variant="secondary" size="sm" pending={busy} onClick={onRetry}>
      {!busy && <RotateCcw size={13} />}
      {t('重试')}
    </Button>
  );
  if (error && !entries.length) {
    return (
      <div role="alert" className="flex min-h-36 flex-wrap items-center justify-center gap-3 rounded-lg border border-line bg-surface px-4 py-8">
        <span className="text-sm text-danger">{t(error.message)}</span>
        {retryButton}
      </div>
    );
  }
  if (!entries.length) {
    return (
      <div role="status" className="rounded-lg border border-line bg-surface">
        <EmptyState icon={FilePlaceholderIcon} title={t('没有匹配的文件')} description={t('更改搜索或筛选条件后重试。')} />
      </div>
    );
  }
  const showBusy = busy && !pending;
  return (
    <div className="flex min-w-0 flex-col gap-2" aria-busy={busy || undefined}>
      {showBusy && <div aria-hidden="true" className="ui-busy-bar rounded-full" />}
      {error && <FloatingError action={retryButton}>{t(error.message)}</FloatingError>}
      <ul className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4', showBusy && 'opacity-70 transition-opacity duration-150')}>
        {entries.map(entry => <li key={entry.file.file_id} className="group relative flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-2.5 transition-colors hover:border-line-strong">
          <button type="button" aria-label={t('预览 {{name}}', { name: entry.file.original_name })} className="relative block aspect-4/3 w-full overflow-hidden rounded-md border border-line bg-surface-alt" onClick={() => onPreview(entry)}>
            <FileThumb entry={entry} catalog={catalog} iconSize={30} className="h-full w-full rounded-none border-0 bg-surface-alt" />
            {entry.file.state !== 'ready' && <span className="absolute start-1.5 top-1.5"><Badge variant="warning">{stateLabel(entry.file.state)}</Badge></span>}
          </button>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium" title={entry.file.original_name}>{entry.file.original_name}</span>
            <span className="block text-2xs tabular-nums text-muted">{formatSize(entry.file.size)}</span>
          </span>
          <span className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            {entry.file.capabilities.download && <Button variant="ghost" size="icon" className="size-7" aria-label={t('预览 {{name}}', { name: entry.file.original_name })} onClick={() => onPreview(entry)}><Eye size={14} /></Button>}
            {entry.file.capabilities.download && <Button variant="ghost" size="icon" className="size-7" aria-label={t('下载文件')} onClick={() => onDownload(entry)}><Download size={14} /></Button>}
            <Button variant="ghost" size="icon" className="size-7" aria-label={t('详情 {{name}}', { name: entry.file.original_name })} onClick={() => onDetail(entry)}><Info size={14} /></Button>
            {entry.file.capabilities.delete && <Button variant="ghost" size="icon" className="size-7 text-danger hover:text-danger" aria-label={t('删除文件 {{name}}', { name: entry.file.original_name })} onClick={() => onDelete(entry)}><Trash2 size={14} /></Button>}
          </span>
        </li>)}
      </ul>
    </div>
  );
}
