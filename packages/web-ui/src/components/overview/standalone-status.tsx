// Author: yunnuo <ymz@ebox.vip>
// Description: Composable standalone widgets backed by one local, read-only snapshot.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Activity, ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Monitor, Network, RefreshCw, Server, type LucideIcon } from 'lucide-react';
import { AppError, type MonitorSnapshot } from '@unicore/sdk';
import { Button, Card, CardTitle } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { useI18n } from '../../i18n';
import { usePageProps, type PageProps } from '../../router';
import { isAdministrator } from '../../routes';
import { formatBytes, formatUptime, STATUS_LABELS } from '../../runtime-format';
import { RequestTrendCard } from './request-trend';
import { OverviewColumns, overviewCardClass, overviewColumnTracks } from './shared';
import { blue, CoreLoads, DiskSpace, MemoryDial, ResourceTrend, sea, TrafficGraph } from './hardware-charts';

const panel = cn(overviewCardClass, 'flex w-full max-w-xs min-h-64 min-w-0 flex-col justify-between gap-5 p-5 text-[13px] tabular-nums');
const layout = '@container grid w-full justify-items-center gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))]';
type CardProps = { snapshot?: MonitorSnapshot; className?: string };
type Host = MonitorSnapshot['host'];
const emptyHost: Host = { available: false };

type SnapshotState = { loading?: boolean; retry?: () => void };

function operatingSystem(host?: Host) {
  return host?.os === 'darwin' ? 'macOS' : host?.platform || host?.os;
}

function capacity(used?: number, total?: number) {
  if (used == null || !total) return undefined;
  const exponent = Math.max(0, Math.min(4, Math.floor(Math.log(total) / Math.log(1024))));
  const format = (bytes: number) => Number((bytes / 1024 ** exponent).toFixed(1));
  return `${format(used)} / ${format(total)}\u00a0${['B', 'KB', 'MB', 'GB', 'TB'][exponent]}`;
}

const pct = (value?: number) => value == null ? '—' : value.toFixed(1) + '%';
const bytes = (value?: number) => value == null ? '—' : formatBytes(value);
const largeValue = 'text-[28px] leading-tight font-semibold';
const subtle = 'text-[12px] text-muted';

function HardwareCard({ title, icon: Icon, detail, className, children }: {
  title: string; icon: LucideIcon; detail?: ReactNode; className?: string; children: ReactNode;
}) {
  const { t } = useI18n();
  return <Card variant="outlined" className={cn(panel, 'min-h-52 gap-3', className)}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <CardTitle className="text-[14px]"><Icon size={16} className="text-muted" aria-hidden="true" />{title}</CardTitle>
      <span className={subtle}>{detail}</span>
    </div>
    {children || <p className="my-auto text-muted">{t('主机资源暂不可用')}</p>}
  </Card>;
}

export function HostResourcesCard({ className, ...props }: CardProps & Pick<SnapshotState, 'loading'>) {
  return <ResourceUsageCard {...props} className={cn('max-w-xs', className)} />;
}

export function CpuUsageCard({ snapshot, className, showCoreCount = true }: CardProps & { showCoreCount?: boolean }) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  const cores = host.cpu_per_core ?? [];
  return <HardwareCard title={t('CPU 使用率')} icon={Cpu} className={className}
    detail={showCoreCount && host.available && host.cpu_cores_logical ? t('{{count}} 个逻辑核心', { count: host.cpu_cores_logical }) : null}>
    {host.available && (host.cpu_percent != null || cores.length > 0) && <>
      <div className="flex items-baseline gap-2"><strong className={largeValue}>{pct(host.cpu_percent)}</strong><span className={subtle}>{t('平均')}</span></div>
      {cores.length ? <CoreLoads cores={cores} /> : <p className={subtle}>{t('当前环境未提供逐核心使用率。')}</p>}
    </>}
  </HardwareCard>;
}

export function MemoryUsageCard({ snapshot, className }: CardProps) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  return <HardwareCard title={t('内存使用率')} icon={MemoryStick} className={className} detail={host.available && bytes(host.mem_total_bytes)}>
    {host.available && (host.mem_used_percent != null || host.mem_total_bytes != null) && <div className="flex flex-1 items-center justify-around gap-4">
      {host.mem_used_percent != null && <MemoryDial percent={host.mem_used_percent} />}
      <dl className="grid gap-3 [&_dd]:text-[17px] [&_dd]:font-semibold">
        <div><dt className={subtle}>{t('已用内存')}</dt><dd>{bytes(host.mem_used_bytes)}</dd></div>
        <div><dt className={subtle}>{t('可用内存')}</dt><dd>{bytes(host.mem_available_bytes)}</dd></div>
      </dl>
    </div>}
  </HardwareCard>;
}

export function DiskUsageCard({ snapshot, className }: CardProps) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  const disk = host.available && host.disks?.find(item => item.is_data_dir);
  return <HardwareCard title={t('数据盘使用率')} icon={HardDrive} className={className} detail={disk && pct(disk.used_percent)}>
    {disk && <>
      <div className="flex flex-wrap items-baseline gap-2"><strong className={largeValue}>{bytes(disk.free_bytes)}</strong><span className={subtle}>{t('可用')}</span></div>
      <DiskSpace percent={disk.used_percent} />
      <div className="flex flex-wrap justify-between gap-1 text-[12px] text-muted">
        <span>{t('已用')} {bytes(disk.used_bytes)}</span><span>{t('总容量')} {bytes(disk.total_bytes)}</span>
      </div>
    </>}
  </HardwareCard>;
}

export function NetworkCard({ snapshot, className }: CardProps) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  const directions = [
    { icon: ArrowDown, color: blue, label: t('接收速率'), rate: host.net_recv_per_sec, total: host.net_recv_bytes, totalLabel: t('累计接收') },
    { icon: ArrowUp, color: sea, label: t('发送速率'), rate: host.net_sent_per_sec, total: host.net_sent_bytes, totalLabel: t('累计发送') },
  ];
  const maxTotal = Math.max(1, ...directions.map(item => item.total ?? 0));
  return <HardwareCard title={t('网络 I/O')} icon={Network} className={cn('min-h-[222px]', className)}>
    {host.available && directions.some(item => item.rate != null || item.total != null) && <>
      <dl className="grid grid-cols-2 gap-3">
        {directions.map(({ icon: Icon, color, label, rate }) => <div key={label}>
          <dt className="flex items-center gap-1 text-[12px] text-muted"><Icon size={15} color={color} aria-hidden="true" />{label}</dt>
          <dd className="text-[19px] font-semibold">{rate == null ? '—' : formatBytes(rate) + '/s'}</dd>
        </div>)}
      </dl>
      <TrafficGraph host={host}>
        <dl className="grid h-[84px] content-center gap-2.5">
          {directions.map(({ color, total, totalLabel }) => <div key={totalLabel} className="grid grid-cols-[1fr_auto] items-center gap-y-1">
            <dt className={subtle}>{totalLabel}</dt><dd className="font-medium">{bytes(total)}</dd>
            <dd aria-hidden="true" className="col-span-full h-1.5 rounded-full bg-ink/[0.06]">
              <span className="block h-full rounded-full" style={{ background: color, width: ((total ?? 0) / maxTotal) * 100 + '%' }} />
            </dd>
          </div>)}
        </dl>
      </TrafficGraph>
    </>}
  </HardwareCard>;
}

function ProcessorBadge({ architecture }: { architecture?: string }) {
  return <div data-slot="processor-badge" className="relative mx-1.5 flex size-[58px] shrink-0 items-center justify-center rounded-lg border border-ink/20 bg-ink/[0.06] bg-linear-to-br from-ink/10 to-transparent font-mono text-xs font-semibold shadow-sm">
    {[0, 90].map(angle => <span key={angle} aria-hidden="true" className="absolute inset-0" style={{ transform: 'rotate(' + angle + 'deg)' }}>
      {['-top-1.5', '-bottom-1.5'].map(edge => <span key={edge} className={cn('absolute inset-x-2 h-1', edge)} style={{ background: 'repeating-linear-gradient(90deg,var(--muted) 0 2px,transparent 2px 6px)', opacity: 0.6 }} />)}
    </span>)}
    <span className="max-w-full text-center [overflow-wrap:anywhere]">{architecture || '—'}</span>
  </div>;
}

export function MachineInfoCard({ snapshot, className }: CardProps) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  const system = [operatingSystem(host), host.platform_version].filter(Boolean).join(' ');
  return <HardwareCard title={t('机器信息')} icon={Monitor} className={className}>
    {host.available && !!(system || host.cpu_model || host.kernel_arch) && <>
      <div className="flex items-center gap-4">
        <ProcessorBadge architecture={host.kernel_arch} />
        <div className="min-w-0 [overflow-wrap:anywhere]"><div className="text-[18px] font-semibold">{host.cpu_model || '—'}</div>
          <div className="text-muted">{system}</div></div>
      </div>
      <dl className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-[12px] text-muted [&_dd]:font-semibold [&_dd]:text-ink">
        <div className="flex gap-2"><dt>{t('物理核心')}</dt><dd>{host.cpu_cores_physical || '—'}</dd></div>
        <div className="flex gap-2"><dt>{t('逻辑核心')}</dt><dd>{host.cpu_cores_logical || '—'}</dd></div>
      </dl>
    </>}
  </HardwareCard>;
}

function SnapshotNotice({ loading, retry }: SnapshotState) {
  const { t } = useI18n();
  if (retry) return <Button variant="ghost" size="sm" className="-my-1 h-7 px-2 text-xs text-muted"
    title={t('运行状态不可用')} aria-label={t('重试')} onClick={retry}>
    <RefreshCw size={13} aria-hidden="true" />{t('重试')}
  </Button>;
  return <span className={cn(subtle, 'text-right')}>{loading ? t('正在加载…') : t('暂无运行数据')}</span>;
}

function uptime(snapshot?: MonitorSnapshot) {
  return !snapshot ? '—' : snapshot.uptime_seconds < 60 ? null : formatUptime(snapshot.uptime_seconds);
}

export function AppStatusCard({ className, ...props }: CardProps & SnapshotState) {
  return <RuntimeOverviewCard {...props} className={cn('max-w-xs', className)} />;
}

const dashboardSurface = cn(overviewCardClass, '@container flex w-full min-w-0 flex-col gap-4 p-5 text-[13px] tabular-nums');
const dashboardLabel = 'text-[12px] text-muted';

function DashboardCardHeading({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="flex min-h-6 items-center justify-between gap-2">
    <CardTitle className="text-[14px]"><Icon size={17} className="shrink-0 text-muted" aria-hidden="true" />{title}</CardTitle>
    {children}
  </div>;
}

/** A session-local real-time chart for the wide overview column. */
export function ResourceOverviewCard({ snapshot, className, loading }: CardProps & Pick<SnapshotState, 'loading'>) {
  const host = snapshot?.host ?? emptyHost;
  const { t } = useI18n();
  const [network, setNetwork] = useState(false);
  return <Card variant="outlined" role="article" aria-label={t('资源趋势')} className={cn(dashboardSurface, 'min-h-[328px]', className)}>
    <DashboardCardHeading icon={Activity} title={t('资源趋势')}>
      <span className="flex items-center gap-1.5 text-xs text-muted"><span className={cn('size-1.5 rounded-full', host.available ? 'bg-success' : 'bg-current')} aria-hidden="true" />{t('会话内趋势')}</span>
    </DashboardCardHeading>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-lg bg-ink/[0.05] p-1">
        {([false, true] as const).map(value => <button type="button" key={String(value)}
          disabled={!host.available} aria-pressed={network === value} onClick={() => setNetwork(value)}
          className={cn('rounded-md px-3 py-1.5 text-xs font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary',
            network === value ? 'bg-surface text-ink shadow-sm' : 'text-muted enabled:hover:text-ink')}>
          {value ? t('网络 I/O') : t('资源使用率')}
        </button>)}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        {(network ? [[t('接收速率'), blue], [t('发送速率'), sea]] : [
          [t('CPU 使用率'), blue], [t('内存'), sea], [t('数据盘'), 'var(--chart-5)'],
        ]).map(([label, color]) => <span key={label} className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: color }} />{label}</span>)}
      </div>
    </div>
    {host.available ? <ResourceTrend host={host} network={network} /> :
      <div className="grid h-[234px] place-items-center text-sm text-muted">{loading ? t('正在加载…') : t('主机资源暂不可用')}</div>}
  </Card>;
}

function RuntimeMetric({ label, value }: { label: string; value: ReactNode }) {
  return <div className="min-w-0 border-t border-line pt-2">
    <dt className={dashboardLabel}>{label}</dt>
    <dd className="mt-1 text-base leading-tight font-semibold [overflow-wrap:anywhere]">{value}</dd>
  </div>;
}

const statusSurfaces = { healthy: 'bg-success-soft text-success', degraded: 'bg-warning-soft text-warning', unavailable: 'bg-danger-soft text-danger' };

/** Instance health, runtime and architecture in one compact identity card. */
export function RuntimeOverviewCard({ snapshot, className, loading, retry }: CardProps & SnapshotState) {
  const { t } = useI18n();
  const runtime = snapshot?.runtime;
  const status = snapshot?.status;
  const host = snapshot?.host.available ? snapshot.host : undefined;
  const system = [operatingSystem(host), host?.platform_version].filter(Boolean).join(' ');
  const uptimeText = uptime(snapshot) ?? t('刚刚启动');
  const database = snapshot?.database;
  const databaseHealthy = database?.status === 'healthy';
  const count = (value?: number) => value?.toLocaleString() ?? '—';
  const time = (ms?: number) => ms == null ? '—' : ms < 1000 ? `${count(ms)} ms` : `${(ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} s`;
  return <Card variant="outlined" role="article" aria-label={t('程序状态')} aria-busy={loading}
    className={cn(dashboardSurface, 'min-h-[328px]', className)}>
    <DashboardCardHeading icon={Activity} title={t('程序状态')}>
      {status ? <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium', statusSurfaces[status])}>
        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{t(STATUS_LABELS[status])}
      </span> : <SnapshotNotice loading={loading} retry={retry} />}
    </DashboardCardHeading>
    <div className="grid min-h-20 min-w-0 grid-cols-[minmax(0,1fr)_fit-content(52%)] items-center gap-3">
      <dl data-slot="runtime-uptime" className="min-w-0">
        <dt className={dashboardLabel}>{t('运行时长')}</dt>
        <dd className="mt-1 truncate text-[clamp(1rem,7.25cqw,1.5625rem)] leading-tight font-semibold" title={uptimeText}>
          {uptimeText}
        </dd>
      </dl>
      <div data-slot="processor-details" className="flex w-fit min-w-0 max-w-full items-center gap-3 justify-self-end">
        <ProcessorBadge architecture={host?.kernel_arch} />
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
          <div className="line-clamp-2 text-[16px] leading-tight font-semibold" title={host?.cpu_model}>{host?.cpu_model || '—'}</div>
          <div className="text-xs text-muted">{system || '—'}</div>
        </div>
      </div>
    </div>
    <dl data-slot="runtime-metrics" className="grid flex-1 grid-cols-2 content-around gap-x-4 gap-y-2">
      <RuntimeMetric label={runtime?.rss_bytes == null ? t('堆内存') : t('进程内存')} value={bytes(runtime?.rss_bytes ?? runtime?.heap_alloc_bytes)} />
      <RuntimeMetric label={t('协程数')} value={count(runtime?.goroutines)} />
      <RuntimeMetric label={t('累计 CPU 时间')} value={time(runtime?.cpu_time_ms)} />
      <RuntimeMetric label={t('数据库')} value={database ? <span className={cn('text-[13px]', databaseHealthy ? 'text-success' : 'text-danger')}>
        {databaseHealthy ? t('连接正常') : t('连接失败')}
      </span> : '—'} />
      <RuntimeMetric label={t('GC 轮次')} value={count(runtime?.gc_cycles)} />
      <RuntimeMetric label={t('GC 累计暂停')} value={time(runtime?.pause_total_ms)} />
      <RuntimeMetric label={t('物理核心')} value={count(host?.cpu_cores_physical || undefined)} />
      <RuntimeMetric label={t('逻辑核心')} value={count(host?.cpu_cores_logical || undefined)} />
    </dl>
  </Card>;
}

function ResourceRing({ name, value, color, detail }: { name: string; value?: number; color: string; detail?: string }) {
  const progress = value == null ? 0 : Math.max(0, Math.min(100, value));
  return <div data-slot="resource-ring" className="flex min-w-0 flex-col items-center gap-1 text-center">
    <dt className="whitespace-nowrap text-[13px] font-medium">{name}</dt>
    <dd className="relative grid aspect-square w-full max-w-20 place-items-center">
      <svg aria-hidden="true" viewBox="0 0 80 80" className="absolute inset-0 size-full">
        <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="6" />
        {progress > 0 && <circle cx="40" cy="40" r="34" fill="none" stroke={color} strokeWidth="6" pathLength="100"
          transform="rotate(-90 40 40)" strokeDasharray={progress + ' 100'} strokeLinecap="round" />}
      </svg>
      <strong className="relative text-[15px] font-semibold tracking-tight">{pct(value)}</strong>
    </dd>
    <dd className="text-balance text-[12px] leading-tight text-muted">{detail || '—'}</dd>
  </div>;
}

function IOReadings({ title, glyph: Glyph, directions, slot }: {
  title: string;
  glyph: LucideIcon;
  directions: readonly { label: string; rate?: number; total?: number }[];
  slot: string;
}) {
  const { t } = useI18n();
  return <div data-slot={slot} className="border-t border-line pt-3">
    <div className="flex items-center gap-1.5 font-medium"><Glyph size={14} className="text-muted" aria-hidden="true" />{title}</div>
    <dl className="mt-2.5 grid grid-cols-2 gap-3">
      {directions.map(({ label, rate, total }, index) => {
        const Icon = index === 0 ? ArrowDown : ArrowUp;
        return <div key={label} className="grid min-w-0 grid-cols-[14px_minmax(0,1fr)] items-baseline gap-x-1.5">
          <Icon size={14} color={index === 0 ? blue : sea} aria-hidden="true" className="self-center" />
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="col-start-2 mt-0.5 text-[16px] leading-tight font-semibold [overflow-wrap:anywhere]">
            {rate == null ? '—' : formatBytes(rate) + '/s'}
          </dd>
          <dd className="col-start-2 mt-0.5 text-xs text-muted">{t('累计 {{value}}', { value: bytes(total) })}</dd>
        </div>;
      })}
    </dl>
  </div>;
}

/** CPU, memory, data-disk occupancy and host I/O in one overview card. */
export function ResourceUsageCard({ snapshot, className, loading }: CardProps & Pick<SnapshotState, 'loading'>) {
  const { t } = useI18n();
  const host = snapshot?.host.available ? snapshot.host : undefined;
  const disk = host?.disks?.find(item => item.is_data_dir);
  return <Card variant="outlined" role="article" aria-label={t('主机资源')} className={cn(dashboardSurface, 'min-h-[302px]', className)}>
    <DashboardCardHeading icon={Server} title={t('主机资源')}>
      {!host && <span className={cn(subtle, 'text-right')}>{loading ? t('正在加载…') : t('主机资源暂不可用')}</span>}
    </DashboardCardHeading>
    <dl className="grid grid-cols-3 gap-2">
      <ResourceRing name="CPU" value={host?.cpu_percent} color={blue}
        detail={host?.cpu_cores_logical ? t('{{count}} 个逻辑核心', { count: host.cpu_cores_logical }) : undefined} />
      <ResourceRing name={t('内存')} value={host?.mem_used_percent} color={sea}
        detail={capacity(host?.mem_used_bytes, host?.mem_total_bytes)} />
      <ResourceRing name={t('数据盘')} value={disk?.used_percent} color="var(--chart-5)"
        detail={capacity(disk?.used_bytes, disk?.total_bytes)} />
    </dl>
    <div className="mt-auto grid gap-3">
      <IOReadings title={t('网络 I/O')} glyph={Network} slot="resource-network" directions={[
        { label: t('接收速率'), rate: host?.net_recv_per_sec, total: host?.net_recv_bytes },
        { label: t('发送速率'), rate: host?.net_sent_per_sec, total: host?.net_sent_bytes },
      ]} />
      <IOReadings title={t('磁盘 I/O')} glyph={HardDrive} slot="resource-disk-io" directions={[
        { label: t('读取速率'), rate: host?.disk_io?.read_per_sec, total: host?.disk_io?.read_bytes },
        { label: t('写入速率'), rate: host?.disk_io?.write_per_sec, total: host?.disk_io?.written_bytes },
      ]} />
    </div>
  </Card>;
}

const availableCards = {
  resources: HostResourcesCard, app: AppStatusCard, cpu: CpuUsageCard, memory: MemoryUsageCard,
  disk: DiskUsageCard, network: NetworkCard, machine: MachineInfoCard,
  trend: ResourceOverviewCard, runtime: RuntimeOverviewCard, usage: ResourceUsageCard,
};
export type StandaloneCard = keyof typeof availableCards;
type Source = Pick<PageProps, 'metadata' | 'client'>;
type StatusProps = { className?: string } & (
  | { cards?: readonly StandaloneCard[]; children?: never }
  | { cards?: never; children: (snapshot: MonitorSnapshot) => ReactNode }
);

type ReadSnapshot = () => Promise<MonitorSnapshot>;

function useRuntimeSnapshot(read: ReadSnapshot | undefined, profile: string, liveNetwork: boolean) {
  const query = useQuery({
    queryKey: ['runtime-status', profile], queryFn: read, enabled: !!read, retry: false, staleTime: 15_000,
    refetchInterval: query => query.state.status === 'error' ? false : liveNetwork ? 5_000 : 30_000,
  });
  const unavailable = query.error instanceof AppError &&
    ['PERMISSION_DENIED', 'NOT_AVAILABLE', 'NOT_FOUND'].includes(query.error.code);
  const state: SnapshotState = {
    loading: !!read && query.isFetching && (!query.data || query.isError),
    retry: read && query.isError && !unavailable && !query.isFetching ? () => void query.refetch() : undefined,
  };
  return { snapshot: read && !query.isError ? query.data : undefined, state };
}

function StatusQuery({ read, profile, children, cards = ['resources', 'app'], className }: StatusProps & { read?: ReadSnapshot; profile: string }) {
  const { t } = useI18n();
  const { snapshot, state } = useRuntimeSnapshot(read, profile, cards.includes('network') || cards.includes('trend') || cards.includes('usage') || cards.includes('resources'));
  if (children) return snapshot ? children(snapshot) : <AppStatusCard className={className} {...state} />;
  const selected = [...new Set(cards)];
  const width = selected.length === 1 ? selected[0] === 'trend' ? 'max-w-[48rem]' : 'max-w-xs' : selected.length === 2 ? 'max-w-[616px]' : 'max-w-[992px]';
  return <section aria-label={t('运行状态摘要')} aria-busy={state.loading} className={cn(layout, width, className)}>
    {selected.map(key => {
      const Widget = availableCards[key];
      const span = (key === 'network' || key === 'trend') && selected.length > 3 ? '@min-[35rem]:col-span-2 @min-[35rem]:max-w-none' : undefined;
      return <Widget key={key} className={span} snapshot={snapshot} loading={state.loading} {...(key === 'app' || key === 'runtime' ? { retry: state.retry } : {})} />;
    })}
    {state.retry && !selected.includes('app') && !selected.includes('runtime') &&
      <div className="col-span-full"><SnapshotNotice {...state} /></div>}
  </section>;
}

function WorkspaceStatus(props: StatusProps) {
  const source = usePageProps();
  return <LocalStatus source={source} {...props} />;
}

/** Use directly inside a workspace, or pass an explicit source in another Query provider. */
export function StandaloneStatus({ source, ...props }: StatusProps & { source?: Source }) {
  if (props.cards?.length === 0) return null;
  return source ? <LocalStatus source={source} {...props} /> : <WorkspaceStatus {...props} />;
}

function canReadLocalStatus({ metadata: { profile, capabilities }, client }: Source) {
  if (!capabilities.database || !client.monitorSnapshot) return false;
  // Avoid remote requests. The server still verifies both Host and peer.
  return profile === 'desktop' || (profile === 'web-standalone' && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname));
}

function LocalStatus({ source, ...props }: StatusProps & { source: Source }) {
  const { profile } = source.metadata;
  if (profile !== 'desktop' && profile !== 'web-standalone') return null;
  const read = canReadLocalStatus(source) ? () => source.client.monitorSnapshot!() : undefined;
  return <StatusQuery profile={profile} read={read} {...props} />;
}

/** The default business dashboards share one snapshot across the resource row and detail sidebar. */
export function RuntimeOverview({ source, enabled = true, children }: {
  source: Source; enabled?: boolean; children: ReactNode;
}) {
  const { metadata, client } = source;
  const platform = metadata.profile === 'web-platform';
  if (!enabled || (platform ? !isAdministrator(metadata) : metadata.profile !== 'desktop' && metadata.profile !== 'web-standalone')) {
    return <OverviewColumns>{children}</OverviewColumns>;
  }
  const allowed = platform ? metadata.capabilities.database && !!client.monitorSnapshot : canReadLocalStatus(source);
  const read = allowed ? () => client.monitorSnapshot!() : undefined;
  return <RuntimeOverviewContent profile={metadata.profile} read={read}>{children}</RuntimeOverviewContent>;
}

function RuntimeOverviewContent({ profile, read, children }: { profile: string; read?: ReadSnapshot; children: ReactNode }) {
  const { t } = useI18n();
  const { snapshot, state } = useRuntimeSnapshot(read, profile, true);
  const side = <div className="min-w-0 peer-empty:col-span-full">
    <ResourceUsageCard snapshot={snapshot} loading={state.loading} />
  </div>;
  return <>
    <div className="@container/overview min-w-0">
      <section aria-label={t('运行状态摘要')} aria-busy={state.loading} className={overviewColumnTracks}>
        {profile === 'web-platform' ? <RequestTrendCard hours={snapshot?.http_service.request_hours ?? []} loading={state.loading} /> : <ResourceOverviewCard snapshot={snapshot} loading={state.loading} />}
        <RuntimeOverviewCard snapshot={snapshot} {...state} />
      </section>
    </div>
    <OverviewColumns side={side}>{children}</OverviewColumns>
  </>;
}
