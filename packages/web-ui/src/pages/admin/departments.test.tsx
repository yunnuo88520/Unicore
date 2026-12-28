// Author: yunnuo <ymz@ebox.vip>
// Description: Department master-detail console: tree selection/counts, profile edits, status guards and child-table actions.
import { grantUI } from '../../test-authorization';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { MessageProvider } from '@unicore/ui';
import { AppError } from '@unicore/sdk';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { AdminDepartmentsPage } from './departments';
import type { PageProps } from '../../router';

const departments = () => [
  { id: 'd1', code: 'HQ', name: '总部', sort: 0, enabled: true, description: '集团总部', leader_name: '张明', member_count: 6, created_at: 1, updated_at: 1 },
  { id: 'd2', code: 'RD', name: '研发中心', parent_id: 'd1', sort: 0, enabled: true, description: '', leader_name: '李思', member_count: 4, created_at: 2, updated_at: 2 },
  { id: 'd3', code: 'RD-BMC', name: 'BMC 开发部', parent_id: 'd2', sort: 0, enabled: true, description: '', leader_name: '王允', member_count: 2, created_at: 3, updated_at: 3 },
  { id: 'd4', code: 'OPS', name: '交付与运维部', parent_id: 'd1', sort: 1, enabled: false, description: '', leader_name: '', member_count: 0, created_at: 4, updated_at: 4 },
];

function metadata(permissions: string[]) {
  return { profile: 'web-platform', identity_realm: 'administrator', capabilities: {}, current_user: { id: 'admin-1', roles: ['super_admin'], permissions } } as unknown as Bootstrap;
}

function mount(metadata: Bootstrap, web: Record<string, unknown>) {
  web = { departmentLeaderOptions: vi.fn().mockResolvedValue({ items: [{ id: 'qa-owner', username: 'qa.owner', display_name: '赵倩', status: 'active' }], total: 1, page: 1, page_size: 20 }), ...web };
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cache}>
      <MessageProvider>
        <AdminDepartmentsPage {...({ client: { transport: 'http', web } as unknown as AppClient, metadata: grantUI(metadata) as Bootstrap, registry: {}, theme: 'light', setTheme: () => {}, refresh: () => {} } as unknown as PageProps)} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  return cache;
}

async function treePanel() {
  await screen.findByText('组织部门');
  return screen.getByText('组织部门').closest('section')!;
}

function detailPanel(name: string) {
  return screen.getByRole('heading', { name }).closest('section')!;
}

function childTable() {
  return screen.getByRole('heading', { name: '下级部门' }).closest('section')!;
}

it('renders the organization tree, selected profile and direct-child table', async () => {
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }) });
  const tree = await treePanel();
  expect(within(tree).getByText('总部')).toBeVisible();
  expect(within(tree).getByText('6 人')).toBeVisible();
  expect(within(tree).getByText('已停用')).toBeVisible();
  expect(within(tree).getByText('4 个')).toBeVisible();
  const detail = detailPanel('总部');
  expect(within(detail).getByText('HQ')).toBeVisible();
  expect(within(detail).getByText('张明')).toBeVisible();
  expect(within(detail).getByText('6 人')).toBeVisible();
  expect(within(detail).getByText('顶级部门')).toBeVisible();
  expect(within(detail).getByText('集团总部')).toBeVisible();
  const children = childTable();
  expect(within(children).getByText('2 个直属下级')).toBeVisible();
  expect(within(children).getAllByRole('row')).toHaveLength(3);
  expect(within(children).getByRole('columnheader', { name: '部门编码' })).toBeVisible();
});

it('switches the profile and child table when a tree node or a child is selected', async () => {
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }) });
  const tree = await treePanel();
  await userEvent.click(within(tree).getByRole('button', { name: '研发中心' }));
  const detail = detailPanel('研发中心');
  expect(within(detail).getByText('总部 / 研发中心')).toBeVisible();
  expect(within(detail).getByText('RD')).toBeVisible();
  expect(within(detail).getByText('李思')).toBeVisible();
  expect(within(detail).getByText('4 人')).toBeVisible();
  const children = childTable();
  expect(within(children).getByText('BMC 开发部')).toBeVisible();
  expect(within(children).getAllByRole('row')).toHaveLength(2);
  await userEvent.click(within(children).getByRole('button', { name: '查看 BMC 开发部 的下级部门' }));
  expect(detailPanel('BMC 开发部')).toBeVisible();
});

it('filters the tree by name/code and expands or collapses all branches', async () => {
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }) });
  const tree = await treePanel();
  const search = within(tree).getByRole('textbox', { name: '搜索部门名称 / 编码' });
  await userEvent.type(search, '研发');
  expect(within(tree).getByRole('button', { name: '研发中心' })).toBeVisible();
  expect(within(tree).queryByText('交付与运维部')).toBeNull();
  await userEvent.clear(search);
  await userEvent.type(search, 'RD-BMC');
  expect(within(tree).getByRole('button', { name: 'BMC 开发部' })).toBeVisible();
  await userEvent.clear(search);
  await userEvent.click(within(tree).getByRole('button', { name: '全部折叠' }));
  expect(within(tree).queryByText('BMC 开发部')).toBeNull();
  await userEvent.click(within(tree).getByRole('button', { name: '全部展开' }));
  expect(within(tree).getByText('BMC 开发部')).toBeVisible();
});

it('creates a child under the selected department with the demo profile fields', async () => {
  const createDepartment = vi.fn().mockResolvedValue({ id: 'd5', code: 'RD-QA', name: '测试组', parent_id: 'd1', sort: 2, enabled: true, description: '', leader_name: '赵倩', member_count: 0, created_at: 5, updated_at: 5 });
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), createDepartment });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '新增下级' }));
  const dialog = screen.getByRole('dialog', { name: '新增下级部门' });
  expect(within(dialog).getByLabelText('上级部门')).toHaveValue('总部');
  expect(within(dialog).getByLabelText('部门编码')).toHaveAttribute('aria-required', 'true');
  expect(within(dialog).getByLabelText('部门编码')).toHaveAccessibleDescription('以字母或数字开头，可含 - 和 _，同级不可重复。');
  await userEvent.type(within(dialog).getByLabelText('部门名称'), '测试组');
  await userEvent.type(within(dialog).getByLabelText('部门编码'), 'rd-qa');
  await userEvent.click(within(dialog).getByRole('combobox', { name: '负责人' }));
  await userEvent.click(await screen.findByRole('option', { name: /赵倩/ }));
  await userEvent.click(within(dialog).getByRole('button', { name: '创建' }));
  await vi.waitFor(() => expect(createDepartment).toHaveBeenCalledWith(expect.objectContaining({
    name: '测试组', code: 'RD-QA', parent_id: 'd1', leader_user_id: 'qa-owner', sort: 2, enabled: true,
  })));
});

it('maps a server sibling-code conflict back onto the code field', async () => {
  const createDepartment = vi.fn().mockRejectedValue(new AppError('DEPARTMENT_CODE_CONFLICT', '同级部门编码已存在，请更换后重试'));
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), createDepartment });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '新增下级' }));
  const dialog = screen.getByRole('dialog', { name: '新增下级部门' });
  await userEvent.type(within(dialog).getByLabelText('部门名称'), '质量部');
  await userEvent.type(within(dialog).getByLabelText('部门编码'), 'qa');
  await userEvent.click(within(dialog).getByRole('button', { name: '创建' }));
  expect(await within(dialog).findByText('同级部门编码已存在，请更换后重试')).toBeVisible();
});

it('creates a root department without a parent', async () => {
  const createDepartment = vi.fn().mockResolvedValue({ id: 'd9', code: 'MKT', name: '市场部', sort: 1, enabled: true, description: '', leader_name: '', member_count: 0, created_at: 9, updated_at: 9 });
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), createDepartment });
  const tree = await treePanel();
  await userEvent.click(within(tree).getByRole('button', { name: '新增根部门' }));
  const dialog = screen.getByRole('dialog', { name: '新增根部门' });
  expect(within(dialog).getByLabelText('上级部门')).toHaveValue('（顶级部门）');
  await userEvent.type(within(dialog).getByLabelText('部门名称'), '市场部');
  await userEvent.type(within(dialog).getByLabelText('部门编码'), 'mkt');
  await userEvent.click(within(dialog).getByRole('button', { name: '创建' }));
  await vi.waitFor(() => expect(createDepartment).toHaveBeenCalledWith(expect.objectContaining({ name: '市场部', code: 'MKT', sort: 1, enabled: true })));
});

it('edits the selected profile while preserving parent, sort and status', async () => {
  const updateDepartment = vi.fn().mockResolvedValue({ ...departments()[0], name: '总部集团', updated_at: 9 });
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), updateDepartment });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '编辑部门' }));
  const dialog = screen.getByRole('dialog', { name: '编辑部门' });
  const name = within(dialog).getByLabelText('部门名称');
  expect(name).toHaveValue('总部');
  expect(within(dialog).getByLabelText('部门编码')).toHaveValue('HQ');
  expect(within(dialog).getByLabelText('负责人')).toHaveValue('张明');
  expect(within(dialog).getByText('历史负责人仅保存了姓名，尚未关联账号。可保留、清空或重新选择。')).toBeVisible();
  await userEvent.clear(name);
  await userEvent.type(name, '总部集团');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalledWith('d1', expect.objectContaining({
    name: '总部集团', code: 'HQ', sort: 0, enabled: true, description: '集团总部',
  })));
});

it('enables a stopped department immediately and asks before disabling', async () => {
  const updateDepartment = vi.fn().mockImplementation((id, input) => Promise.resolve({ ...departments().find(item => item.id === id)!, ...input }));
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), updateDepartment });
  await treePanel();
  const children = childTable();
  await userEvent.click(within(children).getByRole('switch', { name: '点击启用 交付与运维部' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalledWith('d4', expect.objectContaining({ enabled: true, code: 'OPS', parent_id: 'd1' })));
  await userEvent.click(within(children).getByRole('switch', { name: '点击停用 研发中心' }));
  const dialog = screen.getByRole('alertdialog', { name: '停用部门' });
  expect(within(dialog).getByText(/停用「研发中心」及其下级将影响 4 位成员/)).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: '确认停用' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalledWith('d2', expect.objectContaining({ enabled: false, code: 'RD', parent_id: 'd1' })));
});

it('blocks deleting departments with children or members and confirms empty leaves', async () => {
  const deleteDepartment = vi.fn().mockResolvedValue(departments()[3]);
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), deleteDepartment });
  await treePanel();
  const children = childTable();
  const blocked = within(children).getByRole('button', { name: '删除 研发中心' });
  expect(blocked).toBeDisabled();
  expect(blocked).toHaveAttribute('title', '存在下级部门或成员，不可删除');
  await userEvent.click(within(children).getByRole('button', { name: '删除 交付与运维部' }));
  const dialog = screen.getByRole('alertdialog', { name: '删除部门' });
  expect(within(dialog).getByText('确定删除部门「交付与运维部」？部门必须没有子部门和成员。删除不可恢复，并会使全站登录会话失效。')).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
  await vi.waitFor(() => expect(deleteDepartment).toHaveBeenCalledWith('d4'));
});

it('reports DEPARTMENT_IN_USE while keeping the tree readable', async () => {
  const deleteDepartment = vi.fn().mockRejectedValue(new AppError('DEPARTMENT_IN_USE', '部门下仍有子部门或挂靠用户，请先迁移后再删除'));
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), deleteDepartment });
  await treePanel();
  const children = childTable();
  await userEvent.click(within(children).getByRole('button', { name: '删除 交付与运维部' }));
  await userEvent.click(within(screen.getByRole('alertdialog', { name: '删除部门' })).getByRole('button', { name: '确认删除' }));
  expect(await screen.findByText('部门下仍有子部门或挂靠用户')).toBeVisible();
  expect(within(await treePanel()).getByText('总部')).toBeVisible();
});

it('guides empty workspaces toward the first root department', async () => {
  const createDepartment = vi.fn().mockResolvedValue({ id: 'd9', code: 'MKT', name: '市场部', sort: 0, enabled: true, description: '', leader_name: '', member_count: 0, created_at: 9, updated_at: 9 });
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: [], total: 0 }), createDepartment });
  expect(await screen.findByText('还没有部门')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '新增根部门' }));
  const dialog = screen.getByRole('dialog', { name: '新增根部门' });
  await userEvent.type(within(dialog).getByLabelText('部门名称'), '市场部');
  await userEvent.type(within(dialog).getByLabelText('部门编码'), 'mkt');
  await userEvent.click(within(dialog).getByRole('button', { name: '创建' }));
  await vi.waitFor(() => expect(createDepartment).toHaveBeenCalledWith(expect.objectContaining({ name: '市场部', code: 'MKT' })));
});

it('hides write actions without departments:write while the profile stays readable', async () => {
  mount(metadata(['departments:read']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }) });
  const tree = await treePanel();
  expect(within(tree).getByText('总部')).toBeVisible();
  expect(within(detailPanel('总部')).queryByRole('button', { name: '编辑部门' })).toBeNull();
  expect(within(tree).queryByRole('button', { name: '新增根部门' })).toBeNull();
  expect(within(childTable()).getByRole('switch', { name: '点击停用 研发中心' })).toBeDisabled();
});

it('clears a legacy leader explicitly instead of submitting an empty name implicitly', async () => {
  const updateDepartment = vi.fn().mockResolvedValue(departments()[0]);
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), updateDepartment });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '编辑部门' }));
  const dialog = screen.getByRole('dialog', { name: '编辑部门' });
  await userEvent.click(within(dialog).getByRole('button', { name: '清除选择' }));
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalledWith('d1', expect.objectContaining({ leader_user_id: '' })));
  expect(updateDepartment.mock.calls[0][1]).not.toHaveProperty('leader_name');
});

it('preserves the original leader if a replacement search is cancelled', async () => {
  const leader = { id: 'owner', username: 'owner.account', display_name: 'Current Owner', status: 'active' };
  const data = [{ ...departments()[0], leader_user_id: leader.id, leader, leader_name: leader.display_name }];
  const updateDepartment = vi.fn().mockResolvedValue(data[0]);
  const departmentLeaderOptions = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 });
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: data, total: 1 }), updateDepartment, departmentLeaderOptions });
  await treePanel();
  expect(departmentLeaderOptions).not.toHaveBeenCalled();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '编辑部门' }));
  const dialog = screen.getByRole('dialog', { name: '编辑部门' });
  const input = within(dialog).getByRole('combobox', { name: '负责人' });
  expect(input).toHaveValue('Current Owner');
  await userEvent.clear(input);
  await userEvent.type(input, 'not a selected person');
  await vi.waitFor(() => expect(departmentLeaderOptions).toHaveBeenLastCalledWith('not a selected person', 1));
  await userEvent.keyboard('{Enter}');
  expect(dialog).toBeVisible();
  expect(updateDepartment).not.toHaveBeenCalled();
  await userEvent.keyboard('{Escape}');
  expect(dialog).toBeVisible();
  expect(input).toHaveValue('Current Owner');
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalledWith('d1', expect.objectContaining({ leader_user_id: 'owner' })));
});

it('handles lookup failures, retries and paginated candidates without granting full user access', async () => {
  const departmentLeaderOptions = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation((_search, page) => Promise.resolve({ items: [{ id: `owner-${page}`, username: `owner.${page}`, display_name: `Owner ${page}`, status: 'active' }], total: 21, page, page_size: 20 }));
  mount(metadata(['departments:read', 'departments:write']), { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), departmentLeaderOptions });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '编辑部门' }));
  await userEvent.click(screen.getByRole('combobox', { name: '负责人' }));
  expect(await screen.findByText('无法读取负责人候选账号')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(await screen.findByRole('option', { name: /Owner 1/ })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '下一页' }));
  expect(await screen.findByRole('option', { name: /Owner 2/ })).toBeVisible();
  expect(departmentLeaderOptions).toHaveBeenLastCalledWith('', 2);
});

it('leaves the leader read-only and never requests candidates without an operation grant', async () => {
  const bootstrap = metadata(['departments:read', 'departments:write']);
  bootstrap.current_user!.roles = ['org-editor'];
  bootstrap.current_user!.operation_ids = ['listDepartments', 'updateDepartment'];
  const departmentLeaderOptions = vi.fn();
  const updateDepartment = vi.fn().mockResolvedValue(departments()[0]);
  mount(bootstrap, { listDepartments: vi.fn().mockResolvedValue({ items: departments(), total: 4 }), departmentLeaderOptions, updateDepartment });
  await treePanel();
  await userEvent.click(within(detailPanel('总部')).getByRole('button', { name: '编辑部门' }));
  const dialog = screen.getByRole('dialog', { name: '编辑部门' });
  expect(within(dialog).getByRole('combobox', { name: '负责人' })).toHaveAttribute('readonly');
  await userEvent.click(within(dialog).getByRole('combobox', { name: '负责人' }));
  expect(departmentLeaderOptions).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: '保存' }));
  await vi.waitFor(() => expect(updateDepartment).toHaveBeenCalled());
  expect(updateDepartment.mock.calls[0][1]).not.toHaveProperty('leader_user_id');
});


it('retains the loaded department tree when refresh fails and gives one floating retry', async () => {
  const listDepartments = vi.fn().mockResolvedValue({ items: departments(), total: 4 });
  const cache = mount(metadata(['departments:read', 'departments:write']), { listDepartments });
  const tree = await treePanel();
  listDepartments.mockRejectedValueOnce(new AppError('NETWORK_ERROR', 'Refresh failed'));
  await cache.invalidateQueries({ queryKey: ['departments'] });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Refresh failed');
  expect(alert.closest('[data-floating-error]')).not.toBeNull();
  expect(within(tree).getByText('总部')).toBeVisible();
  expect(screen.queryByText('还没有部门')).toBeNull();
  const retry = within(alert.closest('[data-floating-error]') as HTMLElement).getByRole('button', { name: '重试' });
  await userEvent.click(retry);
  await screen.findByText('组织部门');
  await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});

it('shows a load failure without claiming the department directory is empty', async () => {
  mount(metadata(['departments:read']), { listDepartments: vi.fn().mockRejectedValue(new AppError('NETWORK_ERROR', 'Unavailable')) });
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
  expect(screen.queryByText('还没有部门')).toBeNull();
});
