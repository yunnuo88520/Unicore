// Author: yunnuo <ymz@ebox.vip>
// Description: Meaningful dashboard fixtures cover ownership contexts, zero baselines, ranges and unavailable states.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRouter, createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { expect, it, vi } from 'vitest';
import type { AppClient, Bootstrap, NoteOverview } from '@unicore/sdk';
import { OverviewPage } from './overview';
import { AdminOverviewPage } from './admin/overview';
import { DashboardWidgetRegistry } from '../registry';
import { grantUI } from '../test-authorization';
import type { PageProps } from '../router';

const empty: NoteOverview = { days: 7, generated_at: 1796000000, total: 0, open: 0, done: 0, created: 0, previous_created: 0, updated: 0, previous_updated: 0, activity: [], recent: [] };
const active: NoteOverview = { ...empty, total: 10002, open: 1, done: 10001, created: 1, updated: 0, previous_updated: 2, recent: [{ id: 'n1', title: 'Release checklist', status: 'open', updated_at: 1796000000 }] };
const metadata = (profile = 'web-standalone', realm = '') => grantUI({ profile, identity_realm: realm, capabilities: { database: true, features: { notes: true } }, current_user: profile === 'web-platform' ? { id: 'u1', roles: ['user'], permissions: ['notes:access'] } : null } as unknown as Bootstrap);
function mount(meta: Bootstrap, summary = vi.fn().mockResolvedValue(empty), admin = vi.fn(), list = vi.fn().mockResolvedValue({ items: [], total: 0, page_size: 20 })) {
  const client = { transport: 'http', notes: { notesOverview: summary, listNotes: list }, web: { adminDashboard: admin } } as unknown as AppClient;
  const props = { page: 'overview', client, metadata: meta, registry: new DashboardWidgetRegistry(), theme: 'light', setTheme: vi.fn(), refresh: vi.fn() } as PageProps;
  const root = createRootRoute({ component: () => meta.identity_realm === 'administrator' ? <AdminOverviewPage {...props} /> : <OverviewPage {...props} /> });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  return { summary, admin, list };
}
it('renders honest local empty states instead of fabricated runtime statistics', async () => {
  const api = mount(metadata());
  expect(await screen.findByRole('heading', { name: '继续工作' })).toBeVisible();
  expect(screen.getByText('本期暂无活动')).toBeVisible();
  expect(screen.getByText('暂时没有进行中的笔记')).toBeVisible();
  expect(screen.getAllByText('较上期持平')).toHaveLength(2);
  expect(screen.queryByText('运行正常')).toBeNull();
  expect(api.admin).not.toHaveBeenCalled();
});
it('shows large and zero baseline values accurately and refreshes owned data', async () => {
  const summary = vi.fn().mockResolvedValue(active);
  const api = mount(metadata('web-platform', 'user'), summary);
  expect(await screen.findByText('10,002')).toBeVisible();
  expect(screen.getByText('上期为 0，新增 1')).toBeVisible();
  expect(screen.getByText('较上期 −100%')).toBeVisible();
  expect(screen.getByRole('link', { name: /Release checklist/ })).toHaveAttribute('href', expect.stringContaining('search=Release'));
  expect(screen.getByText('我的工作 · 只汇总属于你的内容')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '刷新概览' }));
  await waitFor(() => expect(summary).toHaveBeenCalledTimes(2));
  expect(api.admin).not.toHaveBeenCalled();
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
it('renders super-admin attention events and a real operation ranking', async () => {
  const meta = metadata('web-platform', 'administrator'); meta.current_user!.roles = ['super_admin'];
  const admin = vi.fn().mockResolvedValue({ days: 7, total_users: 23, new_users: 2, previous_new_users: 0, events: 10, previous_events: 5, attention: 1, previous_attention: 0, generated_at: 1796000000, activity: [], top_actions: [{ action: 'notes.created', count: 9 }, { action: 'auth.login.failed', count: 1 }], audit: [{ id: 'a1', actor_id: 'u1', action: 'auth.login.failed', created_at: 1796000000 }], audit_total: 1, page_size: 10 });
  const api = mount(meta, undefined, admin);
  expect(await screen.findByRole('heading', { name: '高频操作 Top 5' })).toBeVisible();
  expect(screen.getByRole('region', { name: '平台统计' })).toHaveTextContent('23');
  expect(screen.getByRole('table')).toHaveTextContent('auth.login.failed');
  expect(screen.queryByRole('heading', { name: '继续工作' })).toBeNull();
  expect(api.summary).not.toHaveBeenCalled();
});
