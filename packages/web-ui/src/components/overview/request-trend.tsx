// Author: yunnuo <ymz@ebox.vip>
// Description: Today versus yesterday for platform API requests recorded by the running instance.
import { useId } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonitorHttpService } from '@unicore/sdk';
import { Activity } from 'lucide-react';
import { Card, CardTitle } from '@unicore/ui';
import { useI18n } from '../../i18n';
import { overviewCardClass } from './shared';

const hourSeconds = 3600;
const daySeconds = 24 * hourSeconds;
const hourText = (hour: number) => String(hour).padStart(2, '0') + ':00';
const todayColor = 'var(--chart-6)';
const yesterdayColor = 'var(--color-muted)';
type RequestHours = NonNullable<MonitorHttpService['request_hours']>;

export function RequestTrendCard({ hours, loading }: { hours: RequestHours; loading?: boolean }) {
  const { t, locale } = useI18n();
  const gradientId = useId();
  const integer = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  const rows = new Map(hours.map(({ hour, count }) => [hour, count]));
  const latestHour = Math.max(0, ...rows.keys());
  const today = Math.floor(latestHour / daySeconds) * daySeconds;
  const latestIndex = (latestHour - today) / hourSeconds;
  const points = Array.from({ length: 24 }, (_, hour) => ({
    hour, today: rows.get(today + hour * hourSeconds), yesterday: rows.get(today - daySeconds + hour * hourSeconds),
  }));
  const previous = points.some(point => point.yesterday != null);
  const max = Math.max(0, ...hours.map(row => row.count));
  return <Card variant="outlined" role="article" aria-label={t('请求趋势')} className={`${overviewCardClass} @container flex min-h-[328px] min-w-0 flex-col gap-4 p-5`}>
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        <CardTitle className="text-[14px]"><Activity size={17} className="text-muted" aria-hidden="true" />{t('请求趋势')}</CardTitle>
        <span className="text-xs text-muted">{t('按小时 · UTC')}</span>
      </div>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: todayColor }} />{t('今天')}</span>
        <span className="flex items-center gap-1.5"><span className="w-3 border-t border-dashed border-muted" />{t('昨天')}</span>
      </div>
    </header>
    {hours.length > 0 ? <>
      <div className="min-w-0 flex-1" data-slot="request-trend-chart">
        <ResponsiveContainer width="100%" height="100%" minHeight={218} minWidth={0}>
          <ComposedChart data={points} margin={{ top: 12, right: 10, bottom: 0, left: 0 }} accessibilityLayer>
            <defs><linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor={todayColor} stopOpacity=".28" />
              <stop offset="1" stopColor={todayColor} stopOpacity=".015" />
            </linearGradient></defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 5" />
            <XAxis dataKey="hour" type="number" domain={[0, 23]} ticks={[0, 4, 8, 12, 16, 20, 23]} tickFormatter={hourText}
              minTickGap={18} height={24} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
            <YAxis allowDecimals={false} domain={[0, max < 4 ? 4 : 'auto']} width={38} tickFormatter={compact.format}
              axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
            <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
              labelFormatter={hour => hourText(Number(hour)) + ' UTC'} formatter={value => integer.format(Number(value))} />
            <Area name={t('今天')} type="monotone" dataKey="today" stroke={todayColor} strokeWidth={2}
              fill={`url(#${gradientId})`} dot={({ cx, cy, value, index }) => {
                if (value == null || index !== latestIndex) return <g key={index} />;
                return <g key={index} aria-hidden="true">
                  <circle cx={cx} cy={cy} r={7} fill={todayColor} opacity=".16" />
                  <circle cx={cx} cy={cy} r={3.5} fill="var(--surface)" stroke={todayColor} strokeWidth={2} />
                </g>;
              }} isAnimationActive={false} />
            <Line name={t('昨天')} type="monotone" dataKey="yesterday" stroke={yesterdayColor} strokeOpacity={0.7} strokeDasharray="5 4"
              strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-muted">{previous ? t('当前实例启动后的请求') : t('昨天暂无采集记录')}</p>
      <table className="sr-only" aria-label={t('每小时请求数据')}>
        <thead><tr><th>{t('小时')}</th><th>{t('今天')}</th><th>{t('昨天')}</th></tr></thead>
        <tbody>{points.filter(point => point.today != null || point.yesterday != null).map(point => <tr key={point.hour}>
          <th scope="row">{hourText(point.hour)}</th><td>{point.today == null ? '—' : integer.format(point.today)}</td><td>{point.yesterday == null ? '—' : integer.format(point.yesterday)}</td>
        </tr>)}</tbody>
      </table>
    </> : <p className="flex flex-1 items-center justify-center text-sm text-muted">{loading ? t('正在加载…') : t('暂无请求采集数据')}</p>}
  </Card>;
}
