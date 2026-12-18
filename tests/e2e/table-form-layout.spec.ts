// Author: yunnuo <ymz@ebox.vip>
// Description: Real platform forms keep actions visible while content scrolls, with bilingual table results at both viewport sizes.
import { mkdir } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { test, expect, installPlatform, adminLogin, sdkClient, loginClient, menuChain, chooseOption, memberPassword } from './fixtures';

test('admin list actions share the first toolbar and stay on its trailing side', async ({ page, instance }) => {
  await installPlatform(instance);
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  for (const [route, action] of [['tasks', '新增任务'], ['access-tokens', '创建访问令牌'], ['announcements', '新增公告'], ['users', '新增用户']]) {
    await page.goto(`${instance.url}/admin/${route}`);
    const toolbar = page.locator('[data-slot="data-table-toolbar"]').first();
    const button = toolbar.getByRole('button', { name: action, exact: true });
    await expect(button).toBeVisible();
    const bounds = (await toolbar.boundingBox())!;
    const primary = (await button.boundingBox())!;
    const header = (await page.locator('.topbar').boundingBox())!;
    const clearance = bounds.y - (header.y + header.height);
    expect(clearance, route).toBeGreaterThanOrEqual(2);
    expect(clearance, route).toBeLessThanOrEqual(5);
    expect(primary.x + primary.width / 2, route).toBeGreaterThan(bounds.x + bounds.width / 2);
    if (page.viewportSize()!.width >= 1280) expect(bounds.height, route).toBeLessThanOrEqual(primary.height + 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
  }
});

for (const theme of ['light', 'dark'] as const) {
  test(`field focus stays flush with the border and clears the header (${theme})`, async ({ page, instance }, info) => {
    await installPlatform(instance);
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(theme => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ theme })), theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${instance.url}/admin/users`);
    const search = page.getByRole('searchbox', { name: '搜索用户' });
    await search.click();
    await expect(search).toBeFocused();
    const bounds = (await search.boundingBox())!;
    const directory = `build/acceptance/table-form/${info.project.name}/zh-CN-${theme}`;
    await mkdir(directory, { recursive: true });
    const shot = PNG.sync.read(await page.screenshot({ scale: 'css', path: `${directory}/search-focus.png` }));
    const pixel = (y: number) => {
      const offset = (Math.round(y) * shot.width + Math.round(bounds.x + bounds.width / 2)) * 4;
      return [...shot.data.subarray(offset, offset + 3)];
    };
    // The halo touches the solid edge, and neither row can be hidden behind the header.
    const halo = pixel(bounds.y - 1);
    expect(halo).toEqual(pixel(bounds.y - 2));
    expect(halo).toEqual(pixel(bounds.y + bounds.height));
    expect(halo).not.toEqual(pixel(bounds.y - 3));
    expect(halo).not.toEqual(pixel(bounds.y));
    const focus = await search.evaluate(el => getComputedStyle(el).borderColor);
    await page.mouse.move(0, 0);
    await expect(search).toHaveCSS('border-color', focus);

    await page.getByRole('button', { name: '新增用户', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: '新增用户' });
    const account = drawer.getByRole('textbox', { name: '账号', exact: true });
    await expect(account).toBeFocused();
    const positions = () => drawer.locator('[data-slot="app-form-body"]').evaluate(body =>
      Array.from(body.querySelectorAll('[data-app-field]'), field => {
        const { x, y, width } = field.getBoundingClientRect();
        return { x, y: y + body.scrollTop, width };
      }));
    const initial = await positions();
    expect(initial).toHaveLength(7);
    if (info.project.name === 'mobile') {
      expect(initial.every(field => field.width === initial[0].width)).toBe(true);
    } else {
      for (const i of [0, 2, 4]) {
        expect(initial[i].y).toBe(initial[i + 1].y);
        expect(initial[i].x + initial[i].width).toBeLessThan(initial[i + 1].x);
      }
      expect(initial[6].width).toBeGreaterThan(initial[0].width * 2);
    }
    await account.fill('x');
    await account.press('Tab');
    await expect(account).toHaveAttribute('aria-invalid', 'true');
    expect(await positions()).toEqual(initial);
    const nickname = drawer.getByRole('textbox', { name: '昵称', exact: true });
    await expect(nickname).toBeFocused();
    await expect(nickname).toHaveCSS('border-color', focus);
    const password = drawer.getByLabel('初始密码', { exact: true });
    const eye = drawer.getByRole('button', { name: '显示初始密码' });
    const box = (await password.boundingBox())!;
    const toggle = (await eye.boundingBox())!;
    expect(toggle.y + toggle.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
    expect(toggle.height).toBeLessThan(box.height);
    await expect(drawer.getByRole('combobox', { name: '角色' })).toHaveAccessibleDescription('可选择多个角色，至少保留一个。');
    await drawer.screenshot({ path: `${directory}/field-focus.png` });
    const danger = await account.evaluate(el => getComputedStyle(el).borderColor);
    expect(danger).not.toBe(focus);
    await nickname.press('Shift+Tab');
    await expect(account).toBeFocused();
    await expect(account).toHaveCSS('border-color', danger);
    const idle = await drawer.getByRole('textbox', { name: '邮箱', exact: true }).evaluate(el => getComputedStyle(el).borderColor);
    for (const name of ['部门', '岗位']) {
      const trigger = drawer.getByRole('combobox', { name, exact: true });
      await expect(trigger).toBeEnabled();
      await expect(trigger).toHaveCSS('border-color', idle);
      await expect(trigger).toHaveCSS('font-size', await nickname.evaluate(el => getComputedStyle(el).fontSize));
      await trigger.focus();
      await expect(trigger).toHaveCSS('border-color', focus);
    }
    await account.fill('draftmember');
    await account.blur();
    await expect(account).toHaveAttribute('aria-invalid', 'false');
    expect(await positions()).toEqual(initial);
    await password.fill('layout-example');
    await expect(drawer.getByRole('meter')).toBeVisible();
    expect(await positions()).toEqual(initial);
    await expect(eye.locator('.lucide-eye-off')).toBeVisible();
    await eye.click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toBeFocused();
    const conceal = drawer.getByRole('button', { name: '隐藏初始密码' });
    await expect(conceal.locator('.lucide-eye')).toBeVisible();
    await drawer.screenshot({ path: `${directory}/password-visible.png` });
    await conceal.click();
    await expect(password).toHaveAttribute('type', 'password');
    await password.clear();
    await expect(drawer.getByRole('meter')).toHaveCount(0);
    expect(await positions()).toEqual(initial);
  });
}

for (const locale of ['zh-CN', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`form audit: search surfaces and guarded user panels (${locale}, ${theme})`, async ({ page, instance }, info) => {
      test.setTimeout(90000);
      await installPlatform(instance);
      const owner = sdkClient(instance.url, 'administrator');
      await loginClient(owner, 'admin', 'administrator-password-strong');
      const web = owner.web!;
      const dept = await web.createDepartment({ name: 'Design', code: 'DESIGN', sort: 1 });
      await web.createUser({ username: 'formmember', email: 'formmember@example.test', password: memberPassword, role: 'user' });
      await web.createRole({ name: 'Review', code: 'REVIEW', sort: 1, permissions: ['notes:access'], menu_ids: menuChain(await web.menuConfig(), 'notes'), action_ids: [], operation_ids: ['listNotes'], data_scope: 'self' });
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
      await page.addInitScript(prefs => localStorage.setItem('unicore.preferences.v1', JSON.stringify(prefs)), { locale, theme });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const width = info.project.name === 'mobile' ? 375 : 1440;
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      const en = locale === 'en';
      const directory = `build/form-audit/${width}/${locale}-${theme}`;
      await mkdir(directory, { recursive: true });
      const shot = (name: string) => page.screenshot({ path: `${directory}/${name}.png`, animations: 'disabled' });
      const dialog = page.getByRole('dialog').first();
      const search = async (name: string, file: string) => {
        const input = page.getByRole('searchbox', { name, exact: true });
        await input.click();
        await expect(input).toHaveCSS('font-size', '14px');
        expect(await input.evaluate(el => parseFloat(getComputedStyle(el).borderRadius))).toBeLessThan(16);
        await expect(input.locator('..').locator('svg')).toHaveCSS('width', '16px');
        await shot(file);
      };
      await page.goto(`${instance.url}/admin/users`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await search(en ? 'Search User' : '搜索用户', 'search-users');
      if (width === 375) await page.getByRole('button', { name: en ? 'Open navigation' : '打开导航', exact: true }).click();
      await search(en ? 'Search menus or buttons' : '搜索菜单或按钮', 'search-navigation');
      if (width === 375) await page.keyboard.press('Escape');
      await page.getByRole('row').filter({ hasText: 'formmember' }).getByRole('button', { name: en ? 'Actions' : '操作', exact: true }).click();
      await page.getByRole('menuitem', { name: en ? 'Edit' : '编辑', exact: true }).click();
      await expect(dialog.locator('input[name="display_name"]')).toBeVisible();
      await shot('user-edit');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await page.getByRole('button', { name: en ? 'Add User' : '新增用户', exact: true }).click();
      const account = dialog.locator('[name="username"]');
      await expect(account).toBeFocused();
      await expect(account).toHaveCSS('height', '36px');
      await expect(dialog.locator('label').first()).toHaveCSS('font-size', '13px');
      await shot('user-create');
      await account.fill('draftmember');
      await dialog.locator('input[name="email"]').fill('draft@example.test');
      await dialog.locator('input[name="password"]').fill(memberPassword);
      await dialog.getByRole('combobox', { name: en ? 'Department' : '部门', exact: true }).click();
      await page.getByRole('treeitem', { name: 'Design' }).click();
      // A second operator disables a selected department while the editor is open.
      await web.updateDepartment(dept.id, { version: dept.version, name: dept.name, enabled: false });
      const body = dialog.locator('[data-slot="app-form-body"]');
      const accountOffset = () => account.evaluate(input => input.getBoundingClientRect().top + input.closest('[data-slot="app-form-body"]')!.scrollTop);
      const beforeError = await accountOffset();
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await dialog.locator('button[type="submit"]').click();
      const alert = body.getByRole('alert', { name: en ? 'Form validation' : '表单校验' });
      await expect(alert).toBeFocused();
      await expect(alert).toBeInViewport();
      expect(await accountOffset()).toBeCloseTo(beforeError, 0);
      expect((await alert.boundingBox())!.x - (await body.boundingBox())!.x).toBeGreaterThanOrEqual(19);
      await shot('user-server-error');
      await dialog.getByRole('button', { name: en ? 'Cancel' : '取消', exact: true }).click();
      const confirm = page.getByRole('alertdialog');
      await expect(confirm).toBeVisible();
      await shot('user-unsaved');
      await confirm.getByRole('button', { name: en ? 'Back to editing' : '返回编辑' }).click();
      await expect(account).toHaveValue('draftmember');
      await page.keyboard.press('Escape');
      await confirm.getByRole('button', { name: en ? 'Discard changes' : '放弃修改' }).click();
      await expect(dialog).toHaveCount(0);
      await page.goto(`${instance.url}/admin/departments`);
      const department = en ? 'Search department name or code' : '搜索部门名称 / 编码';
      await search(department, 'search-departments');
      await search(en ? 'Filter department name or code' : '筛选部门名称 / 编码', 'search-subdepartments');
      await page.goto(`${instance.url}/admin/roles`);
      await page.getByRole('button', { name: en ? 'Edit role Review' : '编辑角色 Review' }).click();
      await chooseOption(page, en ? 'Data scope' : '数据范围', en ? 'Custom' : '自定义', dialog);
      await search(department, 'search-role-departments');
      await page.goto(`${instance.url}/admin/roles`);
      await page.getByRole('button', { name: en ? 'Assign permissions to Review' : '分配权限 Review' }).click();
      await search(en ? 'Search menus or buttons' : '搜索菜单或按钮', 'search-role-menus');
      await dialog.getByRole('tab', { name: en ? 'Advanced grants' : '高级授权' }).click();
      await search(en ? 'Filter by name' : '按名称筛选', 'search-api');
    });

    test(`entity drawers preserve fixed actions and table layout (${locale}, ${theme})`, async ({ page, instance }, info) => {
      await installPlatform(instance);
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
      await page.addInitScript(({ locale, theme }) => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme })), { locale, theme });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // A short desktop window exercises overflow with real field groups and help text.
      await page.setViewportSize({ width: info.project.name === 'mobile' ? 375 : 1280, height: 720 });
      await page.goto(`${instance.url}/admin/users`);
      const en = locale === 'en';
      const create = page.getByRole('button', { name: en ? 'Add User' : '新增用户', exact: true });
      await create.click();
      const drawer = page.getByRole('dialog', { name: en ? 'Add User' : '新增用户', exact: true });
      const username = drawer.getByRole('textbox', { name: en ? 'Account' : '账号', exact: true });
      await expect(username).toBeFocused();
      const body = drawer.locator('[data-slot="app-form-body"]');
      const footer = drawer.locator('[data-slot="app-form-footer"]');
      const submit = drawer.getByRole('button', { name: en ? 'Create User' : '创建用户', exact: true });
      const cancel = drawer.getByRole('button', { name: en ? 'Cancel' : '取消', exact: true });
      await expect(submit).toBeInViewport();
      await expect(cancel).toBeInViewport();
      if (info.project.name !== 'mobile') expect(await body.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
      const directory = `build/acceptance/table-form/${info.project.name}/${locale}-${theme}`;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/user-drawer.png`, animations: 'disabled' });
      const heading = drawer.getByRole('heading', { name: en ? 'Add User' : '新增用户', exact: true });
      const before = { heading: await heading.boundingBox(), footer: await footer.boundingBox() };
      await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(submit).toBeInViewport();
      const after = { heading: await heading.boundingBox(), footer: await footer.boundingBox() };
      expect(after).toEqual(before);
      const bounds = await drawer.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(await drawer.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${directory}/user-drawer-scrolled.png`, animations: 'disabled' });
      await cancel.click();
      await expect(drawer).toHaveCount(0);
      await expect(create).toBeFocused();

      await create.click();
      await username.fill('layoutmember');
      await drawer.getByRole('textbox', { name: en ? 'Email' : '邮箱', exact: true }).fill('layoutmember@example.test');
      await drawer.getByLabel(en ? 'Initial password' : '初始密码', { exact: true }).fill('layout-member-password-strong');
      await submit.click();
      await expect(drawer).toHaveCount(0);
      const table = page.getByRole('table');
      await expect(table.getByText('layoutmember', { exact: true })).toBeVisible();
      const account = table.getByRole('row').filter({ hasText: 'layoutmember' }).locator('[data-column="username"] strong');
      const typography = await account.evaluate(element => {
        const text = getComputedStyle(element);
        const heading = getComputedStyle(document.querySelector('th[data-column="username"]')!);
        return { bodySize: parseFloat(text.fontSize), headerSize: parseFloat(heading.fontSize), headerWeight: Number(heading.fontWeight), color: text.color, headerColor: heading.color };
      });
      expect(typography.bodySize).toBeGreaterThanOrEqual(14);
      expect(typography.headerSize).toBeGreaterThanOrEqual(13);
      expect(typography.headerWeight).toBeGreaterThanOrEqual(500);
      expect(typography.headerColor).toBe(typography.color);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      const rowAction = table.getByRole('row').filter({ hasText: 'layoutmember' }).getByRole('button', { name: en ? 'Actions' : '操作', exact: true });
      await expect(rowAction).toBeInViewport();
      const actionBounds = await rowAction.boundingBox();
      expect(actionBounds!.x + actionBounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width - 8);
      await page.screenshot({ path: `${directory}/users-table.png`, fullPage: true, animations: 'disabled' });
    });
  }
}
