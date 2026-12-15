// Author: yunnuo <ymz@ebox.vip>
// Explicit message destinations, independent actions and unchanged informational messages.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import type { InboxClient, InboxEntry, WebClient } from '@unicore/sdk';
import { setPreferences } from '@unicore/theme/preferences';
import { AnnouncementCenter } from './announcement-center';
import { inboxPresentation, registerUiModule } from './module-registry';

const navigation = vi.hoisted(() => ({ navigate: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tanstack/react-router', () => ({ useRouter: () => navigation }));
registerUiModule({ slug: 'inbox-fixture', routes: {}, inboxLinks: {
  report_fixture: entry => entry.source_id ? `/reports?report=${encodeURIComponent(entry.source_id)}` : undefined,
} });
beforeEach(() => { navigation.navigate.mockClear(); setPreferences({ locale: 'zh-CN' }); });
const entry: InboxEntry = { id: 'notice', type: 'report_fixture', source_id: 'report-42', title: 'Report ready', body: 'Read your completed report', created_at: 1700000000, read_at: 0 };
async function mount(value: InboxEntry, surface: 'standalone' | 'user' | 'administrator' = 'standalone') {
  const snapshot = { items: [value], unread: 1, total: 1, page: 1, page_size: 20 };
  const inbox: InboxClient = { inbox: vi.fn().mockResolvedValue(snapshot), readInbox: vi.fn().mockResolvedValue(snapshot), readAllInbox: vi.fn().mockResolvedValue(snapshot), subscribeEvents: () => () => {} };
  const web = { announcements: vi.fn().mockResolvedValue({ enabled: false, items: [], total: 0, unread_count: 0 }) } as unknown as WebClient;
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AnnouncementCenter inbox={inbox} web={surface === 'standalone' ? undefined : web} standalone={surface === 'standalone'} administrator={surface === 'administrator'} /></QueryClientProvider>);
  await userEvent.click(screen.getByRole('button', { name: '通知中心' }));
  const panel = screen.getByRole('dialog', { name: '通知中心' });
  if (surface === 'user') await userEvent.click(within(panel).getByRole('tab', { name: /通知/ }));
  await within(panel).findByRole('button', { name: value.title });
  return { inbox, panel };
}
it.each(['standalone', 'user', 'administrator'] as const)('opens the declared destination from the %s inbox body and marks it read', async surface => {
  const { inbox, panel } = await mount(entry, surface);
  expect(within(panel).queryByRole('button', { name: 'Open report' })).toBeNull();
  await userEvent.click(within(panel).getByText(entry.body));
  await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith({ href: '/reports?report=report-42' }));
  expect(inbox.readInbox).toHaveBeenCalledWith('notice');
  expect(screen.queryByRole('dialog', { name: '通知中心' })).toBeNull();
});
it.each(['{Enter}', ' '])('supports keyboard activation with %s without a separate destination button', async key => {
  const { panel } = await mount(entry);
  within(panel).getByRole('button', { name: entry.title }).focus();
  await userEvent.keyboard(key);
  expect(navigation.navigate).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith({ href: '/reports?report=report-42' });
});
it('hides legacy duplicate navigation but keeps distinct contextual buttons independent', async () => {
  const { panel, inbox } = await mount({ ...entry, actions: [
    { id: 'open', label: 'Old redundant label', href: '/reports?report=report-42' },
    { id: 'approve', label: 'Review approval', href: '/approvals/42' },
    { id: 'decline', label: 'Review rejection', href: '/rejections/42' },
  ] });
  expect(within(panel).queryByRole('button', { name: 'Old redundant label' })).toBeNull();
  expect(within(panel).getByRole('button', { name: 'Review rejection' })).toBeVisible();
  await userEvent.click(within(panel).getByRole('button', { name: 'Review approval' }));
  expect(navigation.navigate).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith({ href: '/approvals/42' });
  expect(inbox.readInbox).toHaveBeenCalledWith('notice');
});
it('does not turn a sole action into an implicit message destination', async () => {
  const full = 'Long informational body '.repeat(12);
  const { inbox, panel } = await mount({ ...entry, type: 'unknown_fixture', body: full, actions: [{ id: 'review', label: 'Review request', href: '/reviews/42' }] });
  await userEvent.click(within(panel).getByRole('button', { name: entry.title }));
  expect(await within(panel).findByText(full.trim())).toBeVisible();
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(inbox.readInbox).toHaveBeenCalledWith('notice');
  expect(within(panel).getByRole('button', { name: 'Review request' })).toBeVisible();
});
it('keeps an unread detail readable when its receipt removes the last result', async () => {
  const { inbox, panel } = await mount({ ...entry, type: 'system' });
  await userEvent.click(within(panel).getByRole('button', { name: '查看全部通知' }));
  const history = within(await screen.findByRole('dialog', { name: '消息中心' }));
  await userEvent.click(history.getByRole('tab', { name: '仅未读' }));
  const body = await history.findByText(entry.body);
  vi.mocked(inbox.inbox).mockResolvedValue({ items: [], unread: 0, total: 0, page: 1, page_size: 10 });
  await userEvent.click(body);
  await waitFor(() => expect(inbox.readInbox).toHaveBeenCalledWith(entry.id));
  expect(history.getByText(entry.body)).toBeVisible();
  await userEvent.click(history.getByRole('button', { name: '收起详情' }));
  expect(await history.findByText('没有未读通知')).toBeVisible();
  expect(inbox.readInbox).toHaveBeenCalledTimes(1);
});
it('keeps missing-resource messages informational and rejects conflicting type ownership', () => {
  expect(inboxPresentation({ ...entry, source_id: '' }).href).toBeUndefined();
  expect(inboxPresentation({ ...entry, type: 'toString' }).href).toBeUndefined();
  expect(() => registerUiModule({ slug: 'inbox-conflict', routes: {}, inboxLinks: { report_fixture: () => '/wrong' } })).toThrow('Duplicate inbox link');
});
