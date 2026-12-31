// Author: yunnuo <ymz@ebox.vip>
// Description: Real guarded deletion proves modal-owned feedback, deduplication, paused reading and successful dismissal.
import { mkdir } from 'node:fs/promises';
import { test, expect, expectEditorTitleClear, captureFormLayout, installPlatform, adminLogin, sdkClient, loginClient, memberPassword } from './fixtures';
import english from '../../packages/web-ui/src/locales/en.json';

for (const locale of ['zh-CN', 'en'] as const) test(`operation feedback stays readable and reachable inside confirmations (${locale})`, async ({ page, instance }, info) => {
  const password = 'administrator-password-strong';
  const t = (key: string) => locale === 'en' ? (english as Record<string, string>)[key] ?? key : key;
  await installPlatform(instance);
  const api = sdkClient(instance.url);
  await loginClient(api, 'admin', password);
  const linked = await api.web!.createPost({ code: 'feedback-linked', name: 'Linked post' });
  await api.web!.createPost({ code: 'feedback-unused', name: 'Unused post' });
  await adminLogin(page, instance.url, 'admin', password);
  await page.addInitScript(preferences => localStorage.setItem('unicore.preferences.v1', JSON.stringify(preferences)), { locale, theme: locale === 'en' ? 'dark' : 'light' });
  await page.goto(`${instance.url}/admin/posts`);
  const row = page.getByRole('row').filter({ hasText: 'feedback-linked' });
  const remove = row.getByRole('button', { name: t('删除岗位 {{name}}').replace('{{name}}', 'Linked post'), exact: true });
  await expect(remove).not.toHaveAttribute('aria-disabled', 'true');
  // A different session assigns a member after this console loaded an empty post.
  await api.web!.createUser({ username: 'feedback-member', email: 'feedback@example.test', password: memberPassword, post_ids: [linked.id], role_ids: ['user'] });
  await remove.click();
  const dialog = page.getByRole('alertdialog', { name: t('删除岗位'), exact: true });
  const confirm = dialog.getByRole('button', { name: t('确认删除'), exact: true });
  const stable = await captureFormLayout(dialog.getByRole('heading'), confirm);
  await confirm.click();
  const notice = dialog.locator('[data-message-type="error"]');
  await expect(notice.getByRole('alert')).toHaveText(t('岗位仍有成员引用，请先调整成员归属'));
  await expect(dialog.getByText(t('确定删除岗位「{{name}}」？此操作无法撤销。').replace('{{name}}', 'Linked post'), { exact: true })).toBeVisible();
  await expect(dialog.getByText(/已关联用户的岗位不可删除|Posts with assigned users cannot be deleted/)).toHaveCount(0);
  await expect(page.locator('[data-message-type="error"], [data-floating-error]')).toHaveCount(1);
  await stable();
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expectEditorTitleClear(dialog);
  expect(await notice.evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
    await confirm.evaluate(node => node.getBoundingClientRect().top));
  await expect(notice).toHaveCSS('background-color', /^rgb\(/);
  expect(await notice.evaluate(node => node.closest('form'))).toBeNull();
  expect(await notice.getByRole('button').evaluate(node => node.closest('[role="alert"]'))).toBeNull();
  // This wait deliberately exceeds the default lifetime to test reading time.
  await notice.hover();
  await page.waitForTimeout(3300);
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: t('关闭消息') }).focus();
  await page.keyboard.press('Escape');
  await expect(notice).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(confirm).toBeFocused();
  await confirm.click();
  await expect(notice).toHaveCount(1);
  await confirm.click();
  await expect(notice).toHaveCount(1);
  await stable();
  const directory = `build/acceptance/feedback/${info.project.name}/${locale}`;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/guarded-delete.png`, animations: 'disabled' });
  await dialog.getByRole('button', { name: t('取消'), exact: true }).click();
  await expect(page.locator('[data-message-type="error"]')).toHaveCount(0);
  await page.getByRole('row').filter({ hasText: 'feedback-unused' }).getByRole('button', { name: t('删除岗位 {{name}}').replace('{{name}}', 'Unused post'), exact: true }).click();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(t('岗位已删除'), { exact: true })).toBeVisible();
  await expect(page.locator('[data-message-type="success"]')).toHaveCount(1);
  await page.locator('[data-message-type="success"]').getByRole('button', { name: t('关闭消息') }).click();
  await expect(row).toBeVisible();
  // The successful mutation reloads the list, so the known guard now prevents a new attempt.
  await expect(remove).toHaveAttribute('aria-disabled', 'true');
  await remove.focus();
  // Radix tracks the last input modality: script focus after a pointer click
  // intentionally stays quiet. Traverse with the keyboard to verify its hint.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
  await expect(remove).toHaveAccessibleDescription(t('岗位仍有成员引用，请先调整成员归属'));
  await expect(page.getByRole('tooltip')).toContainText(t('岗位仍有成员引用，请先调整成员归属'));
  await page.screenshot({ path: `${directory}/known-reference.png`, animations: 'disabled' });
  // Exercise the guard even when a pointer event is forced onto an aria-disabled control.
  await remove.click({ force: true });
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-message-type="error"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
