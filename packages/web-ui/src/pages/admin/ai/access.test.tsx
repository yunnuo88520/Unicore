// Author: yunnuo <ymz@ebox.vip>
// Description: MCP access console: CAS pinning on save, bounded limit inputs and runtime switch wiring.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type Bootstrap, type McpConfig } from '@unicore/sdk';
import { AdminAiAccessPage } from './access';
import type { PageProps } from '../../../router';

const metadata = { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions: ['mcp:read', 'mcp:write'] } } as unknown as Bootstrap;

const config = (): McpConfig => ({
  enabled: false, pat_enabled: true, oauth_enabled: false, write_enabled: false,
  endpoint: 'https://unicore.example.test/mcp', revision: 7, supported_protocols: ['2026-07-28'],
  implemented_capabilities: ['tools'],
  allowed_origins: '',
  limits: {
    default_timeout_seconds: 30, max_request_bytes: 1048576, max_result_bytes: 262144,
    global_concurrency: 64, user_concurrency: 4, credential_concurrency: 2,
    user_calls_per_minute: 120, credential_calls_per_minute: 60, log_retention_days: 30,
  },
});

function mount(web: Record<string, unknown>) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <MessageProvider>
        <AdminAiAccessPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  return cache;
}

it('renders the runtime state, endpoint and bounded limit inputs', async () => {
  const patchMcpConfig = vi.fn().mockResolvedValue({ ...config(), revision: 8 });
  mount({ getMcpConfig: vi.fn().mockResolvedValue(config()), patchMcpConfig });
  expect(await screen.findByText('未启用')).toBeVisible();
  expect(screen.getByText('https://unicore.example.test/mcp')).toBeVisible();
  const timeout = screen.getByLabelText('默认超时（秒）');
  expect(timeout).toHaveValue(30);
  // The settings bounds mirror onto the input: the hint range is enforced client side too.
  expect(timeout).toHaveAttribute('min', '1');
  expect(timeout).toHaveAttribute('max', '120');
  expect(screen.getByLabelText('请求上限（字节）')).toHaveAttribute('max', '4194304');
});

it('saves through the governance CAS with the toggles and edited limits', async () => {
  const patchMcpConfig = vi.fn().mockResolvedValue({ ...config(), revision: 8, enabled: true });
  mount({ getMcpConfig: vi.fn().mockResolvedValue(config()), patchMcpConfig });
  await screen.findByText('未启用');
  await userEvent.click(screen.getByLabelText('启用 MCP 服务'));
  const timeout = screen.getByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await vi.waitFor(() => expect(patchMcpConfig).toHaveBeenCalledTimes(1));
  expect(patchMcpConfig).toHaveBeenCalledWith({
    expected_revision: 7,
    enabled: true,
    default_timeout_seconds: 45,
  });
});

it('keeps the draft when the save loses the revision race', async () => {
  const patchMcpConfig = vi.fn().mockRejectedValue(new AppError('MCP_CONFLICT', '配置已被其他管理员修改，请刷新后重试'));
  mount({ getMcpConfig: vi.fn().mockResolvedValue(config()), patchMcpConfig });
  await screen.findByText('未启用');
  const timeout = screen.getByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  expect(await screen.findByRole('alert')).toBeVisible();
  // The conflict keeps the original edit until the user explicitly reloads.
  expect(screen.getByLabelText('默认超时（秒）')).toHaveValue(45);
});

it('pins the whole draft across background refreshes and reloads explicitly after a conflict', async () => {
  let remote = config();
  const getMcpConfig = vi.fn(async () => remote);
  const patchMcpConfig = vi.fn()
    .mockRejectedValueOnce(new AppError('MCP_CONFLICT', '配置已被其他管理员修改，请刷新后重试'))
    .mockImplementationOnce(async () => {
      remote = { ...remote, revision: 9, limits: { ...remote.limits, default_timeout_seconds: 50 } };
      return remote;
    });
  const cache = mount({ getMcpConfig, patchMcpConfig });
  const timeout = await screen.findByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  remote = { ...remote, revision: 8, pat_enabled: false, allowed_origins: 'https://new.example.test', limits: { ...remote.limits, default_timeout_seconds: 60, max_request_bytes: 2097152 } };
  await act(async () => { await cache.invalidateQueries({ queryKey: ['mcp-config'] }); });
  expect(getMcpConfig).toHaveBeenCalledTimes(2);
  expect(timeout).toHaveValue(45);
  expect(screen.getByLabelText('允许个人令牌接入')).toBeChecked();
  expect(screen.getByLabelText('请求上限（字节）')).toHaveValue(1048576);
  expect(screen.getByLabelText('允许的浏览器 Origin')).toHaveValue('');

  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('配置已被其他管理员修改，请刷新后重试');
  expect(patchMcpConfig).toHaveBeenNthCalledWith(1, { expected_revision: 7, default_timeout_seconds: 45 });
  expect(timeout).toHaveValue(45);

  await userEvent.click(screen.getByRole('button', { name: '重新加载' }));
  await waitFor(() => expect(timeout).toHaveValue(60));
  expect(screen.getByLabelText('允许个人令牌接入')).not.toBeChecked();
  expect(screen.getByLabelText('请求上限（字节）')).toHaveValue(2097152);
  expect(screen.getByLabelText('允许的浏览器 Origin')).toHaveValue('https://new.example.test');
  expect(screen.getByRole('button', { name: '保存接入配置' })).toBeDisabled();
  expect(patchMcpConfig).toHaveBeenCalledTimes(1);
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '50');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await waitFor(() => expect(patchMcpConfig).toHaveBeenNthCalledWith(2, { expected_revision: 8, default_timeout_seconds: 50 }));
  expect(await screen.findByText('接入配置已保存')).toBeVisible();
  await waitFor(() => expect(screen.getByRole('button', { name: '保存接入配置' })).toBeDisabled());
});

it('starts the next edit from the saved revision before its background refresh completes', async () => {
  const initial = config();
  const saved = { ...initial, revision: 8, limits: { ...initial.limits, default_timeout_seconds: 45 } };
  const getMcpConfig = vi.fn().mockResolvedValueOnce(initial).mockImplementation(() => new Promise<McpConfig>(() => {}));
  const patchMcpConfig = vi.fn().mockResolvedValue(saved);
  mount({ getMcpConfig, patchMcpConfig });
  const timeout = await screen.findByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '保存接入配置' })).toBeDisabled());
  expect(timeout).toHaveValue(45);
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '50');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await waitFor(() => expect(patchMcpConfig).toHaveBeenNthCalledWith(2, { expected_revision: 8, default_timeout_seconds: 50 }));
});

it('preserves the draft and its revision when explicit reload fails', async () => {
  const initial = config();
  const newer = { ...initial, revision: 8, limits: { ...initial.limits, default_timeout_seconds: 60 } };
  const getMcpConfig = vi.fn().mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error('Connection interrupted')).mockResolvedValue(newer);
  const patchMcpConfig = vi.fn().mockRejectedValue(new AppError('MCP_CONFLICT', '配置已被其他管理员修改，请刷新后重试'));
  mount({ getMcpConfig, patchMcpConfig });
  const timeout = await screen.findByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '重新加载' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection interrupted');
  // Retrying the failed read must preserve the draft too; discarding it
  // requires a successful, explicit reload from the form.
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByLabelText('默认超时（秒）')).toHaveValue(45);
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await waitFor(() => expect(patchMcpConfig).toHaveBeenCalledWith({ expected_revision: 7, default_timeout_seconds: 45 }));
});
