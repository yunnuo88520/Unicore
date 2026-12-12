// Author: yunnuo <ymz@ebox.vip>
// Description: MCP call history: content-free metadata with actor, credential and outcome projections.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState, type TableOptions } from '@tanstack/react-table';
import { ScrollText } from 'lucide-react';
import type { McpCall } from '@unicore/sdk';
import { Badge, Button, Input, Modal, SimpleSelect, selectOptions } from '@unicore/ui';
import { currentLocale, t, useI18n, useLocale } from '../../../i18n';
import { ListPageShell } from '../../../components/page-shells';
import type { PageProps } from '../../../router';

const PAGE_SIZE = 50;
const statuses = ['succeeded', 'failed', 'denied', 'rate_limited', 'cancelled', 'timed_out', 'input_invalid', 'internal_error'] as const;

const timeText = (seconds: number) => seconds
  ? new Date(seconds * 1000).toLocaleString(currentLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  : '—';

function StatusBadge({ call }: { call: McpCall }) {
  const { t } = useI18n();
  const labels: Record<string, { text: string; variant: 'success' | 'danger' | 'warning' | 'subtle' }> = {
    succeeded: { text: t('成功'), variant: 'success' },
    failed: { text: t('失败'), variant: 'danger' },
    denied: { text: t('已拒绝'), variant: 'warning' },
    rate_limited: { text: t('限流'), variant: 'warning' },
    cancelled: { text: t('已取消'), variant: 'subtle' },
    timed_out: { text: t('超时'), variant: 'warning' },
    input_invalid: { text: t('参数无效'), variant: 'subtle' },
    internal_error: { text: t('服务错误'), variant: 'danger' },
  };
  const view = labels[call.status] ?? { text: call.status, variant: 'subtle' as const };
  return <Badge size="md" variant={view.variant} title={call.error_code || undefined}>{view.text}</Badge>;
}

export function AdminAiCallsPage({ client }: PageProps) {
  useLocale();
  const web = client.web!;
  const [filters, setFilters] = useState({ name: '', status: '', actor_id: '' });
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<McpCall | null>(null);
  // keepPreviousData: page and filter switches keep the previous rows visible
  // with a busy marker instead of flashing the empty state.
  const list = useQuery({
    queryKey: ['mcp-calls', filters, page, pageSize],
    queryFn: () => web.listMcpCalls!({ page, page_size: pageSize, name: filters.name || undefined, status: filters.status || undefined, actor_id: filters.actor_id || undefined }),
    placeholderData: keepPreviousData,
  });
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const features = tableFeatures({ rowPaginationFeature, paginatedRowModel: createPaginatedRowModel() });
  const helper = createColumnHelper<typeof features, McpCall>();
  const columns = helper.columns([
    helper.display({ id: 'started_at', header: () => t('开始时间'), cell: info => <time className="whitespace-nowrap text-muted">{timeText(info.row.original.started_at)}</time> }),
    helper.display({ id: 'actor', header: () => t('操作者'), cell: info => <span className="block truncate font-medium text-ink" title={info.row.original.actor_name || info.row.original.actor_id}>{info.row.original.actor_name || info.row.original.actor_id}</span> }),
    helper.display({ id: 'credential', header: () => t('凭证'), cell: info => <span className="block truncate text-muted" title={info.row.original.credential_name}>{info.row.original.credential_name || (info.row.original.credential_deleted ? t('已删除') : '—')}</span> }),
    helper.display({ id: 'name', header: () => t('能力'), cell: info => <span className="flex min-w-0 flex-col gap-1">
      <code className="block truncate font-mono text-sm text-ink" title={info.row.original.name}>{info.row.original.name}</code>
      <span className="truncate text-xs text-muted sm:hidden">{info.row.original.actor_name || info.row.original.actor_id} · {info.row.original.credential_name || (info.row.original.credential_deleted ? t('已删除') : '—')}</span>
      <time className="text-xs text-muted sm:hidden">{timeText(info.row.original.started_at)}</time>
    </span> }),
    helper.display({ id: 'duration', header: () => t('耗时'), cell: info => <span className="tabular-nums text-muted">{info.row.original.duration_ms} ms</span> }),
    helper.display({ id: 'status', header: () => t('状态'), cell: info => <StatusBadge call={info.row.original} /> }),
    helper.display({ id: 'actions', header: () => t('详情'), cell: info => <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setDetail(info.row.original)}>{t('详情')}</Button> }),
  ]);
  const pagination: PaginationState = { pageIndex: page - 1, pageSize };
  const table = useTable({
    features, columns, data: items, getRowId: row => row.request_id,
    manualPagination: true, pageCount: pages,
    state: { pagination },
    onPaginationChange: updater => {
      const next = typeof updater === 'function' ? updater(pagination) : updater;
      setPage(next.pageIndex + 1);
    },
  } as TableOptions<typeof features, McpCall>);
  const rowDetail = (call: McpCall) => [
    { label: t('操作者'), value: call.actor_name || call.actor_id || '—' },
    { label: t('凭证'), value: call.credential_name || (call.credential_deleted ? t('已删除') : '—') },
    { label: t('角色'), value: call.role_id || '—' },
    { label: t('认证方式'), value: call.auth_method },
    { label: t('协议版本'), value: call.protocol_version || '—' },
    { label: t('客户端自报'), value: call.client_name ? `${call.client_name} ${call.client_version}` : '—' },
    { label: t('能力版本'), value: call.capability_version || '—' },
    { label: t('策略修订'), value: String(call.policy_revision) },
    { label: t('错误码'), value: call.error_code || '—' },
    { label: t('追踪 ID'), value: call.request_id },
  ];
  return <ListPageShell
    title={t('调用记录')}
    description={t('仅记录调用元数据；原始参数、结果与令牌不入库，客户端自报信息仅供参考。')}
    toolbar={{
      search: {
        label: t('按能力筛选'),
        placeholder: t('按能力筛选'),
        value: filters.name,
        maxLength: 128,
        onChange: value => { setFilters(current => ({ ...current, name: value })); setPage(1); },
      },
      filters: <>
        <SimpleSelect label={t('按状态筛选')} value={filters.status} onChange={value => { setFilters(current => ({ ...current, status: value })); setPage(1); }} aria-label={t('按状态筛选')}
          options={selectOptions(<>{<option value="">{t('全部状态')}</option>}{statuses.map(status => <option key={status} value={status}>{status === 'succeeded' ? t('成功') : status === 'failed' ? t('失败') : status === 'denied' ? t('已拒绝') : status === 'rate_limited' ? t('限流') : status === 'cancelled' ? t('已取消') : status === 'timed_out' ? t('超时') : status === 'input_invalid' ? t('参数无效') : t('服务错误')}</option>)}</>)} />
        <Input className="h-9 w-full sm:w-52" placeholder={t('按操作者筛选')} maxLength={64} autoComplete="off"
          aria-label={t('按操作者筛选')} value={filters.actor_id} onChange={event => { setFilters(current => ({ ...current, actor_id: event.target.value.trim() })); setPage(1); }} />
      </>,
    }}
    table={{
      table,
      pending: list.isPending,
      busy: list.isFetching,
      error: list.isError ? { message: list.error.message } : null,
      onRetry: () => void list.refetch(),
      empty: { icon: ScrollText, title: t('暂无调用记录'), hint: t('外部客户端通过 /mcp 调用能力后，元数据会出现在这里。') },
      className: 'table-fixed',
      compactHiddenColumns: ['started_at', 'actor', 'credential', 'duration'],
      columnClassNames: { started_at: 'w-44', actor: 'w-36', credential: 'w-40', name: 'sm:w-auto', duration: 'w-24', status: 'w-24 max-sm:w-20', actions: 'w-16' },
    }}
    pagination={{ page, pageSize, total, onPageChange: next => setPage(next), onPageSizeChange: size => { setPageSize(size); setPage(1); }, disabled: list.isFetching }}
    overlays={detail && <Modal title={t('调用详情')} onClose={() => setDetail(null)}>
      <div className="flex flex-col gap-3 text-sm">
        <p className="flex min-w-0 flex-wrap items-center gap-2"><StatusBadge call={detail} /><code className="min-w-0 break-all font-mono text-xs text-muted">{detail.name}</code></p>
        <p className="text-muted">{timeText(detail.started_at)} · {detail.duration_ms} ms</p>
        <dl className="grid gap-2 text-xs leading-relaxed">
          {rowDetail(detail).map(row => <div key={row.label} className="flex gap-2">
            <dt className="w-20 shrink-0 text-muted">{row.label}</dt>
            <dd className="min-w-0 break-all font-mono">{row.value}</dd>
          </div>)}
        </dl>
        <p className="rounded-lg bg-surface-alt p-3 text-xs leading-relaxed text-muted">{t('操作者显示名与凭证名称为读取时的投影；原始参数与结果永不入库。')}</p>
      </div>
    </Modal>}
  />;
}
