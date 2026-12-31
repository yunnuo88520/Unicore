// Author: yunnuo <ymz@ebox.vip>
// Description: Optional Notes demo overview; reusable workspace structure lives outside this module.
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FloatingError } from '@unicore/ui/message';
import { Link } from '@tanstack/react-router';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { ArrowRight, ArrowUpRight, CheckCircle2, Circle, Clock3, FilePlus2, NotebookPen, NotebookText, PencilLine, Plus } from 'lucide-react';
import type { AppClient, NoteEntry, NoteOverview, NoteQuery } from '@unicore/sdk';
import { Badge, Button, buttonVariants, EmptyState, SimpleSelect, Skeleton } from '@unicore/ui';
import { useI18n } from '../../i18n';
import { canAction } from '../../permissions';
import type { PageProps } from '../../router';
import { DataTable, DataTablePagination, DataTableToolbar } from '../../components/data-table';
import { RuntimeOverview } from '../../components/overview/standalone-status';
import { Metric, OverviewError, OverviewHeader, OverviewLoading, OverviewMetricsLoading, Panel, SnapshotBadge, timeText } from '../../components/overview/shared';

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, NoteEntry>();
const emptyNotes: NoteEntry[] = [];
const initialQuery: NoteQuery = { search: '', status: '', sort: 'updated_at', direction: 'desc', page: 1 };
type SetQuery = Dispatch<SetStateAction<NoteQuery>>;

// Browser pages and native windows have different scrolling owners. Measure the
// visible content bounds and leave an already visible details region in place.
function revealDetails(element: HTMLElement | null) {
  if (!element) return;
  const rect = element.getBoundingClientRect();
  const main = element.closest('main');
  const mainBounds = main && /auto|scroll/.test(getComputedStyle(main).overflowY) ? main.getBoundingClientRect() : null;
  const header = element.closest('.main-shell')?.querySelector('.topbar')?.getBoundingClientRect();
  const top = Math.max(header?.bottom ?? 0, mainBounds?.top ?? 0);
  const bottom = Math.min(window.innerHeight, mainBounds?.bottom ?? window.innerHeight);
  element.focus({ preventScroll: true });
  if (rect.top < top || rect.bottom > bottom) {
    element.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
}

function NewNoteLink({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  return <Link className={`${buttonVariants({ variant: 'secondary', size: compact ? 'sm' : 'md' })} ${compact ? 'w-full justify-start' : ''}`} to="/notes" search={{ create: '1', search: '' }}><Plus size={14} aria-hidden="true" />{t('新建笔记')}</Link>;
}

function ContinueNoteCard({ note, canOpen, wide }: { note: NoteOverview['recent'][number]; canOpen: boolean; wide: boolean }) {
  const { t } = useI18n();
  const className = `group flex min-h-32 min-w-0 flex-col gap-4 rounded-lg border border-overview-line/80 p-4 outline-none ${wide ? 'sm:col-span-2' : ''} ${canOpen ? 'transition-colors hover:border-primary/30 hover:bg-primary/3 focus-visible:ring-2 focus-visible:ring-focus' : ''}`;
  const content = <>
    <div className="flex items-center justify-between gap-2"><Badge variant="subtle" className="gap-1"><Circle size={11} aria-hidden="true" />{t('进行中')}</Badge>{canOpen && <ArrowUpRight size={15} className="shrink-0 text-muted transition-colors group-hover:text-primary" aria-hidden="true" />}</div>
    <h3 className={`line-clamp-2 break-words text-sm font-medium leading-relaxed text-ink ${canOpen ? 'group-hover:text-primary' : ''}`}>{note.title}</h3>
    <time className="mt-auto text-xs tabular-nums text-muted" dateTime={new Date(note.updated_at * 1000).toISOString()}>{t('更新于 {{date}}', { date: timeText(note.updated_at) })}</time>
  </>;
  return canOpen ? <Link to="/notes" search={{ search: note.title, create: '' }} className={className}>{content}</Link> : <article className={className}>{content}</article>;
}

export function NotesOverview(props: PageProps & { showRuntime?: boolean }) {
  const { client, metadata, showRuntime } = props;
  const { t } = useI18n();
  const api = client.notes!;
  const local = metadata.profile !== 'web-platform';
  const cache = useQueryClient();
  const [days, setDays] = useState(7);
  const [query, setQuery] = useState<NoteQuery>(initialQuery);
  const [search, setSearch] = useState('');
  const details = useRef<HTMLElement>(null);
  const summary = useQuery({ queryKey: ['notes', 'overview', days], queryFn: () => api.notesOverview(days), placeholderData: keepPreviousData });
  const canCreate = canAction(metadata, 'createNote');
  const canList = local || !!metadata.current_user?.roles.includes('super_admin') || !!metadata.current_user?.operation_ids?.includes('listNotes');
  const data = summary.data;
  const filterDetails = (status: NoteQuery['status']) => {
    setSearch('');
    setQuery(current => ({ ...current, search: '', status, page: 1 }));
    requestAnimationFrame(() => revealDetails(details.current));
  };
  const continuation = data && <div className="grid min-w-0 items-start gap-4 @min-[40rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title={t('继续工作')} hint={t('最近更新的进行中笔记，不受统计范围限制。')}
          action={canList && <Button variant="ghost" size="sm" onClick={() => filterDetails('open')} aria-controls="personal-note-details">{t('查看全部')}<ArrowRight size={14} aria-hidden="true" /></Button>}>
          {data.recent.length ? <div className="grid gap-3 p-5 sm:grid-cols-2">{data.recent.slice(0, 4).map(note => <ContinueNoteCard key={note.id} note={note} canOpen={canList} wide={data.recent.length === 1} />)}</div> : <EmptyState icon={NotebookPen} title={t('暂时没有进行中的笔记')} description={data.total ? t('当前笔记均已完成，可以查看已完成内容或开始一篇新笔记。') : t('新建一篇笔记，让下一件事有个开始。')}
            action={data.total && canList ? <Button variant="secondary" onClick={() => filterDetails('done')}>{t('查看已完成笔记')}</Button> : canCreate ? <NewNoteLink /> : undefined} />}
        </Panel>
        <Panel title={t('快捷入口')}>
          <div className="flex min-w-0 flex-col gap-4 p-5">
            {canCreate && <NewNoteLink compact />}
            {canList && <>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="secondary" className={`min-w-0 px-2 ${query.status === 'open' ? 'border-primary-line bg-primary-soft text-primary' : ''}`} aria-controls="personal-note-details" aria-pressed={query.status === 'open'} onClick={() => filterDetails('open')}><Circle size={13} aria-hidden="true" />{t('进行中')}</Button>
                <Button size="sm" variant="secondary" className={`min-w-0 px-2 ${query.status === 'done' ? 'border-primary-line bg-primary-soft text-primary' : ''}`} aria-controls="personal-note-details" aria-pressed={query.status === 'done'} onClick={() => filterDetails('done')}><CheckCircle2 size={13} aria-hidden="true" />{t('已完成')}</Button>
              </div>
              <RecentNotes client={client} />
            </>}
            {!canCreate && !canList && <p className="text-xs leading-relaxed text-muted">{t('当前仅可查看笔记概况。')}</p>}
          </div>
        </Panel>
      </div>;
  const detailPanel = canList && <section id="personal-note-details" ref={details} tabIndex={-1} aria-label={t('笔记明细')} className="scroll-mt-24 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <PersonalDetails client={client} local={local} canCreate={canCreate} query={query} setQuery={setQuery} search={search} setSearch={setSearch} />
    </section>;
  return <>
    <OverviewHeader section={t('我的笔记')} days={days} onDays={setDays} generatedAt={summary.isPlaceholderData ? undefined : data?.generated_at} busy={summary.isFetching} onRefresh={() => void cache.invalidateQueries({ queryKey: ['notes'] })} />
    {summary.isError && data && <FloatingError action={<Button variant="secondary" size="sm" pending={summary.isFetching} onClick={() => void summary.refetch()}>{t('重试')}</Button>}>{t('概览加载失败')}</FloatingError>}
    {summary.isPending ? <OverviewLoading variant="personal" /> : summary.isError && !data ? <OverviewError busy={summary.isFetching} retry={() => void summary.refetch()} /> : data && <>
      {summary.isPlaceholderData ? <div role="status" aria-label={t('正在加载概览')}><OverviewMetricsLoading /></div> : <section aria-label={t('笔记统计')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric icon={NotebookText} label={t('全部笔记')} value={data.total} detail={t('已完成 {{count}} 篇', { count: data.done })} status={<SnapshotBadge />} />
        <Metric icon={Circle} label={t('进行中笔记')} value={data.open} detail={t('等待继续整理的内容')} status={<SnapshotBadge />} />
        <Metric icon={FilePlus2} label={t('本期新增')} value={data.created} previous={data.previous_created} />
        <Metric icon={PencilLine} label={t('本期编辑')} value={data.updated} previous={data.previous_updated} />
      </section>}
      <p className="-mt-2 text-xs leading-relaxed text-muted">{t('本期编辑按最近编辑日期去重统计笔记数，不代表编辑次数。')}</p>
    </>}
    <RuntimeOverview source={props} enabled={showRuntime ?? false}>
      {local && showRuntime ? <>{detailPanel}{continuation}</> : <>{continuation}{detailPanel}</>}
    </RuntimeOverview>
  </>;
}

function RecentNotes({ client }: { client: AppClient }) {
  const { t } = useI18n();
  // Share the unfiltered list cache with the details table. This
  // subscription stays unfiltered when the independent details table changes.
  const recent = useQuery({ queryKey: ['notes', 'overview-list', initialQuery], queryFn: () => client.notes!.listNotes(initialQuery, 'mine') });
  return <section className="min-w-0 border-t border-overview-line/80 pt-4" aria-label={t('近期更新')}>
    <h3 className="mb-4 flex items-center gap-2 text-xs font-medium text-ink"><Clock3 size={14} className="text-muted" aria-hidden="true" />{t('近期更新')}</h3>
    {recent.isError && recent.data && <FloatingError action={<Button variant="secondary" size="sm" pending={recent.isFetching} onClick={() => void recent.refetch()}>{t('重试')}</Button>}>{t('近期更新加载失败')}</FloatingError>}
    {recent.isPending ? <div role="status" aria-label={t('正在加载近期更新')} className="flex flex-col gap-4">{[0, 1, 2, 3, 4].map(i => <div key={i}><Skeleton className="h-3 w-3/4" /><Skeleton className="mt-2 h-3 w-1/2" /></div>)}</div>
      : recent.isError && !recent.data ? <div role="alert" className="text-xs text-muted"><p>{t('近期更新加载失败')}</p><Button variant="ghost" size="sm" onClick={() => void recent.refetch()}>{t('重试')}</Button></div>
      : recent.data.items.length ? <ol className="flex flex-col gap-4">{recent.data.items.slice(0, 5).map(note => <li key={note.id} className="relative min-w-0 border-s border-primary/20 ps-3">
        <Link to="/notes" search={{ search: note.title, create: '' }} className="group block min-w-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus"><span className="block truncate text-xs font-medium text-ink group-hover:text-primary" title={note.title}>{note.title}</span><time className="mt-1 block text-xs tabular-nums text-muted" dateTime={new Date(note.updated_at * 1000).toISOString()}>{timeText(note.updated_at)}</time></Link>
      </li>)}</ol> : <p className="text-xs leading-relaxed text-muted">{t('暂无近期更新，创建笔记后会显示在这里。')}</p>}
  </section>;
}

function PersonalDetails({ client, local, canCreate, query, setQuery, search, setSearch }: {
  client: AppClient; local: boolean; canCreate: boolean; query: NoteQuery; setQuery: SetQuery; search: string; setSearch: (value: string) => void;
}) {
  const { t } = useI18n();
  const list = useQuery({ queryKey: ['notes', 'overview-list', query], queryFn: () => client.notes!.listNotes(query, 'mine'), placeholderData: keepPreviousData });
  const filtered = !!query.search || !!query.status;
  const columns = helper.columns([
    helper.display({ id: 'title', header: () => t('笔记标题'), cell: info => <div className="min-w-0"><Link className="block max-w-56 truncate font-medium text-ink hover:text-primary max-sm:max-w-40" to="/notes" search={{ search: info.row.original.title, create: '' }}>{info.row.original.title}</Link><time className="mt-1 block text-xs tabular-nums text-muted sm:hidden">{timeText(info.row.original.updated_at)}</time></div> }),
    helper.display({ id: 'status', header: () => t('状态'), cell: info => <Badge variant={info.row.original.status === 'done' ? 'success' : 'subtle'}>{info.row.original.status === 'done' ? t('已完成') : t('进行中')}</Badge> }),
    helper.display({ id: 'updated', header: () => t('最近更新'), cell: info => <time className="block whitespace-nowrap tabular-nums text-muted">{timeText(info.row.original.updated_at)}</time> }),
  ]);
  const table = useTable({ features, columns, data: list.data?.items ?? emptyNotes, getRowId: row => row.id });
  return <Panel title={t('笔记明细')} hint={local ? t('全部本地笔记，独立于上方统计范围；按最近更新排序。') : t('全部个人笔记，独立于上方统计范围；按最近更新排序。')}>
    <div className="flex min-w-0 flex-col gap-4 p-5">
      <DataTableToolbar search={{ label: t('搜索笔记标题'), placeholder: t('搜索笔记标题'), value: search, maxLength: 128, onChange: setSearch, onSubmit: () => setQuery(current => ({ ...current, search, page: 1 })) }}>
        <SimpleSelect label={t('笔记状态')} className="w-36" value={query.status} onChange={status => setQuery(current => ({ ...current, status: status as NoteQuery['status'], page: 1 }))} options={[{ value: '', label: t('全部状态') }, { value: 'open', label: t('进行中') }, { value: 'done', label: t('已完成') }]} />
      </DataTableToolbar>
      <DataTable compactHiddenColumns={['updated']} columnClassNames={{ updated: 'whitespace-nowrap text-start' }} table={table} pending={list.isPending} busy={list.isFetching} error={list.error} onRetry={() => void list.refetch()} wrapperClassName="rounded-xl border-overview-line/80" className="[&_th]:h-10 [&_td]:py-3"
        empty={{ icon: NotebookPen, title: filtered ? t('没有匹配的笔记') : t('还没有笔记'), hint: filtered ? t('试试其他关键词或状态。') : t('新建一篇笔记，让下一件事有个开始。'),
          action: filtered ? <Button variant="secondary" size="sm" onClick={() => { setSearch(''); setQuery(initialQuery); }}>{t('清除筛选')}</Button> : canCreate ? <NewNoteLink /> : undefined }} />
      <DataTablePagination page={query.page} pageSize={list.data?.page_size ?? 20} total={list.data?.total ?? 0} disabled={list.isFetching} onPageChange={page => setQuery(current => ({ ...current, page }))} />
    </div>
  </Panel>;
}
