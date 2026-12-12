// Author: yunnuo <ymz@ebox.vip>
// Description: Service-free composite scenarios; callbacks mutate only explicit synthetic state.
import { useState, type ReactNode } from 'react';
import { Archive, Bell, CheckCheck, CircleCheck, Folder, FolderKanban, LayoutDashboard, ListChecks, Settings2, Trash2, Users } from 'lucide-react';
import { Button, ControlLabelProvider, Input, SelectionActionBar, Switch, Textarea } from '@unicore/ui';
import * as C from '@unicore/ui/composites';
import { EventCalendar } from '@unicore/ui/calendar';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { DataTable } from '../../components/data-table';
import { defineMessages, t, useLocale } from '../../i18n';
import { compositeIds, type CompositeId } from './catalog';
import { Sample, Feedback } from './frame';
const features = tableFeatures({});
type Row = { name: string; count: number };
const helper = createColumnHelper<typeof features, Row>();
const tableStates = defineMessages({ ready: '有数据', pending: '加载中', error: '加载失败', empty: '无数据' });
function TableDemo() {
  const [state, setState] = useState('ready');
  const columns = helper.columns([
    helper.accessor('name', { header: () => t('项目名称'), cell: info => info.getValue() }),
    helper.accessor('count', { header: () => t('任务数'), cell: info => String(info.getValue()) }),
  ]);
  const table = useTable({ features, columns, data: state === 'empty' ? [] : [
    { name: t('产品设计'), count: 12 }, { name: t('开发文档'), count: 24 },
  ] });
  return <>
    <div className="flex flex-wrap gap-1">{Object.entries(tableStates).map(([value, label]) =>
      <Button key={value} size="sm" variant={state === value ? 'soft' : 'ghost'} aria-pressed={state === value}
        onClick={() => setState(value)}>{t(label)}</Button>)}</div>
    <DataTable table={table} pending={state === 'pending'} error={state === 'error' ? { message: t('合成错误，重试恢复示例数据。') } : null} onRetry={() => setState('ready')} />
  </>;
}

function SettingsExample() {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState('general');
  const [saved, setSaved] = useState(() => ({ name: t('产品设计'), description: t('整理设计稿、评审记录和交付计划。'), reminders: true, digest: false }));
  const [draft, setDraft] = useState(saved);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <strong className="truncate font-medium">{saved.name}</strong>
        <span className="text-sm text-muted">{saved.reminders ? t('已开启任务提醒') : t('已关闭任务提醒')}</span>
      </div>
      <Button variant="secondary" onClick={() => { setDraft(saved); setSection('general'); setOpen(true); }}>
        <Settings2 size={16} />{t('打开设置')}
      </Button>
    </div>
    <C.SettingsDialog open={open} onClose={() => setOpen(false)} title={t('项目设置')}
      activeSectionId={section} onSectionChange={setSection}
      sections={[
        { id: 'general', label: <><Folder size={16} />{t('基本信息')}</>, content:
          <ControlLabelProvider layout="stacked">
            <Input label={t('项目名称')} value={draft.name} required onChange={event => setDraft({ ...draft, name: event.target.value })} />
            <Textarea label={t('项目简介')} rows={3} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} />
          </ControlLabelProvider> },
        { id: 'notifications', label: <><Bell size={16} />{t('通知偏好')}</>, content: <>
          <label className="flex items-center justify-between gap-3 py-2">{t('任务提醒')}
            <Switch aria-label={t('任务提醒')} showStateText={false} checked={draft.reminders} onChange={reminders => setDraft({ ...draft, reminders })} />
          </label>
          <label className="flex items-center justify-between gap-3 border-t border-line pt-4">{t('每周进度摘要')}
            <Switch aria-label={t('每周进度摘要')} showStateText={false} checked={draft.digest} onChange={digest => setDraft({ ...draft, digest })} />
          </label>
        </> },
      ]}
      footer={<>
        <Button variant="secondary" onClick={() => setOpen(false)}>{t('取消')}</Button>
        <Button disabled={!draft.name.trim()} onClick={() => { setSaved({ ...draft, name: draft.name.trim() }); setOpen(false); }}>{t('保存设置')}</Button>
      </>} />
  </>;
}

function NotificationsExample() {
  const [tab, setTab] = useState('all');
  const [unread, setUnread] = useState(true);
  const items = [
    { id: 'review', title: t('设计评审即将开始'), description: t('今天 14:00 · 产品设计'), timestamp: '13:45', unread, status: 'information' as const },
    { id: 'docs', title: t('开发文档已更新'), description: t('新增了组件使用示例。'), timestamp: '10:30', unread: false, status: 'success' as const },
  ];
  return <C.NotificationCenter className="max-w-none" tabs={[{ id: 'all', label: t('全部'), count: items.length }, { id: 'unread', label: t('未读'), count: Number(unread) }]}
    activeTabId={tab} onTabChange={setTab} items={tab === 'all' ? items : items.filter(item => item.unread)}
    onItemActivate={id => { if (id === 'review') setUnread(false); }} onMarkAllRead={() => setUnread(false)} />;
}

export function CompositeDemo({ id }: { id: Exclude<CompositeId, 'data-grid'> }) {
  const locale = useLocale(); const [text, setText] = useState(''); const [result, setResult] = useState(''); const [flag, setFlag] = useState(false); const [selected, setSelected] = useState('one'); const [ids, setIds] = useState<string[]>([]); const [month, setMonth] = useState('2026-11-01'); const [step, setStep] = useState(0); const [answers, setAnswers] = useState<C.QuestionnaireAnswers>({});
  const [profile, setProfile] = useState<C.AgentProfile>({ name: 'sample-agent', description: '', instructions: '', avatar: { shape: 'round', expression: 'smile', color: 'accent' } });
  const [attachments, setAttachments] = useState<C.ComposerAttachment[]>([{ id: 'a', name: 'sample.txt', status: 'error' }, { id: 'b', name: 'local.csv', status: 'success' }]);
  const remove = (id: string) => setAttachments(items => items.filter(item => item.id !== id));
  const retry = (id: string) => setAttachments(items => items.map(item => item.id === id ? { ...item, status: 'success', detail: t('仅切换合成状态，未上传。') } : item));
  const [model, setModel] = useState('one'); const [effort, setEffort] = useState('quick'); const [permission, setPermission] = useState('one');
  const [selectionCount, setSelectionCount] = useState(0);
  const panel = { models: [{ id: 'one', label: t('轻量模型'), provider: t('本地') }, { id: 'two', label: t('推理模型'), provider: t('本地') }], modelId: model, onModelChange: setModel, effort, effortOptions: [{ id: 'quick', label: t('快速') }, { id: 'thorough', label: t('深入') }], onEffortChange: setEffort, permissionOptions: [{ id: 'one', label: t('只读') }, { id: 'two', label: t('编辑') }], permissionId: permission, onPermissionChange: setPermission };
  const submitDraft = (value: string) => { setResult(value); setText(''); };
  let demo: ReactNode;
  switch (id) {
    case 'agent-creator': demo = <C.AgentCreator value={profile} onChange={setProfile} onSubmit={value => setResult(value.name)} />; break;
    case 'agent-limits-card': demo = <C.AgentLimitsCard title={t('合成配额')} limits={[{ id: 'one', label: t('数量'), used: 12, limit: 20 }, { id: 'two', label: t('进度'), used: 4, limit: 10 }]} />; break;
    case 'agent-progress': demo = <><C.AgentProgress value={flag ? 100 : 35} label={t('进度')} detail={t('本地选择示例')} steps={[{ id: 'prepare', title: t('概览'), status: 'success' }, { id: 'review', title: t('明细'), status: flag ? 'success' : 'active', detail: t('仅切换合成状态，未上传。') }]} revealedIds={ids} onRevealChange={setIds} /><Button onClick={() => setFlag(!flag)}>{t('切换示例状态')}</Button></>; break;
    case 'agent-thinking': demo = <div className="flex flex-wrap gap-6">{(['wave','spin','stars','infinity'] as const).map(variant => <C.AgentThinking key={variant} variant={variant} label={variant} />)}</div>; break;
    case 'auth-card': demo = <><C.AuthCard title={t('本地表单示例')} description={t('不会登录或创建账号。')}><form className="space-y-3" onSubmit={event => { event.preventDefault(); setResult(text); }}><ControlLabelProvider layout="stacked"><Input label={t('名称')} value={text} onChange={event => setText(event.target.value)} required /></ControlLabelProvider><Button type="submit">{t('提交本地示例')}</Button></form></C.AuthCard><C.AuthMediaCarousel activeId={selected} onActiveChange={setSelected} slides={[{ id: 'one', title: t('概览'), media: <div className="rounded-lg bg-accent-soft p-8 text-accent">Aa</div> }, { id: 'two', title: t('明细'), media: <div className="rounded-lg bg-surface-alt p-8">Bb</div> }]} /></>; break;
    case 'calendar': demo = <EventCalendar locale={locale} month={month} onMonthChange={setMonth} timeZone="UTC" maxEventsPerDay={1} events={[{ id: 'a', title: t('整理设计稿'), allDay: true, start: '2026-11-13', end: '2026-11-16', tone: 'accent' }, { id: 'b', title: t('设计评审'), start: '2026-11-13T09:00:00Z', end: '2026-11-13T10:00:00Z' }, { id: 'c', title: t('确认交付计划'), allDay: true, start: '2026-11-23', tone: 'success' }]} renderEventActions={event => <Button size="sm" onClick={() => setResult(event.title)}>{t('选择')}</Button>} />; break;
    case 'composer': demo = <C.Composer {...panel} value={text} onChange={setText} label={t('本地消息草稿')} placeholder={t('输入消息，Enter 保存本地草稿')} onSubmit={submitDraft} />; break;
    case 'composer-attachments': demo = <><C.ComposerAttachmentStrip attachments={attachments} onRemove={remove} onRetry={retry} /><Button variant="secondary" onClick={() => setAttachments([{ id: 'a', name: 'sample.txt', status: 'error' }, { id: 'b', name: 'local.csv', status: 'uploading', progress: 42 }])}>{t('重置')}</Button></>; break;
    case 'composer-loader': demo = <><C.ComposerLoader busy={!flag} label={t('合成等待状态')}><p>{t('占位文本')}</p></C.ComposerLoader><Button onClick={() => setFlag(!flag)}>{t('切换示例状态')}</Button></>; break;
    case 'composer-panel': demo = <C.ComposerPanel {...panel} value={text} onChange={setText} onSubmit={submitDraft} label={t('本地消息草稿')} placeholder={t('输入消息，Enter 保存本地草稿')} status={result ? t('草稿已保存在本页') : t('Enter 保存草稿，Shift+Enter 换行')} attachments={<C.ComposerAttachmentStrip attachments={attachments} onRemove={remove} onRetry={retry} />} />; break;
    case 'data-table': demo = <TableDemo />; break;
    case 'notification-center': demo = <NotificationsExample />; break;
    case 'questionnaire': demo = result
      ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-5">
          <CircleCheck size={20} className="text-success" /><span>{t('已完成问卷')}</span>
          <Button className="ms-auto" variant="secondary" onClick={() => { setResult(''); setStep(0); setAnswers({}); }}>{t('重新填写')}</Button>
        </div>
      : <C.Questionnaire questions={[
          { id: 'one', title: t('你希望多久收到一次进度摘要？'), type: 'single', required: true,
            options: [{ id: 'day', label: t('每天') }, { id: 'week', label: t('每周') }, { id: 'never', label: t('不接收摘要') }] },
          { id: 'two', title: t('还有哪些信息对你有帮助？'), type: 'text', placeholder: t('选填') },
        ]} step={step} onStepChange={setStep} answers={answers} onAnswersChange={setAnswers}
        onSubmit={() => setResult(t('回答仅保留在当前页面。'))} />; break;
    case 'selection-bar': demo = <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
        <div className="flex flex-col gap-1">
          <strong className="font-medium">{t('批量操作')}</strong>
          <span className="text-sm text-muted">{t('选择三条任务后，可归档或删除。')}</span>
        </div>
        <Button variant="secondary" onClick={() => setSelectionCount(selectionCount ? 0 : 3)}>
          <CheckCheck size={16} />{selectionCount ? t('取消选择') : t('模拟选择')}
        </Button>
      </div>
      <SelectionActionBar count={selectionCount} onClear={() => setSelectionCount(0)} actions={[
        { id: 'archive', label: t('归档'), icon: Archive, onSelect: () => { setResult(t('已归档合成记录')); setSelectionCount(0); } },
        { id: 'delete', label: t('删除选中项'), icon: Trash2, variant: 'danger', onSelect: () => { setResult(t('已删除合成记录')); setSelectionCount(0); } },
      ]} />
    </>; break;
    case 'settings-modal': demo = <SettingsExample />; break;
    case 'sidebar': demo = <C.Sidebar label={t('项目导航')} className="rounded-xl border border-line"
      items={[
        { id: 'one', label: t('项目概览'), icon: <LayoutDashboard size={16} /> },
        { id: 'two', label: t('我的任务'), icon: <ListChecks size={16} />, badge: <span className="text-sm tabular-nums">12</span>,
          children: [{ id: 'today', label: t('今天') }, { id: 'week', label: t('本周') }] },
        { id: 'disabled', label: t('成员管理'), icon: <Users size={16} />, disabled: true },
      ]} activeId={selected} onSelect={setSelected} />; break;
    case 'stat-cards': demo = <C.StatCards items={[
      { id: 'projects', label: t('进行中项目'), value: '6', detail: t('本周新增 2 个'), icon: FolderKanban, variant: 'soft' },
      { id: 'tasks', label: t('任务完成率'), value: '75%', detail: t('已完成 18 项，共 24 项'), icon: CircleCheck, variant: 'soft', tone: 'success' },
    ]} />; break;
    case 'task-list': demo = <C.TaskList steps={[
      { id: 'a', title: t('整理设计稿'), status: 'success' },
      { id: 'b', title: t('设计评审'), status: flag ? 'success' : 'active',
        detail: <Button variant="secondary" onClick={() => setFlag(!flag)}>{flag ? t('重新打开') : t('标记完成')}</Button>,
        children: [{ id: 'c', title: t('确认交付计划'), status: flag ? 'success' : 'pending' }] },
    ]} revealedIds={ids} onRevealChange={setIds} />; break;
    case 'web-search': demo = <C.SearchActivity query={text} onQueryChange={setText} onSearch={query => setResult(query.trim())}
      sources={[{ id: 'docs', label: t('开发文档'), status: result ? 'complete' : 'pending', resultCount: result ? 3 : undefined }]} />; break;
  }
  return <Sample id={id}>{demo}{result && <Feedback>{result}</Feedback>}</Sample>;
}
export default function CompositesSection() {
  const ids = compositeIds.filter((id): id is Exclude<CompositeId, 'data-grid'> => id !== 'data-grid');
  return <div className="grid min-w-0 gap-x-8 gap-y-10 lg:grid-cols-2">{ids.map(id => <div key={id} className={['composer-panel', 'calendar', 'composer', 'data-table'].includes(id) ? 'min-w-0 lg:col-span-2' : 'min-w-0'}><CompositeDemo id={id} /></div>)}</div>;
}
