// Author: yunnuo <ymz@ebox.vip>
// Description: Meaningful dashboard fixtures cover ownership contexts, zero baselines, ranges and unavailable states.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRouter, createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, Bootstrap, NoteEntry, NoteOverview, NoteQuery } from '@unicore/sdk';
import { OverviewPage } from './overview';
import { AdminOverviewPage } from './admin/overview';
import { DashboardWidgetRegistry } from '../registry';
import { grantUI } from '../test-authorization';
import type { PageProps } from '../router';

const empty: NoteOverview = { days: 7, generated_at: 1796000000, total: 0, open: 0, done: 0, created: 0, previous_created: 0, updated: 0, previous_updated: 0, activity: [], recent: [] };
const active: NoteOverview = { ...empty, total: 10002, open: 1, done: 10001, created: 1, updated: 0, previous_updated: 2, recent: [{ id: 'n1', title: 'Release checklist', status: 'open', updated_at: 1796000000 }] };
const metadata = (profile = 'web-standalone', realm = '') => grantUI({ profile, identity_realm: realm, capabilities: { database: true, features: { notes: true } }, current_user: profile === 'web-platform' ? { id: 'u1', roles: ['user'], permissions: ['notes:access'] } : null } as unknown as Bootstrap);
function mount(meta: Bootstrap, summary = vi.fn().mockResolvedValue(empty), admin = vi.fn(), list = vi.fn().mockResolvedValue({ items: [], total: 0, page_size: 20 }), nativeScroll = false) {
  const client = { transport: 'http', notes: { notesOverview: summary, listNotes: list }, web: { adminDashboard: admin } } as unknown as AppClient;
  const props = { page: 'overview', client, metadata: meta, registry: new DashboardWidgetRegistry(), theme: 'light', setTheme: vi.fn(), refresh: vi.fn() } as PageProps;
  const root = createRootRoute({ component: () => {
    const page = meta.identity_realm === 'administrator' ? <AdminOverviewPage {...props} /> : <OverviewPage {...props} />;
    return nativeScroll ? <div className="main-shell"><header className="topbar" /><main style={{ overflowY: 'auto' }}>{page}</main></div> : page;
  } });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MessageProvider><RouterProvider router={router} /></MessageProvider></QueryClientProvider>);
  return { summary, admin, list, cache };
}
it('keeps overview metrics, work links and recent notes mounted after failed refreshes', async () => {
  const summary = vi.fn().mockResolvedValue(active);
  const list = vi.fn().mockResolvedValue({ items: [{ id: 'n1', title: 'Release checklist', status: 'open', updated_at: 1796000000 }], total: 1, page_size: 20 });
  const { cache } = mount(metadata('web-platform', 'user'), summary, vi.fn(), list);
  const metric = await screen.findByText('10,002');
  const continuation = screen.getByRole('heading', { name: '继续工作' });
  const recent = screen.getByRole('region', { name: '近期更新' });
  const link = await within(recent).findByRole('link', { name: /Release checklist/ });
  summary.mockRejectedValue(new Error('Summary offline'));
  list.mockRejectedValue(new Error('List offline'));
  await act(() => cache.refetchQueries({ queryKey: ['notes'] }));
  await screen.findByText('List offline');
  expect(screen.getByText('10,002')).toBe(metric);
  expect(screen.getByRole('heading', { name: '继续工作' })).toBe(continuation);
  expect(within(recent).getByRole('link', { name: /Release checklist/ })).toBe(link);
  expect(within(recent).queryByRole('alert')).toBeNull();
});
it('renders honest local empty states instead of fabricated runtime statistics', async () => {
  const api = mount(metadata());
  expect(await screen.findByRole('heading', { name: '继续工作' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '笔记活动' })).toBeNull();
  expect(screen.getByText('暂时没有进行中的笔记')).toBeVisible();
  expect(screen.getAllByText('持平')).toHaveLength(2);
  expect(screen.getByText('还没有笔记')).toBeVisible();
  expect(screen.queryByText('运行正常')).toBeNull();
  expect(api.admin).not.toHaveBeenCalled();
});
it('shows large and zero baseline values accurately and refreshes owned data', async () => {
  const summary = vi.fn().mockResolvedValue(active);
  const api = mount(metadata('web-platform', 'user'), summary);
  expect(await screen.findByText('10,002')).toBeVisible();
  expect(screen.queryByText('新增 1')).toBeNull();
  expect(screen.getByText('上期为 0')).toBeVisible();
  expect(screen.getByText('−100%')).toBeVisible();
  expect(screen.getByRole('link', { name: /Release checklist/ })).toHaveAttribute('href', expect.stringContaining('search=Release'));
  expect(screen.getByText('我的工作 · 只汇总属于你的内容')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '刷新概览' }));
  await waitFor(() => expect(summary).toHaveBeenCalledTimes(2));
  expect(api.admin).not.toHaveBeenCalled();
});
it('places business widgets before announcements and keeps existing widgets below them', async () => {
  const meta = metadata('web-platform', 'user');
  const announcements = vi.fn().mockResolvedValue({ enabled: true, items: [{ id: 'a', type: 'info', title: 'Release', content_html: '<p>Ready</p>', publish_at: 1796000000 }] });
  const registry = new DashboardWidgetRegistry()
    .register({ id: 'old', render: () => <h2>Footer</h2> })
    .register({ id: 'primary', placement: 'primary', render: () => <h2>Orders</h2> })
    .register({ id: 'hidden', placement: 'primary', render: () => null });
  const props = { metadata: meta, registry, client: { web: { announcements } } } as unknown as PageProps;
  render(<QueryClientProvider client={new QueryClient()}><OverviewPage {...props} /></QueryClientProvider>);
  expect(await screen.findByRole('button', { name: /Release/ })).toBeVisible();
  expect(screen.getAllByRole('heading').map(node => node.textContent)).toEqual(['工作台概览', 'Orders', '最新公告', 'Footer']);
  expect(document.querySelectorAll('.dashboard-widget')).toHaveLength(2);
  expect(announcements).toHaveBeenCalledWith(1, 10);
});
it('has retryable errors and a distinct initial loading state', async () => {
  const summary = vi.fn().mockImplementationOnce(() => new Promise(() => {}));
  const first = mount(metadata(), summary);
  expect(await screen.findByRole('status', { name: '正在加载概览' })).toBeVisible();
  expect(first.admin).not.toHaveBeenCalled();
});
it('retries a failed summary', async () => {
  const summary = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(empty);
  mount(metadata(), summary);
  const alert = await screen.findByRole('alert');
  expect(within(alert).getByText('概览加载失败')).toBeVisible();
  await userEvent.click(within(alert).getByRole('button', { name: '重试' }));
  expect(await screen.findByRole('heading', { name: '继续工作' })).toBeVisible();
});
it('keeps restricted administrators on authorized entry points without requesting global or personal data', async () => {
  const meta = metadata('web-platform', 'administrator');
  meta.current_user!.permissions = ['admin:access'];
  const api = mount(meta);
  expect(await screen.findByRole('heading', { name: '管理工作台' })).toBeVisible();
  expect(screen.getByText(/全站统计仅向超级管理员开放/)).toBeVisible();
  expect(api.admin).not.toHaveBeenCalled();
  expect(api.summary).not.toHaveBeenCalled();
  expect(api.list).not.toHaveBeenCalled();
});
it('does not request a newly added operation without an explicit grant', async () => {
  const meta = metadata('web-platform', 'user');
  meta.current_user!.operation_ids = ['listNotes'];
  const api = mount(meta);
  expect(await screen.findByRole('heading', { name: '我的工作台' })).toBeVisible();
  expect(api.summary).not.toHaveBeenCalled();
});
it('does not request note lists or offer list shortcuts without the operation grant', async () => {
  const meta = metadata('web-platform', 'user');
  meta.current_user!.operation_ids = ['notesOverview'];
  const api = mount(meta, vi.fn().mockResolvedValue(active));
  expect(await screen.findByRole('heading', { name: '继续工作' })).toBeVisible();
  expect(screen.queryByRole('region', { name: '近期更新' })).toBeNull();
  expect(screen.queryByRole('region', { name: '笔记明细' })).toBeNull();
  expect(screen.queryByRole('button', { name: '已完成' })).toBeNull();
  expect(screen.queryByRole('link', { name: /Release checklist/ })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Release checklist' })).toBeVisible();
  expect(api.list).not.toHaveBeenCalled();
});

const recentNotes = Array.from({ length: 7 }, (_, index) => ({ id: `recent-${index}`, title: `Updated note ${index}`, status: index % 2 ? 'done' : 'open', updated_at: 1796000000 - index * 60 } as NoteEntry));

it.each([false, true])('quick filters reset search and pagination and reveal obscured details (reduced motion: %s)', async reduced => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: reduced, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
  const list = vi.fn().mockImplementation(async (query: NoteQuery) => ({ items: recentNotes.filter(note => !query.status || note.status === query.status), total: 45, page_size: 20 }));
  mount(metadata(), vi.fn().mockResolvedValue(active), undefined, list);
  const details = await screen.findByRole('region', { name: '笔记明细' });
  await screen.findByRole('heading', { name: '近期更新' });
  vi.spyOn(details, 'getBoundingClientRect').mockReturnValue({ top: 900, bottom: 1400 } as DOMRect);
  const search = within(details).getByRole('searchbox', { name: '搜索笔记标题' });
  await userEvent.type(search, 'a previous search{Enter}');
  await userEvent.click(within(details).getByRole('button', { name: '下一页' }));
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 2, search: 'a previous search' }), 'mine'));
  await userEvent.click(screen.getByRole('button', { name: '已完成' }));
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, search: '', status: 'done' }), 'mine'));
  await waitFor(() => expect(scroll).toHaveBeenCalledWith({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }));
  expect(search).toHaveValue('');
  expect(screen.getByRole('button', { name: '已完成' })).toHaveAttribute('aria-pressed', 'true');
  expect(details).toHaveFocus();
  const recent = screen.getByRole('region', { name: '近期更新' });
  expect(within(recent).getAllByRole('link')).toHaveLength(5);
  expect(within(recent).getByText('Updated note 0')).toBeVisible();
  expect(within(recent).queryByText('Updated note 5')).toBeNull();
});

it('keeps fully visible details in place when a quick filter changes', async () => {
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
  const api = mount(metadata(), vi.fn().mockResolvedValue(active));
  const details = await screen.findByRole('region', { name: '笔记明细' });
  await screen.findByRole('heading', { name: '继续工作' });
  vi.spyOn(details, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 400 } as DOMRect);
  await userEvent.click(screen.getByRole('button', { name: '进行中' }));
  await waitFor(() => expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ status: 'open' }), 'mine'));
  await waitFor(() => expect(details).toHaveFocus());
  expect(scroll).not.toHaveBeenCalled();
});

it('uses the native content viewport when a footer limits its scrolling area', async () => {
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
  mount(metadata('desktop'), vi.fn().mockResolvedValue(active), undefined, undefined, true);
  const details = await screen.findByRole('region', { name: '笔记明细' });
  await screen.findByRole('heading', { name: '继续工作' });
  vi.spyOn(screen.getByRole('main'), 'getBoundingClientRect').mockReturnValue({ top: 92, bottom: 600 } as DOMRect);
  vi.spyOn(details, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 650 } as DOMRect);
  await userEvent.click(screen.getByRole('button', { name: '已完成' }));
  await waitFor(() => expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' }));
});

it('keeps continuation cards mounted while a new reporting range loads', async () => {
  const summary = vi.fn().mockResolvedValueOnce(active).mockImplementation(() => new Promise(() => {}));
  mount(metadata(), summary);
  const note = await screen.findByRole('heading', { name: 'Release checklist' });
  await userEvent.click(screen.getByRole('combobox', { name: '统计范围' }));
  await userEvent.click(screen.getByRole('option', { name: '最近 30 天' }));
  expect(await screen.findByRole('status', { name: '正在加载概览' })).toBeVisible();
  expect(note).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: '笔记统计' })).toBeNull();
});
it('renders super-admin attention events directly below the metrics', async () => {
  const meta = metadata('web-platform', 'administrator'); meta.current_user!.roles = ['super_admin'];
  const admin = vi.fn().mockResolvedValue({ days: 7, total_users: 23, new_users: 2, previous_new_users: 0, events: 10, previous_events: 5, attention: 1, previous_attention: 0, generated_at: 1796000000, activity: [], top_actions: [{ action: 'notes.created', count: 9 }, { action: 'auth.login.failed', count: 1 }], audit: [
    { id: 'a1', actor_id: 'u1', actor_name: 'account-operator', action: 'auth.login.failed', created_at: 1796000000 },
    { id: 'a2', actor_id: 'orphaned-account-id', actor_name: '', action: 'notes.created', created_at: 1796000000 },
    { id: 'a3', actor_id: 'bootstrap', actor_name: '', action: 'install.completed', created_at: 1796000000 },
    { id: 'a4', actor_id: 'system', actor_name: '', action: 'menus.updated', created_at: 1796000000 },
    { id: 'a5', actor_id: '', actor_name: '', action: 'auth.login.failed', created_at: 1796000000 },
  ], audit_total: 5, page_size: 10 });
  const api = mount(meta, undefined, admin);
  expect(await screen.findByRole('region', { name: '平台统计' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '高频操作 Top 5' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '平台活动' })).toBeNull();
  expect(screen.getByRole('region', { name: '平台统计' })).toHaveTextContent('23');
  expect(screen.getByRole('table')).toHaveTextContent('auth.login.failed');
  const audit = screen.getByRole('table');
  expect(within(audit).getByRole('columnheader', { name: '操作人' })).toBeVisible();
  for (const label of ['account-operator', '未知操作人', '首次安装', '系统操作', '未登录访客']) expect(audit).toHaveTextContent(label);
  expect(audit).not.toHaveTextContent('orphaned-account-id');
  expect(within(audit).queryByTitle('u1')).toBeNull();
  expect(screen.getByRole('searchbox', { name: '搜索操作或操作人' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '继续工作' })).toBeNull();
  expect(api.summary).not.toHaveBeenCalled();
});
