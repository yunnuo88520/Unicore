// Author: yunnuo <ymz@ebox.vip>
// Description: Local workspaces show a compact snapshot; only platform administrators get the console.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type MonitorSnapshot } from '@unicore/sdk';
import { PagePropsProvider, type PageProps } from '../router';
import { AdminMonitorEventsPage, AdminMonitorResourcesPage, EventsSection } from './monitor';
import { DashboardWidgetRegistry } from '../registry';
import { OverviewPage } from './overview';
import { AppStatusCard, NetworkCard, ResourceOverviewCard, StandaloneStatus } from '@unicore/web-ui/widgets/standalone';
import { RuntimeOverview } from '../components/overview/standalone-status';
import { setLocale } from '../i18n';

const snapshotFor = (profile: string): MonitorSnapshot => ({
  profile, version: '0.1.3', commit: 'test', build_time: '', go_version: 'go1.25', started_at: 1, uptime_seconds: 30, status: 'healthy',
  http_service: { applicable: profile === 'web-standalone', requests_total: 3 },
  database: { status: 'healthy', latency_ms: 1 }, storage: { applicable: false }, tasks: { applicable: false },
  runtime: { goroutines: 4, heap_alloc_bytes: 1024, heap_sys_bytes: 2048, gc_cycles: 1, cpu_time_ms: 750, pause_total_ms: 0 }, host: { available: false },
});

it.each(['en', 'zh-CN'] as const)('formats runtime counters with the application locale %s', async locale => {
  const snapshot = snapshotFor('web-platform');
  snapshot.runtime.goroutines = 123456;
  snapshot.runtime.gc_cycles = 345678;
  const formats = vi.spyOn(Number.prototype, 'toLocaleString');
  const client = { monitorSnapshot: vi.fn().mockResolvedValue(snapshot) } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  setLocale(locale);
  const view = render(<MessageProvider><QueryClientProvider client={cache}><AdminMonitorResourcesPage {...{ client } as PageProps} /></QueryClientProvider></MessageProvider>);
  try {
    await screen.findByText((123456).toLocaleString(locale));
    const counters = formats.mock.calls.filter((_args, index) => [123456, 345678].includes(Number(formats.mock.contexts[index])));
    expect(counters.length).toBeGreaterThanOrEqual(2);
    for (const [usedLocale] of counters) expect(usedLocale).toBe(locale);
  } finally {
    view.unmount();
    cache.clear();
    act(() => setLocale('zh-CN'));
  }
});

it.each(['administrator', 'user'])('allows a runtime snapshot only in the super-admin realm (%s)', async realm => {
  const client = { monitorSnapshot: vi.fn().mockResolvedValue(snapshotFor('web-platform')) };
  const metadata = { profile: 'web-platform', identity_realm: realm, current_user: { roles: ['super_admin'] }, capabilities: { database: true } };
  render(<QueryClientProvider client={new QueryClient()}><RuntimeOverview source={{ client, metadata } as unknown as PageProps}><p>Business content</p></RuntimeOverview></QueryClientProvider>);
  if (realm === 'administrator') {
    expect(await screen.findByText('运行正常')).toBeVisible();
    expect(client.monitorSnapshot).toHaveBeenCalledTimes(1);
  } else {
    expect(screen.queryByRole('region', { name: '运行状态摘要' })).toBeNull();
    expect(client.monitorSnapshot).not.toHaveBeenCalled();
  }
});

it('does not request runtime data for delegated administrators', () => {
  const client = { monitorSnapshot: vi.fn() };
  const metadata = { profile: 'web-platform', identity_realm: 'administrator', current_user: { roles: ['operator'] }, capabilities: { database: true } };
  render(<QueryClientProvider client={new QueryClient()}><RuntimeOverview source={{ client, metadata } as unknown as PageProps}><p>Business content</p></RuntimeOverview></QueryClientProvider>);
  expect(client.monitorSnapshot).not.toHaveBeenCalled();
});

it.each(['PERMISSION_DENIED', 'NOT_AVAILABLE', 'NOT_FOUND'])('keeps the governance cards after a %s snapshot failure', async code => {
  const client = { monitorSnapshot: vi.fn().mockRejectedValue(new AppError(code, 'Snapshot unavailable')) };
  const metadata = { profile: 'web-platform', identity_realm: 'administrator', current_user: { roles: ['super_admin'] }, capabilities: { database: true } };
  render(<QueryClientProvider client={new QueryClient()}><RuntimeOverview source={{ client, metadata } as unknown as PageProps}><p>Business content</p></RuntimeOverview></QueryClientProvider>);
  const status = screen.getByRole('article', { name: '程序状态' });
  expect(within(status).getByText('正在加载…')).toBeVisible();
  expect(await within(status).findByText('暂无运行数据')).toBeVisible();
  expect(screen.getByRole('article', { name: '请求趋势' })).toBeVisible();
  const resources = screen.getByRole('article', { name: '主机资源' });
  expect(resources).toHaveTextContent('网络 I/O');
  expect(resources).not.toHaveTextContent('0.0%');
  expect(screen.getByText('Business content')).toBeVisible();
  expect(screen.queryByRole('button', { name: '重试' })).toBeNull();
});

it('keeps both standalone cards without the capability and never reads its cached data', () => {
  const client = { monitorSnapshot: vi.fn() };
  const metadata = { profile: 'desktop', capabilities: { database: false } };
  const cache = new QueryClient();
  cache.setQueryData(['runtime-status', 'desktop'], snapshotFor('desktop'));
  render(<QueryClientProvider client={cache}><StandaloneStatus source={{ client, metadata } as unknown as PageProps} /></QueryClientProvider>);
  expect(screen.getByRole('article', { name: '主机资源' })).toBeVisible();
  expect(screen.getByRole('article', { name: '程序状态' })).toHaveTextContent('暂无运行数据');
  expect(screen.queryByText('运行正常')).toBeNull();
  expect(client.monitorSnapshot).not.toHaveBeenCalled();
});

it.each(['web-standalone', 'desktop'])('shows one shared snapshot for the resource row and business sidebar on %s', async profile => {
  const snapshot = snapshotFor(profile);
  const disk = { path: '/other', used_percent: 91, used_bytes: 91, free_bytes: 9, total_bytes: 100 };
  snapshot.host = { available: true, sampled_at: 100, cpu_cores_logical: 8, cpu_percent: 0, cpu_per_core: Array(8).fill(0), mem_used_percent: 50, os: 'darwin', kernel_arch: 'arm64', cpu_model: 'Test CPU',
    disks: [disk, { ...disk, path: '/private', is_data_dir: true, used_percent: 32 }],
    net_recv_per_sec: 0, net_recv_bytes: 999, net_sent_bytes: 2048,
    disk_io: { read_bytes: 4096, written_bytes: 0, read_per_sec: 1024, write_per_sec: 0 } };
  const client = { monitorSnapshot: vi.fn().mockResolvedValue(snapshot), monitorEvents: vi.fn() };
  const registry = new DashboardWidgetRegistry().register({ id: 'tasks', render: () => <h2>Tasks</h2> });
  const metadata = { profile, capabilities: { database: true } };
  render(<QueryClientProvider client={new QueryClient()}><OverviewPage {...{ client, registry, metadata } as unknown as PageProps} /></QueryClientProvider>);
  expect(await screen.findByText('运行正常')).toBeVisible();
  const region = screen.getByRole('region', { name: '运行状态摘要' });
  const resources = within(region).getByRole('article', { name: '资源趋势' });
  const app = within(region).getByRole('article', { name: '程序状态' });
  const io = screen.getByRole('article', { name: '主机资源' });
  expect(region.compareDocumentPosition(screen.getByText('Tasks')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText('Tasks').compareDocumentPosition(io) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(region).getAllByRole('heading').map(el => el.textContent)).toEqual(['资源趋势', '程序状态']);
  for (const value of ['0.0%', '50.0%', '32.0%', '接收速率0.0 B/s', '发送速率—累计 2.0 KB', '磁盘 I/O', '读取速率1.0 KB/s累计 4.0 KB', '写入速率0.0 B/s累计 0.0 B']) expect(io).toHaveTextContent(value);
  expect(within(resources).getByRole('list', { name: '资源趋势' })).toHaveTextContent('0.0%');
  for (const value of ['累计 CPU 时间750 ms', 'GC 轮次1', 'GC 累计暂停0 ms']) expect(app).toHaveTextContent(value);
  expect(app).not.toHaveTextContent(/程序版本|Go 版本|0.1.3/);
  expect(app).toHaveTextContent(/逻辑核心\s*8/);
  expect(app).toHaveTextContent('arm64');
  expect(app).toHaveTextContent('Test CPU');
  expect(io).not.toHaveTextContent(/91.0%|private|0.1.3|arm64/);
  expect(region).toHaveTextContent('刚刚启动');
  expect(within(resources).getByRole('list', { name: '资源趋势' })).toHaveTextContent('50.0%');
  expect(region).toHaveTextContent('堆内存1.0 KB');
  expect(region).toHaveTextContent('协程数4');
  expect(region).not.toHaveTextContent(/91.0%|private/);
  expect(resources).not.toHaveTextContent(/91.0%|private/);
  expect(client.monitorSnapshot).toHaveBeenCalledTimes(1);
  expect(client.monitorEvents).not.toHaveBeenCalled();
});

it.each([['degraded', '部分异常'], ['unavailable', '不可用']] as const)('keeps %s readable alongside runtime metrics', (status, label) => {
  const snapshot = snapshotFor('desktop');
  snapshot.runtime.rss_bytes = 2 * 1024 ** 2;
  render(<AppStatusCard snapshot={{ ...snapshot, status }} />);
  expect(screen.getByText(label)).toBeVisible();
  expect(screen.getByText('进程内存')).toBeVisible();
  expect(screen.getByText('2.0 MB')).toBeVisible();
  expect(screen.queryByText('堆内存')).toBeNull();
});

it('renders only selected hardware cards in order, sharing one snapshot and excluding private host details', async () => {
  const snapshot = snapshotFor('desktop');
  snapshot.host = {
    available: true, hostname: 'private-host', os: 'darwin', kernel_arch: 'arm64', cpu_model: 'Test CPU',
    cpu_cores_logical: 8, cpu_percent: 0, cpu_per_core: [0, 0, 0, 0, 0, 0, 0, 0], mem_used_percent: 25, mem_used_bytes: 1024, mem_total_bytes: 4096,
    net_recv_per_sec: 1024, net_sent_per_sec: 0, disks: [
      { path: '/other', total_bytes: 100, used_bytes: 95, free_bytes: 5, used_percent: 95 },
      { path: '/private', is_data_dir: true, total_bytes: 100, used_bytes: 65, free_bytes: 35, used_percent: 65 },
    ],
  };
  const client = { monitorSnapshot: vi.fn().mockResolvedValue(snapshot) };
  const source = { client, metadata: { profile: 'desktop', capabilities: { database: true } } } as unknown as PageProps;
  const cache = new QueryClient();
  const view = render(<QueryClientProvider client={cache}><StandaloneStatus source={source} cards={[]} /></QueryClientProvider>);
  expect(client.monitorSnapshot).not.toHaveBeenCalled();
  view.rerender(<QueryClientProvider client={cache}><StandaloneStatus source={source} cards={['network', 'cpu', 'machine', 'memory', 'disk', 'cpu']} /></QueryClientProvider>);
  await screen.findByText('Test CPU');
  const region = screen.getByRole('region', { name: '运行状态摘要' });
  expect(within(region).getAllByRole('heading').map(el => el.textContent)).toEqual(['网络 I/O', 'CPU 使用率', '机器信息', '内存使用率', '数据盘使用率']);
  for (const value of ['1.0 KB/s', '0.0 B/s', '0.0%', '8 个逻辑核心', 'macOS', 'arm64', 'Test CPU', '1.0 KB', '4.0 KB', '65.0%', '35 B']) expect(region).toHaveTextContent(value);
  expect(within(region).getByRole('img', { name: /核心 8：0.0%/ })).toBeVisible();
  expect(region).not.toHaveTextContent(/private|95.0%/);
  expect(client.monitorSnapshot).toHaveBeenCalledTimes(1);
});

it('distinguishes initial network totals from rates and unavailable hardware from zero usage', async () => {
  const snapshot = snapshotFor('desktop');
  snapshot.host = { available: true, net_recv_bytes: 2048, net_sent_bytes: 0 };
  const source = { client: { monitorSnapshot: async () => snapshot }, metadata: { profile: 'desktop', capabilities: { database: true } } } as unknown as PageProps;
  render(<QueryClientProvider client={new QueryClient()}><StandaloneStatus source={source} cards={['network', 'disk']} /></QueryClientProvider>);
  expect(await screen.findByText('累计接收')).toBeVisible();
  expect(screen.getByText('2.0 KB')).toBeVisible();
  expect(screen.getByText('0.0 B')).toBeVisible();
  expect(screen.getByText('主机资源暂不可用')).toBeVisible();
  expect(screen.getByRole('region')).not.toHaveTextContent(/B\/s|0.0%/);
});

it('plots real resource samples once, keeps missing values distinct, and switches to network history', async () => {
  const card = (at: number, cpu?: number) => <ResourceOverviewCard snapshot={{
    ...snapshotFor('desktop'), host: { available: true, sampled_at: at, cpu_percent: cpu, mem_used_percent: 62, net_recv_per_sec: 1024, net_sent_per_sec: 0 },
  }} />;
  const view = render(card(100, 0));
  const readings = screen.getByRole('list', { name: '资源趋势' });
  expect(within(readings).getAllByRole('listitem')).toHaveLength(1);
  expect(readings).toHaveTextContent('CPU 使用率 0.0%');
  expect(readings).toHaveTextContent('数据盘 —');
  view.rerender(card(100, 10));
  expect(within(readings).getAllByRole('listitem')).toHaveLength(1);
  view.rerender(card(105, 20));
  expect(within(readings).getAllByRole('listitem')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: '网络 I/O' }));
  const network = screen.getByRole('list', { name: '网络速率趋势' });
  expect(within(network).getAllByRole('listitem')).toHaveLength(2);
  expect(network).toHaveTextContent('1.0 KB/s');
  expect(network).toHaveTextContent('0.0 B/s');
  view.rerender(card(300, 20));
  expect(within(network).getAllByRole('listitem')).toHaveLength(1);
});

it('draws the network trend only between distinct live samples and clears stale history', () => {
  const traffic = (at: number) => <NetworkCard snapshot={{ ...snapshotFor('desktop'),
    host: { available: true, sampled_at: at, net_recv_per_sec: 128, net_sent_per_sec: 32, net_recv_bytes: 1024 } }} />;
  const view = render(traffic(100));
  view.rerender(traffic(100));
  expect(screen.getByText('累计接收')).toBeVisible();
  view.rerender(traffic(105));
  expect(screen.getByRole('img', { name: '网络速率趋势' })).toBeVisible();
  view.rerender(traffic(300));
  expect(screen.queryByRole('img', { name: '网络速率趋势' })).toBeNull();
});

it('retries a failed snapshot and keeps app status when host sampling is unavailable', async () => {
  const client = { monitorSnapshot: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(snapshotFor('desktop')) };
  const metadata = { profile: 'desktop', capabilities: { database: true } };
  render(<QueryClientProvider client={new QueryClient()}><StandaloneStatus source={{ client, metadata } as unknown as PageProps} /></QueryClientProvider>);
  const resources = screen.getByRole('article', { name: '主机资源' });
  const runtime = screen.getByRole('article', { name: '程序状态' });
  await userEvent.click(await within(runtime).findByRole('button', { name: '重试' }));
  expect(await within(runtime).findByText('运行正常')).toBeVisible();
  expect(resources).toHaveTextContent('主机资源暂不可用');
  expect(resources).toBeVisible();
  expect(screen.queryByText('0.0%')).toBeNull();
});

it('lets a business overview place just the app card without an extra frame or duplicate request', async () => {
  const client = { monitorSnapshot: vi.fn().mockResolvedValue({ ...snapshotFor('desktop'), uptime_seconds: 8100 }) };
  const registry = new DashboardWidgetRegistry({ standaloneStatus: false }).register({
    id: 'app', placement: 'primary', framed: false,
    render: () => <StandaloneStatus>{snapshot => <AppStatusCard className="app-widget" snapshot={snapshot} />}</StandaloneStatus>,
  });
  const props = { client, registry, metadata: { profile: 'desktop', capabilities: { database: true, updater: true } } } as unknown as PageProps;
  render(<QueryClientProvider client={new QueryClient()}><PagePropsProvider value={props}><OverviewPage {...props} /></PagePropsProvider></QueryClientProvider>);
  const reading = await screen.findByText('2 小时 15 分钟');
  const card = reading.closest('.app-widget');
  expect(card).toHaveTextContent('程序状态');
  expect(card?.querySelector('.instance-brand, .brand-vector, img')).toBeNull();
  expect(card?.closest('.dashboard-widget')).toBeNull();
  expect(screen.queryByText('主机资源')).toBeNull();
  expect(screen.queryByText('系统更新')).toBeNull();
  expect(client.monitorSnapshot).toHaveBeenCalledTimes(1);
});

it.each([['web-platform', true], ['desktop', false]] as const)('does not poll on %s when status is excluded', (profile, standaloneStatus) => {
  const client = { monitorSnapshot: vi.fn() };
  const metadata = { profile, capabilities: { database: true } };
  const registry = new DashboardWidgetRegistry({ standaloneStatus });
  render(<QueryClientProvider client={new QueryClient()}><OverviewPage {...{ client, metadata, registry } as unknown as PageProps} /></QueryClientProvider>);
  expect(client.monitorSnapshot).not.toHaveBeenCalled();
  expect(screen.queryByRole('region', { name: '运行状态摘要' })).toBeNull();
});

it('filters the returned event window, paginates it and opens untruncated details', async () => {
  const detail = 'A long diagnostic line '.repeat(50);
  const items = Array.from({ length: 25 }, (_, index) => ({ id: index, at: 1, type: index ? 'database' : 'lifecycle', severity: index ? 'error' : 'info', message: index ? `Database error ${index}` : 'Application started', detail: index ? detail : 'version test' }));
  const client = { monitorEvents: vi.fn().mockResolvedValue({ items, total: 25, capacity: 200 }) } as unknown as AppClient;
  render(<QueryClientProvider client={new QueryClient()}><EventsSection client={client} paused /></QueryClientProvider>);
  await screen.findByText('Application started');
  expect(screen.getAllByRole('row')).toHaveLength(21);
  await userEvent.type(screen.getByRole('searchbox', { name: '搜索运行事件' }), 'Database error 24');
  await screen.findByText('Database error 24');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: '详情' }));
  expect(within(screen.getByRole('dialog', { name: '事件详情' })).getByText(detail.trim())).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: '清除筛选' }));
  await userEvent.click(screen.getByRole('combobox', { name: '筛选事件级别' }));
  await userEvent.click(screen.getByRole('option', { name: '信息' }));
  expect(screen.getByText('Application started')).toBeVisible();
  expect(screen.queryByText('Database error 1')).not.toBeInTheDocument();
});

it('keeps paused snapshots and events paused on focus and reconnect while allowing manual refresh', async () => {
  const client = {
    monitorSnapshot: vi.fn().mockResolvedValue(snapshotFor('web-platform')),
    monitorEvents: vi.fn().mockResolvedValue({ items: [], capacity: 200 }),
  } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={cache}><AdminMonitorEventsPage {...{ client } as PageProps} /></QueryClientProvider>);
  try {
    await screen.findByText('暂无事件记录');
    await userEvent.click(screen.getByRole('button', { name: '暂停自动刷新' }));
    const snapshots = vi.mocked(client.monitorSnapshot!).mock.calls.length;
    const events = vi.mocked(client.monitorEvents!).mock.calls.length;
    await act(async () => {
      await cache.invalidateQueries({ refetchType: 'none' });
      focusManager.setFocused(false);
      onlineManager.setOnline(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(true);
    });
    expect(client.monitorSnapshot).toHaveBeenCalledTimes(snapshots);
    expect(client.monitorEvents).toHaveBeenCalledTimes(events);
    await userEvent.click(screen.getByRole('button', { name: '刷新' }));
    await waitFor(() => {
      expect(client.monitorSnapshot).toHaveBeenCalledTimes(snapshots + 1);
      expect(client.monitorEvents).toHaveBeenCalledTimes(events + 1);
    });
  } finally {
    view.unmount();
    cache.clear();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
  }
});

it('retries alert-rule reads and preserves a failed save for correction', async () => {
  const rules = { version: 1, rules: [{ id: 'db_unavailable', enabled: true, trigger_value: 0, recover_value: 0, consecutive: 2, cooldown_minutes: 30 }, { id: 'cpu_high', enabled: true, trigger_value: 85, recover_value: 70, consecutive: 4, cooldown_minutes: 30 }] };
  const client = {
    monitorSnapshot: vi.fn().mockResolvedValue(snapshotFor('web-platform')),
    alertRules: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(rules),
    updateAlertRules: vi.fn().mockRejectedValueOnce(new Error('Save failed')).mockImplementationOnce(async value => value),
  } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MessageProvider><AdminMonitorResourcesPage {...{ client } as PageProps} /></MessageProvider></QueryClientProvider>);
  const failed = await screen.findByRole('alert');
  await userEvent.click(within(failed).getByRole('button', { name: '重试' }));
  const database = await screen.findByRole('group', { name: '数据库不可用' });
  expect(within(database).queryByRole('spinbutton', { name: '触发阈值（%）' })).not.toBeInTheDocument();
  const count = within(database).getByRole('spinbutton', { name: '连续采样次数' });
  await userEvent.clear(count); await userEvent.type(count, '3');
  vi.mocked(client.alertRules!).mockRejectedValueOnce(new Error('Refresh failed'));
  await act(() => cache.refetchQueries({ queryKey: ['monitor-alert-rules'] }));
  const refreshError = await screen.findByText('无法读取告警规则');
  expect(refreshError.closest('[data-floating-error]')).not.toBeNull();
  expect(screen.getByRole('group', { name: '数据库不可用' })).toBe(database);
  expect(count).toBeInTheDocument();
  expect(count).toHaveValue(3);
  await userEvent.click(screen.getByRole('button', { name: '保存规则' }));
  await screen.findByText('Save failed');
  expect(count).toHaveValue(3);
  await userEvent.click(screen.getByRole('button', { name: '保存规则' }));
  await screen.findByText('告警规则已保存');
  await waitFor(() => expect(screen.getByRole('button', { name: '保存规则' })).toBeDisabled());
  expect(client.updateAlertRules).toHaveBeenLastCalledWith({ ...rules, rules: [{ ...rules.rules[0], consecutive: 3 }, rules.rules[1]] });
});
