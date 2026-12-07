// Author: yunnuo <ymz@ebox.vip>
// Description: MCP access console: CAS pinning on save, bounded limit inputs and runtime switch wiring.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { AdminAiAccessPage } from './access';
import type { PageProps } from '../../../router';

const metadata = { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions: ['mcp:read', 'mcp:write'] } } as unknown as Bootstrap;

const config = () => ({
  enabled: false, pat_enabled: true, oauth_enabled: false, write_enabled: false,
  endpoint: 'https://unicore.example.test/mcp', revision: 7, supported_protocols: ['2026-07-28'],
  allowed_origins: '',
  limits: {
    default_timeout_seconds: 30, max_request_bytes: 1048576, max_result_bytes: 262144,
    global_concurrency: 64, user_concurrency: 4, credential_concurrency: 2,
    user_calls_per_minute: 120, credential_calls_per_minute: 60, log_retention_days: 30,
  },
});

function mount(web: Record<string, unknown>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAiAccessPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

it('renders the runtime state, endpoint and bounded limit inputs', async () => {
  const patchMcpConfig = vi.fn().mockResolvedValue({ revision: 8 });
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
  const patchMcpConfig = vi.fn().mockResolvedValue({ revision: 8 });
  mount({ getMcpConfig: vi.fn().mockResolvedValue(config()), patchMcpConfig });
  await screen.findByText('未启用');
  await userEvent.click(screen.getByLabelText('启用 MCP 服务'));
  const timeout = screen.getByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  await vi.waitFor(() => expect(patchMcpConfig).toHaveBeenCalledTimes(1));
  expect(patchMcpConfig).toHaveBeenCalledWith(expect.objectContaining({
    expected_revision: 7,
    enabled: true,
    pat_enabled: true,
    oauth_enabled: false,
    write_enabled: false,
    default_timeout_seconds: 45,
  }));
});

it('keeps the draft when the save loses the revision race', async () => {
  const patchMcpConfig = vi.fn().mockRejectedValue(new (await import('@unicore/sdk')).AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试'));
  mount({ getMcpConfig: vi.fn().mockResolvedValue(config()), patchMcpConfig });
  await screen.findByText('未启用');
  const timeout = screen.getByLabelText('默认超时（秒）');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, '45');
  await userEvent.click(screen.getByRole('button', { name: '保存接入配置' }));
  expect(await screen.findByRole('alert')).toBeVisible();
  // The conflict keeps the draft so a refresh can resubmit the same edit.
  expect(screen.getByLabelText('默认超时（秒）')).toHaveValue(45);
});
