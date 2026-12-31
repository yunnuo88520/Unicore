// Author: yunnuo <ymz@ebox.vip>
// Description: Workspace navigation never persists router scroll state in browser session storage.
import { test, expect, installStandalone, installPlatform, adminLogin } from './fixtures';

for (const profile of ['standalone', 'platform'] as const) {
  test(`${profile} document navigation and reload leave session storage empty`, async ({ page, instance }) => {
    if (profile === 'platform') {
      await installPlatform(instance);
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    } else await installStandalone(instance);
    const paths = profile === 'platform' ? ['/admin/posts', '/admin'] : ['/notes', '/'];
    for (const path of paths) {
      await page.goto(`${instance.url}${path}`);
      await expect(page.locator('.main-content')).toBeVisible();
      await expect(page.locator('#boot')).toHaveCount(0);
      expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
    }
    await page.reload();
    await expect(page.locator('.main-content')).toBeVisible();
    await expect(page.locator('#boot')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
  });
}
