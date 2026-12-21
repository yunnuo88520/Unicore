// Author: yunnuo <ymz@ebox.vip>
// Description: Real platform forms keep actions visible while content scrolls, with bilingual table results at both viewport sizes.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, adminLogin } from './fixtures';
import { expectFormSurface, expectOutlinedFormControl } from './form-surface';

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
    expect(bounds.y, route).toBeCloseTo(header.y + header.height, 0);
    expect(primary.x + primary.width / 2, route).toBeGreaterThan(bounds.x + bounds.width / 2);
    if (page.viewportSize()!.width >= 1280) expect(bounds.height, route).toBeLessThanOrEqual(primary.height + 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
  }
});

for (const locale of ['zh-CN', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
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
      await expectFormSurface(drawer, theme);
      await expectOutlinedFormControl(username, theme);
      await expectOutlinedFormControl(drawer.getByRole('textbox', { name: en ? 'Email' : '邮箱', exact: true }), theme);
      await expectOutlinedFormControl(drawer.getByRole('combobox', { name: en ? 'Department' : '部门', exact: true }), theme);
      const body = drawer.locator('[data-slot="app-form-body"]');
      const footer = drawer.locator('[data-slot="app-form-footer"]');
      const submit = drawer.getByRole('button', { name: en ? 'Create User' : '创建用户', exact: true });
      const cancel = drawer.getByRole('button', { name: en ? 'Cancel' : '取消', exact: true });
      await expect(submit).toBeInViewport();
      await expect(cancel).toBeInViewport();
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

      await page.goto(`${instance.url}/admin/announcements`);
      const newAnnouncement = en ? 'New announcement' : '新增公告';
      await page.getByRole('button', { name: newAnnouncement, exact: true }).click();
      const announcement = page.getByRole('dialog', { name: newAnnouncement, exact: true });
      await expectOutlinedFormControl(announcement.getByLabel(en ? 'Announcement content' : '公告内容', { exact: true }), theme);
      await announcement.getByRole('combobox', { name: en ? 'Content format' : '内容格式', exact: true }).click();
      await page.getByRole('option', { name: 'HTML', exact: true }).click();
      await expectOutlinedFormControl(announcement.locator('[data-slot="rich-text-editor"]'), theme);
    });
  }
}
