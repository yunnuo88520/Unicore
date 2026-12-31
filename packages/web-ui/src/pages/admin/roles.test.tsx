/** Author: yunnuo <ymz@ebox.vip>
 * Description: The single-tree role editor saves four authorization faces (menus, actions, operations, permission points+data scope) where empty means empty; checking a page cascades its menu subtree and safe read APIs, the grant tree searches and shows three states, and copies prefill the create editor.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type Bootstrap } from '@unicore/sdk';
import { AdminRolesPage } from './roles';
import { setLocale } from '../../i18n';
import type { PageProps } from '../../router';

const permissions = [
 { id: 'notes:access', name: '访问笔记', description: '读取笔记', group: '业务权限', assignable: true },
 { id: 'notes:create', name: '创建笔记', description: '新建个人笔记', group: '业务权限', assignable: true },
 { id: 'notes:update', name: '编辑笔记', description: '修改个人笔记内容与状态', group: '业务权限', assignable: true },
 { id: 'notes:delete', name: '删除笔记', description: '删除笔记', group: '业务权限', assignable: true },
  { id: 'users:read', name: '查看用户', description: '搜索和查看用户账号、角色与状态', group: '用户管理', assignable: false },
  { id: 'roles:write', name: '管理角色', description: '创建、编辑与删除角色并分配权限', group: '角色权限', assignable: false, super_admin: true },
  { id: 'settings:write', name: '修改基础设置', description: '修改品牌、安全与账号策略', group: '系统管理', assignable: false, super_admin: true },
  { id: 'monitor:read', name: '查看运行监控', description: '查看实例监控', group: '系统管理', assignable: false, super_admin: true },
  { id: 'menus:write', name: '管理菜单', description: '调整工作空间菜单的顺序、分组与可见性', group: '角色权限', assignable: false },
  { id: 'files:access', name: '使用文件管理', description: '访问文件管理页面并上传、下载文件', group: '业务权限', assignable: true },
];

const rolesPayload = () => ({
  items: [
    { id: 'super_admin', code: 'SUPER_ADMIN', name: '超级管理员', description: '系统内置超级管理员', sort: 0, enabled: true, version: 4, builtin: true, permissions: ['roles:write'], user_count: 1, realm: 'administrator', data_scope: 'all', menu_ids: [], action_ids: [], operation_ids: [], created_at: 1, updated_at: 1, authorization_initialized: true },
    { id: 'ops-admin', code: 'OPS_ADMIN', name: '内容运营', description: '内容运营与用户查看', sort: 2, enabled: true, version: 4, builtin: false, permissions: ['users:read'], user_count: 2, realm: 'administrator', data_scope: 'self', menu_ids: ['n-users'], action_ids: [], operation_ids: ['listUsers'], created_at: 2, updated_at: 2, authorization_initialized: true },
    { id: 'user', code: 'USER', name: '用户', description: '', sort: 1, enabled: true, version: 4, builtin: true, permissions: ['files:access'], user_count: 5, realm: 'user', data_scope: 'self', menu_ids: [], action_ids: [], operation_ids: [], created_at: 1, updated_at: 1, authorization_initialized: true },
    { id: 'recorder', code: 'RECORDER', name: '记录员', description: '记录与导出笔记', sort: 3, enabled: true, version: 4, builtin: false, permissions: ['notes:access'], user_count: 3, realm: 'user', data_scope: 'custom', department_ids: ['d1'], menu_ids: ['n-notes'], action_ids: ['n-act-notes'], operation_ids: ['listNotes'], created_at: 3, updated_at: 3, authorization_initialized: true },
    { id: 'archived', code: 'ARCHIVED', name: '归档角色', description: '暂停使用', sort: 4, enabled: false, version: 2, builtin: false, permissions: [], user_count: 0, realm: 'user', data_scope: 'self', menu_ids: [], action_ids: [], operation_ids: [], created_at: 4, updated_at: 4, authorization_initialized: true },
  ],
  permissions,
});

const menuConfig = () => ({
  version: 3,
  items: [],
  pages: [],
  sections: [
    { id: 'sec-user', surfaces: ['user'], name: '业务', sort: 0, visible: true, show_title: true },
    { id: 'sec-admin', surfaces: ['administrator'], name: '后台', sort: 0, visible: true, show_title: true },
  ],
  nodes: [
    { id: 'n-notes', section_id: 'sec-user', type: 'page', label: '我的笔记', route_id: 'notes', icon: 'NotebookPen', sort: 0, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, permission: 'notes:access', surfaces: ['user', 'administrator'] },
    // The real tree carries one action per grantable operation of the page,
    // including the administrator-realm variants of the shared notes page.
    { id: 'op:listNotes', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '浏览笔记', icon: '', sort: 0, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['listNotes'], disabled: false, permission: 'notes:access', surfaces: ['user', 'administrator'] },
    { id: 'op:createNote', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '创建笔记', icon: '', sort: 1, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['createNote'], disabled: false, permission: 'notes:create', surfaces: ['user', 'administrator'] },
    { id: 'op:adminCreateNote', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '创建笔记', icon: '', sort: 2, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['adminCreateNote'], disabled: false, permission: 'notes:create', surfaces: ['user', 'administrator'] },
    { id: 'op:updateNote', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '编辑笔记', icon: '', sort: 3, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['updateNote'], disabled: false, permission: 'notes:update', surfaces: ['user', 'administrator'] },
    { id: 'op:deleteNote', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '删除笔记', icon: '', sort: 4, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['deleteNote'], disabled: false, permission: 'notes:delete', surfaces: ['user', 'administrator'] },
    { id: 'n-act-notes', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '导出笔记动作', icon: '', sort: 0, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['listNotes'], disabled: false, permission: 'notes:delete', surfaces: ['user'] },
    { id: 'n-act-notes-2', section_id: 'sec-user', parent_id: 'n-notes', type: 'action', label: '导出笔记动作', icon: '', sort: 1, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: ['listNotes'], disabled: false, permission: 'notes:delete', surfaces: ['user'] },
    { id: 'n-dir', section_id: 'sec-user', type: 'directory', label: '组织目录', icon: 'Network', sort: 1, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, surfaces: ['user'] },
    { id: 'n-child', section_id: 'sec-user', parent_id: 'n-dir', type: 'page', label: '子页面', icon: 'FileText', sort: 0, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, permission: 'files:access', surfaces: ['user'] },
    { id: 'n-users', section_id: 'sec-admin', type: 'page', route_id: 'users', label: '用户列表', icon: 'UserRound', sort: 0, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, permission: 'users:read', surfaces: ['administrator'] },
    { id: 'administration', section_id: 'sec-admin', type: 'directory', label: '', icon: 'Users', sort: 1, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, surfaces: ['administrator'] },
    { id: 'n-unnamed-files', section_id: 'sec-user', type: 'page', label: '', route_id: 'overview', icon: 'FolderOpen', sort: 2, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, permission: 'files:access', surfaces: ['user'] },
    { id: 'n-raw', section_id: 'sec-user', type: 'page', label: '', icon: 'Circle', sort: 3, visible: true, open_mode: 'same_tab', badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false, surfaces: ['user'] },
  ],
});

function metadata(permissions: string[]) {
  return { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions } } as unknown as Bootstrap;
}

function mount(metadata: Bootstrap, web: Record<string, unknown>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MessageProvider>
        <AdminRolesPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

const baseWeb = (extra: Record<string, unknown> = {}) => ({ apiOperations: vi.fn().mockResolvedValue({ items: [] }), roles: vi.fn().mockResolvedValue(rolesPayload()), menuConfig: vi.fn().mockImplementation(menuConfig), listDepartments: vi.fn().mockImplementation(departmentsPayload), ...extra });

async function openEditor(action: string) {
  await userEvent.click(await screen.findByRole('button', { name: action }));
  // Copies open the create editor: only edits reuse the source role object.
  return screen.getByRole('dialog', { name: action.startsWith('分配权限 ') ? `分配权限：${action.slice(5)}` : action.startsWith('编辑角色 ') ? '编辑角色' : '新建角色' });
}

// Saving a role without page grants asks for confirmation; the dialog renders
// in a portal, so the follow-up click queries the whole document.
async function submitEditor(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole('button', { name: /^保存(?:权限)?$/ }));
  const confirm = within(document.body).queryByRole('button', { name: '仍然保存' });
  if (confirm) await userEvent.click(confirm);
}

// The advanced authorization tab carries raw API and permission-point grants.
async function chooseScope(dialog: HTMLElement, label: string) {
  await userEvent.click(within(dialog).getByRole('combobox', { name: '数据范围' }));
  await userEvent.click(screen.getByRole('option', { name: label }));
}

async function openAdvanced(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole('tab', { name: '高级授权' }));
  return within(dialog).getByRole('group', { name: '权限点' });
}

it('lists all roles together and shows member counts per role', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  expect(await screen.findByText('记录员')).toBeVisible();
  expect(screen.getByText('内容运营')).toBeVisible();
  expect(screen.getByText('超级管理员')).toBeVisible();
  expect(screen.getByText('全部')).toBeVisible();
  expect(screen.getByText('自定义 · 1 个部门')).toBeVisible();
  expect(screen.getByRole('row', { name: /内容运营/ })).toHaveTextContent('2');
});

it('keeps menu and dictionary grants selectable while super-only points stay locked in the advanced catalogue', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'ops-admin', version: 4, builtin: false, permissions: ['menus:write'], user_count: 0, realm: 'administrator', menu_ids: [], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  expect(within(dialog).queryByLabelText('角色名称')).toBeNull();
  const points = await openAdvanced(dialog);
  await userEvent.click(within(points).getByRole('checkbox', { name: '管理菜单' }));
  expect(within(points).getByRole('checkbox', { name: '查看用户' })).toBeEnabled();
  expect(within(points).queryByRole('checkbox', { name: '管理角色' })).toBeNull();
  expect(within(points).queryByRole('checkbox', { name: '修改基础设置' })).toBeNull();
  expect(within(points).getAllByText('仅超级管理员', { exact: true })).toHaveLength(3);
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ permissions: ['menus:write'] })));
});

it('allows business and management permissions in the same role', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  const points = await openAdvanced(dialog);
  expect(within(points).getByRole('checkbox', { name: '使用文件管理' })).toBeEnabled();
  expect(within(points).getByRole('checkbox', { name: '管理菜单' })).toBeEnabled();
  expect(within(points).getByRole('checkbox', { name: '查看用户' })).toBeEnabled();
  expect(within(points).getAllByText('仅超级管理员', { exact: true })).toHaveLength(3);
});

it('renders the matrix grouped by catalogue group with action-point descriptions', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  const points = await openAdvanced(dialog);
  // Group headings come from the catalogue projection and translate both ways.
  expect(within(points).getByText('业务权限')).toBeVisible();
  expect(within(points).getByText('用户管理')).toBeVisible();
  // Newly added assignable action points stay selectable and keep descriptions.
  expect(within(points).getByRole('checkbox', { name: '创建笔记' })).toBeEnabled();
  expect(within(points).getByText('新建个人笔记')).toBeVisible();
  expect(within(points).getByText('搜索和查看用户账号、角色与状态')).toBeVisible();
});

it('saves an untouched editor with empty authorization arrays instead of an all-access backdoor', async () => {
  const createRole = vi.fn().mockResolvedValue({ id: 'empty', name: '空授权', version: 4, builtin: false, permissions: [], user_count: 0, realm: 'user', menu_ids: [], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ createRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('新建角色');
  await userEvent.type(within(dialog).getByLabelText('角色名称'), '空授权');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(createRole).toHaveBeenCalledWith(expect.objectContaining({
    name: '空授权', permissions: [], realm: 'user', menu_ids: [], action_ids: [], operation_ids: [],
  })));
});

it('authorizes menu trees per realm surface where directories aggregate their descendants', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'menu-role', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: ['n-dir', 'n-child'], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  // Each region keeps its title and the selected menu count; rows carry no
  // surface badges — the tree is plain, like the menu editor.
  expect(within(dialog).getByRole('region', { name: '业务' })).toBeVisible();
  expect(within(dialog).getByRole('region', { name: '后台' })).toBeVisible();
  expect(within(dialog).queryByText('两端')).toBeNull();
  expect(within(dialog).getByRole('checkbox', { name: '我的笔记' })).not.toBeChecked();
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '组织目录' }));
  // Checking a directory selects the whole branch: the child page comes along.
  expect(within(dialog).getByRole('checkbox', { name: '子页面' })).toBeChecked();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ menu_ids: ['n-dir', 'n-child'] })));
});

it('completes the ancestor chain and shows the indeterminate state on partially granted directories', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'child-role', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: ['n-dir', 'n-child'], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  const directory = within(dialog).getByRole('checkbox', { name: '组织目录' });
  // The navigation projection only renders pages whose ancestors are granted,
  // so checking the child completes the chain upward.
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '子页面' }));
  expect(directory).toBeChecked();
  // Unchecking the child keeps the shared ancestor: the directory turns
  // partially granted until the branch is completed again.
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '子页面' }));
  expect(directory).toBePartiallyChecked();
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '子页面' }));
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ menu_ids: ['n-dir', 'n-child'] })));
});

it('collapses branches and locates nodes through search', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  // Collapsing the directory hides its subtree until expanded again.
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 组织目录' }));
  expect(within(dialog).queryByRole('checkbox', { name: '子页面' })).toBeNull();
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 组织目录' }));
  expect(within(dialog).getByRole('checkbox', { name: '子页面' })).toBeVisible();
  // Searching keeps matching nodes plus their ancestors and re-expands them.
  await userEvent.type(within(dialog).getByLabelText('搜索菜单或按钮'), '笔记');
  expect(within(dialog).getByRole('checkbox', { name: '我的笔记' })).toBeVisible();
  expect(within(dialog).queryByRole('checkbox', { name: '组织目录' })).toBeNull();
  await userEvent.clear(within(dialog).getByLabelText('搜索菜单或按钮'));
  expect(within(dialog).getByRole('checkbox', { name: '组织目录' })).toBeVisible();
});

it('locates unnamed menu nodes through the navigation display fallback', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'fallback', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: ['n-unnamed-files', 'n-raw'], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  // An unnamed page node resolves its label from the registered route...
  const unnamed = within(dialog).getByRole('checkbox', { name: '工作台概览' });
  // ...a seeded directory resolves its localized title instead of leaking the raw id...
  expect(within(dialog).getByRole('checkbox', { name: '超级管理员' })).toBeVisible();
  // ...and a page without any route falls back to its raw id.
  const raw = within(dialog).getByRole('checkbox', { name: 'n-raw' });
  await userEvent.click(unnamed);
  await userEvent.click(raw);
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ menu_ids: ['n-unnamed-files', 'n-raw'] })));
});

it('echoes saved menu authorization through the same tree when editing', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'recorder', name: '记录员', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: ['n-dir', 'n-child'], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const editDialog = await openEditor('分配权限 记录员');
  // The recorder fixture carries the notes page (not the directory branch).
  expect(within(editDialog).getByRole('checkbox', { name: '我的笔记' })).toBeChecked();
  expect(within(editDialog).getByRole('checkbox', { name: '组织目录' })).not.toBeChecked();
});

it('copies a role into a prefilled create editor with its grants', async () => {
  const createRole = vi.fn().mockResolvedValue({ id: 'copy', name: '记录员 副本', version: 4, builtin: false, permissions: ['notes:access'], user_count: 0, realm: 'user', menu_ids: ['n-notes'], action_ids: [], operation_ids: ['listNotes'], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ createRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('复制角色 记录员');
  expect(within(dialog).getByLabelText('角色名称')).toHaveValue('记录员 副本');
  expect(within(dialog).queryByRole('tab', { name: '高级授权' })).toBeNull();
  await submitEditor(dialog);
  // Copies keep the stored authorization exactly; profile saves do not derive grants.
  await vi.waitFor(() => expect(createRole).toHaveBeenCalledWith(expect.objectContaining({
    name: '记录员 副本', permissions: ['notes:access'], menu_ids: ['n-notes'], action_ids: ['n-act-notes'], operation_ids: ['listNotes'], realm: 'user',
  })));
});

it('authorizes page actions grouped by label with their permission point and linked operations', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'act-role', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: [], action_ids: ['n-act-notes', 'n-act-notes-2'], operation_ids: ['listNotes'], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  // Button groups stay behind their page's disclosure until asked for.
  expect(within(dialog).queryByRole('checkbox', { name: '导出笔记动作' })).toBeNull();
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 我的笔记' }));
  const action = within(dialog).getByRole('checkbox', { name: '导出笔记动作' });
  // Same-label derived buttons collapse into one grouped row; the owning
  // point and linked operations ride the tooltip instead of a second line.
  expect(within(dialog).getByTitle(/notes:delete · listNotes/)).toBeVisible();
  // Same-label derived buttons collapse into one grouped row; the ×2 badge
  // lives inside the group's own label, which also carries the hint tooltip.
  expect(within(within(dialog).getByTitle(/notes:delete · listNotes/)).getByText('×2')).toBeVisible();
  expect(action).toBeEnabled();
  await userEvent.click(action);
  // The implied points of the selection render as badges next to the page.
  expect(within(dialog).getByTitle('notes:delete')).toBeVisible();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({
    action_ids: ['n-act-notes', 'n-act-notes-2'], operation_ids: ['listNotes'],
    permissions: expect.arrayContaining(['notes:access', 'notes:delete']),
  })));
});

it('grants APIs from the page surfaces regardless of role category', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'api-role', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: [], action_ids: [], operation_ids: ['listNotes'], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 我的笔记' }));
  // Administrator-realm operations never surface for a user-realm role, while
  // the page's own operations stay selectable; super-admin catalogue entries
  // are filtered out entirely.
  expect(within(dialog).queryByRole('checkbox', { name: 'adminFileAccess' })).toBeNull();
  const listFiles = within(dialog).getByRole('checkbox', { name: 'listNotes' });
  expect(listFiles).toBeEnabled();
  await userEvent.click(listFiles);
  await submitEditor(dialog);
  // The operation's own permission point merges into the saved union.
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ operation_ids: ['listNotes'], permissions: ['notes:access'] })));
});

it('selects read APIs for a page and preserves independent API grants when its menu is unchecked', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 我的笔记' }));
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '我的笔记' }));
  expect(within(dialog).getByRole('checkbox', { name: '创建笔记' })).not.toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'listNotes' })).toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'adminListNotes' })).not.toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'createNote' })).not.toBeChecked();
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '我的笔记' }));
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ menu_ids: [], action_ids: [], operation_ids: ['listNotes', 'notesListFiles', 'notesFileUploadPolicy', 'notesMultipartUpload'] })));
});

it('grants management read APIs when a user-category role selects the users page', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '用户列表' }));
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ permissions: expect.arrayContaining(['users:read']), operation_ids: expect.arrayContaining(['listUsers']) })));
});

it('hides write actions from operators without roles:write while the editor stays readable', async () => {
  mount(metadata(['roles:read']), baseWeb());
  expect(await screen.findByText('记录员')).toBeVisible();
  expect(screen.queryByRole('button', { name: '新建角色' })).toBeNull();
  expect(screen.queryByRole('button', { name: '删除角色 记录员' })).toBeNull();
  expect(await screen.findByText('内容运营')).toBeVisible();
  expect(screen.queryByRole('button', { name: '编辑角色 内容运营' })).toBeNull();
});

const departmentsPayload = () => ({
  items: [
    { id: 'd1', code: 'RD', name: '研发部', sort: 0, enabled: true, description: '', leader_name: '', member_count: 1, created_at: 1, updated_at: 1 },
    { id: 'd3', code: 'RD-FE', name: '前端组', parent_id: 'd1', sort: 0, enabled: true, description: '', leader_name: '', member_count: 1, created_at: 3, updated_at: 3 },
    { id: 'd4', code: 'ARCH', name: '归档组', parent_id: 'd1', sort: 1, enabled: false, description: '', leader_name: '', member_count: 0, created_at: 4, updated_at: 4 },
    { id: 'd5', code: 'OLD', name: '旧部门', sort: 1, enabled: false, description: '', leader_name: '', member_count: 0, created_at: 5, updated_at: 5 },
  ],
  total: 4,
});

it('exposes the five user data scopes with a department tree for the custom scope', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'scoped', version: 4, builtin: false, permissions: [], user_count: 0, data_scope: 'custom', department_ids: ['d3'], menu_ids: [], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole, listDepartments: vi.fn().mockResolvedValue(departmentsPayload()) }));
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 归档角色');
  const scope = within(dialog).getByLabelText('数据范围');
  expect(scope).toHaveTextContent('仅本人');
  await userEvent.click(scope);
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['全部', '本部门及以下', '本部门', '仅本人', '自定义']);
  await userEvent.keyboard('{Escape}');
  // The department tree only opens for the custom scope.
  expect(within(dialog).queryByRole('group', { name: '自定义部门范围' })).toBeNull();
  await chooseScope(dialog, '自定义');
  const tree = within(dialog).getByRole('group', { name: '自定义部门范围' });
  await userEvent.click(within(tree).getByRole('checkbox', { name: '前端组' }));
  expect(within(tree).getByRole('checkbox', { name: '研发部' })).not.toBeChecked();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ data_scope: 'custom', department_ids: ['d3'] })));
});

it('allows management roles to configure their data scope', async () => {
  const updateRole = vi.fn().mockResolvedValue({ id: 'ops2', version: 4, builtin: false, permissions: ['users:read'], user_count: 0, realm: 'administrator', data_scope: 'self', department_ids: [], menu_ids: [], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole, listDepartments: vi.fn() }));
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 内容运营');
  expect(within(dialog).getByLabelText('数据范围')).toHaveTextContent('仅本人');
  expect(within(dialog).queryByRole('group', { name: '自定义部门范围' })).toBeNull();
  await chooseScope(dialog, '本部门');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('ops-admin', expect.objectContaining({ permissions: ['users:read'], data_scope: 'dept' })));
});

it('floats department lookup errors while keeping the role draft and department region mounted', async () => {
  const listDepartments = vi.fn().mockRejectedValueOnce(new Error('部门服务不可用')).mockImplementation(departmentsPayload);
  mount(metadata(['roles:write']), baseWeb({ listDepartments }));
  const dialog = await openEditor('编辑角色 记录员');
  const name = within(dialog).getByLabelText('角色名称');
  await userEvent.type(name, '-draft');
  const group = within(dialog).getByRole('group', { name: '自定义部门范围' });
  const error = await within(dialog).findByText('部门服务不可用');
  expect(error.closest('form')).toBeNull();
  expect(group).toHaveClass('min-h-9');
  await userEvent.click(within(dialog).getByRole('button', { name: '重试' }));
  expect(await within(group).findByRole('checkbox', { name: '研发部' })).toBeChecked();
  expect(within(dialog).getByRole('group', { name: '自定义部门范围' })).toBe(group);
  expect(name).toHaveValue('记录员-draft');
});

it('echoes a saved custom scope with its department selection when editing', async () => {
  const payload = rolesPayload();
  const recorder = payload.items.find(item => item.id === 'recorder')!;
  (recorder as Record<string, unknown>).data_scope = 'custom';
  (recorder as Record<string, unknown>).department_ids = ['d3'];
  const roles = vi.fn().mockResolvedValue(payload);
  const updateRole = vi.fn().mockResolvedValue({ ...recorder, data_scope: 'self', department_ids: [] });
  mount(metadata(['roles:read', 'roles:write']), { roles, updateRole, listDepartments: vi.fn().mockResolvedValue(departmentsPayload()), menuConfig: vi.fn().mockImplementation(menuConfig) });
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 记录员');
  expect(within(dialog).getByLabelText('数据范围')).toHaveTextContent('自定义');
  expect(within(dialog).getByRole('checkbox', { name: '前端组' })).toBeChecked();
  // Switching away from custom empties the department selection in the payload.
  await chooseScope(dialog, '仅本人');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('recorder', expect.objectContaining({ data_scope: 'self', department_ids: [] })));
});

it('hides stopped unassigned departments while keeping an assigned stopped scope removable', async () => {
  const payload = rolesPayload();
  const recorder = payload.items.find(item => item.id === 'recorder')!;
  (recorder as Record<string, unknown>).data_scope = 'custom';
  (recorder as Record<string, unknown>).department_ids = ['d4'];
  const roles = vi.fn().mockResolvedValue(payload);
  const updateRole = vi.fn().mockResolvedValue({ ...recorder, department_ids: [] });
  mount(metadata(['roles:read', 'roles:write']), { roles, updateRole, listDepartments: vi.fn().mockResolvedValue(departmentsPayload()), menuConfig: vi.fn().mockImplementation(menuConfig) });
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 记录员');
  const tree = within(dialog).getByRole('group', { name: '自定义部门范围' });
  const stopped = within(tree).getByRole('checkbox', { name: '归档组' });
  expect(stopped).toBeChecked();
  expect(stopped).not.toBeDisabled();
  expect(within(tree).queryByRole('checkbox', { name: '旧部门' })).toBeNull();
  expect(within(tree).getByRole('checkbox', { name: '前端组' })).not.toBeChecked();
  // Unchecking the stopped scope removes the option so it cannot be re-added.
  await userEvent.click(stopped);
  expect(within(tree).queryByRole('checkbox', { name: '归档组' })).toBeNull();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('recorder', expect.objectContaining({ data_scope: 'custom', department_ids: [] })));
});

it('drops dependent buttons when an API operation is unchecked instead of failing silently at save', async () => {
  // Unchecking createNote used to leave the 新建 button checked in the tree
  // while the submit filters dropped it (and its implied point) silently.
  const updateRole = vi.fn().mockResolvedValue({ id: 'x', name: '运营', version: 4, builtin: false, permissions: [], user_count: 0, menu_ids: [], action_ids: [], operation_ids: [], authorization_initialized: true });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '我的笔记' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 我的笔记' }));
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '创建笔记' }));
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'createNote' }));
  // The dependent button group unchecks itself in the tree with the operation.
  expect(within(dialog).getByRole('checkbox', { name: '创建笔记' })).not.toBeChecked();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalled());
  const input = updateRole.mock.calls[0][1] as Record<string, string[]>;
  expect(input.operation_ids).not.toContain('createNote');
  expect(input.action_ids).not.toContain('op:createNote');
  // The administrator API remains separately selected; its button is independent.
  expect(input.action_ids).not.toContain('op:adminCreateNote');
  // Explicit permission points remain independent of API grants.
  expect(input.permissions).toContain('notes:create');
  // The untouched grants survive the prune.
  expect(input.operation_ids).toContain('listNotes');
  expect(input.permissions).toContain('notes:access');
});

it('does not open an empty permission editor before the role catalogue loads', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ roles: () => new Promise(() => {}) }));
  const create = screen.getByRole('button', { name: '新建角色' });
  expect(create).toBeDisabled();
  await userEvent.click(create);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps create disabled on initial role catalogue failure until a successful retry', async () => {
  const roles = vi.fn().mockRejectedValueOnce(new Error('角色目录失败')).mockResolvedValue(rolesPayload());
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ roles }));
  await screen.findByText('角色目录失败');
  expect(screen.getByRole('button', { name: '新建角色' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText('记录员');
  expect(screen.getByRole('button', { name: '新建角色' })).toBeEnabled();
});

it('lets the builtin user role choose its data scope and lets a copy start from it without a create version', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  const createRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole, createRole }));
  const edit = await openEditor('编辑角色 用户');
  expect(within(edit).getByRole('combobox', { name: '数据范围' })).toBeEnabled();
  expect(within(edit).getByText('该角色是公开注册账号的默认角色；放宽数据范围会让注册成员看到所选范围内的资源。')).toBeVisible();
  await chooseScope(edit, '全部');
  await submitEditor(edit);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('user', expect.objectContaining({ data_scope: 'all', department_ids: [] })));
  await userEvent.click(within(edit).getByRole('button', { name: '取消' }));
  await userEvent.click(screen.getByRole('button', { name: '复制角色 用户' }));
  const copy = screen.getByRole('dialog', { name: '新建角色' });
  expect(within(copy).getByRole('combobox', { name: '数据范围' })).toBeEnabled();
  await chooseScope(copy, '全部');
  await submitEditor(copy);
  await vi.waitFor(() => expect(createRole).toHaveBeenCalled());
  expect(createRole.mock.calls[0][0]).not.toHaveProperty('version');
  expect(createRole.mock.calls[0][0]).toMatchObject({ data_scope: 'all', department_ids: [] });
});

it('preserves a conflicting role draft until an explicit confirmed refresh and never replays it', async () => {
  const payload = rolesPayload();
  const roles = vi.fn().mockResolvedValue(payload);
  const updateRole = vi.fn().mockRejectedValueOnce(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试')).mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ roles, updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 记录员');
  await userEvent.clear(within(dialog).getByLabelText('角色名称'));
  await userEvent.type(within(dialog).getByLabelText('角色名称'), '未保存草稿');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('recorder', expect.objectContaining({ version: 4, name: '未保存草稿' })));
  expect(within(dialog).getByLabelText('角色名称')).toHaveValue('未保存草稿');
  expect(within(dialog).getByRole('button', { name: /^保存(?:权限)?$/ })).toBeDisabled();
  await userEvent.click(within(dialog).getByRole('button', { name: '刷新角色并重新确认' }));
  let confirm = screen.getByRole('alertdialog', { name: '刷新角色并重新确认' });
  await userEvent.click(within(confirm).getByRole('button', { name: '保留草稿' }));
  expect(within(dialog).getByLabelText('角色名称')).toHaveValue('未保存草稿');
  roles.mockResolvedValue({ ...payload, items: payload.items.map(role => role.id === 'recorder' ? { ...role, name: '最新记录员', version: 9 } : role) });
  await userEvent.click(within(dialog).getByRole('button', { name: '刷新角色并重新确认' }));
  confirm = screen.getByRole('alertdialog', { name: '刷新角色并重新确认' });
  await userEvent.click(within(confirm).getByRole('button', { name: '确认刷新' }));
  await vi.waitFor(() => expect(within(dialog).getByLabelText('角色名称')).toHaveValue('最新记录员'));
  expect(updateRole).toHaveBeenCalledTimes(1);
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenLastCalledWith('recorder', expect.objectContaining({ version: 9, name: '最新记录员' })));
});

it('revokes a derived permission and its API while preserving an unrelated API-only grant', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  const apiOperations = vi.fn().mockResolvedValue({ items: [
    { operation_id: 'listFiles', method: 'GET', path: '/api/v1/files', summary: 'listFiles', tags: [], permissions: ['files:access'], permission_mode: 'all', csrf: false, super_admin: false, grantable: true },
    { operation_id: 'listUsers', method: 'GET', path: '/api/v1/admin/users', summary: 'listUsers', tags: [], realm: 'administrator', permissions: ['users:read'], permission_mode: 'all', csrf: false, super_admin: false, grantable: true },
  ] });
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole, apiOperations }));
  await screen.findByText('记录员');
  const dialog = await openEditor('分配权限 归档角色');
  const points = await openAdvanced(dialog);
  await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'listFiles' }));
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'listUsers' }));
  expect(within(points).getByRole('checkbox', { name: '查看用户' })).toBeChecked();
  await userEvent.click(within(points).getByRole('checkbox', { name: '查看用户' }));
  expect(within(dialog).getByRole('checkbox', { name: 'listUsers' })).not.toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'listFiles' })).toBeChecked();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ permissions: ['files:access'], operation_ids: ['listFiles'], menu_ids: [], action_ids: [] })));
});

it('asks for confirmation before saving a role without page grants and keeps the draft on cancel', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  const dialog = await openEditor('分配权限 归档角色');
  const points = await openAdvanced(dialog);
  await userEvent.click(within(points).getByRole('checkbox', { name: '使用文件管理' }));
  await userEvent.click(within(dialog).getByRole('button', { name: /^保存(?:权限)?$/ }));
  // The portal dialog names the consequence and the cancel path keeps the draft.
  expect(await within(document.body).findByText('保存无页面授权的角色？')).toBeVisible();
  await userEvent.click(within(document.body).getByRole('button', { name: '返回编辑' }));
  expect(updateRole).not.toHaveBeenCalled();
  expect(within(points).getByRole('checkbox', { name: '使用文件管理' })).toBeChecked();
  // Confirming the parked state goes through.
  await userEvent.click(within(dialog).getByRole('button', { name: /^保存(?:权限)?$/ }));
  await userEvent.click(within(document.body).getByRole('button', { name: '仍然保存' }));
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalled());
});

it('confirms a profile disable once without reopening authorization', async () => {
  const payload = rolesPayload();
  payload.items = payload.items.map(role => role.id === 'recorder' ? { ...role, menu_ids: [], action_ids: [], operation_ids: [] } : role);
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ roles: vi.fn().mockResolvedValue(payload), updateRole }));
  const editor = await openEditor('编辑角色 记录员');
  await userEvent.click(within(editor).getByRole('switch', { name: '角色状态' }));
  await userEvent.click(within(editor).getByRole('button', { name: /^保存(?:权限)?$/ }));
  const disable = screen.getByRole('alertdialog', { name: '停用角色' });
  expect(updateRole).not.toHaveBeenCalled();
  await userEvent.click(within(disable).getByRole('button', { name: '确认停用' }));
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledExactlyOnceWith('recorder', expect.objectContaining({ enabled: false, version: 4 })));
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('filters the role catalogue by name/code/description and status', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  await screen.findByText('记录员');
  const search = screen.getByPlaceholderText('搜索角色名称 / 编码');
  await userEvent.type(search, 'ARCHIVED');
  expect(screen.queryByText('记录员')).toBeNull();
  expect(screen.getByText('归档角色')).toBeVisible();
  await userEvent.clear(search);
  await userEvent.click(screen.getByLabelText('筛选角色状态'));
  await userEvent.click(screen.getByRole('option', { name: '已停用' }));
  expect(screen.getByText('归档角色')).toBeVisible();
  expect(screen.queryByText('记录员')).toBeNull();
});

it('edits catalog metadata and confirms a versioned disable from the row', async () => {
  const updateRole = vi.fn().mockImplementation((id: string, input: Record<string, unknown>) => Promise.resolve({ ...input, id, builtin: false }));
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  const dialog = await openEditor('编辑角色 记录员');
  expect(within(dialog).getByLabelText('角色编码')).toHaveValue('RECORDER');
  expect(within(dialog).getByLabelText('角色说明')).toHaveValue('记录与导出笔记');
  await userEvent.clear(within(dialog).getByLabelText('角色编码'));
  await userEvent.type(within(dialog).getByLabelText('角色编码'), 'recorder2');
  await userEvent.clear(within(dialog).getByLabelText('角色说明'));
  await userEvent.type(within(dialog).getByLabelText('角色说明'), '审计记录');
  await userEvent.clear(within(dialog).getByLabelText('排序'));
  await userEvent.type(within(dialog).getByLabelText('排序'), '9');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('recorder', expect.objectContaining({
    code: 'RECORDER2', description: '审计记录', sort: 9, enabled: true, version: 4,
  })));
  const row = screen.getByRole('row', { name: /记录员/ });
  await userEvent.click(within(row).getByRole('switch', { name: '点击停用角色 记录员' }));
  const confirm = await screen.findByRole('alertdialog', { name: '停用角色' });
  expect(within(confirm).getByText('停用角色「记录员」后，该角色不再提供权限，3 位成员的登录会话将失效；角色配置与成员关系会保留。')).toBeVisible();
  await userEvent.click(within(confirm).getByRole('button', { name: '确认停用' }));
  await vi.waitFor(() => expect(updateRole).toHaveBeenLastCalledWith('recorder', expect.objectContaining({
    enabled: false, code: 'RECORDER', version: 4, permissions: ['notes:access'],
  })));
});

it('edits the name and data scope without fetching or replacing authorization', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  const web = baseWeb({ updateRole, listDepartments: vi.fn().mockResolvedValue(departmentsPayload()) });
  mount(metadata(['roles:read', 'roles:write']), web);
  const dialog = await openEditor('编辑角色 记录员');
  expect(within(dialog).queryByRole('tab')).toBeNull();
  expect(within(dialog).getByRole('combobox', { name: '数据范围' })).toHaveTextContent('自定义');
  expect(web.menuConfig).not.toHaveBeenCalled();
  await userEvent.clear(within(dialog).getByLabelText('角色名称'));
  await userEvent.type(within(dialog).getByLabelText('角色名称'), '新记录员');
  await chooseScope(dialog, '本部门及以下');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledExactlyOnceWith('recorder', {
    name: '新记录员', code: 'RECORDER', description: '记录与导出笔记', sort: 3,
    enabled: true, permissions: ['notes:access'], version: 4, data_scope: 'dept_and_below', department_ids: [],
  }));
});

it('saves authorization without sending profile metadata and refreshes conflicts explicitly', async () => {
  const payload = rolesPayload();
  const roles = vi.fn().mockResolvedValue(payload);
  const updateRole = vi.fn().mockRejectedValueOnce(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试')).mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ roles, updateRole }));
  const dialog = await openEditor('分配权限 记录员');
  expect(within(dialog).queryByLabelText('角色名称')).toBeNull();
  expect(within(dialog).queryByLabelText('角色编码')).toBeNull();
  expect(within(dialog).queryByRole('combobox', { name: '数据范围' })).toBeNull();
  await userEvent.click(within(dialog).getByRole('checkbox', { name: '用户列表' }));
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledTimes(1));
  const input = updateRole.mock.calls[0][1];
  expect(input).toMatchObject({ name: '记录员', version: 4, menu_ids: ['n-notes', 'n-users'] });
  for (const key of ['code', 'description', 'sort', 'enabled', 'realm', 'data_scope', 'department_ids']) expect(input).not.toHaveProperty(key);
  expect(within(dialog).getByRole('button', { name: '保存权限' })).toBeDisabled();
  expect(within(dialog).getByRole('checkbox', { name: '用户列表' })).toBeChecked();
  roles.mockResolvedValue({ ...payload, items: payload.items.map(role => role.id === 'recorder' ? { ...role, name: '已改名记录员', version: 9 } : role) });
  await userEvent.click(within(dialog).getByRole('button', { name: '刷新角色并重新确认' }));
  await userEvent.click(screen.getByRole('button', { name: '确认刷新' }));
  await vi.waitFor(() => expect(dialog).toHaveAccessibleName('分配权限：已改名记录员'));
  expect(updateRole).toHaveBeenCalledTimes(1);
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenLastCalledWith('recorder', expect.objectContaining({ name: '已改名记录员', version: 9 })));
  expect(updateRole.mock.lastCall![1]).not.toHaveProperty('data_scope');
});

it('allows renaming the builtin user role while its code and status stay fixed', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  const dialog = await openEditor('编辑角色 用户');
  expect(within(dialog).getByLabelText('角色名称')).toBeEnabled();
  expect(within(dialog).getByLabelText('角色编码')).toBeDisabled();
  expect(within(dialog).getByRole('switch', { name: '角色状态' })).toBeDisabled();
  await userEvent.clear(within(dialog).getByLabelText('角色名称'));
  await userEvent.type(within(dialog).getByLabelText('角色名称'), '普通成员');
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledExactlyOnceWith('user', expect.objectContaining({ name: '普通成员', version: 4, code: 'USER', enabled: true, data_scope: 'self' })));
});

it('does not save a localized default user label as a rename when editing other fields', async () => {
  setLocale('en');
  try {
    const updateRole = vi.fn().mockResolvedValue({});
    const payload = rolesPayload();
    payload.items.find(role => role.id === 'user')!.name = 'user';
    mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole, roles: vi.fn().mockResolvedValue(payload) }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit role User' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit role' });
    expect(within(dialog).getByLabelText('Role name')).toHaveValue('User');
    await userEvent.type(within(dialog).getByLabelText('Role description'), 'Default member');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('user', expect.objectContaining({ name: 'user', description: 'Default member' })));
  } finally { setLocale('zh-CN'); }
});

it('selects all available pages without write grants and clears every authorization set', async () => {
  const updateRole = vi.fn().mockResolvedValue({});
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('button', { name: '选择全部页面' }));
  expect(within(dialog).getByRole('checkbox', { name: '我的笔记' })).toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: '子页面' })).toBeChecked();
  await userEvent.click(within(dialog).getByRole('button', { name: '展开或收起 我的笔记' }));
  expect(within(dialog).getByRole('checkbox', { name: 'listNotes' })).toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'createNote' })).not.toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: '创建笔记' })).not.toBeChecked();
  await userEvent.click(within(dialog).getByRole('button', { name: '清空授权' }));
  expect(within(dialog).getByRole('checkbox', { name: '我的笔记' })).not.toBeChecked();
  expect(within(dialog).getByRole('checkbox', { name: 'listNotes' })).not.toBeChecked();
  await submitEditor(dialog);
  await vi.waitFor(() => expect(updateRole).toHaveBeenCalledWith('archived', expect.objectContaining({ permissions: [], menu_ids: [], action_ids: [], operation_ids: [] })));
});

it('reveals a search match inside a collapsed branch without losing collapse preferences', async () => {
  mount(metadata(['roles:read', 'roles:write']), baseWeb());
  const dialog = await openEditor('分配权限 归档角色');
  await userEvent.click(within(dialog).getByRole('button', { name: '全部折叠' }));
  expect(within(dialog).queryByRole('checkbox', { name: '子页面' })).toBeNull();
  const search = within(dialog).getByLabelText('搜索菜单或按钮');
  await userEvent.type(search, '子页面');
  expect(within(dialog).getByRole('checkbox', { name: '组织目录' })).toBeVisible();
  expect(within(dialog).getByRole('checkbox', { name: '子页面' })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: '展开或收起 组织目录' })).toHaveAttribute('aria-expanded', 'true');
  await userEvent.clear(search);
  expect(within(dialog).queryByRole('checkbox', { name: '子页面' })).toBeNull();
});

it('uses consistent switches and selects all roles except super administrator for guarded bulk deletion', async () => {
  const deleteRole = vi.fn().mockResolvedValue({ success: true });
  const updateRole = vi.fn();
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ deleteRole, updateRole }));
  await screen.findByText('记录员');
  expect(screen.getByRole('switch', { name: '点击停用角色 超级管理员' })).toBeDisabled();
  expect(screen.getByRole('switch', { name: '点击停用角色 用户' })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: '选择角色 超级管理员' })).toBeDisabled();
  await userEvent.click(screen.getByRole('checkbox', { name: '选择本页角色' }));
  await userEvent.click(screen.getByRole('button', { name: '删除选中项' }));
  const dialog = screen.getByRole('dialog', { name: '批量删除角色' });
  await userEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
  expect(await within(dialog).findByText('成功 1 项，跳过 3 项，失败 0 项。')).toBeVisible();
  expect(deleteRole).toHaveBeenCalledExactlyOnceWith('archived');
  expect(updateRole).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.getByRole('checkbox', { name: '选择角色 用户' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '选择角色 归档角色' })).not.toBeChecked();
});

it('bulk status updates retain versions and keep conflicts selected without retrying', async () => {
  const updateRole = vi.fn().mockImplementation((id: string) => id === 'recorder' ? Promise.reject(new AppError('ENTITY_CONFLICT', '记录已被修改，请刷新后重试')) : Promise.resolve({}));
  mount(metadata(['roles:read', 'roles:write']), baseWeb({ updateRole }));
  await screen.findByText('记录员');
  await userEvent.click(screen.getByRole('checkbox', { name: '选择角色 内容运营' }));
  await userEvent.click(screen.getByRole('checkbox', { name: '选择角色 记录员' }));
  await userEvent.click(screen.getByRole('button', { name: '批量停用' }));
  const dialog = screen.getByRole('dialog', { name: '批量停用角色' });
  await userEvent.click(within(dialog).getByRole('button', { name: '确认停用' }));
  expect(await within(dialog).findByText('成功 1 项，跳过 0 项，失败 1 项。')).toBeVisible();
  expect(updateRole).toHaveBeenCalledTimes(2);
  expect(updateRole).toHaveBeenCalledWith('recorder', expect.objectContaining({ enabled: false, version: 4, operation_ids: ['listNotes'], department_ids: ['d1'] }));
  await userEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.getByRole('checkbox', { name: '选择角色 记录员' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '选择角色 内容运营' })).not.toBeChecked();
  await userEvent.type(screen.getByLabelText('搜索角色名称 / 编码'), '记录');
  expect(screen.getByRole('checkbox', { name: '选择角色 记录员' })).not.toBeChecked();
});
