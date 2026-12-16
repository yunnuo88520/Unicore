// Author: yunnuo <ymz@ebox.vip>
// Description: Bilingual monitoring pages retain readable real data across wide and narrow viewports.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, installStandalone, adminLogin, sdkClient, loginClient, chooseOption } from './fixtures';

for (const locale of ['zh-CN', 'en'] as const) {
  test(`monitor pages keep their shared layout readable (${locale})`, async ({ page, instance }, info) => {
    test.setTimeout(120000);
    await installPlatform(instance);
    const api = sdkClient(instance.url);
    await loginClient(api, 'admin', 'administrator-password-strong');
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(locale => { localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme: locale === 'en' ? 'dark' : 'light' })); }, locale);
    if (info.project.name === 'chromium') await page.setViewportSize({ width: 1920, height: 1080 });
    const en = locale === 'en';
    const pages = [
      ['monitor', en ? 'Overview' : '运行概览', en ? 'Database' : '数据库'],
      ['monitor-services', en ? 'Service health' : '服务健康', en ? 'HTTP service' : 'HTTP 服务'],
      ['monitor-resources', en ? 'Resources' : '资源监控', en ? 'Host' : '主机信息'],
      ['monitor-events', en ? 'Runtime events' : '运行事件', en ? 'About runtime events' : '关于运行事件'],
    ];
    for (const [path, title, content] of pages) {
      await page.goto(`${instance.url}/admin/${path}`);
      await expect(page.locator('#main-content').getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
      const controls = page.locator('[data-slot="monitor-toolbar"]');
      const monitor = page.locator('[data-slot="monitor-page"]');
      const controlsBox = (await controls.boundingBox())!;
      const firstPanelBox = (await monitor.locator(':scope > *').last().boundingBox())!;
      expect(firstPanelBox.y - (controlsBox.y + controlsBox.height)).toBeLessThanOrEqual(17);
      if (info.project.name === 'chromium') {
        expect(controlsBox.height).toBeLessThan(48);
        const pause = (await controls.getByRole('button', { name: en ? 'Pause auto-refresh' : '暂停自动刷新', exact: true }).boundingBox())!;
        const time = (await controls.locator('time').boundingBox())!;
        expect(time.y).toBeGreaterThanOrEqual(pause.y);
        expect(time.y + time.height).toBeLessThanOrEqual(pause.y + pause.height);
      }
      if (path === 'monitor-services') {
        const services = page.locator('[data-slot="monitor-services"]');
        await expect(services.getByRole('heading', { name: en ? 'Database' : '数据库', exact: true })).toBeVisible();
        if (info.project.name === 'chromium') {
          const headings = services.getByRole('heading');
          expect((await headings.nth(1).boundingBox())!.x).toBeGreaterThan((await headings.nth(0).boundingBox())!.x + 200);
        }
      }
      if (path === 'monitor-resources') {
        const database = page.getByRole('group', { name: en ? 'Database unreachable' : '数据库不可用', exact: true });
        await expect(database).toBeVisible();
        await expect(database.getByRole('spinbutton')).toHaveCount(2);
        await database.getByRole('spinbutton', { name: en ? 'Consecutive samples' : '连续采样次数', exact: true }).fill('3');
        await page.getByRole('button', { name: en ? 'Save rules' : '保存规则', exact: true }).click();
        await expect(page.getByRole('button', { name: en ? 'Save rules' : '保存规则', exact: true })).toBeDisabled();
        expect((await api.alertRules!()).rules.find(rule => rule.id === 'db_unavailable')!.consecutive).toBe(3);
        const refresh = page.waitForResponse(response => response.url().endsWith('/admin/monitor') && response.request().method() === 'GET');
        await page.getByRole('button', { name: en ? 'Refresh' : '刷新', exact: true }).click();
        await refresh;
      }
      if (path === 'monitor-events') {
        const table = page.getByRole('table');
        await expect(table.locator('tbody tr')).toHaveCount(1);
        await table.getByRole('button', { name: en ? 'Details' : '详情', exact: true }).click();
        const details = page.getByRole('dialog', { name: en ? 'Event details' : '事件详情', exact: true });
        await expect(details.getByText('实例已启动', { exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await chooseOption(page, en ? 'Filter event level' : '筛选事件级别', en ? 'Error' : '错误');
        await expect(page.getByText(en ? 'No matching events' : '没有匹配的事件', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: en ? 'Clear filters' : '清除筛选', exact: true }).click();
        const search = page.getByRole('searchbox', { name: en ? 'Search runtime events' : '搜索运行事件' });
        await search.fill('not-found');
        await expect(page.getByText(en ? 'No matching events' : '没有匹配的事件', { exact: true })).toBeVisible();
        await search.clear();
        await expect(table.locator('tbody tr')).toHaveCount(1);
        await page.clock.install();
        await page.getByRole('button', { name: en ? 'Pause auto-refresh' : '暂停自动刷新', exact: true }).click();
        let snapshots = 0; let events = 0;
        page.on('request', request => {
          if (request.url().endsWith('/admin/monitor')) snapshots++;
          if (request.url().endsWith('/admin/monitor/events')) events++;
        });
        await page.clock.runFor(11_000);
        expect({ snapshots, events }).toEqual({ snapshots: 0, events: 0 });
        const refreshed = Promise.all([
          page.waitForResponse(response => response.url().endsWith('/admin/monitor') && response.request().method() === 'GET'),
          page.waitForResponse(response => response.url().endsWith('/admin/monitor/events') && response.request().method() === 'GET'),
        ]);
        await page.getByRole('button', { name: en ? 'Refresh' : '刷新', exact: true }).click();
        await refreshed;
        expect(snapshots > 0 && events > 0).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const directory = `build/acceptance/monitor-layout/${info.project.name}/${locale}`;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/${path}.png`, fullPage: true });
    }
  });
}

for (const locale of ['zh-CN', 'en'] as const) {
  test(`standalone monitor tabs share the same readable panels (${locale})`, async ({ page, instance }, info) => {
    await installStandalone(instance);
    await page.addInitScript(locale => { localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme: locale === 'en' ? 'dark' : 'light' })); }, locale);
    await page.goto(`${instance.url}/monitor`);
    const en = locale === 'en';
    for (const tab of en ? ['Overview', 'Service health', 'Resources', 'Runtime events'] : ['运行概览', '服务健康', '资源监控', '运行事件']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await expect(page.getByRole('tabpanel', { name: tab, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: en ? 'Object storage' : '对象存储', exact: true })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: en ? 'Alert rules' : '告警规则', exact: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const directory = `build/acceptance/monitor-layout/${info.project.name}/${locale}`;
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: `${directory}/standalone-events.png`, fullPage: true });
  });
}
