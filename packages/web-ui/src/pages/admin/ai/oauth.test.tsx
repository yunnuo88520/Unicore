// Author: yunnuo <ymz@ebox.vip>
// Description: MCP OAuth client console: one-time secrets, CAS edits and surfaced failures for rotation and revocation.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type Bootstrap } from '@unicore/sdk';
import { AdminAiOauthPage } from './oauth';
import type { PageProps } from '../../../router';

const metadata = { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions: ['mcp:clients:read', 'mcp:clients:write'] } } as unknown as Bootstrap;

const clientRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'client-1', name: 'agent-cli', client_type: 'confidential', redirect_uris: ['https://cli.example.test/cb'],
  enabled: true, version: 2, updated_at: 1765000000, has_secret: true,
  ...overrides,
});

const grantRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'grant-1', username: '记录员', role_id: 'recorder', role_name: '运营',
  scopes: ['mcp.read', 'offline_access'], last_used_at: 1765000100,
  ...overrides,
});

function mount(web: Record<string, unknown>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAiOauthPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

it('renders registered clients with type, callbacks and governance actions', async () => {
  mount({ listMcpOauthClients: vi.fn().mockResolvedValue({ items: [clientRow(), clientRow({ id: 'client-2', name: 'web-app', client_type: 'public', has_secret: false, redirect_uris: ['http://127.0.0.1:8910/cb'] })] }) });
  expect(await screen.findByText('agent-cli')).toBeVisible();
  expect(screen.getByText('机密客户端（密钥）')).toBeVisible();
  expect(screen.getByText('公开客户端（PKCE）')).toBeVisible();
  expect(screen.getByText('https://cli.example.test/cb')).toBeVisible();
  expect(screen.getByRole('button', { name: /轮换密钥/ })).toBeVisible();
  // Public clients carry no secret to rotate.
  expect(within(screen.getByText('web-app').closest('tr')!).queryByRole('button', { name: /轮换密钥/ })).toBeNull();
});

it('surfaces the one-time secret after a confirmed rotation', async () => {
  const rotateMcpOauthClientSecret = vi.fn().mockResolvedValue({ client: clientRow(), secret: 'ucm_new-secret' });
  mount({ listMcpOauthClients: vi.fn().mockResolvedValue({ items: [clientRow()] }), rotateMcpOauthClientSecret });
  await screen.findByText('agent-cli');
  await userEvent.click(screen.getByRole('button', { name: /轮换密钥/ }));
  await userEvent.click(await screen.findByRole('button', { name: '确认轮换' }));
  expect(await screen.findByRole('status')).toHaveTextContent(/旧密钥已立即失效/);
  expect(screen.getByLabelText('新客户端密钥')).toHaveValue('ucm_new-secret');
  expect(rotateMcpOauthClientSecret).toHaveBeenCalledWith('client-1');
});

it('shows the rotation error instead of failing silently', async () => {
  const rotateMcpOauthClientSecret = vi.fn().mockRejectedValue(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试'));
  mount({ listMcpOauthClients: vi.fn().mockResolvedValue({ items: [clientRow()] }), rotateMcpOauthClientSecret });
  await screen.findByText('agent-cli');
  await userEvent.click(screen.getByRole('button', { name: /轮换密钥/ }));
  await userEvent.click(await screen.findByRole('button', { name: '确认轮换' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('记录已被修改，请刷新后重试');
});

it('revokes a client grant after confirmation and surfaces revoke failures', async () => {
  const revokeMcpOauthGrant = vi.fn()
    .mockRejectedValueOnce(new AppError('PERMISSION_DENIED', '权限不足'))
    .mockResolvedValueOnce({});
  mount({
    listMcpOauthClients: vi.fn().mockResolvedValue({ items: [clientRow()] }),
    listMcpOauthClientGrants: vi.fn().mockResolvedValue({ items: [grantRow()] }),
    revokeMcpOauthGrant,
  });
  await screen.findByText('agent-cli');
  await userEvent.click(screen.getByRole('button', { name: '授权记录' }));
  expect(await screen.findByText('记录员')).toBeVisible();
  // First attempt fails and the modal names the failure.
  await userEvent.click(screen.getByRole('button', { name: '撤销' }));
  await userEvent.click(await screen.findByRole('button', { name: '确认撤销' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('权限不足');
  expect(revokeMcpOauthGrant).toHaveBeenCalledWith('grant-1');
  // The retry succeeds and the grant leaves the list.
  await userEvent.click(screen.getByRole('button', { name: '撤销' }));
  await userEvent.click(await screen.findByRole('button', { name: '确认撤销' }));
  await vi.waitFor(() => expect(revokeMcpOauthGrant).toHaveBeenCalledTimes(2));
});
