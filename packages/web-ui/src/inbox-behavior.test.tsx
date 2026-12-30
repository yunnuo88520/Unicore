// Author: yunnuo <ymz@ebox.vip>
// Explicit message destinations, independent actions and unchanged informational messages.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import type { InboxClient, InboxEntry, WebClient } from '@unicore/sdk';
import { CheckCircle2 } from 'lucide-react';
import { setPreferences } from '@unicore/theme/preferences';
import { AnnouncementCenter } from './announcement-center';
import { inboxPresentation, registerUiModule } from './module-registry';
import { t } from './i18n';

const navigation = vi.hoisted(() => ({ navigate: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tanstack/react-router', () => ({ useRouter: () => navigation }));
registerUiModule({ slug: 'inbox-fixture', routes: {}, inboxLinks: {
  report_fixture: entry => entry.source_id ? `/reports?report=${encodeURIComponent(entry.source_id)}` : undefined,
} });
registerUiModule({ slug: 'inbox-meta-fixture', routes: {}, inboxMeta: {
  report_meta_fixture: entry => ({ status: 'success', icon: CheckCircle2, title: `${t('好消息')}: ${entry.title}`, description: `${t('通知')}: ${entry.body}` }),
  partial_meta_fixture: () => ({ status: 'warning' }),
  absent_meta_fixture: () => undefined,
} });
beforeEach(() => { navigation.navigate.mockClear(); setPreferences({ locale: 'zh-CN' }); });
const entry: InboxEntry = { id: 'notice', type: 'report_fixture', source_id: 'report-42', title: 'Report ready', body: 'Read your completed report', created_at: 1700000000, read_at: 0 };
async function mount(value: InboxEntry, surface: 'standalone' | 'user' | 'administrator' = 'standalone', locale: 'zh-CN' | 'en' = 'zh-CN') {
  setPreferences({ locale });
  const snapshot = { items: [value], unread: 1, total: 1, page: 1, page_size: 20 };
  const inbox: InboxClient = { inbox: vi.fn().mockResolvedValue(snapshot), readInbox: vi.fn().mockResolvedValue(snapshot), readAllInbox: vi.fn().mockResolvedValue(snapshot), subscribeEvents: () => () => {} };
  const web = { announcements: vi.fn().mockResolvedValue({ enabled: false, items: [], total: 0, unread_count: 0 }) } as unknown as WebClient;
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AnnouncementCenter inbox={inbox} web={surface === 'standalone' ? undefined : web} standalone={surface === 'standalone'} administrator={surface === 'administrator'} /></QueryClientProvider>);
  const name = locale === 'en' ? 'Notification centre' : '通知中心';
  await userEvent.click(screen.getByRole('button', { name }));
  const panel = screen.getByRole('dialog', { name });
  if (surface === 'user') await userEvent.click(within(panel).getByRole('tab', { name: locale === 'en' ? /Notice/ : /通知/ }));
  await within(panel).findByRole('button', { name: inboxPresentation(value).title ?? value.title });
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

it.each(['standalone', 'user', 'administrator'] as const)('renders module metadata and the appropriate filter bar on the %s surface', async surface => {
  const { panel } = await mount({ ...entry, type: 'report_meta_fixture' }, surface);
  expect(within(panel).getByRole('button', { name: '好消息: Report ready' })).toBeVisible();
  expect(within(panel).getByText('通知: Read your completed report')).toBeVisible();
  const icon = panel.querySelector('svg.lucide-circle-check');
  expect(icon).toBeInTheDocument();
  expect(icon?.parentElement).toHaveClass('bg-success-soft', 'text-success');
  if (surface === 'user') expect(within(panel).getByRole('tablist')).toBeVisible();
  else expect(within(panel).queryByRole('tablist')).toBeNull();
});

it('re-evaluates metadata after switching the active interface language', async () => {
  const { panel } = await mount({ ...entry, type: 'report_meta_fixture' });
  expect(within(panel).getByText('通知: Read your completed report')).toBeVisible();
  await act(async () => setPreferences({ locale: 'en' }));
  expect(await within(panel).findByRole('button', { name: 'Good news: Report ready' })).toBeVisible();
  expect(within(panel).getByText('Notice: Read your completed report')).toBeVisible();
});

it.each(['partial_meta_fixture', 'absent_meta_fixture', 'unknown_fixture', 'toString'])('keeps raw content and independent actions when %s supplies no text overrides', async type => {
  const { panel } = await mount({ ...entry, type, actions: [{ id: 'review', label: 'Review report', href: '/reviews/42' }] });
  expect(within(panel).getByRole('button', { name: entry.title })).toBeVisible();
  expect(within(panel).getByText(entry.body)).toBeVisible();
  expect(within(panel).getByRole('button', { name: 'Review report' })).toBeVisible();
  const icon = panel.querySelector('article svg');
  expect(icon?.parentElement).toHaveClass(type === 'partial_meta_fixture' ? 'text-warning' : 'text-muted');
});

it('keeps metadata ownership independent of destinations and rejects duplicate presenters', () => {
  registerUiModule({ slug: 'inbox-separate-presenter', routes: {}, inboxMeta: { report_fixture: () => ({ status: 'information' }) } });
  const presentation = inboxPresentation(entry);
  expect(presentation.status).toBe('information');
  expect(presentation.href).toBe('/reports?report=report-42');
  expect(() => registerUiModule({ slug: 'inbox-meta-conflict', routes: {}, inboxMeta: { report_fixture: () => ({}) } })).toThrow('Duplicate inbox metadata');
});

it('truncates and expands the formatted description while preserving receipt behavior', async () => {
  const body = 'Long report content '.repeat(12);
  const description = `通知: ${body}`;
  const { panel, inbox } = await mount({ ...entry, type: 'report_meta_fixture', body });
  expect(within(panel).getByText(`${description.slice(0, 120)}…`)).toBeVisible();
  await userEvent.click(within(panel).getByRole('button', { name: '好消息: Report ready' }));
  expect(within(panel).getByText(description.trim())).toBeVisible();
  expect(inbox.readInbox).toHaveBeenCalledWith(entry.id);
  expect(navigation.navigate).not.toHaveBeenCalled();
});
