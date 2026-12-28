// Author: yunnuo <ymz@ebox.vip>
// Description: Dictionary item drawers, server-snapshot preconditions, filter selection and read-only management.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type Bootstrap, type DictionaryDetail, type DictionaryItemsInput, type DictionarySummary } from '@unicore/sdk';
import { AdminDictionariesPage } from './dictionaries';
import { grantUI } from '../../test-authorization';
import type { PageProps } from '../../router';

const summary: DictionarySummary = { id: 'orders', code: 'order_status', name: 'Order status', description: '', item_count: 2, created_at: 1, updated_at: 1 };
const initial = (): DictionaryDetail => ({ ...summary, revision: 'a'.repeat(64), items: [
  { id: 'pending', label: 'Pending', value: 'pending', remark: 'Awaiting review', sort: 1, status: 'active' },
  { id: 'done', label: 'Done', value: 'done', remark: '', sort: 2, status: 'disabled' },
] });
function mount(overrides: Record<string, unknown> = {}, writable = true) {
  let detail = initial();
  const replaceDictionaryItems = vi.fn(async (_id: string, input: DictionaryItemsInput) => {
    detail = { ...detail, items: input.items, revision: 'b'.repeat(64) }; return detail;
  });
  const dictionary = vi.fn(async () => detail);
  const metadata = grantUI({ profile: 'web-platform', identity_realm: 'administrator', current_user: { id: 'operator', roles: ['operator'], permissions: writable ? ['dictionaries:read', 'dictionaries:write'] : ['dictionaries:read'] } } as Bootstrap);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MessageProvider>
    <AdminDictionariesPage {...({ client: { web: { dictionaries: async () => ({ items: [summary] }), dictionary, replaceDictionaryItems, ...overrides } } as unknown as AppClient, metadata } as PageProps)} />
  </MessageProvider></QueryClientProvider>);
  return { replaceDictionaryItems, dictionary };
}

it('shows directory and item loading states, then the selected dictionary', async () => {
  mount();
  expect(screen.getByRole('status', { name: '正在加载字典类型…' })).toBeVisible();
  expect(screen.getByRole('status', { name: '正在读取字典…' })).toBeVisible();
  expect(await screen.findByRole('button', { name: /Order status.*order_status/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByRole('switch', { name: '启用字典项 Pending' })).toBeChecked();
});

it('toggles status with the full original snapshot and preserves unrelated items', async () => {
  const { replaceDictionaryItems } = mount();
  await userEvent.click(await screen.findByRole('switch', { name: '启用字典项 Pending' }));
  expect(replaceDictionaryItems).toHaveBeenCalledWith('orders', { expected_revision: 'a'.repeat(64), items: [
    { ...initial().items[0], status: 'disabled' }, initial().items[1],
  ] });
  expect(screen.getByRole('switch', { name: '启用字典项 Pending' })).not.toBeChecked();
});

it('uses an item drawer and rejects duplicate values before writing', async () => {
  const { replaceDictionaryItems } = mount();
  await userEvent.click(await screen.findByRole('button', { name: '新增字典项' }));
  const dialog = screen.getByRole('dialog', { name: '新增字典项' });
  await userEvent.type(within(dialog).getByRole('textbox', { name: '显示标签' }), 'Another');
  await userEvent.type(within(dialog).getByRole('textbox', { name: '值' }), 'pending');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  expect(await within(dialog).findByText('同一字典内的值不能重复')).toBeVisible();
  expect(replaceDictionaryItems).not.toHaveBeenCalled();
  await userEvent.clear(within(dialog).getByRole('textbox', { name: '值' }));
  await userEvent.type(within(dialog).getByRole('textbox', { name: '值' }), 'another');
  await userEvent.click(within(dialog).getByRole('switch', { name: '启用' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  expect(replaceDictionaryItems).toHaveBeenCalledWith('orders', expect.objectContaining({ items: expect.arrayContaining([expect.objectContaining({ label: 'Another', value: 'another', status: 'disabled' })]) }));
});

it('retains a conflicting edit and does not retry against a newer revision', async () => {
  const replaceDictionaryItems = vi.fn().mockRejectedValue(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试'));
  mount({ replaceDictionaryItems });
  await userEvent.click(await screen.findByRole('button', { name: '编辑字典项 Pending' }));
  const dialog = screen.getByRole('dialog', { name: '编辑字典项' });
  await userEvent.clear(within(dialog).getByRole('textbox', { name: '显示标签' }));
  await userEvent.type(within(dialog).getByRole('textbox', { name: '显示标签' }), 'My draft');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  const notice = await within(dialog).findByRole('alert');
  expect(notice).toHaveTextContent('字典项已发生变化，请刷新后重新编辑。');
  expect(notice.closest('form')).toBeNull();
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(within(dialog).getByRole('button', { name: '保存' })).toBeDisabled();
  await userEvent.click(within(notice.closest('[data-floating-error]') as HTMLElement).getByRole('button', { name: '刷新' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '保留草稿' }));
  expect(within(dialog).getByRole('textbox', { name: '显示标签' })).toHaveValue('My draft');
  expect(replaceDictionaryItems).toHaveBeenCalledTimes(1);
  expect(replaceDictionaryItems.mock.calls[0][1].expected_revision).toBe('a'.repeat(64));
});

it('clears current-page selection when filtering and confirms bulk changes', async () => {
  const { replaceDictionaryItems } = mount();
  await userEvent.click(await screen.findByRole('checkbox', { name: '选择当前页字典项' }));
  const bar = screen.getByRole('region', { name: '批量操作' });
  await userEvent.click(within(bar).getByRole('button', { name: '启用' }));
  const dialog = screen.getByRole('alertdialog', { name: '启用选中字典项' });
  expect(replaceDictionaryItems).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: '确认' }));
  expect(replaceDictionaryItems).toHaveBeenCalledWith('orders', expect.objectContaining({ items: initial().items.map(item => ({ ...item, status: 'active' })) }));
  await userEvent.click(screen.getByRole('checkbox', { name: '选择字典项 Pending' }));
  await userEvent.type(screen.getByRole('searchbox', { name: '搜索字典项' }), 'Done');
  expect(screen.queryByRole('region', { name: '批量操作' })).toBeNull();
  expect(screen.queryByRole('switch', { name: '启用字典项 Pending' })).toBeNull();
});

it('lets read-only operators browse without exposing mutation controls', async () => {
  mount({}, false);
  expect(await screen.findByRole('switch', { name: '启用字典项 Pending' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '新增字典项' })).toBeNull();
  expect(screen.queryByRole('button', { name: '新增类型' })).toBeNull();
  expect(screen.queryByRole('button', { name: '编辑类型' })).toBeNull();
  expect(screen.queryByRole('button', { name: '删除类型' })).toBeNull();
  expect(screen.queryByRole('button', { name: '编辑字典项 Pending' })).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
});
