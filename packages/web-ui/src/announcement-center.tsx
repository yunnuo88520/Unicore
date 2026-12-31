// Author: yunnuo <ymz@ebox.vip>
// Description: User notification bell: anchored center popover over realtime inbox pushes, paginated announcements and acknowledged popup queue.
import { FloatingError } from '@unicore/ui/message';
import { createContext, useContext, useEffect, useImperativeHandle, useState, type RefObject } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { AlertTriangle, Bell, CheckCheck, CheckCircle2, ChevronLeft, ChevronRight, Inbox, Info, Megaphone, OctagonAlert, Search, Settings2 } from 'lucide-react';
import type { AnnouncementPublic, InboxEntry, InboxClient, WebClient } from '@unicore/sdk';
import { currentLocale, defineMessages, t, useI18n } from './i18n';
import { Badge, Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Modal, Popover, PopoverContent, PopoverTrigger, Tabs } from '@unicore/ui';
import { NotificationCenter, type NotificationItem, type NotificationStatus } from '@unicore/ui/composites';
import { RichContent, contentSummary } from './rich-content';
import { inboxPresentation } from './module-registry';

export const announcementTypes = defineMessages({ info: '通知', success: '好消息', warning: '注意事项', error: '重要提醒' });
const typeIcons = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: OctagonAlert };
const typeVariants = { info: 'info', success: 'success', warning: 'warning', error: 'danger' } as const;
export function AnnouncementType({ type }: { type: AnnouncementPublic['type'] }) {
  const { t } = useI18n();
  const Icon = typeIcons[type];
  return <Badge variant={typeVariants[type]}><Icon size={12} aria-hidden="true" />{t(announcementTypes[type])}</Badge>;
}
const date = (value: number) => new Date(value * 1000).toLocaleString(currentLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function notificationTime(value: number) {
  const elapsed = Math.max(0, Math.floor(Date.now() / 1000) - value);
  const relative = new Intl.RelativeTimeFormat(currentLocale(), { numeric: 'auto', style: 'narrow' });
  const label = elapsed < 60 ? relative.format(0, 'second')
    : elapsed < 3600 ? relative.format(-Math.floor(elapsed / 60), 'minute')
      : elapsed < 86400 ? relative.format(-Math.floor(elapsed / 3600), 'hour')
        : elapsed < 604800 ? relative.format(-Math.floor(elapsed / 86400), 'day')
          : new Date(value * 1000).toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric' });
  return <time dateTime={new Date(value * 1000).toISOString()} title={date(value)}>{label}</time>;
}
// Registered inbox types map to the panel's status disc; unknown types fall back to neutral.
const inboxDisc: Record<string, { status: NotificationStatus; icon?: typeof Megaphone }> = {
  announcement: { status: 'information', icon: Megaphone },
  system: { status: 'neutral', icon: Settings2 },
};

// Keep a single detail dialog and acknowledgement queue for the bell and overview.
export const OpenAnnouncement = createContext<RefObject<((id: string) => void) | null> | null>(null);
export function announcementPage(web: WebClient, page: number) {
  return { queryKey: ['announcements', 'inbox', page], queryFn: () => web.announcements(page, 10) };
}

export function AnnouncementCenter({ inbox: notifications, web, administrator = false, standalone = false }: { inbox: InboxClient; web?: WebClient; administrator?: boolean; standalone?: boolean }) {
  const { t } = useI18n();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(!web || administrator || standalone ? 'inbox' : 'announcements');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const [expanded, setExpanded] = useState('');
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [inboxPages, setInboxPages] = useState(1);
  const [history, setHistory] = useState(false);
  const router = useRouter();
  const hasAnnouncements = !!web && !administrator && !standalone;
  const openAnnouncement = useContext(OpenAnnouncement);
  useImperativeHandle(hasAnnouncements ? openAnnouncement : null, () => setSelected, []);
  const refresh = () => cache.invalidateQueries({ queryKey: ['announcements'] });
  // Announcements stay a user-domain audience: administrators get the inbox tab
  // only, so their bell carries module/system notifications without the
  // announcement audience model.
  const feed = useQuery({ ...announcementPage(web!, page), placeholderData: keepPreviousData, refetchOnWindowFocus: 'always', enabled: hasAnnouncements });
  // Fetch unread popup notices independently, so inbox pagination never drops notifications.
  const popups = useQuery({ queryKey: ['announcements', 'popups'], queryFn: () => web!.announcements(1, 1, true), refetchOnWindowFocus: 'always', enabled: hasAnnouncements });
  // Inbox loads accumulate pages instead of capping at the first page: every
  // loaded page refetches together after SSE pushes and window focus, so the
  // authoritative unread count and rows never diverge across pages.
  const inbox = useQuery({
    queryKey: ['inbox', inboxPages],
    queryFn: async () => {
      const responses = await Promise.all(Array.from({ length: inboxPages }, (_, index) => notifications.inbox(index + 1, 20, { messages_only: true })));
      const latest = responses[responses.length - 1];
      return { ...latest, items: responses.flatMap(response => response.items) };
    },
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: 'always',
  });
  // Transport owns credentials, identity realm, reconnects and session cleanup.
  // Refetch authoritative counts after every push and reconnect; never count events locally.
  useEffect(() => notifications.subscribeEvents(() => {
    void cache.invalidateQueries({ queryKey: ['inbox'] });
    void cache.invalidateQueries({ queryKey: ['announcements'] });
    void cache.invalidateQueries({ queryKey: ['announcement'] });
  }), [notifications, cache]);
  useEffect(() => { if (administrator || standalone) return; const timer = window.setTimeout(() => setReady(true), 3000); return () => window.clearTimeout(timer); }, [administrator, standalone]);
  useEffect(() => {
    if (administrator || standalone) return;
    const end = [...(feed.data?.items ?? []), ...(popups.data?.items ?? [])].map(item => item.ends_at).filter(value => value > Date.now() / 1000).sort((a, b) => a - b)[0];
    if (!end) return;
    const timer = window.setTimeout(() => { void refresh(); }, Math.min(2147483647, Math.max(0, end * 1000 - Date.now() + 50)));
    return () => window.clearTimeout(timer);
  }, [administrator, standalone, feed.data, popups.data]);
  useEffect(() => { if (feed.data && page > Math.max(1, Math.ceil(feed.data.total / 10))) setPage(1); }, [feed.data, page]);
  const allRead = useMutation({ mutationFn: () => web!.markAllAnnouncementsRead(), onSuccess: async () => { setPage(1); await refresh(); } });
  const inboxRead = useMutation({ mutationFn: (id: string) => notifications.readInbox(id), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['inbox'] }); } });
  const inboxAllRead = useMutation({ mutationFn: () => notifications.readAllInbox(), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['inbox'] }); } });
  const candidate = popups.data?.enabled ? popups.data.items.find(item => !dismissed.has(item.id)) : undefined;
  const popup = ready && !open && !selected && !history ? candidate : undefined;
  const inboxUnread = inbox.data?.unread ?? 0;
  const unread = feed.data?.unread_count ?? 0;
  const follow = (href: string) => {
    setOpen(false);
    setHistory(false);
    if (/^https?:\/\//i.test(href)) window.location.assign(href);
    else void router.navigate({ href });
  };
  // Each tab renders its own source; the panel stays presentational.
  const items: NotificationItem[] = tab === 'announcements'
    ? (feed.data?.items ?? []).map(item => ({ id: item.id, title: item.title, description: contentSummary(item.content_html), timestamp: notificationTime(item.publish_at), unread: !item.read_at, icon: typeIcons[item.type], status: item.type === 'error' ? 'error' : item.type === 'success' ? 'success' : 'information' }))
    : (inbox.data?.items ?? []).map(item => {
      const disc = Object.hasOwn(inboxDisc, item.type) ? inboxDisc[item.type] : undefined;
      const presentation = inboxPresentation(item);
      const body = presentation.description ?? item.body;
      return { id: item.id, title: presentation.title ?? item.title, description: expanded === item.id ? body : body.length > 120 ? `${body.slice(0, 120)}…` : body, timestamp: notificationTime(item.created_at), unread: !item.read_at, status: presentation.status ?? disc?.status ?? 'neutral', icon: presentation.icon ?? disc?.icon, actions: presentation.actions };
    });
  const pending = tab === 'announcements' ? feed.isPending : inbox.isPending;
  const error = tab === 'announcements' ? feed.error : inbox.error;
  return <>
    <Popover open={open} onOpenChange={value => {
      setOpen(value);
      if (!value) return;
      if (hasAnnouncements && !!unread !== !!inboxUnread) setTab(unread ? 'announcements' : 'inbox');
      void refresh();
      void cache.invalidateQueries({ queryKey: ['inbox'] });
    }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative size-8" aria-label={t('通知中心')} title={t('通知中心')}>
          <Bell size={19} aria-hidden="true" />
          {(administrator || standalone ? inboxUnread : unread + inboxUnread) > 0 && <span className="absolute -end-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-4 text-on-primary" aria-label={t('{{count}} 条未读消息', { count: administrator || standalone ? inboxUnread : unread + inboxUnread })}>{(hasAnnouncements ? unread + inboxUnread : inboxUnread) > 99 ? '99+' : hasAnnouncements ? unread + inboxUnread : inboxUnread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} role="dialog" aria-label={t('通知中心')} className="w-[min(430px,calc(100vw-24px))] overflow-hidden rounded-[calc(var(--radius-12)*2)] border border-line bg-surface p-0 shadow-tint dark:bg-surface-alt">
        <NotificationCenter
          className="max-h-[var(--radix-popover-content-available-height)] rounded-none border-0 shadow-none"
          footer={<>{tab === 'announcements' && feed.data && feed.data.total > 10
            ? <div className="flex items-center justify-end gap-2 text-xs text-muted">
                <Button variant="ghost" size="icon" className="size-8" aria-label={t('上一页')} disabled={page === 1 || feed.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft size={15} /></Button>
                <span className="tabular-nums">{page} / {Math.max(1, Math.ceil(feed.data.total / 10))}</span>
                <Button variant="ghost" size="icon" className="size-8" aria-label={t('下一页')} disabled={page * 10 >= feed.data.total || feed.isFetching} onClick={() => setPage(value => value + 1)}><ChevronRight size={15} /></Button>
              </div>
            : tab === 'inbox' && inbox.data && inbox.data.total > inbox.data.items.length
              ? <Button variant="ghost" size="sm" className="h-8 w-full text-[length:var(--font-14)] leading-[1.43] text-muted hover:text-ink" disabled={inbox.isFetching} onClick={() => setInboxPages(value => value + 1)}>{t('加载更多')}</Button>
              : undefined}
            <Button variant="ghost" size="sm" className="w-full text-accent" onClick={() => { setOpen(false); setHistory(true); }}><Inbox size={15} />{t('查看全部通知')}</Button>
          </>}
          title={t('通知中心')}
          tabs={hasAnnouncements
            ? [
              { id: 'announcements', label: t('公告'), count: unread },
              { id: 'inbox', label: t('通知'), count: inboxUnread },
            ]
            : [{ id: 'inbox', label: t('通知'), count: inboxUnread }]}
          activeTabId={tab}
          onTabChange={setTab}
          items={pending ? [] : items}
          unreadCount={!administrator && !standalone && tab === 'announcements' ? unread : inboxUnread}
          empty={error ? <span className="flex flex-col items-center gap-2"><span className="text-sm text-danger">{t(tab === 'announcements' ? '公告暂时无法加载' : '通知暂时无法加载')}</span><Button variant="secondary" size="sm" onClick={() => { void (tab === 'announcements' ? feed.refetch() : inbox.refetch()); }}>{t('重试')}</Button></span>
            : pending ? <span role="status" className="text-sm text-muted">{t(tab === 'announcements' ? '正在读取公告…' : '正在读取通知…')}</span>
              : <span className="text-sm">{t(tab === 'announcements' ? '暂无公告' : '暂无通知')}</span>}
          busy={(tab === 'announcements' ? feed.isFetching : inbox.isFetching) || allRead.isPending || inboxAllRead.isPending}
          onMarkAllRead={() => { if (tab === 'announcements') allRead.mutate(); else inboxAllRead.mutate(); }}
          onAction={(itemId, actionId) => {
            const entry = (inbox.data?.items ?? []).find(item => item.id === itemId);
            const action = entry?.actions?.find(candidate => candidate.id === actionId);
            // Following an action consumes the message just like expanding it.
            if (entry && !entry.read_at) inboxRead.mutate(itemId);
            if (!action?.href) return;
            follow(action.href);
          }}
          onItemActivate={id => {
            if (tab === 'announcements') { setSelected(id); setOpen(false); return; }
            const entry = (inbox.data?.items ?? []).find(item => item.id === id);
            if (entry && !entry.read_at) inboxRead.mutate(id);
            const href = entry && inboxPresentation(entry).href;
            if (href) follow(href);
            else setExpanded(current => current === id ? '' : id);
          }}
        />
      </PopoverContent>
    </Popover>
    {history && <MessageHistory client={notifications} onClose={() => setHistory(false)} follow={follow} mark={id => inboxRead.mutate(id)} />}
    {web && (selected || popup) && <AnnouncementDetail key={selected || popup!.id} web={web} id={selected || popup!.id} popup={!selected}
      onRead={() => { if (popup) setDismissed(values => new Set([...values, popup.id])); void refresh(); }}
      onClose={() => { setSelected(''); if (popup) setDismissed(values => new Set([...values, popup.id])); }} />}
  </>;
}

function MessageHistory({ client, onClose, follow, mark }: { client: InboxClient; onClose: () => void; follow: (href: string) => void; mark: (id: string) => void }) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<InboxEntry>();
  useEffect(() => {
    if (term === search.trim()) return;
    const timer = window.setTimeout(() => { setTerm(search.trim()); setPage(1); setExpanded(undefined); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, term]);
  const query = useQuery({
    queryKey: ['inbox', 'history', term, filter, page],
    queryFn: () => client.inbox(page, 10, { messages_only: true, unread_only: filter === 'unread', search: term }),
  });
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 10));
  useEffect(() => { if (!expanded && query.data && page > pages) setPage(pages); }, [expanded, query.data, page, pages]);
  // Reading the last unread item removes it from the server result immediately.
  // Keep its detail open until the reader returns to the filtered list.
  const detail = filter === 'unread' ? expanded : undefined;
  const items = detail ? [detail] : query.data?.items ?? [];
  const activate = (item: InboxEntry, href?: string) => {
    if (!item.read_at && expanded?.id !== item.id) mark(item.id);
    if (href) follow(href);
    else setExpanded(prev => prev?.id === item.id ? undefined : item);
  };
  return <Modal title={t('消息中心')} onClose={onClose} contentClassName="max-w-[760px]">
    {query.isError && (query.data || detail) && <FloatingError action={<Button variant="secondary" size="sm" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button>}>{t('通知暂时无法加载')}</FloatingError>}
    <div className="flex flex-wrap items-center gap-3 border-b border-line pb-3">
      <Tabs id="inbox-status" label={t('通知筛选')} value={filter} onChange={value => { setFilter(value); setPage(1); setExpanded(undefined); }} items={[{id: 'all', label: t('全部通知')}, {id: 'unread', label: t('仅未读')}]} />
      <div className="relative min-w-44 flex-1"><Search size={16} className="absolute start-3 top-2.5 text-muted" aria-hidden="true" /><Input className="ps-9" type="search" aria-label={t('搜索通知')} placeholder={t('搜索标题或正文')} maxLength={128} value={search} onChange={e => setSearch(e.target.value)} /></div>
    </div>
    <section role="tabpanel" id={`inbox-status-panel-${filter}`} aria-labelledby={`inbox-status-tab-${filter}`} className="min-h-48 divide-y divide-line" aria-busy={query.isFetching}>
      {query.isError && !query.data && !detail ? <div role="alert" className="py-8 text-center">{t('通知暂时无法加载')} <Button variant="link" onClick={() => void query.refetch()}>{t('重试')}</Button></div>
        : query.isPending ? <p role="status" className="py-12 text-center text-muted">{t('正在读取通知…')}</p>
        : !items.length ? <div className="flex flex-col items-center gap-3 py-12 text-sm text-muted"><Inbox size={28} />{term ? t('没有匹配的通知') : filter === 'unread' ? t('没有未读通知') : t('暂无通知')}</div>
        : items.map(item => {
          const { href, actions } = inboxPresentation(item);
          return <article key={item.id} className="py-3">
            <button type="button" aria-expanded={href ? undefined : expanded?.id === item.id} className="flex w-full flex-col gap-1 rounded-md text-start text-sm hover:text-accent focus-visible:ring-2 focus-visible:ring-focus" onClick={() => activate(item, href)}>
              <span className="flex w-full flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere]">{!detail && !item.read_at && <Badge variant="info">{t('未读')}</Badge>}{item.title}<span className="ms-auto text-xs font-normal text-muted">{date(item.created_at)}</span></span>
              <span className={`whitespace-pre-wrap text-muted [overflow-wrap:anywhere] ${expanded?.id === item.id ? '' : 'line-clamp-2'}`}>{item.body}</span>
            </button>
            {actions.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{actions.map(action => <Button size="sm" variant="secondary" key={action.id} onClick={() => activate(item, action.href)}>{action.label}</Button>)}</div>}
          </article>;
        })}
    </section>
    {detail ? <Button variant="ghost" size="sm" onClick={() => setExpanded(undefined)}><ChevronLeft size={16} />{t('收起详情')}</Button>
    : <div className="flex items-center justify-end gap-2 border-t border-line pt-3 text-sm tabular-nums text-muted">
      <Button variant="ghost" size="icon" aria-label={t('上一页')} disabled={page === 1 || query.isFetching} onClick={() => { setExpanded(undefined); setPage(page - 1); }}><ChevronLeft size={16} /></Button>
      {page} / {pages}
      <Button variant="ghost" size="icon" aria-label={t('下一页')} disabled={page >= pages || query.isFetching} onClick={() => { setExpanded(undefined); setPage(page + 1); }}><ChevronRight size={16} /></Button>
    </div>}
  </Modal>;
}

function AnnouncementDetail({ web, id, popup, onClose, onRead }: { web: WebClient; id: string; popup: boolean; onClose: () => void; onRead: () => void }) {
  const { t } = useI18n();
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ['announcement', id], queryFn: () => web.announcement(id), staleTime: 0, gcTime: 0, retry: false, refetchInterval: 15000 });
  const [read, setRead] = useState(false);
  const receipt = useMutation({ meta: { errorFeedback: 'local' }, mutationFn: () => web.markAnnouncementRead(id), onSuccess: () => { setRead(true); onRead(); void cache.invalidateQueries({ queryKey: ['announcement', id] }); } });
  // Opening a list detail records first read; popup acknowledgement waits for an explicit click.
  useEffect(() => { if (!popup && query.data && !query.data.read_at && !read && !receipt.isPending && !receipt.isError) receipt.mutate(); }, [popup, query.data, read, receipt.isPending, receipt.isError]);
  const pending = receipt.isPending;
  return <Dialog open onOpenChange={value => { if (!value && !pending && (!popup || query.isError)) onClose(); }}>
    <DialogContent className={popup ? 'max-w-[680px]' : 'max-w-[780px]'} showClose={!popup || query.isError}
      onEscapeKeyDown={event => { if (pending || (popup && !query.isError)) event.preventDefault(); }} onInteractOutside={event => { if (pending || popup) event.preventDefault(); }}>
      <DialogHeader><DialogTitle>{query.data?.title ?? t('公告详情')}</DialogTitle></DialogHeader>
      {query.isError && query.data && <FloatingError action={<Button variant="secondary" size="sm" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button>}>{t(query.error.message)}</FloatingError>}
      {query.isPending ? <p role="status" className="py-10 text-center text-sm text-muted">{t('正在读取公告…')}</p>
        : query.isError && !query.data ? <div role="alert" className="py-6 text-center"><p className="mb-3 text-sm text-danger">{t(query.error.message)}</p><Button variant="secondary" onClick={() => void query.refetch()}>{t('重试')}</Button><Button variant="ghost" onClick={onClose}>{t('关闭')}</Button></div>
        : query.data && <>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-muted"><AnnouncementType type={query.data.type} /><time>{date(query.data.publish_at)}</time><Badge variant="subtle">{t(read || query.data.read_at ? '已读' : '未读')}</Badge></div>
          <div className="max-h-[50dvh] overflow-y-auto break-words"><RichContent html={query.data.content_html} /></div>
          {receipt.isError && <FloatingError>{t('已读状态保存失败，请重试。')}</FloatingError>}
          <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
            {!popup && <Button variant="secondary" disabled={pending} onClick={onClose}>{t('关闭')}</Button>}
            {(popup || receipt.isError) && <Button pending={pending} onClick={() => receipt.mutate(undefined, { onSuccess: () => { if (popup) onClose(); } })}><CheckCheck size={15} />{t('标为已读')}</Button>}
          </div>
        </>}
    </DialogContent>
  </Dialog>;
}
