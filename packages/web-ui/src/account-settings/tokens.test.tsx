// Author: yunnuo <ymz@ebox.vip>
// Description: Real table selection and confirmation behavior for token revoke/delete, including retained failures.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import type { PersonalToken, WebClient } from '@unicore/sdk';
import { TokenManager } from './tokens';

const credential = (id: string, revoked = false) => ({ id, name: id, role_id: 'user', role_name: '用户', username: 'member', revoked, expires_at: 0, created_at: 1, last_used_at: 0, remark: '' }) as PersonalToken;
function mount(extra: Record<string, unknown> = {}) {
  const adminPersonalTokens = vi.fn().mockResolvedValue({ items: [credential('active'), credential('revoked', true)], total: 2, page: 1, page_size: 20 });
  const adminRevokePersonalToken = vi.fn().mockImplementation((id: string) => id === 'active' ? Promise.reject(new Error('操作失败')) : Promise.resolve({ success: true }));
  const web = { adminPersonalTokens, adminRevokePersonalToken, ...extra };
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MessageProvider><TokenManager web={web as unknown as WebClient} userID="admin" manage /></MessageProvider></QueryClientProvider>);
  return web;
}
it('deletes selected active and revoked records, retains failures, and clears selection when filtering', async () => {
  const web = mount();
  await screen.findByText('active');
  await userEvent.click(screen.getByRole('checkbox', { name: '选择本页令牌' }));
  await userEvent.click(screen.getByRole('button', { name: '删除选中项' }));
  const dialog = screen.getByRole('dialog', { name: '批量删除访问令牌' });
  expect(web.adminRevokePersonalToken).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
  expect(await within(dialog).findByText('成功 1 项，跳过 0 项，失败 1 项。')).toBeVisible();
  expect(web.adminRevokePersonalToken.mock.calls).toEqual([['active', true], ['revoked', true]]);
  await userEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.getByRole('checkbox', { name: '选择令牌 active' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '选择令牌 revoked' })).not.toBeChecked();
  await userEvent.type(screen.getByLabelText('搜索访问令牌'), 'act');
  expect(screen.getByRole('checkbox', { name: '选择令牌 active' })).not.toBeChecked();
});
it('keeps revoked records deletable while renewal and revocation stay unavailable', async () => {
  const adminRevokePersonalToken = vi.fn().mockResolvedValue({ success: true });
  mount({ adminRevokePersonalToken });
  await screen.findByText('revoked');
  await userEvent.click(screen.getByRole('button', { name: '操作：revoked' }));
  expect(screen.getByRole('menuitem', { name: '续期' })).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('menuitem', { name: '作废' })).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(screen.getByRole('menuitem', { name: '删除' }));
  const dialog = screen.getByRole('alertdialog', { name: '删除访问令牌' });
  expect(adminRevokePersonalToken).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
  await vi.waitFor(() => expect(adminRevokePersonalToken).toHaveBeenCalledExactlyOnceWith('revoked', true));
});
it('shows visible owner label, dropdown guidance on focus, and selection validation message when creating an admin token', async () => {
  const personalTokenUsers = vi.fn().mockResolvedValue({ items: [{ id: 'u-1', username: 'alice', email: 'alice@example.test', status: 'active' }], total: 1, page: 1, page_size: 20 });
  mount({ personalTokenUsers });
  await screen.findByText('active');
  await userEvent.click(screen.getByRole('button', { name: '创建访问令牌' }));
  const drawer = screen.getByRole('dialog', { name: '创建访问令牌' });
  const label = within(drawer).getByText('所属用户');
  expect(label.closest('label')).not.toHaveClass('sr-only');
  expect(label.closest('label')!.querySelector('[aria-hidden="true"]')).toHaveTextContent('*');
  const combobox = within(drawer).getByRole('combobox', { name: '所属用户' });
  expect(combobox).toHaveAttribute('placeholder', '输入用户名或邮箱搜索并选择');
  await userEvent.click(combobox);
  expect(combobox).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('输入用户名或邮箱关键词开始搜索');
  await userEvent.tab();
  expect(await within(drawer).findByText('请选择所属用户')).toBeVisible();
});

it('keeps role status slots mounted and puts a failed role lookup with retry outside the form flow', async () => {
  const personalTokenUsers = vi.fn().mockResolvedValue({ items: [{ id: 'u-1', username: 'alice', email: 'alice@example.test', status: 'active' }], total: 1, page: 1, page_size: 20 });
  const adminPersonalTokenRoles = vi.fn().mockRejectedValueOnce(new Error('Cannot load')).mockResolvedValue({ items: [] });
  mount({ personalTokenUsers, adminPersonalTokenRoles });
  await screen.findByText('active');
  await userEvent.click(screen.getByRole('button', { name: '创建访问令牌' }));
  const drawer = screen.getByRole('dialog', { name: '创建访问令牌' });
  const slots = Array.from(drawer.querySelectorAll('[data-field-feedback]'));
  const owner = within(drawer).getByRole('combobox', { name: '所属用户' });
  await userEvent.type(owner, 'alice');
  await userEvent.click(await screen.findByRole('option', { name: /alice/ }));
  const error = await within(drawer).findByText('无法读取用户角色');
  expect(error.closest('[data-floating-error]')).not.toBeNull();
  expect(Array.from(drawer.querySelectorAll('[data-field-feedback]'))).toEqual(slots);
  await userEvent.click(within(error.closest('[data-floating-error]') as HTMLElement).getByRole('button', { name: '重试' }));
  const empty = await within(drawer).findByText('当前用户没有可绑定的角色');
  expect(empty).toHaveAttribute('role', 'status');
  expect(empty.closest('[data-field-feedback]')).toHaveClass('h-4', 'shrink-0');
  expect(Array.from(drawer.querySelectorAll('[data-field-feedback]'))).toEqual(slots);
});
