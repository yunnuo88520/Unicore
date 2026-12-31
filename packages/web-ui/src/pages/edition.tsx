// Author: yunnuo <ymz@ebox.vip>
// Description: System updates: shared offline-first update panel plus the administrator edition panel.
import { FloatingError } from '@unicore/ui/message';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ChevronDown, Download, ExternalLink, Info, KeyRound, Package, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { AppClient, Bootstrap, UpdateOverview, UpdateRelease } from '@unicore/sdk';
import { defineMessages, t, useLocale } from '../i18n';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Checkbox, Modal, Progress, useMessage } from '@unicore/ui';
import { SegmentedControl } from '@unicore/ui/controls';
import { cn } from '@unicore/ui/cn';
import type { PageProps } from '../router';

const busy = (status?: string) => ['downloading', 'preparing', 'restarting', 'swapping', 'awaiting_health', 'rolling_back'].includes(status ?? '');

export function UserEditionPage({ client, metadata }: PageProps) {
  useLocale();
  if (!__FEATURE_UPDATER__ || !metadata.capabilities.updater || !client.updates) return null;
  return <UpdatePanel client={client} metadata={metadata} />;
}

export function AdminEditionPage({ client, metadata }: PageProps) {
  useLocale();
  return <div className="flex flex-col gap-4">
    {__FEATURE_UPDATER__ && metadata.capabilities.updater && client.updates && <UpdatePanel client={client} metadata={metadata} />}
    {__FEATURE_LICENSE__ && metadata.capabilities.license && <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <CardTitle><KeyRound size={18} className="text-accent" aria-hidden="true" />{t('授权检测')}</CardTitle>
        <Badge>{t('待对接')}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('尚未接入授权服务。后续可连接你的独立授权服务器。')}</p>
        <div><Button variant="secondary" disabled>{t('检测授权')}</Button></div>
      </CardContent>
    </Card>}
  </div>;
}

function UpdatePanel({ client, metadata }: { client: AppClient; metadata: Bootstrap }) {
  useLocale();
  const api = client.updates!;
  // A background refresh must never switch the version a user is confirming.
  const [target, setTarget] = useState<string>();
  const [backup, setBackup] = useState(false);
  const messages = useMessage();
  const caches = useQueryClient();
  const initiated = useRef(false);
  const query = useQuery({
    queryKey: ['system-updates'],
    queryFn: () => api.overview(),
    refetchInterval: q => busy(q.state.data?.job.status) ? 1000 : 60000,
    retry: 2,
  });
  const check = useMutation({
    mutationFn: () => api.check(),
    onSuccess: data => {
      caches.setQueryData(['system-updates'], data);
      if (data.last_error) messages.warning(t('暂时无法完成检查，更新日志已保留'));
      else if (data.available) messages.success(t('发现新版本'));
      else messages.info(t('已完成版本检查'));
    },
  });
  const apply = useMutation({
    mutationFn: (version: string) => api.apply({ version, backup_confirmed: backup }),
    onSuccess: () => {
      initiated.current = true;
      setTarget(undefined);
      setBackup(false);
      messages.info(t('更新任务已开始，准备完成后将重启'));
      void query.refetch();
    },
  });
  const data = query.data;
  const running = busy(data?.job.status);
  useEffect(() => {
    if (initiated.current && data && !busy(data.job.status) && ['completed', 'rolled_back', 'failed'].includes(data.job.status)) {
      initiated.current = false;
      if (data.job.status === 'completed') messages.success(t('新版本已通过启动确认'));
      else messages.warning(t(data.job.message));
      if (client.transport === 'http' && data.current_version !== metadata.version) window.location.reload();
    }
  }, [data, client.transport, metadata.version, messages]);
  const canInstall = data?.can_apply && !running && !query.isError;
  return <div className="flex min-w-0 flex-col gap-6 text-ink [overflow-wrap:anywhere]">
    <Card asChild variant="outlined">
      <section aria-label={t('在线更新')} className="min-w-0">
        <h2 className="sr-only">{t('在线更新')}</h2>
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-line bg-background">
              <Package size={25} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm text-muted">{t('当前版本')}</span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="text-2xl font-semibold leading-tight tabular-nums">v{data?.current_version ?? metadata.version}</strong>
                {data && <VersionStatus data={data} checking={check.isPending} />}
              </div>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant={canInstall ? 'secondary' : 'primary'} className="grow sm:grow-0" disabled={running || !data || apply.isPending} pending={check.isPending} onClick={() => check.mutate()}>
              {!check.isPending && <RefreshCw size={15} aria-hidden="true" />}{t('检查更新')}
            </Button>
            <Button variant={canInstall ? 'primary' : 'secondary'} className="grow sm:grow-0" disabled={!canInstall || check.isPending} onClick={() => { setBackup(false); setTarget(data?.latest_version); }}>
              <Download size={15} aria-hidden="true" />{t('更新并重启')}
            </Button>
          </div>
        </div>
        {data && <UpdateDetails data={data} />}
        {query.isError && data && <FloatingError action={<Button variant="secondary" size="sm" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button>}>{t(query.error.message)}</FloatingError>}
        {query.isError && !data && <div role="alert" className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-base text-danger sm:px-6">
          {running ? t('服务正在重启，正在尝试重新连接。') : t('暂时无法读取本机更新信息。')}
          <Button variant="link" size="sm" onClick={() => void query.refetch()}>{t('重试')}</Button>
        </div>}
      </section>
    </Card>
    {query.isPending && <p role="status" className="text-base text-muted">{t('正在读取本机版本记录…')}</p>}
    {data && <ReleaseHistory data={data} />}
    {target && data && <Modal title={t('确认更新并重启')} pending={apply.isPending} onClose={() => setTarget(undefined)}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4 rounded-lg bg-background px-4 py-3">
          <div><span className="block text-sm text-muted">{t('当前版本')}</span><strong className="text-lg tabular-nums">v{data.current_version}</strong></div>
          <ArrowRight size={18} className="text-muted" aria-hidden="true" />
          <div><span className="block text-sm text-muted">{t('目标版本')}</span><strong className="text-lg tabular-nums">v{target}</strong></div>
        </div>
        <p className="text-base leading-relaxed">{t('下载和校验完成后，服务会短暂重启。若新版本未能启动，系统将恢复旧程序。')}</p>
        <p className="text-sm leading-relaxed text-muted">{t('需要数据库结构迁移的版本须按部署手册人工升级。本次操作只接受兼容的签名更新包。')}</p>
        <p role={!canInstall || target !== data.latest_version ? 'alert' : undefined} className={cn('text-sm text-warning', canInstall && target === data.latest_version && 'invisible')}>{t('可安装版本已变化，请关闭窗口后重新检查。')}</p>
        <Checkbox checked={backup} onChange={setBackup}>{t('我已备份数据库、文件、配置和实例密钥')}</Checkbox>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={() => setTarget(undefined)}>{t('取消')}</Button>
          <Button disabled={!backup || !canInstall || target !== data.latest_version} pending={apply.isPending} onClick={() => apply.mutate(target)}><Download size={15} aria-hidden="true" />{t('确认更新')}</Button>
        </div>
      </div>
    </Modal>}
  </div>;
}

function VersionStatus({ data, checking }: { data: UpdateOverview; checking: boolean }) {
  useLocale();
  if (busy(data.job.status)) return <Badge variant="primary" size="md">{t('更新进行中')}</Badge>;
  if (checking) return <Badge size="md">{t('正在检查更新')}</Badge>;
  if (data.available) return <Badge variant="primary" size="md">{t('可用版本 v{{version}}', { version: data.latest_version })}</Badge>;
  if (data.last_error) return <Badge variant="warning" size="md">{t('检查未完成')}</Badge>;
  if (!data.checked_at) return <Badge size="md">{t('尚未联网检查')}</Badge>;
  return <Badge variant="success" size="md"><CheckCircle2 size={14} aria-hidden="true" />{t('已是最新版本')}</Badge>;
}

const statusText = defineMessages({
  noChannel: '未配置更新渠道',
  current: '当前已是最新版本',
  local: '可先阅读本机版本记录，点击检查获取最新版本',
  offline: '当前显示本机版本记录，联网后可重新检查',
});

function UpdateDetails({ data }: { data: UpdateOverview }) {
  const locale = useLocale();
  const { job } = data;
  const running = busy(job.status);
  const configured = data.source !== statusText.noChannel;
  const showReason = data.reason && data.reason !== statusText.current && data.reason !== statusText.local && data.reason !== statusText.offline;
  return <>
    <dl className="grid gap-x-6 gap-y-3 border-t border-line px-4 py-4 text-base sm:grid-cols-[minmax(0,1.3fr)_1fr_1fr] sm:px-6">
      <div className="flex flex-wrap justify-between gap-1.5 sm:flex-col sm:justify-start">
        <dt className="text-sm text-muted">{t('更新来源')}</dt>
        <dd>{configured ? data.source : t('尚未配置')}{data.channel === 'preview' && t(' · 开发预览渠道')}</dd>
      </div>
      <div className="flex flex-wrap justify-between gap-1.5 sm:flex-col sm:justify-start">
        <dt className="text-sm text-muted">{t('上次检查')}</dt>
        <dd className="tabular-nums">{data.checked_at
          ? <time dateTime={data.checked_at}>{new Date(data.checked_at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</time>
          : t('暂无记录')}</dd>
      </div>
      <div className="flex flex-wrap justify-between gap-1.5 sm:flex-col sm:justify-start">
        <dt className="text-sm text-muted">{t('自动检查')}</dt>
        <dd>{configured ? t('每 6 小时') : t('配置更新来源后每 6 小时检查')}</dd>
      </div>
    </dl>
    {!running && (showReason || data.last_error || data.available) && <div className="flex flex-col gap-2 rounded-b-2xl border-t border-line bg-background px-4 py-3 text-sm leading-relaxed sm:px-6">
      {data.last_error && <p role="status" className="flex items-start gap-2 text-warning"><TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />{t(data.last_error)}</p>}
      {data.verified && data.available && <p className="flex items-start gap-2 text-success"><ShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0" />{t('更新包已通过发行者签名与兼容性检查')}</p>}
      {(data.can_apply || showReason) && <p className="flex items-start gap-2 text-muted"><Info size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        {data.can_apply ? t('安装前请备份实例数据；更新不会覆盖数据目录。') : t(data.reason)}
      </p>}
    </div>}
    {running && <div role="status" className="flex flex-col gap-2 border-t border-line px-4 py-4 sm:px-6">
      <div className="flex items-center justify-between gap-3 text-base font-medium">
        <span>{t(job.message) || t('更新进行中')}</span><span className="tabular-nums">{job.progress}%</span>
      </div>
      <Progress value={job.progress} aria-label={t('更新进度')} />
      <p className="text-sm text-muted">{t('重启期间连接会短暂中断，页面将自动重连。')}</p>
    </div>}
    {['completed', 'rolled_back', 'failed'].includes(job.status) && <div role="status" className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-sm sm:px-6">
      {job.status === 'completed' ? <CheckCircle2 size={16} className="text-success" aria-hidden="true" /> : <TriangleAlert size={16} className="text-warning" aria-hidden="true" />}
      <span>{t(job.message)}</span>
      {job.finished_at && <time dateTime={job.finished_at} className="text-muted">{new Date(job.finished_at).toLocaleString(locale)}</time>}
    </div>}
  </>;
}

const languages = defineMessages([{ value: 'zh-CN', label: '中文' }, { value: 'en', label: 'English' }]);

// Only paired language headings delimit translations. Keep single-language feeds intact.
function noteLines(notes: string, language: string) {
  const lines = notes.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('<!--'));
  const zh = lines.findIndex(line => /^#{1,6}\s+中文$/.test(line));
  const en = lines.findIndex(line => /^#{1,6}\s+English$/i.test(line));
  if (zh < 0 || en < 0) return lines;
  const start = language === 'en' ? en : zh;
  const end = start === Math.min(zh, en) ? Math.max(zh, en) : lines.length;
  const translated = lines.slice(start + 1, end);
  return translated.length ? [...lines.slice(0, Math.min(zh, en)), ...translated] : lines;
}

function ReleaseHistory({ data }: { data: UpdateOverview }) {
  const locale = useLocale();
  const [language, setLanguage] = useState<string>();
  const bilingual = data.history.some(({ notes }) => /^#{1,6}\s+中文\s*$/m.test(notes) && /^#{1,6}\s+English\s*$/im.test(notes));
  return <section aria-labelledby="update-history" className="min-w-0">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-baseline gap-3">
        <h2 id="update-history" className="text-xl font-semibold">{t('更新日志')}</h2>
        <span className="text-sm text-muted">{t('{{count}} 个版本', { count: data.history.length })}</span>
      </div>
      {bilingual && <SegmentedControl label={t('日志语言')} options={languages} value={language ?? locale} onValueChange={setLanguage} />}
    </header>
    {data.history.length
      ? <div className="mt-2">
          {data.history.map((release, index) => <ReleaseEntry key={release.version} release={release} language={language ?? locale}
            latest={index === 0} current={release.version === data.current_version} />)}
        </div>
      : <p className="py-5 text-base text-muted">{t('此应用尚未内置版本记录，请维护项目的 CHANGELOG 后重新构建。')}</p>}
  </section>;
}

function ReleaseEntry({ release, language, latest, current }: { release: UpdateRelease; language: string; latest: boolean; current: boolean }) {
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const lines = noteLines(release.notes, language);
  const preview = 3;
  const compact = !expanded && lines.length > preview;
  return <article className="update-release group/release relative min-w-0 ps-6 sm:ps-8">
    <span aria-hidden="true" className="absolute start-2 top-0 bottom-0 border-s border-line-strong group-first/release:top-7 group-last/release:bottom-auto group-last/release:h-7 group-only/release:hidden" />
    <span aria-hidden="true" className={cn('absolute start-[3px] top-[23px] size-[11px] rounded-full ring-4 ring-surface',
      current ? 'bg-accent' : 'border-2 border-line-strong bg-surface')} />
    <details open={latest} className="group/entry border-b border-line group-last/release:border-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 rounded-md py-3 outline-none hover:text-accent focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="text-lg font-semibold tabular-nums">v{release.version}</span>
          {current && <Badge variant="primary">{t('当前')}</Badge>}
          {latest && !current && <Badge>{t('最新记录')}</Badge>}
          {release.prerelease && <Badge variant="warning">{t('开发预览')}</Badge>}
        </span>
        {release.published_at && <time dateTime={release.published_at} className="shrink-0 text-sm text-muted tabular-nums">
          {new Date(release.published_at).toLocaleDateString(locale, { dateStyle: 'medium' })}
        </time>}
        <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-muted group-open/entry:rotate-180" />
      </summary>
      <div className="flex min-w-0 flex-col gap-4 pb-5">
        <div className="flex max-w-[86ch] flex-col gap-2.5 text-base leading-relaxed">
          {(compact ? lines.slice(0, preview) : lines).map((line, index) => <NoteLine key={index} line={line} compact={compact} />)}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          {lines.length > preview && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            className="inline-flex items-center gap-1 rounded-sm font-medium text-accent hover:underline focus-visible:outline-focus">
            {expanded ? t('收起详情') : t('查看全部 {{count}} 条', { count: lines.length })}
            <ChevronDown aria-hidden="true" size={14} className={expanded ? 'rotate-180' : undefined} />
          </button>}
          <span>{t(release.source)}</span>
          {/^https:\/\//.test(release.url) && <a href={release.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
            {t('查看发行详情')}<ExternalLink size={13} aria-hidden="true" />
          </a>}
        </div>
      </div>
    </details>
  </article>;
}

// Release feeds are untrusted text. Render only a few inline styles, never HTML or embedded content.
function NoteLine({ line, compact }: { line: string; compact: boolean }) {
  const bullet = /^[-*]\s+/.test(line);
  const title = /^#{1,6}\s+/.test(line);
  const content = line.replace(/^(?:[-*]|#{1,6})\s+/, '');
  const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return <div className="flex items-start gap-3">
    {bullet && <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted" />}
    <p className={cn('min-w-0', compact && 'line-clamp-2', title && 'font-semibold')}>{parts.map((part, index) => {
      if (index % 2 === 0) return part;
      return part.startsWith('`')
        ? <code key={index} className="rounded bg-surface-alt px-1 font-mono text-base">{part.slice(1, -1)}</code>
        : <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>;
    })}</p>
  </div>;
}
