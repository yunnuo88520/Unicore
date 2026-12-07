// Author: yunnuo <ymz@ebox.vip>
// Description: MCP call history: metadata-only rows, status projection and the actor filter passthrough.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { AdminAiCallsPage } from './calls';
import type { PageProps } from '../../../router';

const metadata = { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions: ['mcp:logs:read'] } } as unknown as Bootstrap;

const call = (overrides: Record<string, unknown> = {}) => ({
  request_id: 'req-1', started_at: 1765000000, duration_ms: 42,
  actor_id: 'user-9', actor_name: '记录员', credential_name: 'ci-1', credential_deleted: false,
  role_id: 'recorder', auth_method: 'pat', protocol_version: '2026-07-28',
  client_name: 'agent-cli', client_version: '0.4', capability_version: '1.0', policy_revision: 5,
  name: 'notes.search', status: 'succeeded', error_code: '',
  ...overrides,
});

function mount(web: Record<string, unknown>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAiCallsPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

it('renders metadata rows with actor, credential and status projections', async () => {
  const listMcpCalls = vi.fn().mockResolvedValue({ items: [call(), call({ request_id: 'req-2', status: 'denied', actor_name: '', error_code: 'mcp_denied' })], total: 2 });
  mount({ listMcpCalls });
  expect(await screen.findByText('记录员')).toBeVisible();
  expect(screen.getByText('user-9')).toBeVisible();
  expect(screen.getByText('已拒绝')).toBeVisible();
  expect(listMcpCalls).toHaveBeenCalledWith(expect.objectContaining({ page: 1, page_size: 50 }));
});

it('passes the actor filter through to the listing query', async () => {
  const listMcpCalls = vi.fn().mockResolvedValue({ items: [], total: 0 });
  mount({ listMcpCalls });
  await screen.findByText('暂无调用记录');
  await userEvent.type(screen.getByLabelText('按操作者筛选'), 'user-9');
  await vi.waitFor(() => expect(listMcpCalls).toHaveBeenCalledWith(expect.objectContaining({ actor_id: 'user-9' })));
});
