// Author: yunnuo <ymz@ebox.vip>
// Description: Department console acceptance: master-detail tree/profile/child table, profile edits,
// subtree counts, disabled login and selector boundaries, guarded deletion, English and 375px states.
import type { Page, TestInfo } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, adminLogin, sdkClient, loginClient, memberPassword } from './fixtures';

const adminPassword = 'administrator-password-strong';

async function evidence(page: Page, info: TestInfo, feature: string, fullPage = true) {
  if (info.project.name === 'mobile') expect(page.viewportSize()?.width).toBe(375);
  await page.evaluate(async () => { await document.fonts.ready; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${feature}: viewport overflow`).toBe(true);
  const directory = `build/acceptance/departments/${info.project.name}`;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${feature}.png`, fullPage, animations: 'disabled' });
}

function treePanel(page: Page) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: '组织部门', level: 2 }) });
}

function detailPanel(page: Page, name: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name, level: 2 }) });
}

function childPanel(page: Page) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: '下级部门', level: 2 }) });
}

test.setTimeout(120_000);

test('departments manage the tree, profile, child table and disabled access', async ({ page, instance }, info) => {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: adminPassword });
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', adminPassword);
  const root = await admin.web!.createDepartment({ name: '总部', code: 'HQ', leader_name: '张明', description: '集团总部，统筹产品线与交付体系。', sort: 1 });
  const child = await admin.web!.createDepartment({ name: '研发中心', code: 'RD', parent_id: root.id, sort: 1 });
  const leaf = await admin.web!.createDepartment({ name: 'BMC 开发部', code: 'RD-BMC', parent_id: child.id, sort: 1 });
  await admin.web!.createDepartment({ name: '交付与运维部', code: 'OPS', parent_id: root.id, sort: 2 });
  await admin.web!.createUser({ username: 'deptmember', email: 'deptmember@example.test', password: memberPassword, role: 'user', department_id: leaf.id });
  const firmwareOwner = await admin.web!.createUser({ username: 'firmware.lead', email: 'firmware.lead@example.test', password: memberPassword, role: 'user' });
  await admin.web!.updateUser(firmwareOwner.id, { version: firmwareOwner.version, status: 'active', display_name: '陈立' });
  const bmcOwner = await admin.web!.createUser({ username: 'bmc.lead', email: 'bmc.lead@example.test', password: memberPassword, role: 'user' });
  await admin.web!.updateUser(bmcOwner.id, { version: bmcOwner.version, status: 'active', display_name: '王允' });

  await adminLogin(page, instance.url, 'admin', adminPassword);
  // Exercise the same wide desktop canvas as the operator console: the child
  // header controls must stay on one line instead of stretching the band.
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1560, height: 900 });
  await page.goto(`${instance.url}/admin/departments`);
  await expect(page.getByRole('heading', { name: '部门管理', exact: true, level: 1 })).toBeVisible();

  const tree = treePanel(page);
  await expect(tree).toBeVisible();
  await expect(tree.getByText('总部', { exact: true })).toBeVisible();
  await expect(tree.getByText('研发中心', { exact: true })).toBeVisible();
  await expect(tree.getByText('1 人', { exact: true }).first()).toBeVisible();
  await expect(tree.getByText('4 个', { exact: true })).toBeVisible();

  // The root is selected by default; the profile and direct-child table carry
  // the aggregate member count and every profile field from the demo.
  const rootDetail = detailPanel(page, '总部');
  await expect(rootDetail.getByText('HQ', { exact: true })).toBeVisible();
  await expect(rootDetail.getByText('张明', { exact: true })).toBeVisible();
  await expect(rootDetail.getByText('集团总部，统筹产品线与交付体系。', { exact: true })).toBeVisible();
  await expect(rootDetail.getByText('顶级部门', { exact: true })).toBeVisible();
  const childHeader = childPanel(page);
  await expect(childHeader.getByText('2 个直属下级', { exact: true })).toBeVisible();
  const headerFilter = await childHeader.getByRole('searchbox', { name: '筛选部门名称 / 编码', exact: true }).boundingBox();
  const headerCreate = await childHeader.getByRole('button', { name: '新增下级部门', exact: true }).boundingBox();
  expect(headerFilter).not.toBeNull();
  expect(headerCreate).not.toBeNull();
  // Center alignment pins the controls to one row; a wrapped stack drifts them
  // apart and reproduces the oversized, visually offset header band.
  expect(Math.abs((headerFilter!.y + headerFilter!.height / 2) - (headerCreate!.y + headerCreate!.height / 2))).toBeLessThanOrEqual(1);
  await evidence(page, info, '部门主从台');

  await tree.getByRole('button', { name: '研发中心', exact: true }).click();
  const childDetail = detailPanel(page, '研发中心');
  await expect(childDetail.getByText('总部 / 研发中心', { exact: true })).toBeVisible();
  await expect(childDetail.getByText('RD', { exact: true })).toBeVisible();
  await expect(childDetail.getByText('1 人', { exact: true })).toBeVisible();
  await expect(childPanel(page).getByRole('row').filter({ hasText: 'BMC 开发部' })).toBeVisible();

  // Create a second child through the detail action; the parent stays selected.
  await childDetail.getByRole('button', { name: '新增下级', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: '新增下级部门', exact: true });
  await expect(createDialog.getByLabel('部门名称', { exact: true })).toBeFocused();
  const controls = await createDialog.locator('input:not([type="hidden"], [type="checkbox"]), textarea').evaluateAll(elements => elements.map(element => {
    const { x, width, y } = element.getBoundingClientRect();
    const label = (element as HTMLInputElement).labels?.[0]?.getBoundingClientRect();
    const hint = document.getElementById(`${element.id}-hint`)?.getBoundingClientRect();
    return { x, y, width, gap: label ? y - label.bottom : null, hintX: hint?.x, hintGap: hint && hint.top - element.getBoundingClientRect().bottom };
  }));
  expect(controls).toHaveLength(6);
  expect(controls.filter(control => control.hintX !== undefined)).toHaveLength(3);
  const paired = info.project.name !== 'mobile';
  for (const [index, control] of controls.entries()) {
    const half = paired && index > 0 && index < 5;
    expect(control.width).toBeCloseTo(half ? (controls[0].width - 16) / 2 : controls[0].width, 0);
    if (half && index % 2 === 0) {
      expect(control.y).toBeCloseTo(controls[index - 1].y, 0);
      expect(control.x).toBeCloseTo(controls[0].x + control.width + 16, 0);
    } else expect(control.x).toBeCloseTo(controls[0].x, 0);
    expect(control.gap).toBe(controls[0].gap);
    if (control.hintX !== undefined) {
      expect(control.hintX).toBeCloseTo(control.x, 0);
      expect(control.hintGap).toBe(control.gap);
    }
  }
  await evidence(page, info, '部门表单', false);
  if (paired) {
    const details = createDialog.getByRole('button', { name: '查看详情', exact: true }).first();
    const before = await createDialog.getByLabel('备注描述').boundingBox();
    await details.focus();
    await details.press('Enter');
    const popover = page.locator('[data-radix-popper-content-wrapper]');
    await expect(popover).toContainText('同级不可重复');
    expect(await createDialog.getByLabel('备注描述').boundingBox()).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(details).toBeFocused();
  }
  await createDialog.getByLabel('部门名称', { exact: true }).fill('固件工程部');
  await createDialog.getByLabel('部门编码', { exact: true }).fill('rd-fw');
  await createDialog.getByRole('combobox', { name: '负责人', exact: true }).fill('firmware.lead');
  await page.getByRole('option').filter({ hasText: 'firmware.lead' }).click();
  await createDialog.getByRole('button', { name: '创建', exact: true }).click();
  await expect(createDialog).toHaveCount(0);
  await expect(tree.getByText('固件工程部', { exact: true })).toBeVisible();
  await expect(childPanel(page).getByRole('row').filter({ hasText: '固件工程部' })).toBeVisible();

  // The direct-child filter narrows rows without changing the profile.
  const filter = childPanel(page).getByRole('searchbox', { name: '筛选部门名称 / 编码', exact: true });
  await filter.fill('固件');
  await expect(childPanel(page).getByRole('row').filter({ hasText: 'BMC 开发部' })).toHaveCount(0);
  await expect(childPanel(page).getByRole('row').filter({ hasText: '固件工程部' })).toBeVisible();
  await filter.fill('');

  // Edit the leaf profile from the row action.
  const bmcRow = childPanel(page).getByRole('row').filter({ hasText: 'BMC 开发部' });
  await bmcRow.getByRole('button', { name: '编辑 BMC 开发部', exact: true }).click();
  const editDialog = page.getByRole('dialog', { name: '编辑部门', exact: true });
  await editDialog.getByRole('combobox', { name: '负责人', exact: true }).fill('王允');
  await page.getByRole('option').filter({ hasText: 'bmc.lead' }).click();
  await editDialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editDialog).toHaveCount(0);
  // Saving selects the edited department, so its own child table replaces the
  // parent's. Return to the parent to exercise the row-level status actions.
  await expect(detailPanel(page, 'BMC 开发部').getByText('王允', { exact: true })).toBeVisible();
  await tree.getByRole('button', { name: '研发中心', exact: true }).click();
  await expect(childPanel(page).getByRole('row').filter({ hasText: 'BMC 开发部' }).getByText('王允', { exact: true })).toBeVisible();

  // Disabling asks first, then blocks the assigned member's login and hides the
  // subtree from selectors; the console keeps the row visible for re-enabling.
  await bmcRow.getByRole('switch', { name: '点击停用 BMC 开发部', exact: true }).click();
  const disableDialog = page.getByRole('alertdialog', { name: '停用部门', exact: true });
  await expect(disableDialog).toBeVisible();
  await disableDialog.getByRole('button', { name: '确认停用', exact: true }).click();
  await expect(page.getByText('部门状态已更新', { exact: true }).first()).toBeVisible();
  await expect(bmcRow.getByRole('switch', { name: '点击启用 BMC 开发部', exact: true })).toBeVisible();
  await expect(tree.getByText('已停用', { exact: true })).toBeVisible();

  let rejected = false;
  try {
    const member = sdkClient(instance.url, 'user');
    await loginClient(member, 'deptmember', memberPassword);
  } catch (error) {
    rejected = true;
    expect((error as { code?: string }).code).toBe('INVALID_CREDENTIALS');
  }
  expect(rejected).toBe(true);
  // The effectively disabled subtree is absent from a new membership choice;
  // enabled departments remain selectable.
  await page.goto(`${instance.url}/admin/users`);
  await page.getByRole('button', { name: '新增用户', exact: true }).click();
  const userDialog = page.getByRole('dialog', { name: '新增用户', exact: true });
  await userDialog.getByRole('combobox', { name: '部门', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: 'BMC 开发部' })).toHaveCount(0);
  await expect(page.getByRole('treeitem', { name: '研发中心' })).toHaveAttribute('aria-level', '2');
  await evidence(page, info, '部门选择器', false);
  const search = page.getByRole('textbox', { name: '搜索部门名称 / 编码' });
  await search.fill('rd-fw');
  await expect(page.getByRole('treeitem', { name: '固件工程部' })).toHaveAttribute('aria-level', '3');
  await expect(page.getByRole('treeitem', { name: '交付与运维部' })).toHaveCount(0);
  await page.getByRole('treeitem', { name: '固件工程部' }).click();
  const picker = userDialog.getByRole('combobox', { name: '部门', exact: true });
  await expect(picker).toContainText('总部 / 研发中心 / 固件工程部');
  await picker.click();
  await search.fill('no-such-department');
  await expect(page.getByText('未找到匹配的部门')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker).toBeFocused();
  await expect(picker).toContainText('固件工程部');
  await userDialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '放弃修改' }).click();
  await page.goto(`${instance.url}/admin/departments`);
  await tree.getByRole('button', { name: '研发中心', exact: true }).click();

  // Re-enabling restores login; the UI keeps the same row and profile.
  await expect(bmcRow.getByRole('switch', { name: '点击启用 BMC 开发部', exact: true })).toBeVisible();
  await bmcRow.getByRole('switch', { name: '点击启用 BMC 开发部', exact: true }).click();
  await expect(bmcRow.getByRole('switch', { name: '点击停用 BMC 开发部', exact: true })).toBeVisible();
  const member = sdkClient(instance.url, 'user');
  await loginClient(member, 'deptmember', memberPassword);

  // Guarded deletion: a member-bearing leaf stays blocked; an empty sibling
  // under the same selected parent removes after the confirm.
  await expect(bmcRow.getByRole('button', { name: '删除 BMC 开发部', exact: true })).toBeDisabled();
  const firmwareRow = childPanel(page).getByRole('row').filter({ hasText: '固件工程部' });
  await firmwareRow.getByRole('button', { name: '删除 固件工程部', exact: true }).click();
  const deleteDialog = page.getByRole('alertdialog', { name: '删除部门', exact: true });
  await expect(deleteDialog.getByText('确定删除部门「固件工程部」？部门必须没有子部门和成员。删除不可恢复，并会使全站登录会话失效。', { exact: true })).toBeVisible();
  await deleteDialog.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(deleteDialog).toHaveCount(0);
  await expect(childPanel(page).getByRole('row').filter({ hasText: '固件工程部' })).toHaveCount(0);
  await evidence(page, info, '部门边界');
});

test('the department console reads in English and stays inside 375px', async ({ page, instance }, info) => {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: adminPassword });
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', adminPassword);
  await admin.web!.createDepartment({ name: '总部', code: 'HQ', leader_name: '张明', description: 'A long department note that must wrap instead of widening the document on narrow viewports.', sort: 1 });
  await admin.web!.createDepartment({ name: '研发中心', code: 'RD', sort: 2 });
  await adminLogin(page, instance.url, 'admin', adminPassword);
  await page.evaluate(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ ...(JSON.parse(localStorage.getItem('unicore.preferences.v1') ?? '{}')), locale: 'en' })));
  await page.reload();
  await page.goto(`${instance.url}/admin/departments`);
  await expect(page.getByRole('heading', { name: 'Departments', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText('Organization', { exact: true })).toBeVisible();
  // The profile labels repeat as child-table headers, so keep the English
  // assertions inside the selected profile.
  const profile = detailPanel(page, '总部');
  await expect(profile.getByText('Department code', { exact: true })).toBeVisible();
  await expect(profile.getByText('Members', { exact: true })).toBeVisible();
  await expect(profile.getByText('A long department note', { exact: false })).toBeVisible();
  await profile.getByRole('button', { name: 'Edit department', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit department', exact: true });
  const leader = dialog.getByRole('combobox', { name: 'Leader', exact: true });
  await leader.fill('admin');
  await expect(page.getByRole('option').filter({ hasText: 'admin' })).toBeVisible();
  await evidence(page, info, 'en-department-leader');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(leader).toHaveValue('张明');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await evidence(page, info, 'en-departments');
});

test('department leaders select stable accounts, preserve legacy names and allow clearing', async ({ page, instance }, info) => {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: adminPassword });
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', adminPassword);
  const department = await admin.web!.createDepartment({ name: '负责人选择测试', code: 'LEADERS', leader_name: '历史姓名' });
  let selectedID = '';
  for (let index = 0; index < 21; index++) {
    const username = `owner.${String(index).padStart(2, '0')}`;
    const user = await admin.web!.createUser({ username, email: `${username}@example.test`, password: memberPassword, role: 'user' });
    if (index >= 19) {
      await admin.web!.updateUser(user.id, { version: user.version, status: 'active', display_name: '同名负责人' });
      if (index === 20) selectedID = user.id;
    }
  }
  await adminLogin(page, instance.url, 'admin', adminPassword);
  await page.goto(`${instance.url}/admin/departments`);
  const profile = detailPanel(page, department.name);
  await expect(profile.getByText('未关联账号', { exact: true })).toBeVisible();
  await profile.getByRole('button', { name: '编辑部门', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '编辑部门', exact: true });
  const picker = dialog.getByRole('combobox', { name: '负责人', exact: true });
  const sort = dialog.getByLabel('显示排序', { exact: true });
  // The popup must never push the form around. Measure the sort field relative
  // to its scroll container (scroll-compensated): reveal scrolls from focusing
  // fields are legitimate, while a pushed or resized form still moves the field
  // inside the content and fails the 1px bound.
  const sortContentY = () => sort.evaluate(element => {
    let container = element.parentElement as HTMLElement | null;
    while (container && container.scrollHeight <= container.clientHeight + 1) container = container.parentElement;
    return element.getBoundingClientRect().top - (container?.getBoundingClientRect().top ?? 0) + (container?.scrollTop ?? 0);
  });
  const before = await sortContentY();
  await picker.click();
  await expect(page.getByRole('option')).toHaveCount(20);
  await picker.press('Tab');
  await expect(dialog.getByRole('button', { name: '清除选择', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '下一页', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option')).toHaveCount(2);
  await expect(picker).toBeFocused();
  await expect(page.getByRole('option').filter({ hasText: 'owner.19' })).toContainText('同名负责人');
  await expect(page.getByRole('option').filter({ hasText: 'owner.20' })).toContainText('同名负责人');
  const after = await sortContentY();
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
  await evidence(page, info, 'department-leader-options');
  await picker.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '上一页', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sort).toBeFocused();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  // Search and keyboard selection keep the popup anchored inside the drawer.
  await picker.fill('owner.20');
  await expect(page.getByRole('option')).toHaveCount(1);
  await picker.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(1);
  await picker.press('ArrowDown');
  await picker.press('Enter');
  await expect(picker).toHaveValue('同名负责人');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(profile.getByText('owner.20', { exact: true })).toBeVisible();
  let stored = (await admin.web!.listDepartments()).items.find(item => item.id === department.id)!;
  expect(stored.leader_user_id).toBe(selectedID);
  expect(stored.leader?.username).toBe('owner.20');
  // Changing a name follows the account; responsibility grants no role or membership.
  const account = (await admin.web!.users('owner.20', 1)).items[0];
  expect(account.roles).toEqual(['user']);
  expect(account.department_id).toBeUndefined();
  await admin.web!.updateUser(account.id, { version: account.version, status: 'active', display_name: '负责人已改名' });
  await page.reload();
  await expect(profile.getByText('负责人已改名', { exact: true })).toBeVisible();
  await profile.getByRole('button', { name: '编辑部门', exact: true }).click();
  await dialog.getByRole('button', { name: '清除选择', exact: true }).click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  stored = (await admin.web!.listDepartments()).items.find(item => item.id === department.id)!;
  expect(stored.leader_user_id).toBeUndefined();
  expect(stored.leader_name).toBe('');
  await evidence(page, info, 'department-leader-cleared');
});

test('department leader names refresh after saving the account profile without reloading', async ({ page, instance }, info) => {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: adminPassword });
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', adminPassword);
  const self = (await admin.bootstrap()).current_user!;
  const department = await admin.web!.createDepartment({ name: '负责人资料更新', code: 'LIVE-LEADER', leader_user_id: self.id });
  await adminLogin(page, instance.url, 'admin', adminPassword);
  await page.goto(`${instance.url}/admin/departments`);
  const profile = detailPanel(page, department.name);
  await expect(profile.getByText(self.username, { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '账号菜单', exact: true }).click();
  await page.getByRole('menuitem', { name: '个人中心', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '个人中心', exact: true });
  const nickname = dialog.getByLabel('昵称', { exact: true });
  await nickname.fill('负责人新昵称');
  await nickname.press('Tab');
  await expect(page.getByText('已保存', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(profile.getByText('负责人新昵称', { exact: true })).toBeVisible();
  const stored = (await admin.web!.listDepartments()).items.find(item => item.id === department.id)!;
  expect(stored.leader_user_id).toBe(self.id);
  expect(stored.leader?.display_name).toBe('负责人新昵称');
  await evidence(page, info, 'department-leader-live-name');
});
