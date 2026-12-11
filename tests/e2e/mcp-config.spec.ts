// Author: yunnuo <ymz@ebox.vip>
// Description: MCP configuration drafts keep their editing revision across real reconnects and explicit conflict recovery.
import { test, expect, installPlatform, sdkClient, loginClient, adminLogin } from './fixtures';
import { operations } from '../../packages/contracts/src/operations.gen';
import { mkdir } from 'node:fs/promises';

test('MCP draft survives reconnect without overwriting another administrator and reloads for review', async ({ page, instance }) => {
  await installPlatform(instance);
  const remote = sdkClient(instance.url, 'administrator');
  await loginClient(remote, 'admin', 'administrator-password-strong');
  await remote.bootstrap();
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  await page.goto(`${instance.url}/admin/ai-access`);
  const timeout = page.getByLabel('默认超时（秒）', { exact: true });
  await expect(timeout).toHaveValue('30');
  const initial = await remote.getMcpConfig();
  await timeout.fill('45');
  const concurrent = await remote.patchMcpConfig({ expected_revision: initial.revision, default_timeout_seconds: 60 });

  // Reconnect performs the real background GET while the unsaved edit stays open.
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === operations.getMcpConfig.path && response.request().method() === operations.getMcpConfig.method);
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect((await (await refreshed).json()).data.revision).toBe(concurrent.revision);
  await expect(timeout).toHaveValue('45');
  const conflict = page.waitForResponse(response => new URL(response.url()).pathname === operations.patchMcpConfig.path && response.request().method() === operations.patchMcpConfig.method);
  await page.getByRole('button', { name: '保存接入配置', exact: true }).click();
  const response = await conflict;
  expect(response.status()).toBe(409);
  expect(response.request().postDataJSON().expected_revision).toBe(initial.revision);
  await expect(page.getByRole('alert')).toContainText('配置已被其他管理员修改，请刷新后重试');
  await expect(timeout).toHaveValue('45');
  expect((await remote.getMcpConfig()).limits.default_timeout_seconds).toBe(60);

  await page.getByRole('button', { name: '重新加载', exact: true }).click();
  await expect(timeout).toHaveValue('60');
  await expect(page.getByRole('button', { name: '保存接入配置', exact: true })).toBeDisabled();
  await timeout.fill('50');
  const saved = page.waitForResponse(response => new URL(response.url()).pathname === operations.patchMcpConfig.path && response.request().method() === operations.patchMcpConfig.method);
  await page.getByRole('button', { name: '保存接入配置', exact: true }).click();
  const savedResponse = await saved;
  expect(savedResponse.status()).toBe(200);
  expect(savedResponse.request().postDataJSON().expected_revision).toBe(concurrent.revision);
  await expect(page.getByText('接入配置已保存', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '保存接入配置', exact: true })).toBeDisabled();
  expect((await remote.getMcpConfig()).limits.default_timeout_seconds).toBe(50);

  // Language changes retain the draft and expose the same explicit recovery.
  await timeout.fill('55');
  await page.getByRole('button', { name: '切换语言', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  const englishTimeout = page.getByLabel('Default timeout (seconds)', { exact: true });
  await expect(englishTimeout).toHaveValue('55');
  await expect(page.getByText('Enable the MCP service and limit external call frequency and size. Edits keep their original revision. After a conflict, reload to discard your draft and review the latest configuration.', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(englishTimeout).toHaveValue('50');
  await expect(page.getByRole('button', { name: 'Save access configuration', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const locale of ['zh-CN', 'en'] as const) {
  test(`MCP configuration groups stay compact and readable (${locale})`, async ({ page, instance }, info) => {
    await installPlatform(instance);
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(locale => { const preferences = JSON.parse(localStorage.getItem('unicore.preferences.v1') || '{}'); localStorage.setItem('unicore.preferences.v1', JSON.stringify({ ...preferences, locale, theme: preferences.theme || 'light' })); }, locale);
    await page.goto(`${instance.url}/admin/ai-access`);
    const en = locale === 'en';
    const access = page.getByRole('region', { name: en ? 'Access & authentication' : '接入与认证', exact: true });
    const limits = page.getByRole('region', { name: en ? 'Concurrency & rate limits' : '并发与限流', exact: true });
    const origins = page.getByRole('region', { name: en ? 'Cross-origin access' : '跨域访问', exact: true });
    await expect(limits.getByRole('spinbutton')).toHaveCount(9);
    if (info.project.name === 'chromium') await page.setViewportSize({ width: 1920, height: 1080 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(({ locale, theme }) => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme })), { locale, theme });
      await page.reload();
      await expect(limits.getByRole('spinbutton')).toHaveCount(9);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const accessBox = (await access.boundingBox())!;
      const limitsBox = (await limits.boundingBox())!;
      const originsBox = (await origins.boundingBox())!;
      if (info.project.name === 'chromium') {
        expect(Math.abs(limitsBox.y - accessBox.y)).toBeLessThan(2);
        expect(limitsBox.x).toBeGreaterThan(accessBox.x + accessBox.width);
        expect(originsBox.y).toBeGreaterThan(accessBox.y + accessBox.height);
        expect(Math.abs(originsBox.x - accessBox.x)).toBeLessThan(2);
      } else {
        expect(limitsBox.y).toBeGreaterThan(accessBox.y + accessBox.height);
        expect(originsBox.y).toBeGreaterThan(limitsBox.y + limitsBox.height);
      }
      for (const input of await limits.getByRole('spinbutton').all()) {
        const bounds = (await input.boundingBox())!;
        expect(bounds.x).toBeGreaterThan(limitsBox.x);
        expect(bounds.x + bounds.width).toBeLessThan(limitsBox.x + limitsBox.width);
      }
      const directory = `build/acceptance/admin-spacing/mcp/${info.project.name}/${locale}-${theme}`;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/access.png`, fullPage: true });
    }
  });
}
