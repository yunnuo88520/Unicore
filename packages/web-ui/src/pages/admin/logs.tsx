// Author: yunnuo <ymz@ebox.vip>
// Description: Filtered audit records with server sorting and bounded CSV export, plus the mail delivery history table.
import { useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { createColumnHelper, createSortedRowModel, rowSortingFeature, tableFeatures, useTable, type SortingState } from '@tanstack/react-table';
import { Download, RotateCcw, ScrollText } from 'lucide-react';
import type { AuditLogQuery, AuditLogList, MailJobList, WebClient } from '@unicore/sdk';

type AuditEntry = AuditLogList['items'][number];
type MailJob = MailJobList['items'][number];
import { currentLocale, defineMessages, t, useI18n } from '../../i18n';
import { Badge, Button, Input, PageContainer, PageHeader, SimpleSelect, Tabs, useMessage } from '@unicore/ui';
import { DataTable, DataTablePagination, DataTableSortHeader, DataTableToolbar } from '../../components/data-table';
import { routes } from '../../routes';
import type { PageProps } from '../../router';
import { auditActionLabel as actionLabel, auditActorLabel } from './audit-labels';

const auditFeatures = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });
const mailFeatures = tableFeatures({});
const auditHelper = createColumnHelper<typeof auditFeatures, AuditEntry>();
const mailHelper = createColumnHelper<typeof mailFeatures, MailJob>();
const EMPTY_AUDIT: AuditEntry[] = [];
const EMPTY_JOBS: MailJob[] = [];
const PAGE_SIZES = [20, 50, 100] as const;
const jobStates = defineMessages({ pending: '待发送', sending: '发送中', sent: '服务已接受', dead: '已终止', cancelled: '已取消' });
const reasons = defineMessages({
  EXPIRED: '通知已过期', DISABLED: '通知已关闭或渠道已切换', MASTER_DISABLED: '系统通知已关闭', CHANNEL_DISABLED: '外部渠道已关闭',
  PROVIDER_CHANGED: '渠道类型已更换', DESTINATION_CHANGED: '原目的地已更换或无法核实',
  TIMEOUT: '投递超时', SMTP_AUTH_FAILED: 'SMTP 身份验证失败', SMTP_REJECTED: '邮件被服务器拒绝', SMTP_UNAVAILABLE: '邮件服务暂不可用',
  SMTP_CONFIG_INVALID: 'SMTP 配置无效', CHANNEL_RATE_LIMITED: '渠道限流', CHANNEL_REJECTED: '渠道拒绝接收', CHANNEL_INVALID: '渠道配置无效',
  CHANNEL_UNAVAILABLE: '渠道暂不可用', CONFIG_NOT_READY: '投递配置未就绪', PAYLOAD_INVALID: '无法读取投递内容', DELIVERY_FAILED: '发送失败',
});
const timeText = (seconds: number) => new Date(seconds * 1000).toLocaleString(currentLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

const auditColumns = auditHelper.columns([
  auditHelper.display({
    id: 'id',
    header: ({ column }) => <DataTableSortHeader label="ID" sorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() !== 'desc')} />,
    cell: info => <code title={info.row.original.id} className="font-mono text-2xs text-muted">{info.row.original.id.slice(0, 8)}</code>,
  }),
  auditHelper.display({
    id: 'action',
    header: () => t('操作类型'),
    cell: info => <Badge variant={info.row.original.action.endsWith('updated') ? 'subtle' : 'primary'}>{actionLabel(info.row.original.action)}</Badge>,
  }),
  auditHelper.display({
    id: 'actor',
    header: () => t('操作人'),
    cell: info => {
      const item = info.row.original;
      return <span className="flex flex-col" title={auditActorLabel(item)}>
        <span className="max-w-40 truncate">{auditActorLabel(item)}</span>
        {item.realm && <small className="text-2xs text-subtle">{item.realm === 'administrator' ? t('管理员') : t('普通用户')}</small>}
      </span>;
    },
  }),
  auditHelper.display({
    id: 'target',
    header: () => t('操作目标'),
    cell: info => <span title={info.row.original.target} className="block max-w-44 truncate text-muted">{info.row.original.target || '—'}</span>,
  }),
  auditHelper.display({
    id: 'detail',
    header: () => t('详情'),
    cell: info => <span title={info.row.original.detail} className="block max-w-52 truncate text-muted">{info.row.original.detail || '—'}</span>,
  }),
  auditHelper.display({
    id: 'ip',
    header: () => t('IP 地址'),
    cell: info => <span className="whitespace-nowrap font-mono text-2xs text-muted">{info.row.original.ip_address || '—'}</span>,
  }),
  auditHelper.display({
    id: 'created_at',
    header: ({ column }) => <DataTableSortHeader label={t('时间')} sorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() !== 'desc')} />,
    cell: info => <time className="whitespace-nowrap text-muted">{timeText(info.row.original.created_at)}</time>,
  }),
]);

const mailColumns = mailHelper.columns([
  mailHelper.display({
    id: 'state',
    header: () => t('状态'),
    cell: info => {
      const state = info.row.original.state;
      const label = t(jobStates[state as keyof typeof jobStates] ?? state);
      if (state === 'sent') return <Badge variant="success">{label}</Badge>;
      if (state === 'dead') return <Badge variant="danger">{label}</Badge>;
      return <Badge variant="subtle">{label}</Badge>;
    },
  }),
  mailHelper.display({id:'channel',header:()=>t('通知渠道'),cell:info=>info.row.original.channel==='wecom'?t('企业微信群机器人'):info.row.original.channel==='webhook'?'Webhook':t('邮件通知')}),
  mailHelper.display({ id: 'attempts', header: () => t('尝试次数'), cell: info => info.row.original.attempts }),
  mailHelper.display({
    id: 'created_at',
    header: () => t('创建时间'),
    cell: info => <time className="whitespace-nowrap text-muted">{new Date(info.row.original.created_at * 1000).toLocaleString(currentLocale())}</time>,
  }),
  mailHelper.display({
    id: 'result',
    header: () => t('结果'),
    cell: info => {
      const item = info.row.original;
      if (!item.last_error) return '—';
      const reason = Object.hasOwn(reasons, item.last_error)
        ? reasons[item.last_error as keyof typeof reasons]
        : item.state === 'cancelled' ? jobStates.cancelled : reasons.DELIVERY_FAILED;
      return <span className="flex flex-col gap-1 text-muted"><span>{t(reason)}</span><code className="text-2xs">{item.last_error}</code></span>;
    },
  }),
  mailHelper.display({id:'retry',header:()=>t('下次重试'),cell:info=>{
    const job=info.row.original;
    return job.state==='pending' && job.attempts>0 ? <time className="whitespace-nowrap">{timeText(job.available_at)}</time> : '—';
  }}),
]);

export function AdminLogsPage({ client, routeSearch }: PageProps) {
  if (!client.web) return null;
  return <LogsPanel web={client.web} initialTab={routeSearch?.tab === 'mail' ? 'mail' : 'audit'} />;
}

function LogsPanel({ web, initialTab }: { web: WebClient; initialTab: string }) {
  const { t } = useI18n();
  const message = useMessage();
  const [tab, setTab] = useState(initialTab);
  const [delivery, setDelivery] = useState({page:1, page_size:20, state:'', channel:''});
  const [sorting, setSorting] = useState<SortingState>([{ id: 'created_at', desc: true }]);
  const [query, setQuery] = useState<AuditLogQuery>({ action: '', search: '', start: 0, end: 0, sort: 'created_at', direction: 'desc', page: 1, page_size: 20 });
  const [searchInput, setSearchInput] = useState('');
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const searchRef = useRef('');
  searchRef.current = searchInput;
  const sort = sorting[0]?.id === 'id' ? 'id' : 'created_at';
  const direction = sorting[0]?.desc === false ? 'asc' : 'desc';
  const effective: AuditLogQuery = { ...query, sort, direction };
  const audit = useQuery({
    queryKey: ['system-logs', effective],
    queryFn: () => web.systemLogs(effective),
    enabled: tab === 'audit',
    placeholderData: keepPreviousData,
  });
  const mail = useQuery({
    queryKey: ['mail-jobs', delivery],
    queryFn: () => web.mailJobs({ ...delivery, state: delivery.state || undefined, channel: delivery.channel || undefined }),
    enabled: tab === 'mail',
    refetchInterval: tab === 'mail' ? 5000 : false,
  });
  const exported = useMutation({
    mutationFn: () => web.exportSystemLogs(effective),
    onSuccess: data => {
      const url = URL.createObjectURL(new Blob([data.content], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message[data.truncated ? 'warning' : 'success'](data.truncated ? t('已导出 {{v0}} 条，达到上限；请缩小筛选范围。', { v0: data.exported }) : t('已导出 {{v0}} 条操作日志', { v0: data.exported }));
    },
    onError: error => message.error(t(error.message)),
  });
  const filter = (patch: Partial<AuditLogQuery>) => setQuery(current => ({ ...current, ...patch, page: 1 }));
  const setDates = (from: string, to: string) => {
    const next = to ? new Date(`${to}T00:00:00`) : null;
    next?.setDate(next.getDate() + 1);
    filter({
      start: from ? Math.floor(new Date(`${from}T00:00:00`).getTime() / 1000) : 0,
      end: next ? Math.floor(next.getTime() / 1000) : 0,
    });
  };
  const resetFilters = () => {
    setQuery({ action: '', search: '', start: 0, end: 0, sort: 'created_at', direction: 'desc', page: 1, page_size: 20 });
    setSorting([{ id: 'created_at', desc: true }]);
    setSearchInput('');
    setStartInput('');
    setEndInput('');
  };
  const auditTable = useTable({
    features: auditFeatures,
    columns: auditColumns,
    data: audit.data?.items ?? EMPTY_AUDIT,
    getRowId: row => row.id,
    manualSorting: true,
    state: { sorting },
    onSortingChange: updater => {
      setSorting(typeof updater === 'function' ? updater(sorting) : updater);
      setQuery(current => ({ ...current, page: 1 }));
    },
  });
  const mailTable = useTable({
    features: mailFeatures,
    columns: mailColumns,
    data: mail.data?.items ?? EMPTY_JOBS,
    getRowId: row => row.id,
  });
  return <PageContainer>
    <PageHeader icon={<ScrollText size={20} aria-hidden="true" />} title={t(routes.logs.title)} description={t(routes.logs.description)} />
    <div className="flex flex-col gap-4">
    <Tabs id="system-logs" label={t('日志类型')} value={tab} onChange={setTab} items={[{ id: 'audit', label: t('操作日志') }, { id: 'mail', label: t('通知投递') }]} />
    <section role="tabpanel" id={`system-logs-panel-${tab}`} aria-labelledby={`system-logs-tab-${tab}`}>
      {tab === 'audit' ? <div className="flex min-w-0 flex-col gap-4">
          <DataTableToolbar
            search={{ label: t('搜索操作日志'), placeholder: t('搜索操作者、目标、详情或 IP…'), value: searchInput, maxLength: 128,
              onChange: value => setSearchInput(value), onSubmit: () => filter({ search: searchRef.current }) }}
            actions={<Button pending={exported.isPending} disabled={audit.isPending || !audit.data?.total} onClick={() => exported.mutate()}>
              <Download size={15} />{exported.isPending ? t('导出中…') : t('导出')}
            </Button>}>
            <SimpleSelect label={t('操作类型')} className="h-9 w-44" value={query.action}
              onChange={value => filter({ action: value })}
              options={[{ value: '', label: t('全部类型') }, ...(audit.data?.actions ?? []).map(action => ({ value: action, label: actionLabel(action) }))]} />
            <div className="flex items-center gap-2">
              <Input type="date" aria-label={t('开始日期')} className="h-9 w-auto" value={startInput} max={endInput || undefined}
                onChange={event => { setStartInput(event.target.value); setDates(event.target.value, endInput); }} />
              <span className="text-xs text-muted">{t('至')}</span>
              <Input type="date" aria-label={t('结束日期')} className="h-9 w-auto" value={endInput} min={startInput || undefined}
                onChange={event => { setEndInput(event.target.value); setDates(startInput, event.target.value); }} />
            </div>
            <Button variant="ghost" size="icon" aria-label={t('清除筛选')} onClick={resetFilters}><RotateCcw size={14} /></Button>
          </DataTableToolbar>
          <DataTable wrapperClassName="audit-table audit-table-wrap" table={auditTable} pending={audit.isPending} busy={audit.isFetching}
            error={audit.error} onRetry={() => void audit.refetch()}
            className="table-fixed sm:min-w-[920px]"
            columnClassNames={{ id: 'w-20', action: 'w-28', actor: 'w-36', target: 'w-48', ip: 'w-36', created_at: 'w-44' }}
            empty={{ icon: ScrollText, title: t('没有匹配的操作记录'), hint: t('试试其他类型、关键词或日期范围。') }} />
          <DataTablePagination pageSizeOptions={[20, 50, 100]} className="audit-pagination" page={query.page} pageSize={query.page_size} total={audit.data?.total ?? 0}
            onPageChange={page => setQuery(current => ({ ...current, page }))} onPageSizeChange={size => filter({ page_size: size })} disabled={audit.isFetching} />
        </div>
        : <div className="flex min-w-0 flex-col gap-4">
            <div>
              <h2 className="text-md font-semibold text-ink">{t('通知投递记录')}</h2>
              <p className="mt-0.5 text-xs text-muted">{t('服务已接受不代表用户已读。可重试的任务最多尝试 5 次。')}</p>
            </div>
            <DataTableToolbar>
              <SimpleSelect label={t('发送状态')} value={delivery.state} onChange={state=>setDelivery({...delivery,state,page:1})} options={[{value:'',label:t('全部状态')},...Object.entries(jobStates).map(([value,label])=>({value,label:t(label)}))]} />
              <SimpleSelect label={t('通知渠道')} value={delivery.channel} onChange={channel=>setDelivery({...delivery,channel,page:1})} options={[{value:'',label:t('全部渠道')},{value:'email',label:t('邮件通知')},{value:'wecom',label:t('企业微信群机器人')},{value:'webhook',label:'Webhook'}]} />
            </DataTableToolbar>
            <DataTable table={mailTable} pending={mail.isPending} busy={mail.isFetching} error={mail.error}
              onRetry={() => void mail.refetch()}
              className="table-fixed sm:min-w-[760px]"
              columnClassNames={{ state: 'w-24', channel: 'w-36', attempts: 'w-20', created_at: 'w-44', retry: 'w-40' }}
              empty={{ title: t('暂无投递任务') }} />
            <DataTablePagination page={delivery.page} pageSize={delivery.page_size} total={mail.data?.total ?? 0} pageSizeOptions={[10,20,50]} disabled={mail.isFetching}
              onPageChange={page=>setDelivery({...delivery,page})} onPageSizeChange={page_size=>setDelivery({...delivery,page_size,page:1})}/>
        </div>}
    </section>
    </div>
  </PageContainer>;
}
