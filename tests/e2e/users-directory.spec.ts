// Author: yunnuo <ymz@ebox.vip>
// Description: Account selection, searchable assignments and partial bulk changes against the real platform backend.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, sdkClient, loginClient, adminLogin, memberPassword, toggleMultiOption, chooseOption } from './fixtures';

test('bulk actions stay in the viewport while a long directory scrolls', async ({ page, instance }) => {
  test.setTimeout(120000);
  await installPlatform(instance);
  const api = sdkClient(instance.url);
  await loginClient(api, 'admin', 'administrator-password-strong');
  for (let n = 0; n < 16; n++) {
    await api.web!.createUser({ username: `scroll-member-${n}`, email: `scroll-${n}@example.test`, password: memberPassword, role_ids: ['user'] });
  }
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto(`${instance.url}/admin/users`);
    await page.getByRole('checkbox', { name: '选择本页用户', exact: true }).check();
    const bar = page.getByRole('region', { name: '批量操作', exact: true });
    await expect(bar).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    // Check after entry animation settles: a retained transform used to make
    // the fixed bar follow page content and fall outside a long directory.
    await expect.poll(() => bar.evaluate(node => node.getAnimations().some(animation => animation.playState === 'running'))).toBe(false);
    const before = (await bar.boundingBox())!;
    expect(before.y).toBeGreaterThanOrEqual(0);
    expect(before.y + before.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await page.evaluate(() => window.scrollBy(0, 300));
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    const after = (await bar.boundingBox())!;
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    await bar.getByRole('button', { name: '取消选择', exact: true }).click();
    await expect(bar).toHaveCount(0);
  }
});

for (const locale of ['zh-CN', 'en'] as const) {
  test(`account dropdowns and bulk organization changes (${locale})`, async ({ page, instance }, info) => {
    test.setTimeout(120000);
    await installPlatform(instance);
    const api = sdkClient(instance.url); await loginClient(api, 'admin', 'administrator-password-strong');
    const role = await api.web!.createRole({ name: 'Support', permissions: [] });
    const department = await api.web!.createDepartment({ code: 'SUPPORT', name: 'Support team' });
    const post = await api.web!.createPost({ code: 'support', name: 'Support engineer' });
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(locale => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme: locale === 'en' ? 'dark' : 'light' })), locale);
    await page.goto(`${instance.url}/admin/users`);
    const en = locale === 'en';
    await page.getByRole('button', { name: en ? 'Add User' : '新增用户', exact: true }).click();
    const editor = page.getByRole('dialog', { name: en ? 'Add User' : '新增用户', exact: true });
    await editor.getByRole('textbox', { name: en ? 'Account' : '账号', exact: true }).fill('directory-member');
    await editor.getByRole('textbox', { name: en ? 'Email' : '邮箱', exact: true }).fill('directory@example.test');
    await editor.getByLabel(en ? 'Initial password' : '初始密码', { exact: true }).fill(memberPassword);
    await toggleMultiOption(page, en ? 'Posts' : '岗位', 'Support engineer');
    const roles = editor.getByRole('combobox', { name: en ? 'Role' : '角色', exact: true });
    await roles.click();
    const search = page.getByRole('textbox', { name: en ? 'Search options' : '搜索选项', exact: true });
    await search.fill('Support');
    await search.press('Enter');
    await expect(editor).toBeVisible();
    await search.press('ArrowDown'); await search.press('Enter');
    await expect(page.getByRole('option', { name: 'Support', exact: true })).toHaveAttribute('aria-selected', 'true');
    const directory = `build/acceptance/users-directory/${info.project.name}/${locale}`;
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: `${directory}/role-dropdown.png` });
    await page.keyboard.press('Escape');
    await expect(roles).toContainText('Support');
    await editor.getByRole('button', { name: en ? 'Create User' : '创建用户', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText(en ? 'User created' : '用户已创建', { exact: true })).toHaveCount(0);
    const member = (await api.web!.users('directory-member', 1)).items[0];
    expect(member.roles.slice().sort()).toEqual(['user', role.id].sort());
    expect(member.post_ids).toEqual([post.id]);
    const memberRow = page.getByRole('row').filter({ hasText: 'directory-member' });
    const actions = memberRow.getByRole('button', { name: en ? 'Actions' : '操作', exact: true });
    await expect(actions).toBeVisible();
    const actionsBox = (await actions.boundingBox())!;
    expect(actionsBox.x + actionsBox.width).toBeLessThanOrEqual(page.viewportSize()!.width - 8);
    const edit = memberRow.getByRole('button', { name: en ? 'Edit' : '编辑', exact: true });
    await expect(edit).toBeHidden();
    await actions.click();
    await expect(page.getByRole('menuitem', { name: en ? 'Edit' : '编辑', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('checkbox', { name: en ? 'Select user directory-member' : '选择用户 directory-member', exact: true }).check();
    const bar = page.getByRole('region', { name: en ? 'Bulk actions' : '批量操作', exact: true });
    await page.screenshot({ path: `${directory}/selection.png` });
    await bar.getByRole('button', { name: en ? 'Change department' : '调整部门', exact: true }).click();
    let bulk = page.getByRole('dialog');
    const confirm = bulk.getByRole('button', { name: en ? 'Confirm: Change department' : '确认调整部门', exact: true });
    await expect(confirm).toBeDisabled();
    await chooseOption(page, en ? 'Target department' : '目标部门', 'Support team', bulk);
    await confirm.click();
    await expect(bulk.getByRole('status')).toContainText(en ? '1 updated' : '已更新 1 个');
    await bulk.getByRole('button', { name: en ? 'Close' : '关闭', exact: true }).click();
    const assigned = (await api.web!.users('directory-member', 1)).items[0];
    expect(assigned.department_id).toBe(department.id);
    expect(assigned.roles.slice().sort()).toEqual(member.roles.slice().sort());
    expect(assigned.post_ids).toEqual([post.id]);
    await page.getByRole('checkbox', { name: en ? 'Select user directory-member' : '选择用户 directory-member', exact: true }).check();
    await bar.getByRole('button', { name: en ? 'Disable selected' : '批量禁用', exact: true }).click();
    bulk = page.getByRole('dialog');
    await bulk.getByRole('button', { name: en ? 'Confirm: Disable selected' : '确认批量禁用', exact: true }).click();
    await expect(bulk.getByRole('status')).toContainText(en ? '1 updated' : '已更新 1 个');
    await bulk.getByRole('button', { name: en ? 'Close' : '关闭', exact: true }).click();
    expect((await api.web!.users('directory-member', 1)).items[0].status).toBe('disabled');
    await page.screenshot({ path: `${directory}/directory.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('bulk status reports a stale account and preserves its concurrent changes', async ({ page, instance }, info) => {
  // The bulk dialog interaction settles well inside the budget alone but can
  // brush shorter budgets when four workers load the same runner; siblings in
  // this file already run with the 120s allowance.
  test.setTimeout(120000);
  await installPlatform(instance);
  const api = sdkClient(instance.url); await loginClient(api, 'admin', 'administrator-password-strong');
  const first = await api.web!.createUser({ username: 'batch-first', email: 'first@example.test', password: memberPassword, role_ids: ['user'] });
  const stale = await api.web!.createUser({ username: 'batch-stale', email: 'stale@example.test', password: memberPassword, role_ids: ['user'] });
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  await page.goto(`${instance.url}/admin/users`);
  // Select through the header checkbox: on the 375px viewport the floating
  // selection bar covers the last row's checkbox and a direct check retries
  // against the bar's clear-selection button until the budget runs out. The
  // administrator row is not selectable, so select-all picks exactly the two
  // batch rows; each landed selection is still asserted individually.
  const firstBox = page.getByRole('checkbox', { name: '选择用户 batch-first', exact: true });
  const staleBox = page.getByRole('checkbox', { name: '选择用户 batch-stale', exact: true });
  await page.getByRole('checkbox', { name: '选择本页用户', exact: true }).check();
  await expect(firstBox).toBeChecked();
  await expect(staleBox).toBeChecked();
  await expect(page.getByRole('region', { name: '批量操作', exact: true })).toContainText('2');
  await api.web!.updateUser(stale.id, { version: stale.version, status: 'active', display_name: 'Concurrent name' });
  await page.getByRole('region', { name: '批量操作', exact: true }).getByRole('button', { name: '批量禁用', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '批量禁用', exact: true });
  await dialog.getByRole('button', { name: '确认批量禁用', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('已更新 1 个，未变更 0 个，失败 1 个');
  await expect(dialog).toContainText('batch-stale');
  await mkdir('build/acceptance/users-directory', { recursive: true });
  await page.screenshot({ path: `build/acceptance/users-directory/${info.project.name}-partial-result.png` });
  const saved = (await api.web!.users('batch-', 1)).items;
  expect(saved.find(user => user.id === first.id)?.status).toBe('disabled');
  expect(saved.find(user => user.id === stale.id)).toMatchObject({ status: 'active', display_name: 'Concurrent name' });
});

for (const locale of ['zh-CN', 'en'] as const) {
  test(`account footer paginates real results and clears selection (${locale})`, async ({ page, instance }, info) => {
    test.setTimeout(120000);
    await installPlatform(instance);
    const api = sdkClient(instance.url); await loginClient(api, 'admin', 'administrator-password-strong');
    for (let index = 0; index < 23; index++) {
      const suffix = String(index).padStart(2, '0');
      await api.web!.createUser({ username: `pager-${suffix}`, email: `pager-${suffix}@example.test`, password: memberPassword, role_ids: ['user'] });
    }
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(locale => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale })), locale);
    await page.goto(`${instance.url}/admin/users`);
    const en = locale === 'en';
    const footer = page.locator('[data-slot="data-table-pagination"]');
    const table = page.getByRole('table');
    await expect(footer).toContainText(en ? '24 items' : '共 24 条');
    await expect(page.getByText(en ? 'User total' : '用户总数', { exact: true })).toHaveCount(0);
    const firstRow = table.getByRole('row').filter({ hasText: 'pager-' }).first();
    const select = firstRow.getByRole('checkbox');
    await select.check();
    const bar = page.getByRole('region', { name: en ? 'Bulk actions' : '批量操作', exact: true });
    await expect(bar).toBeVisible();
    await chooseOption(page, en ? 'Rows per page' : '每页条数', en ? '10 / page' : '10 条/页', footer);
    await expect(table.locator('tbody tr')).toHaveCount(10);
    await expect(bar).toHaveCount(0);
    await expect(page).toHaveURL(/page_size=(?:10|%2210%22)/);
    await footer.getByRole('button', { name: en ? 'Page 3' : '第 3 页', exact: true }).click();
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(footer.getByRole('button', { name: en ? 'Next' : '下一页', exact: true })).toBeDisabled();
    await chooseOption(page, en ? 'Rows per page' : '每页条数', en ? '100 / page' : '100 条/页', footer);
    await expect(table.locator('tbody tr')).toHaveCount(24);
    await expect(footer.getByRole('button', { name: en ? 'Page 1' : '第 1 页', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(table.locator('tbody tr')).toHaveCount(24);
    await expect(footer.getByRole('combobox', { name: en ? 'Rows per page' : '每页条数' })).toContainText('100');
    if (info.project.name !== 'mobile') {
      await expect(table.getByRole('columnheader', { name: en ? 'Created' : '创建时间', exact: true })).toBeVisible();
      await expect(table.getByRole('columnheader', { name: en ? 'Last sign-in' : '上次登录', exact: true })).toBeVisible();
      await expect(table.getByRole('row').filter({ hasText: 'admin' }).locator('[data-column="last_login_at"] time')).toBeVisible();
      const adminRow = table.getByRole('row').filter({ hasText: 'admin' });
      for (const column of ['created_at', 'last_login_at']) {
        const cell = adminRow.locator(`[data-column="${column}"]`);
        const time = cell.locator('time');
        const bounds = await time.boundingBox();
        const cellBounds = await cell.boundingBox();
        expect(bounds!.height).toBeLessThan(26);
        expect(bounds!.width).toBeLessThanOrEqual(cellBounds!.width - 16);
        await expect(time).toHaveText(/\d.*\d{2}:\d{2}/);
      }
      expect((await adminRow.locator('[data-column="username"]').boundingBox())!.width).toBeLessThan(260);
    }
    const search = page.getByRole('searchbox', { name: en ? 'Search User' : '搜索用户', exact: true });
    await search.fill('pager-00');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(footer).toContainText(en ? '1 items' : '共 1 条');
    await expect(footer.getByRole('button', { name: en ? 'Previous' : '上一页', exact: true })).toBeDisabled();
    await expect(footer.getByRole('button', { name: en ? 'Next' : '下一页', exact: true })).toBeDisabled();
    if (info.project.name === 'chromium') for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const email = (await firstRow.locator('[data-column="email"]').boundingBox())!;
      const role = (await firstRow.locator('[data-column="role"]').boundingBox())!;
      expect(email.width).toBeLessThanOrEqual(224);
      expect(role.x - email.x).toBeLessThanOrEqual(224);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const actionOffsets = await table.evaluate(table => {
      const header = table.querySelector('th[data-column="actions"]')!;
      const button = table.querySelector('tbody td[data-column="actions"] button')!;
      const range = document.createRange(); range.selectNodeContents(header);
      return { heading: range.getBoundingClientRect().right, button: button.getBoundingClientRect().right };
    });
    expect(Math.abs(actionOffsets.heading - actionOffsets.button)).toBeLessThan(1);
    const directory = `build/acceptance/users-directory/${info.project.name}/${locale}`;
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: `${directory}/pagination.png`, fullPage: true });
    if (info.project.name === 'chromium') {
      await page.getByRole('button', { name: en ? 'Column settings' : '列设置', exact: true }).click();
      for (const name of en ? ['Phone', 'Sign-in methods', 'Two-factor authentication'] : ['手机号', '登录方式', '双因素认证']) {
        await page.getByRole('checkbox', { name, exact: true }).check();
      }
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1280, height: 900 });
      for (const column of ['role', 'department', 'post']) {
        expect((await firstRow.locator(`[data-column="${column}"]`).boundingBox())!.width).toBeGreaterThanOrEqual(80);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await search.fill('no-such-account');
    await expect(footer).toContainText(en ? '0 items' : '共 0 条');
    await expect(footer.getByRole('button', { name: en ? 'Page 1' : '第 1 页', exact: true })).toHaveAttribute('aria-current', 'page');
  });
}

test('role and post directories paginate their complete filtered catalogs', async ({ page, instance }) => {
  test.setTimeout(120000);
  await installPlatform(instance);
  const api = sdkClient(instance.url); await loginClient(api, 'admin', 'administrator-password-strong');
  for (let index = 0; index < 22; index++) {
    const suffix = String(index).padStart(2, '0');
    await api.web!.createRole({ name: `pager-${suffix}`, permissions: [] });
    await api.web!.createPost({ code: `pager-${suffix}`, name: `pager-${suffix}` });
  }
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  for (const directory of ['roles', 'posts']) {
    await page.goto(`${instance.url}/admin/${directory}`);
    const search = page.getByRole('searchbox', { name: directory === 'roles' ? '搜索角色名称 / 编码' : '搜索岗位名称 / 编码' });
    await search.fill('pager-');
    const footer = page.locator('[data-slot="data-table-pagination"]');
    await expect(footer).toContainText('共 22 条');
    const rows = page.getByRole('table').locator('tbody tr');
    await expect(rows).toHaveCount(20);
    await chooseOption(page, '每页条数', '10 条/页', footer);
    await expect(rows).toHaveCount(10);
    await footer.getByRole('button', { name: '第 3 页', exact: true }).click();
    await expect(rows).toHaveCount(2);
    await chooseOption(page, '每页条数', '100 条/页', footer);
    await expect(rows).toHaveCount(22);
    await expect(footer.getByRole('button', { name: '第 1 页', exact: true })).toHaveAttribute('aria-current', 'page');
    await search.fill('pager-00');
    await expect(rows).toHaveCount(1);
    await expect(footer).toContainText('共 1 条');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
