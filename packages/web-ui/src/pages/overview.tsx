// Author: yunnuo <ymz@ebox.vip>
// Description: Personal and local overviews stay within owned data and the modules actually installed.
import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { ArrowUpRight, NotebookPen, Plus } from 'lucide-react';
import type { NoteEntry, NoteQuery } from '@unicore/sdk';
import { Badge, buttonVariants, EmptyState, SimpleSelect } from '@unicore/ui';
import { useI18n } from '../i18n';
import { canAccess } from '../routes';
import { canAction } from '../permissions';
import type { PageProps } from '../router';
import { DataTable, DataTablePagination, DataTableToolbar } from '../components/data-table';
import { EntryOverview, Extensions, Metric, OverviewError, OverviewHeader, OverviewLoading, Panel, SnapshotBadge, Trend, timeText } from '../components/overview/shared';

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, NoteEntry>();
const emptyNotes: NoteEntry[] = [];

export function OverviewPage(props: PageProps) {
  const { t } = useI18n();
  const { metadata, client } = props;
  const available = __FEATURE_NOTES__ && canAccess('notes', metadata) && !!client.notes && !!client.notes.notesOverview && metadata.identity_realm !== 'administrator';
  const permitted = metadata.profile !== 'web-platform' || !!metadata.current_user?.roles.includes('super_admin') || !!metadata.current_user?.operation_ids?.includes('notesOverview');
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    {available && permitted ? <PersonalOverview {...props} /> : <><OverviewHeader description={metadata.profile === 'web-platform' ? t('我的工作 · 只汇总属于你的内容') : t('本地工作 · 专注于这台设备上的内容')} /><EntryOverview metadata={metadata} /></>}
    <Extensions {...props} />
  </div>;
}

function PersonalOverview({ client, metadata }: PageProps) {
  const { t } = useI18n();
  const api = client.notes!;
  const local = metadata.profile !== 'web-platform';
  const cache = useQueryClient();
  const [days, setDays] = useState(7);
  const summary = useQuery({ queryKey: ['notes', 'overview', days], queryFn: () => api.notesOverview(days) });
  const canCreate = canAction(metadata, 'createNote');
  const data = summary.data;
  return <>
    <OverviewHeader description={local ? t('本地工作 · 专注于这台设备上的内容') : t('我的工作 · 只汇总属于你的内容')} days={days} onDays={setDays} generatedAt={data?.generated_at} busy={summary.isFetching} onRefresh={() => void cache.invalidateQueries({ queryKey: ['notes'] })}
      actions={canCreate && <Link className={buttonVariants({ variant: 'secondary' })} to="/notes" search={{ create: '1', search: '' }}><Plus size={14} />{t('新建笔记')}</Link>} />
    {summary.isPending ? <OverviewLoading /> : summary.isError ? <OverviewError retry={() => void summary.refetch()} /> : data && <>
      <section aria-label={t('笔记统计')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric label={t('全部笔记')} value={data.total} detail={t('已完成 {{count}} 篇', { count: data.done })} status={<SnapshotBadge />} />
        <Metric label={t('进行中笔记')} value={data.open} detail={t('等待继续整理的内容')} status={<SnapshotBadge />} />
        <Metric label={t('本期新增')} value={data.created} previous={data.previous_created} />
        <Metric label={t('本期编辑')} value={data.updated} previous={data.previous_updated} />
      </section>
      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <Trend title={t('笔记活动')} hint={t('按创建日与最近编辑日统计；编辑为去重笔记数。')} data={data.activity.map(row => ({ date: row.date, primary: row.created, secondary: row.updated }))} primary={t('新增笔记')} secondary={t('编辑笔记')} />
        <Panel title={t('继续工作')} hint={t('最近更新的 5 篇进行中笔记，不受统计范围限制。')} className="lg:col-span-4">
          {data.recent.length ? <ul className="divide-y divide-line px-5 py-2">{data.recent.map(note => <li key={note.id}><Link to="/notes" search={{ search: note.title, create: '' }} className="group flex min-w-0 items-center gap-3 py-4">
            <NotebookPen size={16} className="shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink group-hover:text-accent">{note.title}</span><time className="mt-1 block text-xs tabular-nums text-muted">{timeText(note.updated_at)}</time></span><ArrowUpRight size={14} className="shrink-0 text-subtle" aria-hidden="true" />
          </Link></li>)}</ul> : <div className="flex min-h-64 items-center justify-center p-5"><EmptyState title={t('暂时没有进行中的笔记')} description={t('新建一篇笔记，或到笔记列表查看已完成的内容。')} /></div>}
        </Panel>
      </div>
    </>}
    {(metadata.profile !== 'web-platform' || metadata.current_user?.roles.includes('super_admin') || metadata.current_user?.operation_ids?.includes('listNotes')) && <PersonalDetails client={client} />}
  </>;
}

function PersonalDetails({ client }: Pick<PageProps, 'client'>) {
  const { t } = useI18n();
  const [query, setQuery] = useState<NoteQuery>({ search: '', status: '', sort: 'updated_at', direction: 'desc', page: 1 });
  const [search, setSearch] = useState('');
  const list = useQuery({ queryKey: ['notes', 'overview-list', query], queryFn: () => client.notes!.listNotes(query, 'mine'), placeholderData: keepPreviousData });
  const columns = helper.columns([
    helper.display({ id: 'title', header: () => t('笔记标题'), cell: info => <div className="min-w-0"><Link className="block max-w-96 truncate font-medium text-ink hover:text-accent max-sm:max-w-40" to="/notes" search={{ search: info.row.original.title, create: '' }}>{info.row.original.title}</Link><time className="mt-1 block text-xs tabular-nums text-muted sm:hidden">{timeText(info.row.original.updated_at)}</time></div> }),
    helper.display({ id: 'status', header: () => t('状态'), cell: info => <Badge variant={info.row.original.status === 'done' ? 'success' : 'subtle'}>{info.row.original.status === 'done' ? t('已完成') : t('进行中')}</Badge> }),
    helper.display({ id: 'updated', header: () => t('最近更新'), cell: info => <time className="block whitespace-nowrap text-right tabular-nums text-muted">{timeText(info.row.original.updated_at)}</time> }),
  ]);
  const table = useTable({ features, columns, data: list.data?.items ?? emptyNotes, getRowId: row => row.id });
  return <Panel title={t('笔记明细')} hint={t('全部个人笔记，独立于上方统计范围；按最近更新排序。')}>
    <div className="flex min-w-0 flex-col gap-4 p-5">
      <DataTableToolbar search={{ label: t('搜索笔记标题'), placeholder: t('搜索笔记标题'), value: search, maxLength: 128, onChange: setSearch, onSubmit: () => setQuery(current => ({ ...current, search, page: 1 })) }}>
        <SimpleSelect label={t('笔记状态')} className="w-36" value={query.status} onChange={status => setQuery(current => ({ ...current, status: status as NoteQuery['status'], page: 1 }))} options={[{ value: '', label: t('全部状态') }, { value: 'open', label: t('进行中') }, { value: 'done', label: t('已完成') }]} />
      </DataTableToolbar>
      <DataTable compactHiddenColumns={['updated']} table={table} pending={list.isPending} busy={list.isFetching} error={list.error} onRetry={() => void list.refetch()} wrapperClassName="rounded-xl" className="[&_th:last-child]:text-right" empty={{ icon: NotebookPen, title: t('没有匹配的笔记'), hint: t('试试其他关键词或状态，或创建第一篇笔记。') }} />
      <DataTablePagination page={query.page} pageSize={list.data?.page_size ?? 20} total={list.data?.total ?? 0} disabled={list.isFetching} onPageChange={page => setQuery(current => ({ ...current, page }))} />
    </div>
  </Panel>;
}
