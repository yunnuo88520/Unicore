// Author: yunnuo <ymz@ebox.vip>
// Description: Real disabled-demo builds retain framework workbenches without note UI or requests.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, installStandalone, adminLogin, workspaceLogin, sdkClient, loginClient, memberPassword } from './fixtures';

test.skip(process.env.FEATURE_NOTES !== 'false', 'Run against a FEATURE_NOTES=false build.');

for (const profile of ['web-platform', 'web-standalone'] as const) {
  test(`the overview remains usable without Notes in ${profile}`, async ({ page, instance }, info) => {
    const directory = `build/acceptance/overview/without-notes/${info.project.name}`;
    await mkdir(directory, { recursive: true });
    if (info.project.name === 'chromium') await page.setViewportSize({ width: 1440, height: 900 });
    async function preview(name: string) {
      await page.mouse.move(0, 0);
      await expect(page.locator('.nav-progress')).toBeHidden();
      const heading = page.locator('.main-shell').getByRole('heading', { level: 1 });
      await expect(heading).toHaveCount(1);
      await expect(heading).toHaveText('工作台概览');
      await expect(heading).toBeVisible();
      for (const theme of ['light', 'dark']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: '切换主题' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: `${directory}/${name}-${theme}.png`, animations: 'disabled', fullPage: info.project.name === 'mobile' });
      }
      await page.getByRole('button', { name: '切换主题' }).click();
    }
    const requests: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === instance.url && /^\/api\/v1\/(?:admin\/)?notes(?:\/|$)/.test(url.pathname)) requests.push(url.pathname);
    });
    if (profile === 'web-platform') {
      await installPlatform(instance);
      const admin = sdkClient(instance.url);
      await loginClient(admin, 'admin', 'administrator-password-strong');
      await admin.createUser({ username: 'member', email: 'member@example.test', password: memberPassword, role: 'user' });
      const now = Math.floor(Date.now() / 1000);
      for (const [title, content, type, hours] of [
        ['工作区使用指南', '新成员可在个人资料中完善昵称、头像和常用邮箱。', 'info', 1],
        ['本周例行维护安排', '周六晚间将进行存储维护，请提前保存正在编辑的内容。', 'warning', 18],
        ['新版通知中心已开放', '现在可以按关键词检索消息，或只查看未读通知。', 'success', 42],
        ['账号安全提醒', '更换设备后，请在登录会话中检查并移除不再使用的设备。', 'info', 66],
      ] as const) await admin.createAnnouncement({ title, content, type, format: 'markdown', note: '', status: 'published', publish_at: now - hours * 3600, ends_at: 0, notify_mode: 'silent', audience: 'all', recipient_ids: [] });
      await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
      await expect(page.getByRole('region', { name: '平台统计', exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: '运行状态摘要' })).toContainText('运行正常');
      await preview('management');
      const search = page.getByRole('searchbox', { name: '搜索操作或操作人' });
      await search.fill('announcements.created');
      await search.press('Enter');
      const audit = page.getByRole('region', { name: '操作明细', exact: true }).getByRole('table');
      await expect(audit).toContainText('announcements.created');
      await page.context().clearCookies();
      await workspaceLogin(page, instance.url, 'member');
      await expect(page.getByRole('heading', { name: '最新公告' })).toBeVisible();
      for (const label of ['未读公告', '未读通知', '账号与安全', '登录会话']) await expect(page.locator('main').getByText(label, { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /工作区使用指南/ })).toBeVisible();
      await preview('personal');
      await page.getByRole('button', { name: /工作区使用指南/ }).click();
      await expect(page.getByRole('dialog')).toContainText('工作区使用指南');
      await expect(page.getByRole('dialog').getByText('已读', { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '通知中心', exact: true })).toContainText('3');
    } else {
      await installStandalone(instance);
      await page.goto(instance.url);
      await expect(page.getByRole('region', { name: '运行状态摘要' })).toContainText('运行正常');
      await expect(page.locator('main')).not.toContainText('系统更新');
      await expect(page.locator('main')).not.toContainText('暂无可用的业务模块');
      await preview('standalone');
    }
    await expect(page.getByRole('heading', { name: '工作台概览', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '笔记统计', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '继续工作', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: '笔记明细', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '新建笔记', exact: true })).toHaveCount(0);
    await expect(page.locator('.sidebar').getByRole('button', { name: '我的笔记', exact: true })).toHaveCount(0);
    await expect(page.locator('.main-shell')).toHaveAttribute('data-canvas', 'overview');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(requests).toEqual([]);
    await page.screenshot({ path: `${directory}/${profile}.png`, fullPage: true });
  });
}
