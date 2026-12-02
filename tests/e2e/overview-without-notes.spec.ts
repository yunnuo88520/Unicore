// Author: yunnuo <ymz@ebox.vip>
// Description: Real disabled-demo builds retain framework workbenches without note UI or requests.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, installStandalone, adminLogin } from './fixtures';

test.skip(process.env.FEATURE_NOTES !== 'false', 'Run against a FEATURE_NOTES=false build.');

for (const profile of ['web-platform', 'web-standalone'] as const) {
  test(`the overview remains usable without Notes in ${profile}`, async ({ page, instance }, info) => {
    const requests: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === instance.url && /^\/api\/v1\/(?:admin\/)?notes(?:\/|$)/.test(url.pathname)) requests.push(url.pathname);
    });
    if (profile === 'web-platform') {
      await installPlatform(instance);
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
      await expect(page.getByRole('region', { name: '平台统计', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: '高频操作 Top 5', exact: true })).toBeVisible();
    } else {
      await installStandalone(instance);
    }
    await page.goto(instance.url);
    await expect(page.getByRole('heading', { name: profile === 'web-platform' ? '我的工作台' : '本地工作台', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '工作台概览', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '笔记统计', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '继续工作', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: '笔记明细', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '新建笔记', exact: true })).toHaveCount(0);
    await expect(page.locator('.sidebar').getByRole('button', { name: '我的笔记', exact: true })).toHaveCount(0);
    await expect(page.locator('.main-shell')).toHaveAttribute('data-canvas', 'overview');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(requests).toEqual([]);
    const directory = `build/acceptance/overview/without-notes/${info.project.name}`;
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: `${directory}/${profile}.png`, fullPage: true });
  });
}
