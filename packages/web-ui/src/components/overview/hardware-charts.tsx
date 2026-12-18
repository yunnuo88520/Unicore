// Author: yunnuo <ymz@ebox.vip>
// Description: Local, session-only hardware visualizations for compact overview widgets.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonitorSnapshot } from '@unicore/sdk';
import { currentLocale, useI18n } from '../../i18n';
import { formatBytes } from '../../runtime-format';

const clamp = (value: number) => Math.max(0, Math.min(value, 100));
export const sea = 'color-mix(in srgb,var(--chart-1) 65%,var(--success))';
export const blue = 'color-mix(in srgb,var(--chart-6) 65%,var(--primary))';

export function CoreLoads({ cores, compact = false, height = compact ? 42 : 62 }: { cores: number[]; compact?: boolean; height?: number }) {
  const { t } = useI18n();
  if (!cores.length) return null;
  const numbered = !compact && cores.length <= 12;
  const rows = Math.ceil(cores.length / (compact ? 24 : 32));
  const columns = Math.ceil(cores.length / rows);
  return <div role="img" aria-label={cores.map((value, index) => t('核心 {{n}}：{{value}}%', { n: index + 1, value: value.toFixed(1) })).join(', ')}
    className="grid min-w-0 flex-1 items-end justify-center" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`, gap: cores.length > 20 ? 2 : compact ? 3 : 5 }}>
    {cores.map((value, index) => <div key={index} className="min-w-0 max-w-8 flex-1 text-center"
      title={t('核心 {{n}}：{{value}}%', { n: index + 1, value: value.toFixed(1) })}>
      <div className="flex items-end overflow-hidden rounded-sm bg-ink/[0.06]" style={{ height: Math.max(6, height / rows) }}>
        <span className="block w-full rounded-sm motion-safe:transition-[height]" style={{ height: `${clamp(value)}%`, background: `linear-gradient(${blue},var(--chart-4))` }} />
      </div>
      {numbered && <span className="mt-1 block text-[12px] text-muted">{index + 1}</span>}
    </div>)}
  </div>;
}

export function MemoryDial({ percent, compact = false }: { percent: number; compact?: boolean }) {
  const id = useId();
  return <div className={compact ? 'relative w-[82px] max-w-full' : 'relative aspect-square w-[47%] max-w-32 shrink-0'}>
    <svg aria-hidden="true" viewBox="0 0 128 128" className="w-full">
      <defs><linearGradient id={id} x1="0" x2="1" y1="1" y2="0">
        <stop stopColor="var(--success)" /><stop offset="1" stopColor="var(--chart-1)" />
      </linearGradient></defs>
      <g transform="rotate(135 64 64)" fill="none">
        <path d="M123 64a59 59 0 1 1-59-59" stroke="currentColor" strokeOpacity="0.32" pathLength="75" strokeDasharray="0.25 1.25" strokeWidth="5" />
        <circle cx="64" cy="64" r="48" stroke="currentColor" strokeOpacity="0.08" pathLength="100" strokeDasharray="75 100" strokeWidth="11" strokeLinecap="round" />
        <circle cx="64" cy="64" r="48" stroke={`url(#${id})`} pathLength="100" strokeDasharray={`${clamp(percent) * 0.75} 100`} strokeWidth="11" strokeLinecap={percent > 0 ? 'round' : 'butt'} />
      </g>
    </svg>
    <strong className="absolute inset-0 flex items-center justify-center font-semibold" style={{ fontSize: compact ? 14 : 21 }}>{percent.toFixed(1)}%</strong>
  </div>;
}

export function DiskSpace({ percent }: { percent: number }) {
  return <div aria-hidden="true" className="flex h-5 overflow-hidden rounded-md bg-ink/[0.06]" style={{ backgroundImage: 'repeating-linear-gradient(120deg,transparent 0 4px,color-mix(in srgb,currentColor 9%,transparent) 4px 6px)' }}>
    <span className="h-full rounded-md motion-safe:transition-[width]" style={{ width: `${clamp(percent)}%`, background: 'linear-gradient(100deg,var(--primary),var(--chart-5))' }} />
  </div>;
}

type Traffic = { time: number; received: number; sent: number };

export function TrafficGraph({ host, children, height = 84 }: { host: MonitorSnapshot['host']; children: ReactNode; height?: number }) {
  const { t } = useI18n();
  const id = useId();
  const [history, setHistory] = useState<Traffic[]>([]);
  const { sampled_at: at, net_recv_per_sec: received, net_sent_per_sec: sent } = host;
  useEffect(() => {
    if (at == null || received == null || sent == null) return;
    setHistory(previous => {
      const last = previous.at(-1);
      if (last?.time === at) return previous;
      // Do not bridge a suspended tab or a restarted clock with a made-up curve.
      const recent = last && at > last.time && at - last.time <= 65 ? previous.slice(-59) : [];
      return [...recent, { time: at, received, sent: -sent }];
    });
  }, [at, received, sent]);
  if (history.length < 2 || received == null || sent == null) return children;
  const max = Math.max(1, ...history.map(point => Math.max(point.received, -point.sent))) * 1.1;
  const lines = [{ key: 'received', label: t('接收速率'), color: blue }, { key: 'sent', label: t('发送速率'), color: sea }];
  return <div className="min-w-0 overflow-hidden" role="img" aria-label={t('网络速率趋势')}>
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={history} margin={{ top: 0, right: 3, bottom: 0, left: 3 }}>
        <defs>{lines.map(({ key, color }) => <linearGradient key={key} id={`${id}-${key}`} x1="0" x2="0" y1={key === 'sent' ? 1 : 0} y2={key === 'sent' ? 0 : 1}>
          <stop stopColor={color} stopOpacity={0.4} /><stop offset="1" stopColor={color} stopOpacity={0.04} />
        </linearGradient>)}</defs>
        <XAxis hide dataKey="time" type="number" domain={['dataMin', 'dataMax']} />
        <YAxis hide domain={[-max, max]} />
        <ReferenceLine y={0} stroke="var(--color-line-strong)" strokeDasharray="3 3" />
        <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
          labelFormatter={value => new Date(Number(value) * 1000).toLocaleTimeString(currentLocale())}
          formatter={value => `${formatBytes(Math.abs(Number(value)))}/s`} />
        {lines.map(({ key, label, color }) => <Area key={key} type="monotone" name={label} dataKey={key} baseValue={0} stroke={color} strokeWidth={2} fill={`url(#${id}-${key})`} fillOpacity={1} isAnimationActive={false} />)}
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

type ResourceSample = { at: number; cpu?: number; memory?: number; disk?: number; receive?: number; send?: number };

/** Actual host snapshots only, shared between the resource and network views. */
export function ResourceTrend({ host, network }: { host: MonitorSnapshot['host']; network: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const [history, setHistory] = useState<ResourceSample[]>([]);
  const disk = host.disks?.find(item => item.is_data_dir)?.used_percent;
  const { sampled_at: at, cpu_percent: cpu, mem_used_percent: memory, net_recv_per_sec: receive, net_sent_per_sec: send } = host;
  useEffect(() => {
    if (!host.available || at == null) return;
    setHistory(previous => {
      const last = previous.at(-1);
      if (last?.at === at) return previous;
      const recent = last && at > last.at && at - last.at <= 65 ? previous.slice(-59) : [];
      return [...recent, { at, cpu, memory, disk, receive, send }];
    });
  }, [host.available, at, cpu, memory, disk, receive, send]);
  const series = network
    ? [{ key: 'receive', label: t('接收速率'), color: blue }, { key: 'send', label: t('发送速率'), color: sea }] as const
    : [{ key: 'cpu', label: t('CPU 使用率'), color: blue }, { key: 'memory', label: t('内存'), color: sea }, { key: 'disk', label: t('数据盘'), color: 'var(--chart-5)' }] as const;
  const end = history.at(-1)?.at ?? at ?? 0;
  const start = Math.min(end - 10, history[0]?.at ?? end - 10);
  const time = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString(currentLocale(), { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const format = (value: number) => network ? formatBytes(value) + '/s' : value.toFixed(1) + '%';
  const count = history.filter(point => series.some(item => point[item.key] != null)).length;
  return <div className="min-w-0 overflow-hidden" data-slot="resource-trend">
    <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={218} minWidth={0}>
        <AreaChart data={history} margin={{ top: 12, right: 13, bottom: 0, left: 0 }}>
          <defs>{series.map(({ key, color }) => <linearGradient key={key} id={`${id}-${key}`} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".21" /><stop offset="1" stopColor={color} stopOpacity=".015" />
          </linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
          <XAxis dataKey="at" type="number" domain={[start, end]} tickFormatter={value => end ? time(value) : '—'}
            minTickGap={24} tickCount={5} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted)' }} />
          <YAxis domain={network ? [0, 'auto'] : [0, 100]} ticks={network ? undefined : [0, 25, 50, 75, 100]}
            width={network ? 65 : 43} tickFormatter={value => network ? formatBytes(value) + '/s' : value + '%'}
            axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted)' }} />
          <Tooltip contentStyle={{ background: 'var(--surface)', color: 'var(--color-ink)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
            labelFormatter={value => time(Number(value))} formatter={value => format(Number(value))} />
          {series.map(({ key, color, label }) => <Area key={key} type="monotone" name={label} dataKey={key}
            fill={`url(#${id}-${key})`} stroke={color} strokeWidth={2} dot={count <= 2 ? { r: 3, fill: color } : false}
            activeDot={{ r: 4 }} isAnimationActive={false} />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
      {count < 2 ? <span role="status">{t('正在累积趋势采样…')}</span> : <span>{t('最近 {{count}} 个采样点', { count })}</span>}
    </div>
    <ul className="sr-only" aria-label={network ? t('网络速率趋势') : t('资源趋势')}>
      {history.slice(-6).map(point => <li key={point.at}>{time(point.at)} {series.map(({ key, label }) => `${label} ${point[key] == null ? '—' : format(point[key]!)}`).join(' · ')}</li>)}
    </ul>
  </div>;
}
