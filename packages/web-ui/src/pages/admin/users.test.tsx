import { grantUI } from '../../test-authorization';
/** Author: yunnuo <ymz@ebox.vip>
 * Description: User dialogs pick departments and posts (create, echo and clear), the list resolves both names, and every mutating button gates on its own point.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type Bootstrap } from '@unicore/sdk';
import { AdminAdministratorsPage, AdminUsersPage } from './users';
import type { PageProps } from '../../router';

const departments = () => ({
  items: [
    { id: 'd1', code: 'RD', name: '研发部', sort: 0, enabled: true, description: '', leader_name: '', member_count: 2, created_at: 1, updated_at: 1 },
    { id: 'd2', code: 'RD-FE', name: '前端组', parent_id: 'd1', sort: 0, enabled: true, description: '', leader_name: '', member_count: 1, created_at: 2, updated_at: 2 },
    { id: 'd3', code: 'ARCH', name: '归档组', parent_id: 'd1', sort: 1, enabled: false, description: '', leader_name: '', member_count: 0, created_at: 3, updated_at: 3 },
    { id: 'd4', code: 'OLD', name: '旧部门', sort: 1, enabled: false, description: '', leader_name: '', member_count: 0, created_at: 4, updated_at: 4 },
  ],
  total: 4,
});

const users = (departmentId?: string) => ({
  items: [
    { id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: ['notes:access'], credentials_protected: false, created_at: 1, last_login_at: 0, version: 1, totp_enabled: false, login_methods: ['local_password'], ...(departmentId ? { department_id: departmentId } : {}) },
  ],
  total: 1,
  page: 1,
  page_size: 20,
});

const roleOptions = () => ({ items: [{ id: 'user', name: '用户', assignable: true }] });

const posts = () => ({
  items: [
    { id: 'p1', code: 'engineer', name: '工程师', sort: 0, enabled: true, description: '', created_at: 1, updated_at: 1 },
    { id: 'p2', code: 'reviewer', name: '评审员', sort: 1, enabled: true, description: '', created_at: 2, updated_at: 2 },
    { id: 'p3', code: 'archived', name: '停用岗', sort: 2, enabled: false, description: '', created_at: 3, updated_at: 3 },
  ],
  total: 3,
});

function metadata(permissions: string[]) {
  return { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions } } as unknown as Bootstrap;
}

function mount(metadata: Bootstrap, web: Record<string, unknown>) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <MessageProvider>
        <AdminUsersPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata: grantUI(metadata), registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  return cache;
}

async function selectRowAction(row: HTMLElement, label: string) {
  await userEvent.click(within(row).getByRole('button', { name: '操作' }));
  await userEvent.click(screen.getByRole('menuitem', { name: label }));
}

async function expectRowActionUnavailable(row: HTMLElement, label: string) {
  const trigger = within(row).queryByRole('button', { name: '操作' });
  if (!trigger) return;
  await userEvent.click(trigger);
  expect(screen.queryByRole('menuitem', { name: label })).toBeNull();
  await userEvent.keyboard('{Escape}');
}

it('resolves department names in the list column next to the role column', async () => {
  mount(metadata(['departments:read', 'users:read']), { users: vi.fn().mockResolvedValue(users('d2')), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const row = await screen.findByRole('row', { name: /member/ });
  expect(within(row).getByText('前端组')).toBeVisible();
  expect(within(row).getByText('本地密码')).toBeVisible();
  // The department column sits right after the role column in the header.
  const headers = within(row.closest('table')!).getAllByRole('columnheader').map(header => header.textContent);
  expect(headers).toContain('登录方式');
  expect(headers.indexOf('部门')).toBe(headers.indexOf('角色') + 1);
});

it('renders catalogue role names in the role column instead of raw ids', async () => {
  // A member holding a custom role and the builtin user role: the session
  // payload carries role_names parallel to the role ids.
  const payload = {
    items: [
      { id: 'u1', username: 'operator', email: 'o@example.test', status: 'active', roles: ['role-uuid-1', 'user'], role_names: ['运营', 'user'], permissions: ['notes:access'], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false },
      { id: 'u2', username: 'owner', email: 'owner@example.test', status: 'active', roles: ['super_admin'], role_names: ['super_admin'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false },
      { id: 'u3', username: 'legacy', email: 'l@example.test', status: 'active', roles: ['gone-role'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false },
    ],
    total: 3,
    page: 1,
    page_size: 20,
  };
  mount(metadata(['users:read']), { users: vi.fn().mockResolvedValue(payload), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const operator = await screen.findByRole('row', { name: /operator/ });
  // The custom role renders its catalogue name and the builtin localizes.
  expect(within(operator).getByText('运营, 用户')).toBeVisible();
  // The builtin super-admin role is localized like the other role labels.
  const owner = screen.getByRole('row', { name: /owner/ });
  expect(within(owner).getByText('超级管理员')).toBeVisible();
  // A row without the parallel names degrades to the raw id, never empty.
  const legacy = screen.getByRole('row', { name: /legacy/ });
  expect(within(legacy).getByText('gone-role')).toBeVisible();
});

it('creates users with an optional department left unassigned by default', async () => {
  const createUser = vi.fn().mockResolvedValue({ id: 'u2', username: 'newcomer', email: 'n@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 2, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['departments:read', 'users:read', 'users:create']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), createUser });
  await screen.findByRole('row', { name: /member/ });
  await userEvent.click(screen.getByRole('button', { name: '新增用户' }));
  const dialog = screen.getByRole('dialog', { name: '新增用户' });
  const department = within(dialog).getByRole('combobox', { name: '部门' });
  expect(department).toHaveTextContent('未分配');
  await userEvent.type(within(dialog).getByLabelText('账号'), 'newcomer');
  await userEvent.type(within(dialog).getByLabelText('邮箱'), 'n@example.test');
  await userEvent.type(within(dialog).getByLabelText('初始密码'), 'test-password-strong');
  // The select mirrors the hierarchy: the child option stays indented under its root.
  await userEvent.click(department);
  const options = screen.getAllByRole('option').map(option => option.textContent);
  expect(options).toEqual(['未分配', '研发部', '\u3000前端组']);
  await userEvent.click(screen.getByRole('option', { name: '研发部' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '创建用户' }));
  await vi.waitFor(() => expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ username: 'newcomer', department_id: 'd1' })));
});

it('renders the role selection as a spaced, wrap-friendly chip group', async () => {
  mount(metadata(['users:read', 'users:create']), {
    users: vi.fn().mockResolvedValue(users()),
    roleOptions: () => ({ items: [{ id: 'user', name: '用户', assignable: true }, { id: 'auditor', name: '只读审计', assignable: false }] }),
    listDepartments: vi.fn().mockResolvedValue(departments()),
  });
  await screen.findByRole('row', { name: /member/ });
  await userEvent.click(screen.getByRole('button', { name: '新增用户' }));
  const dialog = screen.getByRole('dialog', { name: '新增用户' });
  const group = within(dialog).getByRole('group', { name: '角色' });
  // The group wraps with spacing instead of gluing the checkboxes into one line.
  expect(group.className).toContain('flex-wrap');
  expect(group.className).toContain('gap-2');
  const chips = [...group.querySelectorAll<HTMLElement>('label[data-role-chip]')];
  expect(chips.map(chip => chip.dataset.roleChip)).toEqual(['user', 'auditor']);
  for (const [name, chip] of [['用户', chips[0]], ['只读审计', chips[1]]] as const) {
    // Every chip is a bordered label holding exactly one checkbox and its name.
    expect(chip.className).toContain('border');
    expect(chip.querySelectorAll('[role="checkbox"]')).toHaveLength(1);
    expect(chip.textContent).toContain(name);
  }
  // The default selection highlights its chip; the non-assignable role stays disabled and dimmed.
  expect(chips[0].className).toContain('bg-primary-soft');
  expect(chips[0].querySelector('[role="checkbox"]')).toBeChecked();
  expect(chips[1].className).not.toContain('bg-primary-soft');
  expect(chips[1].querySelector('[role="checkbox"]')).toBeDisabled();
  // Toggling through the chip still flips the underlying selection.
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '用户' }));
  expect(within(dialog).getByRole('checkbox', { name: '用户' })).not.toBeChecked();
  expect(chips[0].className).not.toContain('bg-primary-soft');
});

it('echoes the persisted department when editing and clears it via the unassigned option', async () => {
  const updateUser = vi.fn().mockResolvedValue({ id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['departments:read', 'users:read', 'users:update']), { users: vi.fn().mockResolvedValue(users('d2')), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  // The select echoes the saved child department.
  expect(within(dialog).getByRole('combobox', { name: '部门' })).toHaveTextContent(/前端组/);
  await userEvent.click(within(dialog).getByRole('combobox', { name: '部门' }));
  await userEvent.click(screen.getByRole('option', { name: '未分配' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  // The empty string keeps the clear semantics of the update contract; the
  // full editor always submits the echoed email and the trimmed nickname.
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', { version: 1, status: 'active', department_id: '' }));
});

it('keeps an assigned stopped department visible for clearing while hiding other stopped options', async () => {
  const updateUser = vi.fn().mockResolvedValue({ id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['departments:read', 'users:read', 'users:update']), { users: vi.fn().mockResolvedValue(users('d3')), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  const department = within(dialog).getByRole('combobox', { name: '部门' });
  expect(department).toHaveTextContent(/归档组（已停用）/);
  await userEvent.click(department);
  const options = screen.getAllByRole('option');
  expect(options.map(option => option.textContent)).toEqual(['未分配', '研发部', '\u3000前端组', '\u3000归档组（已停用）']);
  // The current stopped membership is visible to clear, but cannot be re-picked.
  expect(options.find(option => option.textContent?.includes('归档组'))).toHaveAttribute('data-disabled', '');
  expect(options.some(option => option.textContent?.includes('旧部门'))).toBe(false);
  await userEvent.click(screen.getByRole('option', { name: '未分配' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ department_id: '' })));
});

it('edits the nickname and email of an existing account and prefers the nickname in the list', async () => {
  const updateUser = vi.fn().mockResolvedValue({ id: 'u1', username: 'member', display_name: '小陈', email: 'chen@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['users:read', 'users:update', 'users:credentials:write']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  expect(within(row).getByText('member')).toBeVisible();
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  // The username is the login identity and renders read-only.
  expect(within(dialog).getByLabelText('账号')).toHaveValue('member');
  expect(within(dialog).getByLabelText('账号')).toHaveAttribute('readonly');
  await userEvent.type(within(dialog).getByLabelText('昵称'), '小陈');
  await userEvent.clear(within(dialog).getByLabelText('邮箱'));
  await userEvent.type(within(dialog).getByLabelText('邮箱'), 'chen@example.test');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ version: 1, display_name: '小陈', email: 'chen@example.test', status: 'active' })));
});

it('keeps an editor and its draft open when a background refresh removes its row', async () => {
  const listUsers = vi.fn().mockResolvedValue(users());
  const cache = mount(metadata(['users:read', 'users:update']), { users: listUsers, roleOptions });
  await selectRowAction(await screen.findByRole('row', { name: /member/ }), '编辑');
  const editor = screen.getByRole('dialog');
  await userEvent.type(within(editor).getByLabelText('昵称'), '保留筛选中的草稿');
  listUsers.mockResolvedValue({ ...users(), items: [], total: 0 });
  await cache.invalidateQueries({ queryKey: ['users'] });
  await vi.waitFor(() => expect(screen.queryByRole('row', { name: /member/ })).toBeNull());
  expect(editor).toBeVisible();
  expect(within(editor).getByLabelText('昵称')).toHaveValue('保留筛选中的草稿');
});

it('keeps a conflicted account draft locked when reloading fails', async () => {
  const listUsers = vi.fn().mockResolvedValue(users());
  const updateUser = vi.fn().mockRejectedValue(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试'));
  mount(metadata(['users:read', 'users:update']), { users: listUsers, roleOptions, updateUser });
  await selectRowAction(await screen.findByRole('row', { name: /member/ }), '编辑');
  const editor = screen.getByRole('dialog');
  await userEvent.type(within(editor).getByLabelText('昵称'), '保留草稿');
  await userEvent.click(within(editor).getByRole('button', { name: '保存' }));
  expect(await within(editor).findByRole('alert')).toHaveTextContent('记录已被其他人修改');
  expect(within(editor).getByRole('button', { name: '保存' })).toBeDisabled();
  listUsers.mockRejectedValue(new Error('Network unavailable'));
  await userEvent.click(within(editor).getByRole('button', { name: '重新读取' }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '重新读取' }));
  expect(await within(editor).findByText('Network unavailable')).toBeVisible();
  expect(within(editor).getByLabelText('昵称')).toHaveValue('保留草稿');
  expect(within(editor).getByRole('button', { name: '保存' })).toBeDisabled();
  expect(updateUser).toHaveBeenCalledTimes(1);
});

it('resets a member password with a typed replacement and revokes sessions', async () => {
  const resetUserPassword = vi.fn().mockResolvedValue({ password: 'typed-password-123' });
  mount(metadata(['users:read', 'users:update', 'users:credentials:write']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), resetUserPassword });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '重置密码');
  const dialog = screen.getByRole('dialog', { name: '重置密码' });
  const submit = within(dialog).getByRole('button', { name: '重置密码' });
  // The typed path stays disabled until the 12-character minimum is met.
  expect(submit).toBeDisabled();
  await userEvent.type(within(dialog).getByLabelText('新密码'), 'typed-password-123');
  expect(submit).toBeEnabled();
  await userEvent.click(submit);
  await vi.waitFor(() => expect(resetUserPassword).toHaveBeenCalledWith('u1', { password: 'typed-password-123' }));
});

it('asks the server to generate a random password and keeps the result until the operator closes it', async () => {
  const resetUserPassword = vi.fn().mockResolvedValue({ password: 'TempGeneratedPassword42' });
  mount(metadata(['users:read', 'users:update', 'users:credentials:write']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), resetUserPassword });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '重置密码');
  const dialog = screen.getByRole('dialog', { name: '重置密码' });
  await userEvent.click(within(dialog).getByRole('radio', { name: '生成随机新密码' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '重置密码' }));
  await vi.waitFor(() => expect(resetUserPassword).toHaveBeenCalledWith('u1', {}));
});

it('keeps administrators without department controls', async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAdministratorsPage {...({ client: { transport: 'http', web: { administrators: vi.fn().mockResolvedValue(users()), adminRoleOptions: roleOptions } } as unknown as AppClient, metadata: grantUI(metadata(['administrators:read', 'administrators:create'])), registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('row', { name: /member/ });
  await userEvent.click(screen.getByRole('button', { name: '新增管理员' }));
  const dialog = screen.getByRole('dialog', { name: '新增管理员' });
  expect(within(dialog).queryByLabelText('部门')).toBeNull();
  expect(within(dialog).queryByText('未分配')).toBeNull();
});

const usersWithPosts = (postIds: string[]) => ({
  items: [
    { id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: ['notes:access'], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false, department_id: 'd2', post_ids: postIds },
  ],
  total: 1,
  page: 1,
  page_size: 20,
});

it('creates users with the selected enabled posts', async () => {
  const createUser = vi.fn().mockResolvedValue({ id: 'u2', username: 'newcomer', email: 'n@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 2, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['users:read', 'users:create', 'posts:read']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), listPosts: vi.fn().mockResolvedValue(posts()), createUser });
  await screen.findByRole('row', { name: /member/ });
  await userEvent.click(screen.getByRole('button', { name: '新增用户' }));
  const dialog = screen.getByRole('dialog', { name: '新增用户' });
  const group = within(dialog).getByRole('group', { name: '岗位' });
  // Disabled posts never enter the create pool.
  expect(within(group).queryByRole('checkbox', { name: '停用岗' })).toBeNull();
  await userEvent.click(within(group).getByRole('checkbox', { name: '工程师' }));
  await userEvent.click(within(group).getByRole('checkbox', { name: '评审员' }));
  await userEvent.type(within(dialog).getByLabelText('账号'), 'newcomer');
  await userEvent.type(within(dialog).getByLabelText('邮箱'), 'n@example.test');
  await userEvent.type(within(dialog).getByLabelText('初始密码'), 'test-password-strong');
  await userEvent.click(within(dialog).getByRole('button', { name: '创建用户' }));
  await vi.waitFor(() => expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ username: 'newcomer', post_ids: ['p1', 'p2'] })));
});

it('echoes saved posts when editing and clears them through unchecked boxes', async () => {
  const updateUser = vi.fn().mockResolvedValue({ id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['users:read', 'users:update', 'posts:read']), { users: vi.fn().mockResolvedValue(usersWithPosts(['p1', 'p3'])), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), listPosts: vi.fn().mockResolvedValue(posts()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  // The 岗位 column resolves names for enabled and disabled assignments alike.
  expect(within(row).getByText('工程师、停用岗')).toBeVisible();
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  const group = within(dialog).getByRole('group', { name: '岗位' });
  expect(within(group).getByRole('checkbox', { name: '工程师' })).toBeChecked();
  // Disabled posts keep their existing membership visible and removable,
  // but cannot gain a new member.
  expect(within(group).getByRole('checkbox', { name: '停用岗' })).toBeChecked();
  expect(within(group).getByRole('checkbox', { name: '停用岗' })).toBeEnabled();
  await userEvent.click(within(group).getByRole('checkbox', { name: '工程师' }));
  await userEvent.click(within(group).getByRole('checkbox', { name: '停用岗' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  // An empty selection sends [] which the contract maps to "clear all posts".
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ post_ids: [] })));
});

it('cannot assign a disabled post that the user does not already hold', async () => {
  const updateUser = vi.fn().mockResolvedValue({ id: 'u1', username: 'member', email: 'member@example.test', status: 'active', roles: ['user'], permissions: [], created_at: 1, last_login_at: 0, version: 1, totp_enabled: false });
  mount(metadata(['users:read', 'users:update', 'posts:read']), { users: vi.fn().mockResolvedValue(usersWithPosts(['p1'])), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), listPosts: vi.fn().mockResolvedValue(posts()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  expect(within(dialog).getByRole('checkbox', { name: '停用岗' })).toBeDisabled();
  expect(within(dialog).getByRole('checkbox', { name: '停用岗' })).not.toBeChecked();
});

it('gates create and import on users:create and row actions on users:update', async () => {
  mount(metadata(['users:read']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const row = await screen.findByRole('row', { name: /member/ });
  // Readers keep the list; every mutating button hides without its own point.
  expect(screen.queryByRole('button', { name: '新增用户' })).toBeNull();
  expect(screen.queryByRole('button', { name: '导入用户' })).toBeNull();
  expect(within(row).queryByRole('button', { name: '操作' })).toBeNull();
  // The catalogue stays exported for readers.
  expect(screen.getByRole('button', { name: '导出用户' })).toBeEnabled();
});

it('does not turn users:update into credential management and omits unchanged email', async () => {
  const updateUser = vi.fn().mockResolvedValue({});
  mount(metadata(['users:read', 'users:update']), { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await userEvent.click(within(row).getByRole('button', { name: '操作' }));
  expect(screen.getByRole('menuitem', { name: '禁用' })).toBeVisible();
  expect(screen.getByRole('menuitem', { name: '编辑' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: '重置密码' })).toBeNull();
  await userEvent.keyboard('{Escape}');
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  expect(within(dialog).getByLabelText('邮箱')).toHaveAttribute('readonly');
  await userEvent.type(within(dialog).getByLabelText('昵称'), '新昵称');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalled());
  expect(updateUser.mock.calls[0][1]).not.toHaveProperty('email');
});

it('does not show password reset without its operation grant even when the credential point is present', async () => {
  const bootstrap = grantUI(metadata(['users:read', 'users:update', 'users:credentials:write']));
  bootstrap.current_user!.roles = ['operator'];
  bootstrap.current_user!.operation_ids = bootstrap.current_user!.operation_ids!.filter(id => id !== 'resetUserPassword');
  mount(bootstrap, { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const row = await screen.findByRole('row', { name: /member/ });
  await expectRowActionUnavailable(row, '重置密码');
});

it('allows a delegated email change with updateUser and the credential point without a reset grant', async () => {
  const bootstrap = grantUI(metadata(['users:read', 'users:update', 'users:credentials:write']));
  bootstrap.current_user!.roles = ['operator'];
  bootstrap.current_user!.operation_ids = bootstrap.current_user!.operation_ids!.filter(id => id !== 'resetUserPassword');
  const updateUser = vi.fn().mockResolvedValue({});
  mount(bootstrap, { users: vi.fn().mockResolvedValue(users()), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  const email = within(dialog).getByLabelText('邮箱');
  expect(email).not.toHaveAttribute('readonly');
  await userEvent.clear(email); await userEvent.type(email, 'changed@example.test');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ email: 'changed@example.test' })));
});

it('gates credentials by reset operation and protects management targets from delegated operators', async () => {
  const bootstrap = metadata(['users:read', 'users:update', 'users:credentials:write']);
  bootstrap.current_user!.roles = ['operator'];
  const payload = users();
  payload.items.push({ ...payload.items[0], id: 'u2', username: 'manager', email: 'manager@example.test', permissions: ['users:read'], credentials_protected: true });
  payload.items.push({ ...payload.items[0], id: 'u3', username: 'owner', email: 'owner@example.test', roles: ['super_admin'], credentials_protected: true });
  payload.items.push({ ...payload.items[0], id: 'u4', username: 'stopped', email: 'stopped@example.test', roles: ['stopped-management'], permissions: [], credentials_protected: true });
  mount(bootstrap, { users: vi.fn().mockResolvedValue(payload), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const member = await screen.findByRole('row', { name: /member/ });
  await userEvent.click(within(member).getByRole('button', { name: '操作' }));
  expect(screen.getByRole('menuitem', { name: '重置密码' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  const manager = screen.getByRole('row', { name: /manager/ });
  await expectRowActionUnavailable(manager, '重置密码');
  await expectRowActionUnavailable(screen.getByRole('row', { name: /owner/ }), '重置密码');
  const stopped = screen.getByRole('row', { name: /stopped/ });
  await expectRowActionUnavailable(stopped, '重置密码');
  for (const [row, name] of [[manager, 'manager'], [stopped, 'stopped']] as const) {
    await selectRowAction(row, '编辑');
    const dialog = screen.getByRole('dialog', { name: `编辑${name}` });
    expect(within(dialog).getByLabelText('邮箱')).toHaveAttribute('readonly');
    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
  }
});

it('keeps delegated credential actions closed when protection metadata is absent', async () => {
  const bootstrap = metadata(['users:read', 'users:update', 'users:credentials:write']);
  bootstrap.current_user!.roles = ['operator'];
  const response = { ...users(), items: [{ ...users().items[0], credentials_protected: undefined }] };
  mount(bootstrap, { users: vi.fn().mockResolvedValue(response), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const row = await screen.findByRole('row', { name: /member/ });
  await expectRowActionUnavailable(row, '重置密码');
  await selectRowAction(row, '编辑');
  expect(within(screen.getByRole('dialog')).getByLabelText('邮箱')).toHaveAttribute('readonly');
});

it('lets super administrators manage credentials of accounts with stopped management roles', async () => {
  const response = users();
  Object.assign(response.items[0], { roles: ['stopped-management'], permissions: [], credentials_protected: true });
  mount(metadata(['users:read', 'users:update', 'users:credentials:write']), { users: vi.fn().mockResolvedValue(response), roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  const row = await screen.findByRole('row', { name: /member/ });
  await userEvent.click(within(row).getByRole('button', { name: '操作' }));
  expect(screen.getByRole('menuitem', { name: '重置密码' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await selectRowAction(row, '编辑');
  expect(within(screen.getByRole('dialog')).getByLabelText('邮箱')).not.toHaveAttribute('readonly');
});

it('lets a super administrator remove a stopped membership without offering new stopped assignments', async () => {
  const response = users();
  response.items[0].roles = ['user', 'stopped'];
  const updateUser = vi.fn().mockResolvedValue(response.items[0]);
  mount(metadata(['users:read', 'users:update']), { users: vi.fn().mockResolvedValue(response), roleOptions: () => ({ items: [
    { id: 'user', name: '用户', assignable: true },
    { id: 'stopped', name: '停用的原角色', assignable: false },
    { id: 'other-stopped', name: '未分配的停用角色', assignable: false },
  ] }), listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog');
  const stopped = await within(dialog).findByRole('checkbox', { name: '停用的原角色' });
  expect(stopped).toBeChecked();
  expect(stopped).toBeEnabled();
  expect(within(dialog).getByRole('checkbox', { name: '未分配的停用角色' })).toBeDisabled();
  await userEvent.click(stopped);
  expect(stopped).not.toBeChecked();
  // An unsaved removal can be undone because the stored membership still exists.
  await userEvent.click(stopped);
  expect(stopped).toBeChecked();
  await userEvent.click(stopped);
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ role_ids: ['user'] })));
});

it('locks all existing role assignments for a delegated user editor', async () => {
  const bootstrap = metadata(['users:read', 'users:update']);
  bootstrap.current_user!.roles = ['operator'];
  const response = users();
  response.items[0].roles = ['user', 'stopped'];
  const updateUser = vi.fn().mockResolvedValue(response.items[0]);
  mount(bootstrap, { users: vi.fn().mockResolvedValue(response), roleOptions: () => ({ items: [
    { id: 'user', name: '用户', assignable: true },
    { id: 'stopped', name: '停用的原角色', assignable: false },
  ] }), listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog');
  const stopped = await within(dialog).findByRole('checkbox', { name: '停用的原角色' });
  for (const checkbox of within(dialog).getAllByRole('checkbox')) expect(checkbox).toBeDisabled();
  await userEvent.click(stopped);
  expect(stopped).toBeChecked();
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.not.objectContaining({ role_ids: expect.anything() })));
});

it('gates the administrator edit entry on administrators:update', async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminAdministratorsPage {...({ client: { transport: 'http', web: { administrators: vi.fn().mockResolvedValue(users()), adminRoleOptions: roleOptions } } as unknown as AppClient, metadata: grantUI(metadata(['administrators:read'])), registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  const row = await screen.findByRole('row', { name: /member/ });
  expect(within(row).queryByRole('button', { name: '操作' })).toBeNull();
});


it('echoes multiple assigned roles and submits the complete selected set', async () => {
  const response = users();
  response.items[0].roles = ['user', 'ops'];
  const updateUser = vi.fn().mockResolvedValue(response.items[0]);
  mount(metadata(['users:read', 'users:update']), { users: vi.fn().mockResolvedValue(response), roleOptions: () => ({ items: [{ id: 'user', name: '用户', assignable: true }, { id: 'ops', name: '运营', assignable: true }] }), listDepartments: vi.fn().mockResolvedValue(departments()), updateUser });
  const row = await screen.findByRole('row', { name: /member/ });
  await selectRowAction(row, '编辑');
  const dialog = screen.getByRole('dialog', { name: '编辑member' });
  expect(await within(dialog).findByRole('checkbox', { name: '用户' })).toBeChecked();
  const operator = within(dialog).getByRole('checkbox', { name: '运营' });
  expect(operator).toBeChecked();
  await userEvent.click(operator);
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', expect.objectContaining({ role_ids: ['user'] })));
});

it('sends department, status and derived sign-in filters with the users query', async () => {
  const listUsers = vi.fn().mockResolvedValue(users('d2'));
  mount(metadata(['departments:read', 'users:read']), { users: listUsers, roleOptions, listDepartments: vi.fn().mockResolvedValue(departments()) });
  await screen.findByRole('row', { name: /member/ });
  await userEvent.click(screen.getByLabelText('筛选部门'));
  await userEvent.click(screen.getByRole('option', { name: /前端组/ }));
  await vi.waitFor(() => expect(listUsers).toHaveBeenLastCalledWith('', 1, { departmentId: 'd2' }));
  await userEvent.click(screen.getByLabelText('筛选状态'));
  await userEvent.click(screen.getByRole('option', { name: '已禁用' }));
  await vi.waitFor(() => expect(listUsers).toHaveBeenLastCalledWith('', 1, { departmentId: 'd2', status: 'disabled' }));
  await userEvent.click(screen.getByLabelText('筛选登录方式'));
  await userEvent.click(screen.getByRole('option', { name: '企业登录' }));
  await vi.waitFor(() => expect(listUsers).toHaveBeenLastCalledWith('', 1, {
    departmentId: 'd2', status: 'disabled', loginMethod: 'enterprise_sso',
  }));
});
