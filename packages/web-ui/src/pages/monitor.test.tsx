// Author: yunnuo <ymz@ebox.vip>
// Description: Local monitoring omits capabilities absent from the current carrier and describes only local events.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, MonitorSnapshot } from '@unicore/sdk';
import type { PageProps } from '../router';
import { AdminMonitorResourcesPage, EventsSection, MonitorPage } from './monitor';

const snapshotFor = (profile: string): MonitorSnapshot => ({
  profile, version: '0.1.3', commit: 'test', build_time: '', go_version: 'go1.25', started_at: 1, uptime_seconds: 30, status: 'healthy',
  http_service: { applicable: profile === 'web-standalone', requests_total: 3 },
  database: { status: 'healthy', latency_ms: 1 }, storage: { applicable: false }, tasks: { applicable: false },
  runtime: { goroutines: 4, heap_alloc_bytes: 1024, heap_sys_bytes: 2048, gc_cycles: 1 }, host: { available: false },
});

it.each(['web-standalone', 'desktop'])('shows only applicable %s services and local event sources', async profile => {
  const snapshot = snapshotFor(profile);
  const client = { monitorSnapshot: vi.fn().mockResolvedValue(snapshot), monitorEvents: vi.fn().mockResolvedValue({ items: [], capacity: 200 }) } as unknown as AppClient;
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MonitorPage {...{ client } as PageProps} />
  </QueryClientProvider>);
  await screen.findByText('连接正常');
  expect(screen.queryByText('最近异常')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: '服务健康' }));
  expect(screen.getByRole('tabpanel', { name: '服务健康' })).toBeVisible();
  expect(screen.getByText('连接正常')).toBeVisible();
  if (profile === 'desktop') expect(screen.queryByText('HTTP 服务')).not.toBeInTheDocument();
  else expect(screen.getByText('HTTP 服务')).toBeVisible();
  for (const name of ['对象存储', '后台任务', '不适用']) expect(screen.queryByText(name)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: '资源监控' }));
  expect(screen.getByText('进程与 Go Runtime')).toBeVisible();
  for (const name of ['主机信息', 'CPU 使用率', '磁盘空间', '网络 I/O']) expect(screen.queryByText(name)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: '运行事件' }));
  await screen.findByText('关于运行事件');
  await userEvent.click(screen.getByText('关于运行事件'));
  expect(screen.getByText(/记录应用启动/)).toBeVisible();
  expect(screen.queryByText(/对象存储|定时任务|系统通知|平台/)).not.toBeInTheDocument();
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
    monitorSnapshot: vi.fn().mockResolvedValue(snapshotFor('web-standalone')),
    monitorEvents: vi.fn().mockResolvedValue({ items: [], capacity: 200 }),
  } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={cache}><MonitorPage {...{ client } as PageProps} /></QueryClientProvider>);
  try {
    await screen.findByText('连接正常');
    await userEvent.click(screen.getByRole('tab', { name: '运行事件' }));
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
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MessageProvider><AdminMonitorResourcesPage {...{ client } as PageProps} /></MessageProvider></QueryClientProvider>);
  const failed = await screen.findByRole('alert');
  await userEvent.click(within(failed).getByRole('button', { name: '重试' }));
  const database = await screen.findByRole('group', { name: '数据库不可用' });
  expect(within(database).queryByRole('spinbutton', { name: '触发阈值（%）' })).not.toBeInTheDocument();
  const count = within(database).getByRole('spinbutton', { name: '连续采样次数' });
  await userEvent.clear(count); await userEvent.type(count, '3');
  await userEvent.click(screen.getByRole('button', { name: '保存规则' }));
  await screen.findByText('Save failed');
  expect(count).toHaveValue(3);
  await userEvent.click(screen.getByRole('button', { name: '保存规则' }));
  await screen.findByText('告警规则已保存');
  await waitFor(() => expect(screen.getByRole('button', { name: '保存规则' })).toBeDisabled());
  expect(client.updateAlertRules).toHaveBeenLastCalledWith({ ...rules, rules: [{ ...rules.rules[0], consecutive: 3 }, rules.rules[1]] });
});
