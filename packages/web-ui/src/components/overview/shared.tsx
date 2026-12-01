// Author: yunnuo <ymz@ebox.vip>
// Description: Quiet, accessible overview building blocks shared across product contexts.
import { useId, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus, RefreshCw, type LucideIcon } from 'lucide-react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Card, EmptyState, PageHeader, SimpleSelect, Skeleton, StatCard } from '@unicore/ui';
import { currentLocale, useI18n } from '../../i18n';
import { canAccess, routes, type Page } from '../../routes';
import type { PageProps } from '../../router';

export const numberText = (value: number) => value.toLocaleString(currentLocale());
export const timeText = (seconds: number) => new Date(seconds * 1000).toLocaleString(currentLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const dayText = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const overviewCardClass = 'rounded-xl border-overview-line/80 shadow-overview';

export function OverviewHeader({ description, days, onDays, onRefresh, busy, generatedAt, actions }: {
  description: string; days?: number; onDays?: (days: 7 | 30 | 90) => void; onRefresh?: () => void; busy?: boolean; generatedAt?: number; actions?: ReactNode;
}) {
  const { t } = useI18n();
  return <div className="flex flex-col gap-2">
    <PageHeader title={t('工作台概览')} description={description} actions={<>
      {onDays && <SimpleSelect label={t('统计范围')} value={String(days)} onChange={value => onDays(Number(value) as 7 | 30 | 90)} className="w-36" options={[7, 30, 90].map(value => ({ value: String(value), label: t('最近 {{count}} 天', { count: value }) }))} />}
      {onRefresh && <Button variant="secondary" aria-label={t('刷新概览')} disabled={busy} onClick={onRefresh}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden="true" />{t('刷新')}</Button>}
      {actions}
    </>} />
    {onDays && <p className="min-h-4 text-xs tabular-nums text-muted">{generatedAt ? t('更新于 {{time}} · 按 UTC 日期统计', { time: timeText(generatedAt) }) : t('按 UTC 日期统计')}</p>}
  </div>;
}

export function Metric({ label, value, previous, detail, status, icon, attention = false, decreaseIsGood = false }: {
  label: string; value: number; previous?: number; detail?: string; status?: ReactNode; icon: LucideIcon; attention?: boolean; decreaseIsGood?: boolean;
}) {
  const { t } = useI18n();
  const change = previous === undefined ? 0 : value - previous;
  const Arrow = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone = decreaseIsGood && change !== 0 ? change > 0 ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success' : 'bg-surface-hover text-muted';
  // Counts measure activity, not success. A zero baseline never yields a percentage.
  const delta = previous === 0 && change > 0 ? t('新增 {{count}}', { count: numberText(value) }) : change === 0 ? t('持平')
    : `${change > 0 ? '+' : '−'}${(Math.abs(change) / previous! * 100).toLocaleString(currentLocale(), { maximumFractionDigits: 1 })}%`;
  const comparison = previous === undefined ? detail : <span className="flex flex-wrap items-center gap-1.5">
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums ${tone}`}><Arrow size={12} aria-hidden="true" />{delta}</span>
    <span>{previous === 0 && change > 0 ? t('上期为 0') : t('较上期')}</span>
  </span>;
  return <StatCard variant="outlined" icon={icon} className={`overview-stat relative min-h-36 min-w-0 ${overviewCardClass} [&>span]:absolute [&>span]:end-5 [&>span]:top-5 [&>span]:bg-primary/8 [&>span]:text-primary [&>div]:w-full [&>div>p]:min-h-8 [&>div>p]:pe-10 [&_strong]:mt-2 [&_strong]:text-3xl [&_strong]:tabular-nums [&_small]:mt-3 [&_small]:overflow-visible [&_small]:whitespace-normal [&_small]:text-muted ${attention ? 'before:absolute before:inset-y-4 before:start-0 before:w-[3px] before:rounded-e-full before:bg-warning' : ''}`}
    label={<span className="flex flex-wrap items-center gap-2">{label}{status}</span>} value={<span title={numberText(value)}>{numberText(value)}</span>} detail={comparison} />;
}

export function Panel({ title, hint, children, className = '', action }: { title: string; hint?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return <Card variant="outlined" className={`min-w-0 ${overviewCardClass} ${className}`}>
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div className="min-w-0"><h2 className="text-sm font-semibold text-ink">{title}</h2>{hint && <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>}</div>{action}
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

export function OverviewError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <Card variant="outlined" className={`${overviewCardClass} p-8`} role="alert"><EmptyState title={t('概览加载失败')} description={t('数据暂时不可用，请重试。')} action={<Button variant="secondary" onClick={retry}>{t('重试')}</Button>} /></Card>;
}

type TrendRow = { date: string; primary: number; secondary: number };
export function Trend({ data, primary, secondary, title, hint }: { data: TrendRow[]; primary: string; secondary: string; title: string; hint: string }) {
  const { t } = useI18n();
  const fillId = useId();
  const total = data.reduce((sum, row) => sum + row.primary + row.secondary, 0);
  return <Panel title={title} hint={hint} className="lg:col-span-8">
    <div className="flex flex-wrap gap-5 px-5 pt-4 text-xs text-muted" aria-hidden="true">
      <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 bg-primary" />{primary}</span>
      <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-muted" />{secondary}</span>
    </div>
    {total === 0 ? <div className="flex h-64 items-center justify-center p-5"><EmptyState title={t('本期暂无活动')} description={t('新的活动会在这里形成趋势。')} /></div> : <>
      <div className="h-64 min-w-0 px-2 pb-2 pt-4" role="img" aria-label={t('{{primary}}与{{secondary}}的每日趋势', { primary, secondary })}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={data} margin={{ top: 8, right: 20, bottom: 4, left: -12 }} accessibilityLayer>
            <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.12} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid vertical={false} stroke="var(--overview-border)" strokeOpacity={0.6} strokeDasharray="3 4" />
            <XAxis dataKey="date" tickFormatter={dayText} padding={{ left: 8, right: 16 }} minTickGap={40} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={50} />
            <Tooltip labelFormatter={value => dayText(String(value))} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--overview-border)', boxShadow: 'var(--elevation-overview)', borderRadius: 12, color: 'var(--text)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }} />
            <Area name={primary} type="monotone" dataKey="primary" stroke="var(--primary)" fill={`url(#${fillId})`} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
            <Line name={secondary} type="monotone" dataKey="secondary" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="border-t border-line px-5 py-3 text-xs text-muted"><summary className="cursor-pointer">{t('查看每日数据')}</summary>
        <div className="mt-3 max-h-48 overflow-auto"><table className="w-full tabular-nums"><thead><tr><th className="text-left font-medium">{t('日期')}</th><th className="text-right font-medium">{primary}</th><th className="text-right font-medium">{secondary}</th></tr></thead><tbody>{data.map(row => <tr key={row.date}><td className="py-1">{row.date}</td><td className="text-right">{numberText(row.primary)}</td><td className="text-right">{numberText(row.secondary)}</td></tr>)}</tbody></table></div>
      </details>
    </>}
  </Panel>;
}

export function Extensions({ registry, metadata }: Pick<PageProps, 'registry' | 'metadata'>) {
  return <>{registry.entries().map(widget => { const content = widget.render(metadata); return content ? <Card key={widget.id} variant="outlined" className={`dashboard-widget ${overviewCardClass}`}>{content}</Card> : null; })}</>;
}

export function EntryOverview({ metadata, administrator }: Pick<PageProps, 'metadata'> & { administrator?: boolean }) {
  const { t } = useI18n();
  const pages: Page[] = administrator ? ['users', 'roles', 'note-management', 'announcements', 'logs', 'site', 'tasks'] : ['notes', 'monitor'];
  const allowed = pages.filter(page => canAccess(page, metadata));
  return <Panel title={administrator ? t('管理工作台') : metadata.profile === 'web-platform' ? t('我的工作台') : t('本地工作台')}
    hint={administrator ? t('从已授权的入口开始处理管理工作。全站统计仅向超级管理员开放。') : t('当前没有可展示的数据概览，可从已开放的功能开始工作。')}>
    <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">{allowed.map(page => { const route = routes[page]; const Icon = route.icon; return <Link key={page} to={`/${page}`} className="flex min-w-0 items-start gap-3 rounded-lg border border-line p-4 transition-colors hover:bg-surface-hover">
      <Icon size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" /><div className="min-w-0"><h3 className="text-sm font-medium text-ink">{t(route.label)}</h3><p className="mt-1 text-xs leading-relaxed text-muted">{t(route.description)}</p></div><ArrowRight size={14} className="ms-auto shrink-0 text-subtle" aria-hidden="true" />
    </Link>; })}</div>
    {!allowed.length && <p className="px-5 pb-5 text-sm text-muted">{administrator ? t('尚未分配管理页面，请联系权限管理员。') : t('暂无可用的业务模块。')}</p>}
  </Panel>;
}
export function SnapshotBadge() { const { t } = useI18n(); return <Badge variant="subtle">{t('当前')}</Badge>; }
