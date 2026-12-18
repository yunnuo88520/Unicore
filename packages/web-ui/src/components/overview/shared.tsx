// Author: yunnuo <ymz@ebox.vip>
// Description: Quiet, accessible overview building blocks shared across product contexts.
import { Fragment, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus, RefreshCw, type LucideIcon } from 'lucide-react';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Card, EmptyState, PageHeader, SimpleSelect, Skeleton, StatCard } from '@unicore/ui';
import { currentLocale, useI18n } from '../../i18n';
import { buildNavigation, flattenNavigation, routePath } from '../../navigation';
import type { PageProps } from '../../router';

export const numberText = (value: number) => value.toLocaleString(currentLocale());
export const timeText = (seconds: number) => new Date(seconds * 1000).toLocaleString(currentLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const dayText = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const overviewCardClass = 'rounded-xl border-overview-line/80 shadow-overview';

// Keep the second-row resource cards and the third-row detail sidebar on the same tracks.
export const overviewColumnTracks = 'grid grid-cols-1 gap-4 @min-[56rem]/overview:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]';

/** Keep full-width metrics above this region and let the available content width determine the columns. */
export function OverviewColumns({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return <div className="@container/overview min-w-0">
    <div className={`${overviewColumnTracks} min-w-0 items-start`}>
      <div className="peer @container flex min-w-0 flex-col gap-4 empty:hidden only:col-span-full">{children}</div>
      {side}
    </div>
  </div>;
}

export function OverviewHeader({ description, days, onDays, onRefresh, busy, generatedAt, actions, section }: {
  description?: string; days?: number; onDays?: (days: 7 | 30 | 90) => void; onRefresh?: () => void; busy?: boolean; generatedAt?: number; actions?: ReactNode; section?: string;
}) {
  const { t } = useI18n();
  const status = onDays && <span className="text-sm text-muted" title={description}>{generatedAt ? t('更新于 {{time}} · 按 UTC 日期统计', { time: timeText(generatedAt) }) : t('按 UTC 日期统计')}</span>;
  return <PageHeader as={section ? 'h2' : 'h1'} title={section ?? t('工作台概览')} description={section && status ? status : description} actions={(onDays || onRefresh || actions) && <>
      {!section && status}
      {onDays && <SimpleSelect label={t('统计范围')} value={String(days)} onChange={value => onDays(Number(value) as 7 | 30 | 90)} className="w-36" options={[7, 30, 90].map(value => ({ value: String(value), label: t('最近 {{count}} 天', { count: value }) }))} />}
      {onRefresh && <Button variant="secondary" aria-label={t('刷新概览')} disabled={busy} onClick={onRefresh}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden="true" />{t('刷新')}</Button>}
      {actions}
    </>} />
}

export function Metric({ label, value, previous, detail, status, icon: Icon, attention = false, decreaseIsGood = false }: {
  label: string; value: number; previous?: number; detail?: string; status?: ReactNode; icon: LucideIcon; attention?: boolean; decreaseIsGood?: boolean;
}) {
  const { t } = useI18n();
  const change = previous === undefined ? 0 : value - previous;
  const Arrow = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone = decreaseIsGood && change !== 0 ? change > 0 ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success' : 'bg-surface-hover text-muted';
  // Counts measure activity, not success. A zero baseline never yields a percentage.
  const delta = change === 0 ? t('持平') : !previous ? t('上期为 0')
    : `${change > 0 ? '+' : '−'}${(Math.abs(change) / previous * 100).toLocaleString(currentLocale(), { maximumFractionDigits: 1 })}%`;
  const comparison = previous === undefined ? detail : <span className="flex flex-wrap items-center gap-1.5">
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums ${tone}`}><Arrow size={12} aria-hidden="true" />{delta}</span>
    {(previous !== 0 || change === 0) && <span>{t('较上期')}</span>}
  </span>;
  return <StatCard variant="outlined" className={`overview-stat min-w-0 p-4 ${overviewCardClass} [&>div]:w-full [&_strong]:mt-3 [&_strong]:text-3xl [&_strong]:tabular-nums [&_small]:mt-2 [&_small]:overflow-visible [&_small]:whitespace-normal [&_small]:text-muted ${attention ? 'border-warning-line bg-warning-soft/40' : ''}`}
    label={<span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink"><Icon size={17} className={attention ? 'shrink-0 text-warning' : 'shrink-0 text-accent'} aria-hidden="true" />{label}{status}</span>}
    value={<span title={numberText(value)}>{numberText(value)}</span>} detail={comparison} />;
}

export function Panel({ title, hint, children, className = '', action }: { title: string; hint?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return <Card variant="outlined" className={`min-w-0 ${overviewCardClass} ${className}`}>
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div className="min-w-0"><h2 className="text-md font-semibold text-ink">{title}</h2>{hint && <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>}</div>{action}
    </div>{children}
  </Card>;
}

export function OverviewMetricsLoading() {
  return <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <Card key={i} variant="outlined" className={`min-h-36 p-5 ${overviewCardClass}`}><Skeleton className="h-4 w-20 max-w-full" /><Skeleton className="mt-3 h-8 w-16" /><Skeleton className="mt-3 h-5 w-24 max-w-full" /></Card>)}</div>;
}

export function OverviewLoading({ variant = 'management' }: { variant?: 'management' | 'personal' }) {
  const { t } = useI18n();
  return <div role="status" aria-label={t('正在加载概览')} className="flex flex-col gap-5">
    <OverviewMetricsLoading />
    <div className="grid items-start gap-4 lg:grid-cols-12">
      {variant === 'personal' ? <Card variant="outlined" className={`p-5 lg:col-span-8 ${overviewCardClass}`}><Skeleton className="h-4 w-24" /><Skeleton className="mt-2 h-3 w-3/4" /><div className="mt-5 grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-32 rounded-lg" />)}</div></Card> : <Skeleton className="h-96 rounded-xl lg:col-span-8" />}
      <Skeleton className={`${variant === 'personal' ? 'h-96' : 'h-80'} rounded-xl lg:col-span-4`} />
    </div>
  </div>;
}

export function OverviewError({ retry, busy = false }: { retry: () => void; busy?: boolean }) {
  const { t } = useI18n();
  return <Card variant="outlined" className={`${overviewCardClass} p-8`} role="alert"><EmptyState title={t('概览加载失败')} description={t('数据暂时不可用，请重试。')} action={<Button variant="secondary" pending={busy} onClick={retry}>{t('重试')}</Button>} /></Card>;
}

type TrendRow = { date: string; primary: number; secondary: number };
export function Trend({ data, primary, secondary, title, hint }: { data: TrendRow[]; primary: string; secondary: string; title: string; hint: string }) {
  const { t } = useI18n();
  const total = data.reduce((sum, row) => sum + row.primary, 0);
  return <Panel title={title} hint={hint} className="lg:col-span-8">
    <div className="flex flex-wrap gap-5 px-5 pt-4 text-xs text-muted" aria-hidden="true">
      <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-primary" />{primary}</span>
      <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-warning" />{secondary}</span>
    </div>
    {total === 0 ? <div className="flex h-64 items-center justify-center p-5"><EmptyState title={t('本期暂无活动')} description={t('新的活动会在这里形成趋势。')} /></div> : <>
      <div className="h-64 min-w-0 px-2 pb-2 pt-4" role="img" aria-label={t('{{primary}}与{{secondary}}的每日趋势', { primary, secondary })}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={data} margin={{ top: 8, right: 20, bottom: 4, left: -12 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--overview-border)" strokeOpacity={0.6} strokeDasharray="3 4" />
            <XAxis dataKey="date" tickFormatter={dayText} minTickGap={20} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={50} />
            <Tooltip labelFormatter={value => dayText(String(value))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--overview-border)', boxShadow: 'var(--elevation-overview)', borderRadius: 12, color: 'var(--text)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }} />
            <Bar name={primary} dataKey="primary" fill="var(--primary)" fillOpacity={0.85} maxBarSize={36} radius={[5, 5, 0, 0]} isAnimationActive={false} />
            <Line name={secondary} type="linear" dataKey="secondary" stroke="var(--warning)" strokeWidth={2} dot={data.length <= 7 ? { r: 3, fill: 'var(--surface)' } : false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="border-t border-line px-5 py-3 text-xs text-muted"><summary className="cursor-pointer">{t('查看每日数据')}</summary>
        <div className="mt-3 max-h-48 overflow-auto"><table className="w-full tabular-nums"><thead><tr><th className="text-left font-medium">{t('日期')}</th><th className="text-right font-medium">{primary}</th><th className="text-right font-medium">{secondary}</th></tr></thead><tbody>{data.map(row => <tr key={row.date}><td className="py-1">{row.date}</td><td className="text-right">{numberText(row.primary)}</td><td className="text-right">{numberText(row.secondary)}</td></tr>)}</tbody></table></div>
      </details>
    </>}
  </Panel>;
}

export function Extensions({ registry, metadata, placement = 'footer' }: Pick<PageProps, 'registry' | 'metadata'> & { placement?: 'primary' | 'footer' }) {
  return <>{registry.entries().filter(widget => (widget.placement ?? 'footer') === placement).map(widget => {
    const content = widget.render(metadata);
    if (!content) return null;
    if (widget.framed === false) return <Fragment key={widget.id}>{content}</Fragment>;
    return <Card key={widget.id} variant="outlined" className={`dashboard-widget ${overviewCardClass}`}>{content}</Card>;
  })}</>;
}

export function EntryOverview({ metadata, administrator }: Pick<PageProps, 'metadata'> & { administrator?: boolean }) {
  const { t } = useI18n();
  const entries = buildNavigation(metadata).sections.flatMap(section => flattenNavigation(section.entries))
    .map(({ node }) => node).filter(node => node.type !== 'directory' && node.routeId !== 'overview' && node.url !== '/' && node.url !== '/workspace')
    .filter(node => metadata.profile === 'web-platform' || node.routeId !== 'edition');
  if (metadata.profile !== 'web-platform' && !entries.length) return null;
  return <section className="min-w-0">
    <h2 className="text-md font-semibold text-ink">{administrator ? t('管理工作台') : metadata.profile === 'web-platform' ? t('我的工作台') : t('本地工作台')}</h2>
    {administrator && <p className="mt-1 text-sm text-muted">{t('从已授权的入口开始处理管理工作。全站统计仅向超级管理员开放。')}</p>}
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{entries.map(node => {
      const Icon = node.icon;
      const to = node.routeId ? routePath(node.routeId, metadata) : node.url!;
      const props = { className: 'group flex min-w-0 items-center gap-3 rounded-xl border border-overview-line bg-surface p-3 text-sm font-medium text-ink transition-colors hover:border-primary-line hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-focus', target: node.openMode === 'new_tab' ? '_blank' : undefined, rel: 'noopener noreferrer' };
      const content = <><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-accent"><Icon size={18} aria-hidden="true" /></span><span className="min-w-0 truncate" title={t(node.label)}>{t(node.label)}</span><ArrowRight size={14} className="ms-auto shrink-0 text-muted group-hover:text-accent max-sm:hidden" aria-hidden="true" /></>;
      return to.startsWith('/') ? <Link key={node.id} {...props} to={to}>{content}</Link> : <a key={node.id} {...props} href={to}>{content}</a>;
    })}</div>
    {!entries.length && <p className="text-sm text-muted">{administrator ? t('尚未分配管理页面，请联系权限管理员。') : t('暂无可用的业务模块。')}</p>}
  </section>;
}
export function SnapshotBadge() { const { t } = useI18n(); return <Badge variant="subtle">{t('当前')}</Badge>; }
