// Author: yunnuo <ymz@ebox.vip>
// Description: Global governance summaries for super administrators and scoped entry points for delegated operators.
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import type { Dashboard, DashboardQuery, WebClient } from '@unicore/sdk';
import { Badge, EmptyState, SimpleSelect } from '@unicore/ui';
import { Activity, ArrowRight, ChevronRight, ScrollText, ShieldAlert, UserPlus, Users } from 'lucide-react';
import { useI18n } from '../../i18n';
import { auditActionLabel, auditActorLabel } from './audit-labels';
import { isAdministrator } from '../../routes';
import type { PageProps } from '../../router';
import { DataTable, DataTablePagination, DataTableToolbar } from '../../components/data-table';
import { EntryOverview, Extensions, Metric, OverviewError, OverviewHeader, OverviewLoading, Panel, SnapshotBadge, Trend, numberText, timeText } from '../../components/overview/shared';

const features = tableFeatures({});
type Audit = Dashboard['audit'][number];
const helper = createColumnHelper<typeof features, Audit>();
const emptyAudit: Audit[] = [];
const needsAttention = (action: string) => /\.(failed|denied|invalid|rejected)$/.test(action);

export function AdminOverviewPage(props: PageProps) {
  const { t } = useI18n();
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    {isAdministrator(props.metadata) && props.client.web ? <GovernanceOverview web={props.client.web} widgets={<Extensions {...props} placement="primary" />} /> : <><OverviewHeader description={t('管理工作台 · 在授权范围内处理平台事务')} /><Extensions {...props} placement="primary" /><EntryOverview metadata={props.metadata} administrator /></>}
    <Extensions {...props} />
  </div>;
}

function OperationRank({ data, select }: { data: Dashboard; select: (action: string) => void }) {
  const { t, locale } = useI18n();
  return <Panel title={t('高频操作 Top 5')} className="lg:col-span-4">
    {!data.top_actions.length ? <EmptyState title={t('暂无操作排行')} /> :
      <ol className="grid gap-2 px-3 py-4">{data.top_actions.map(item => {
        const ratio = item.count / Math.max(1, data.events);
        const share = ratio.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 });
        const label = auditActionLabel(item.action);
        return <li key={item.action} className="min-w-0"><button type="button" className="flex w-full flex-col gap-2.5 rounded-md px-2 py-2.5 text-start text-sm text-ink hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus" onClick={() => select(item.action)} aria-controls="audit-details" title={t('查看操作：{{action}}', { action: label })}>
          <span className="flex w-full items-center gap-2"><span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="font-medium tabular-nums">{numberText(item.count)}</span><span className="w-14 text-end text-xs tabular-nums text-muted" title={t('占全部操作的 {{percent}}', { percent: share })}>{share}</span><ChevronRight size={13} className="text-subtle" aria-hidden="true" />
          </span>
          <span aria-hidden="true" className="h-1.5 w-full rounded-full bg-primary-soft"><span className="block h-full rounded-full bg-primary" style={{ width: `${ratio * 100}%` }} /></span>
        </button></li>;
      })}</ol>}
  </Panel>;
}

function GovernanceOverview({ web, widgets }: { web: WebClient; widgets: React.ReactNode }) {
  const { t } = useI18n();
  const [query, setQuery] = useState<DashboardQuery>({ days: 7, search: '', status: '', page: 1 });
  const [search, setSearch] = useState('');
  const details = useRef<HTMLElement>(null);
  function drillDown(action: string) {
    setSearch(action);
    setQuery(current => ({ ...current, search: action, status: action ? '' : 'attention', page: 1 }));
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // No placeholder data across ranges: an old period must never be labelled as a new one.
  const summary = useQuery({ queryKey: ['admin-dashboard', query], queryFn: () => web.adminDashboard(query), placeholderData: previous => previous?.days === query.days ? previous : undefined });
  const data = summary.data;
  const columns = helper.columns([
    helper.display({ id: 'action', header: () => t('操作类型'), cell: info => <div><span className="block max-w-72 truncate text-sm font-medium text-ink max-sm:max-w-40">{auditActionLabel(info.row.original.action)}</span><code className="mt-1 block max-w-72 truncate text-xs text-muted max-sm:max-w-40" title={info.row.original.action}>{info.row.original.action}</code><span className="mt-1 block max-w-40 truncate text-xs text-muted sm:hidden">{auditActorLabel(info.row.original)}</span><time className="mt-1 block whitespace-nowrap text-xs tabular-nums text-muted sm:hidden">{timeText(info.row.original.created_at)}</time></div> }),
    helper.display({ id: 'actor', header: () => t('操作人'), cell: info => <span className="block max-w-52 truncate font-medium text-ink" title={auditActorLabel(info.row.original)}>{auditActorLabel(info.row.original)}</span> }),
    helper.display({ id: 'status', header: () => t('状态'), cell: info => <Badge variant={needsAttention(info.row.original.action) ? 'warning' : 'subtle'}>{needsAttention(info.row.original.action) ? t('需关注') : t('常规')}</Badge> }),
    helper.display({ id: 'created', header: () => t('时间'), cell: info => <time className="block whitespace-nowrap tabular-nums text-muted">{timeText(info.row.original.created_at)}</time> }),
  ]);
  const table = useTable({ features, columns, data: data?.audit ?? emptyAudit, getRowId: row => row.id });
  return <>
    <OverviewHeader description={t('平台治理 · 账号增长、操作活动与安全关注')} days={query.days} onDays={days => setQuery(current => ({ ...current, days, page: 1 }))} generatedAt={data?.generated_at} busy={summary.isFetching} onRefresh={() => void summary.refetch()} />
    {widgets}
    {summary.isPending ? <OverviewLoading /> : summary.isError ? <OverviewError busy={summary.isFetching} retry={() => void summary.refetch()} /> : data && <>
      <section aria-label={t('平台统计')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric icon={Users} label={t('账号总量')} value={data.total_users} detail={t('统一账号，包含管理成员')} status={<SnapshotBadge />} />
        <Metric icon={UserPlus} label={t('本期新增账号')} value={data.new_users} previous={data.previous_new_users} />
        <Metric icon={Activity} label={t('操作事件')} value={data.events} previous={data.previous_events} />
        <Metric icon={ShieldAlert} label={t('安全关注事件')} value={data.attention} previous={data.previous_attention} attention={data.attention > 0} decreaseIsGood status={data.attention > 0 && <button type="button" aria-label={t('查看关注事件')} aria-controls="audit-details" className="inline-flex items-center gap-1 rounded text-xs text-warning hover:underline focus-visible:ring-2 focus-visible:ring-focus" onClick={() => drillDown('')}>{t('查看明细')}<ArrowRight size={13} aria-hidden="true" /></button>} />
      </section>
      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <Trend title={t('平台活动')} hint={t('审计事件按日汇总；关注事件属于操作事件的子集。')} data={data.activity.map(row => ({ date: row.date, primary: row.count, secondary: row.attention }))} primary={t('操作事件')} secondary={t('需关注')} />
        <OperationRank data={data} select={drillDown} />
      </div>
    </>}
    <section id="audit-details" ref={details} tabIndex={-1} aria-label={t('操作明细')} className="scroll-mt-20 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus">
    <Panel title={t('操作明细')} hint={t('仅含所选范围。失败、拒绝、无效及驳回事件标记为需关注，不代表实例健康状态。')}>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        <DataTableToolbar search={{ label: t('搜索操作或操作人'), placeholder: t('搜索操作或操作人'), maxLength: 128, value: search, onChange: setSearch, onSubmit: () => setQuery(current => ({ ...current, search, page: 1 })) }}>
          <SimpleSelect label={t('事件状态')} value={query.status} className="w-36" onChange={status => setQuery(current => ({ ...current, status: status as DashboardQuery['status'], page: 1 }))} options={[{ value: '', label: t('全部状态') }, { value: 'normal', label: t('常规') }, { value: 'attention', label: t('需关注') }]} />
        </DataTableToolbar>
        <DataTable compactHiddenColumns={['actor', 'created']} columnClassNames={{ created: 'whitespace-nowrap text-start' }} table={table} pending={summary.isPending} busy={summary.isFetching} error={summary.error} onRetry={() => void summary.refetch()} wrapperClassName="rounded-xl border-overview-line/80" className="[&_th]:h-10 [&_td]:py-3" empty={{ icon: ScrollText, title: t('没有匹配的操作记录'), hint: t('试试其他关键词、状态或统计范围。') }} />
        <DataTablePagination page={query.page} pageSize={data?.page_size ?? 10} total={data?.audit_total ?? 0} disabled={summary.isFetching} onPageChange={page => setQuery(current => ({ ...current, page }))} />
      </div>
    </Panel>
    </section>
  </>;
}
