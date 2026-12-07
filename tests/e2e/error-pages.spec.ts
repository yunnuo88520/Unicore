// Author: yunnuo <ymz@ebox.vip>
// Description: The status-page family: 404 router page, 403 permission page, 5xx boot failure and the maintenance 503.
import { test, expect, installStandalone, installPlatform, sdkClient, loginClient, adminLogin, workspaceLogin, memberPassword } from './fixtures';
import { capture } from './visual';

test('404 renders the full-page status route for unregistered paths', async ({ page, instance }, info) => {
  await installStandalone(instance);
  await page.goto(`${instance.url}/nonexistent`);
  await expect(page.getByRole('heading', { name: '页面不存在', exact: true })).toBeVisible();
  await capture(page, info, 'error-404');
});

test('403 renders inside the workspace for accounts without grants', async ({ page, instance }, info) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  // Management admission lets this account through the admin door, but the
  // missing users grant renders the in-workspace 403 instead of the page.
  const entry = await admin.createRole({ name: 'Entry only', realm: 'user', permissions: ['admin:access'], menu_ids: ['overview'], action_ids: [], operation_ids: [] });
  await admin.createUser({ username: 'restricted', email: 'restricted@example.test', password: 'member-password-strong', role_ids: [entry.id] });
  await adminLogin(page, instance.url, 'restricted', 'member-password-strong');
  await page.goto(`${instance.url}/admin/users`);
  await expect(page.getByRole('heading', { name: '没有访问权限', exact: true })).toBeVisible();
  await capture(page, info, 'error-403');
});

test('boot failures surface the status page with the real HTTP status', async ({ page, instance }, info) => {
  await installStandalone(instance);
  // A 500 envelope with an OK code makes the transport raise HTTP_ERROR carrying the status.
  await page.route('**/bootstrap', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '', request_id: 'test', data: null }) }));
  await page.goto(instance.url);
  await expect(page.getByRole('heading', { name: '暂时无法连接核心', exact: true })).toBeVisible();
  await expect(page.getByText('500', { exact: true })).toBeVisible();
  await capture(page, info, 'error-500');
});

test('maintenance mode renders the 503 status page with the operator message', async ({ page, instance }, info) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  await admin.bootstrap();
  await admin.patchSettings({ changes: [{ key: 'maintenance.enabled', value: 'true' }, { key: 'maintenance.message', value: 'Planned work: back soon' }] });
  await page.goto(instance.url);
  await expect(page.getByRole('heading', { name: '站点维护中', exact: true })).toBeVisible();
  await expect(page.getByText('Planned work: back soon')).toBeVisible();
  await capture(page, info, 'error-503');
});

test('a member without any granted page reaches the no-access terminal state and can sign out', async ({ page, instance }, info) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  // Zero page grants park the account: the workspace root must present the
  // terminal state with exits instead of looping the page-level 403.
  const parked = await admin.createRole({ name: 'Parked', realm: 'user', permissions: [], menu_ids: [], action_ids: [], operation_ids: [] });
  await admin.createUser({ username: 'parked', email: 'parked@example.test', password: memberPassword, role_ids: [parked.id] });
  // A parked member holds no management access: the admin entry refuses it by design, so this account signs in from the user entry.
  await workspaceLogin(page, instance.url, 'parked', memberPassword);
  await expect(page.getByRole('heading', { name: '暂无可访问的工作台', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /退出登录/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '没有访问权限', exact: true })).toBeHidden();
  await capture(page, info, 'error-no-access');
  await page.getByRole('button', { name: /退出登录/ }).click();
  // With the public home enabled, a signed-out visitor lands on the product home with the entry link.
  await expect(page.getByRole('link', { name: '登录工作空间' }).first()).toBeVisible();
});

test('a restricted administrator lands on its first granted page instead of the root denial', async ({ page, instance }, info) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  // Management entry plus one granted page: the root resolves to the landing
  // path derived from the projected navigation, never a dead-end 403.
  const ops = await admin.createRole({ name: 'Operators', realm: 'user', permissions: ['admin:access', 'users:read'], menu_ids: ['administration', 'users'], action_ids: [], operation_ids: [] });
  await admin.createUser({ username: 'opsuser', email: 'opsuser@example.test', password: memberPassword, role_ids: [ops.id] });
  await adminLogin(page, instance.url, 'opsuser', memberPassword);
  await page.waitForURL(/\/users$/);
  await expect(page.getByRole('heading', { name: '用户列表' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '没有访问权限', exact: true })).toBeHidden();
  await capture(page, info, 'landing-restricted-admin');
});

test('an action-only overview ancestor must not create a root landing loop', async ({ page, instance }) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  const nav = await admin.menuConfig();
  const overview = nav.nodes.find(node => node.route_id === 'overview')!;
  const source = nav.nodes.find(node => node.type === 'action' && node.permission === 'users:read')!;
  expect(source).toBeTruthy();
  const action = { ...source, id: 'overview-read-action', parent_id: overview.id, section_id: overview.section_id, surfaces: [...overview.surfaces] };
  await admin.saveMenuConfig({ version: nav.version, sections: nav.sections, nodes: [...nav.nodes, action] });
  const role = await admin.createRole({ name: 'Action only', realm: 'user', permissions: ['users:read'], menu_ids: [], action_ids: [action.id], operation_ids: action.operation_ids });
  await admin.createUser({ username: 'actiononly', email: 'actiononly@example.test', password: memberPassword, role_ids: [role.id] });
  const member = sdkClient(instance.url, 'user');
  await loginClient(member, 'actiononly', memberPassword);
  const boot = await member.bootstrap();
  expect(boot.current_user?.menu_ids).toEqual([]);
  expect(boot.workspace_home || '').toBe('');
  await workspaceLogin(page, instance.url, 'actiononly', memberPassword);
  await expect(page.getByRole('heading', { name: '暂无可访问的工作台', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /退出登录/ }).click();
  await expect(page.getByRole('link', { name: '登录工作空间' }).first()).toBeVisible();
});

test('super-only pages keep their own route when selected as workspace home', async ({ instance }) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  const nav = await admin.menuConfig();
  for (const id of ['files', 'access-tokens']) {
    const current = await admin.menuConfig();
    const node = nav.nodes.find(node => node.route_id === id)!;
    await admin.saveMenuConfig({ version: current.version, sections: nav.sections, nodes: [{ ...node, parent_id: undefined }] });
    const boot = await admin.bootstrap();
    expect(boot.workspace_home).toBe(`/${id}`);
  }
});
