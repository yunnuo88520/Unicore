// Author: yunnuo <ymz@ebox.vip>
// Description: Separate profile and authorization drawers preserve unrelated fields at both viewport sizes, languages and themes.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, adminLogin, sdkClient, loginClient, menuChain, chooseOption } from './fixtures';

for (const locale of ['zh-CN', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`role profile and permission drawers remain independent (${locale}, ${theme})`, async ({ page, instance }, info) => {
      test.setTimeout(90000);
      await installPlatform(instance);
      const owner = sdkClient(instance.url, 'administrator');
      await loginClient(owner, 'admin', 'administrator-password-strong');
      const config = await owner.web!.menuConfig();
      const original = await owner.web!.createRole({
        name: 'Layout role', code: 'LAYOUT_ROLE', description: 'Role layout fixture', sort: 7,
        permissions: ['notes:access'], menu_ids: menuChain(config, 'notes'),
        action_ids: [], operation_ids: ['listNotes'], data_scope: 'self',
      });
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
      await page.addInitScript(({ locale, theme }) => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme })), { locale, theme });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: info.project.name === 'mobile' ? 375 : 1280, height: 720 });
      await page.goto(`${instance.url}/admin/roles`);
      const en = locale === 'en';
      const directory = `build/acceptance/role-layout/${info.project.name}/${locale}-${theme}`;
      await mkdir(directory, { recursive: true });
      await expect(page.getByText(en ? 'Disabling a role immediately removes its grants and revokes member sessions. Builtin roles stay enabled. Remove all member assignments before deleting a role.' : '停用角色会立即停止其权限贡献并撤销成员会话；内置角色保持启用。有成员的角色须先清理成员才能删除。', { exact: true })).toHaveCount(0);
      await page.screenshot({ path: `${directory}/roles-table.png`, fullPage: true });
      await page.getByRole('button', { name: en ? 'Edit role Layout role' : '编辑角色 Layout role', exact: true }).click();
      const profile = page.getByRole('dialog', { name: en ? 'Edit role' : '编辑角色', exact: true });
      await expect(profile.getByLabel(en ? 'Role code' : '角色编码', { exact: true })).toHaveValue('LAYOUT_ROLE');
      await expect(profile.getByRole('tab')).toHaveCount(0);
      await profile.getByLabel(en ? 'Role name' : '角色名称', { exact: true }).fill('Revised role');
      await chooseOption(page, en ? 'Data scope' : '数据范围', en ? 'Own department' : '本部门', profile);
      const description = profile.getByLabel(en ? 'Role description' : '角色说明', { exact: true });
      await description.fill('Revised profile');
      await expect(profile.getByRole('button', { name: en ? 'Save' : '保存', exact: true })).toBeInViewport();
      await page.screenshot({ path: `${directory}/role-profile.png` });
      await profile.getByRole('button', { name: en ? 'Save' : '保存', exact: true }).click();
      await expect(profile).toHaveCount(0);
      const afterProfile = (await owner.web!.roles()).items.find(role => role.id === original.id)!;
      expect(afterProfile).toMatchObject({ name: 'Revised role', description: 'Revised profile', menu_ids: original.menu_ids,
        action_ids: original.action_ids, operation_ids: original.operation_ids,
        permissions: original.permissions, data_scope: 'dept' });

      const assign = page.getByRole('button', { name: en ? 'Assign permissions to Revised role' : '分配权限 Revised role', exact: true });
      await assign.click();
      const authorization = page.getByRole('dialog', { name: en ? 'Assign permissions: Revised role' : '分配权限：Revised role', exact: true });
      await expect(authorization.getByLabel(en ? 'Role name' : '角色名称', { exact: true })).toHaveCount(0);
      await expect(authorization.getByRole('combobox', { name: en ? 'Data scope' : '数据范围', exact: true })).toHaveCount(0);
      await page.screenshot({ path: `${directory}/role-permissions-tree.png` });
      await authorization.getByRole('button', { name: en ? 'Collapse all' : '全部折叠', exact: true }).click();
      await authorization.getByRole('button', { name: en ? 'Expand all' : '全部展开', exact: true }).click();
      const search = authorization.getByLabel(en ? 'Search menus or buttons' : '搜索菜单或按钮', { exact: true });
      await search.fill(en ? 'My notes' : '我的笔记');
      await expect(authorization.getByRole('checkbox', { name: en ? 'My notes' : '我的笔记', exact: true })).toBeChecked();
      await authorization.getByRole('checkbox', { name: 'createNote', exact: true }).check();
      const save = authorization.getByRole('button', { name: en ? 'Save permissions' : '保存权限', exact: true });
      await expect(save).toBeInViewport();
      await expect(authorization.getByRole('heading', { level: 2 }).first()).toBeInViewport();
      expect(await authorization.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${directory}/role-permissions.png` });
      const footer = authorization.locator('[data-slot="app-form-footer"]');
      const before = await footer.boundingBox();
      await authorization.locator('[data-slot="app-form-body"]').evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(save).toBeInViewport();
      expect(await footer.boundingBox()).toEqual(before);
      await save.click();
      await expect(authorization).toHaveCount(0);
      const afterAuthorization = (await owner.web!.roles()).items.find(role => role.id === original.id)!;
      expect(afterAuthorization).toMatchObject({ name: 'Revised role', code: 'LAYOUT_ROLE', description: 'Revised profile', sort: 7, enabled: true, data_scope: 'dept' });
      expect(afterAuthorization.operation_ids).toContain('createNote');
      expect(afterAuthorization.version).toBeGreaterThan(afterProfile.version);
      await assign.click();
      await page.keyboard.press('Escape');
      await expect(authorization).toHaveCount(0);
      await expect(assign).toBeFocused();
      await page.getByRole('button', { name: en ? 'Edit role Revised role' : '编辑角色 Revised role', exact: true }).click();
      await expect(profile.getByRole('combobox', { name: en ? 'Data scope' : '数据范围', exact: true })).toContainText(en ? 'Own department' : '本部门');
      await expect(profile.getByLabel(en ? 'Role name' : '角色名称', { exact: true })).toHaveValue('Revised role');
      await page.keyboard.press('Escape');
    });
  }
}

test('renamed builtin user role persists after restart and appears in the user directory', async ({ page, instance }) => {
  await installPlatform(instance);
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  await page.goto(`${instance.url}/admin/roles`);
  await page.getByRole('button', { name: '编辑角色 用户', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '编辑角色', exact: true });
  await expect(editor.getByLabel('角色名称', { exact: true })).toBeEnabled();
  await expect(editor.getByLabel('角色编码', { exact: true })).toBeDisabled();
  await expect(editor.getByRole('combobox', { name: '数据范围', exact: true })).toBeDisabled();
  await editor.getByLabel('角色名称', { exact: true }).fill('普通成员');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await instance.restart();
  const owner = sdkClient(instance.url, 'administrator');
  await loginClient(owner, 'admin', 'administrator-password-strong');
  const role = (await owner.web!.roles()).items.find(item => item.id === 'user')!;
  expect(role).toMatchObject({ name: '普通成员', code: 'USER', builtin: true, enabled: true, data_scope: 'self' });
  const member = await owner.web!.createUser({ username: 'renamedmember', email: 'renamedmember@example.test', password: 'member-password-strong', role_ids: ['user'] });
  expect(member.roles).toEqual(['user']);
  expect(member.role_names).toEqual(['普通成员']);
  await page.goto(`${instance.url}/admin/users`);
  await expect(page.getByRole('row').filter({ hasText: 'renamedmember' })).toContainText('普通成员');
  await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en', theme: 'light' })));
  await page.goto(`${instance.url}/admin/roles`);
  await expect(page.getByRole('button', { name: 'Edit role 普通成员', exact: true })).toBeVisible();
});
