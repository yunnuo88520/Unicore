// Author: yunnuo <ymz@ebox.vip>
// Description: MCP capability directory: fingerprint-pinned policy changes and state projection.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { AdminAiToolsPage } from './tools';
import type { PageProps } from '../../../router';

const metadata = { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions: ['mcp:read', 'mcp:write'] } } as unknown as Bootstrap;

const tool = (overrides: Record<string, unknown> = {}) => ({
  name: 'notes.search', module: 'notes', version: '1.0', impl_version: '1',
  title_zh: '搜索笔记', title_en: 'Search notes',
  description_zh: '搜索', description_en: 'Search',
  effect: 'read', state: 'unreviewed', fingerprint: 'fp-1', policy: { version: 3 }, operation_ids: ['listNotes'],
  ...overrides,
});

function mount(web: Record<string, unknown>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAiToolsPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

it('renders the directory with effect and state projections', async () => {
  mount({ listMcpTools: vi.fn().mockResolvedValue({ items: [tool(), tool({ name: 'notes.update', title_zh: '更新笔记', effect: 'write', state: 'disabled' })], total: 2 }) });
  expect(await screen.findByText('搜索笔记')).toBeVisible();
  expect(screen.getByText('notes.search')).toBeVisible();
  expect(screen.getByText('只读')).toBeVisible();
  expect(screen.getByText('写入')).toBeVisible();
  expect(screen.getByText('未审查')).toBeVisible();
});

it('opens a capability through the version and fingerprint pinned policy call', async () => {
  const patchMcpToolPolicy = vi.fn().mockResolvedValue({});
  mount({ listMcpTools: vi.fn().mockResolvedValue({ items: [tool()], total: 1 }), patchMcpToolPolicy });
  await screen.findByText('搜索笔记');
  await userEvent.click(screen.getByRole('button', { name: '开放' }));
  await vi.waitFor(() => expect(patchMcpToolPolicy).toHaveBeenCalledTimes(1));
  expect(patchMcpToolPolicy).toHaveBeenCalledWith('notes.search', { expected_version: 3, expected_fingerprint: 'fp-1', enabled: true });
});

it('keeps module-missing capabilities ungovernable', async () => {
  const patchMcpToolPolicy = vi.fn();
  mount({ listMcpTools: vi.fn().mockResolvedValue({ items: [tool({ state: 'module_missing' })], total: 1 }), patchMcpToolPolicy });
  await screen.findByText('搜索笔记');
  expect(screen.getByText('模块未装配')).toBeVisible();
  expect(screen.queryByRole('button', { name: '开放' })).toBeNull();
  expect(screen.queryByRole('button', { name: '停用' })).toBeNull();
});
