// Author: yunnuo <ymz@ebox.vip>
// Description: Real data, scope separation and responsive overviews in both browser projects.
import { mkdir } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect, installPlatform, installStandalone, sdkClient, loginClient, adminLogin, workspaceLogin, chooseOption, captchaAnswer, memberPassword } from './fixtures';

async function capture(page: Page, info: TestInfo, context: string) {
  const directory = `build/acceptance/overview/${info.project.name}`;
  await mkdir(directory, { recursive: true });
  const widths = info.project.name === 'mobile' ? [375] : [1280, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 960 });
    const runtime = page.getByRole('article', { name: /程序状态|App status/, exact: true });
    if (await runtime.count()) await assertRuntimeLayout(runtime);
    for (const theme of ['light', 'dark']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        await page.getByRole('button', { name: /切换主题|Toggle theme/ }).click();
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const surfaces = await page.evaluate(() => {
        const canvas = getComputedStyle(document.querySelector('.main-shell')!);
        const card = getComputedStyle(document.querySelector('.overview-stat')!);
        const overview = getComputedStyle(document.querySelector('.overview-panel')!);
        const sidebar = getComputedStyle(document.querySelector('.sidebar')!);
        const workspace = getComputedStyle(document.querySelector('.app-shell')!);
        return { canvas: canvas.backgroundColor, workspace: workspace.backgroundColor, cardBorder: card.borderTopWidth, primary: overview.getPropertyValue('--primary'), sidebarPrimary: sidebar.getPropertyValue('--primary') };
      });
      expect(surfaces.canvas).toBe(surfaces.workspace);
      expect(surfaces.cardBorder).toBe('1px');
      expect(surfaces.primary).toBe(surfaces.sidebarPrimary);
      // Capture the composed page from its top after the quick-filter scroll.
      // Fixed navigation otherwise appears midway down a full-page screenshot.
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await page.screenshot({ path: `${directory}/${context}-${width}-${theme}.png`, fullPage: true, animations: 'disabled' });
      if ((context === 'management' && width === 1440 && theme === 'light') ||
        (context === 'management-en' && width === 375 && theme === 'dark')) {
        await runtime.screenshot({ path: `${directory}/runtime-eight-metrics-${width}-${theme}.png` });
      }
    }
  }
}

async function assertRuntimeLayout(runtime: ReturnType<Page['getByRole']>) {
  const uptime = runtime.locator('[data-slot="runtime-uptime"]');
  const architecture = runtime.locator('[data-slot="processor-details"]');
  const chip = architecture.locator('[data-slot="processor-badge"]');
  const metrics = runtime.locator('[data-slot="runtime-metrics"]');
  await expect(uptime.locator('dt')).toHaveText(/运行时长|Uptime/);
  const coreLabels = /物理核心|逻辑核心|Physical cores|Logical cores/;
  await expect(uptime).not.toContainText(coreLabels);
  await expect(architecture).not.toContainText(coreLabels);
  await expect(architecture).not.toContainText(/运行时长|Uptime/);
  await expect(metrics.locator('dt')).toHaveCount(8);
  await expect(metrics.locator('dt').nth(6)).toHaveText(/物理核心|Physical cores/);
  await expect(metrics.locator('dt').nth(7)).toHaveText(/逻辑核心|Logical cores/);
  await expect(uptime.locator('dd')).toHaveCSS('white-space', 'nowrap');
  const placement = await runtime.evaluate(element => {
    const uptime = element.querySelector('[data-slot="runtime-uptime"]')!;
    const left = uptime.getBoundingClientRect();
    const value = uptime.querySelector('dd')!;
    const group = element.querySelector('[data-slot="processor-details"]')!;
    const right = group.getBoundingClientRect();
    const parent = group.parentElement!.getBoundingClientRect();
    const chip = group.querySelector('[data-slot="processor-badge"]')!.getBoundingClientRect();
    const info = group.lastElementChild!.getBoundingClientRect();
    const cells = Array.from(element.querySelectorAll('[data-slot="runtime-metrics"] > div'),
      cell => cell.getBoundingClientRect());
    return {
      separated: left.right < right.left,
      centerOffset: Math.abs(left.y + left.height / 2 - right.y - right.height / 2),
      rightInset: parent.right - info.right,
      chipBeforeInfo: chip.right < info.left,
      uptimeFits: value.scrollWidth <= value.clientWidth,
      metricRows: cells.filter((_, index) => index % 2 === 0).map((cell, index) => {
        const next = cells[index * 2 + 1];
        return cell.y >= parent.bottom && cell.y === next.y && cell.right < next.x &&
          (index === 0 || cells[index * 2 - 2].bottom < cell.y);
      }),
    };
  });
  expect(placement.separated).toBe(true);
  expect(placement.centerOffset).toBeLessThan(2);
  expect(Math.abs(placement.rightInset)).toBeLessThan(2);
  expect(placement.chipBeforeInfo).toBe(true);
  expect(placement.uptimeFits).toBe(true);
  expect(placement.metricRows).toEqual([true, true, true, true]);
  await expect(runtime).not.toContainText(/程序版本|App version|Go 版本|Go version/);
  await expect(runtime).toContainText(/GC 轮次|GC cycles/);
  await expect(architecture).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(architecture).toHaveCSS('background-image', 'none');
  await expect(chip).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await chip.evaluate(element => {
    const { width, height } = element.getBoundingClientRect();
    return width === height && width > 0;
  })).toBe(true);
}

async function assertRuntimeDetails(runtime: ReturnType<Page['getByRole']>, io: ReturnType<Page['getByRole']>) {
  await assertRuntimeLayout(runtime);
  const rings = io.locator('[data-slot="resource-ring"]');
  await expect(rings).toHaveCount(3);
  const row = await rings.evaluateAll(nodes => nodes.map(node => {
    const { x, y, right, bottom } = node.getBoundingClientRect();
    return { x, y, right, bottom };
  }));
  expect(row[0].right).toBeLessThan(row[1].x);
  expect(row[1].right).toBeLessThan(row[2].x);
  expect(row[0].y).toBe(row[1].y);
  expect(row[0].y).toBe(row[2].y);
  const network = io.locator('[data-slot="resource-network"]');
  await expect(network).toContainText(/网络 I\/O|Network I\/O/);
  expect((await network.boundingBox())!.y).toBeGreaterThan(Math.max(...row.map(item => item.bottom)));
  const disk = io.locator('[data-slot="resource-disk-io"]');
  await expect(disk).toContainText(/磁盘 I\/O|Disk I\/O/);
  expect((await disk.boundingBox())!.y).toBeGreaterThan((await network.boundingBox())!.y);
  for (const section of [network, disk]) {
    await expect(section).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const backgrounds = await section.locator('dl > div').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
    expect(backgrounds).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  }
}

type RuntimeSnapshot = Awaited<ReturnType<NonNullable<ReturnType<typeof sdkClient>['monitorSnapshot']>>>;

async function assertLiveIO(page: Page, snapshot: RuntimeSnapshot) {
  const resources = page.getByRole('article', { name: '主机资源' });
  if (snapshot.host.net_recv_bytes != null && snapshot.host.net_sent_bytes != null) {
    await expect(resources.locator('[data-slot="resource-network"] dd:nth-of-type(1)')).toHaveText([/\d.*B\/s/, /\d.*B\/s/], { timeout: 15_000 });
  }
  if (snapshot.host.disk_io) {
    await expect(resources.locator('[data-slot="resource-disk-io"] dd:nth-of-type(1)')).toHaveText([/\d.*B\/s/, /\d.*B\/s/], { timeout: 15_000 });
  }
}

async function assertStatusPlacement(page: Page, anchor: string, statsName: string, mobile: boolean) {
  const status = page.getByRole('region', { name: '运行状态摘要' });
  await expect(status.getByRole('article')).toHaveCount(2);
  const compute = status.getByRole('article', { name: anchor === '操作明细' ? '请求趋势' : '资源趋势' });
  const runtime = status.getByRole('article', { name: '程序状态' });
  const io = page.getByRole('article', { name: '主机资源' });
  const left = page.getByRole('region', { name: anchor, exact: true });
  const stats = page.getByRole('region', { name: statsName, exact: true });
  await expect.poll(async () => {
    const [body, rail, metrics, row, large, small] = await Promise.all([
      left.boundingBox(), io.boundingBox(), stats.boundingBox(), status.boundingBox(),
      compute.boundingBox(), runtime.boundingBox(),
    ]);
    if (!body || !rail || !metrics || !row || !large || !small) return false;
    const near = (a: number, b: number) => Math.abs(a - b) <= 2;
    return row.y >= metrics.y + metrics.height && body.y >= row.y + row.height &&
      (mobile ? near(large.width, small.width) && small.y >= large.y + large.height && rail.y >= body.y + body.height :
        near(large.x, body.x) && near(large.width, body.width) &&
        near(small.x, rail.x) && near(small.width, rail.width) &&
        near(small.y, large.y) && near(small.height, large.height) && near(rail.y, body.y) &&
        large.width > small.width && rail.x >= body.x + body.width);
  }).toBe(true);
  await assertRuntimeDetails(runtime, io);
}

async function english(page: Page) {
  await page.getByRole('button', { name: '切换语言', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
}

test('standalone overview grows from empty local data and continues into real notes', async ({ page, instance }, info) => {
  test.setTimeout(90000);
  await installStandalone(instance);
  await page.goto(instance.url);
  await expect(page.getByRole('heading', { name: '工作台概览', exact: true })).toBeVisible();
  await expect(page.getByText('还没有笔记', { exact: true })).toBeVisible();
  await expect(page.getByText('暂时没有进行中的笔记', { exact: true })).toBeVisible();
  const api = sdkClient(instance.url, 'user'); await api.bootstrap();
  const note = await api.createNote({ title: 'Local release checklist', body: 'A realistic local work item', status: 'open' });
  await api.createNote({ title: 'Completed research', body: '', status: 'done' });
  await api.updateNote(note.id, { title: note.title, body: 'Updated checklist', status: 'open', attachment_ids: [], version: note.version });
  await page.getByRole('button', { name: '刷新概览' }).click();
  const stats = page.getByRole('region', { name: '笔记统计' });
  await expect(stats.locator('article').filter({ hasText: '全部笔记' }).locator('strong')).toHaveText('2');
  expect(await stats.locator('strong').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(24);
  await expect(stats.locator('article').filter({ hasText: '本期编辑' }).locator('strong')).toHaveText('1');
  await expect(page.getByRole('link', { name: /Local release checklist/ }).first()).toBeVisible();
  for (const [title, status] of [['Storage provider review', 'open'], ['Keyboard navigation notes', 'open'], ['Quarterly planning', 'open'], ['Archived launch notes', 'done']] as const) {
    await api.createNote({ title, body: '', status });
  }
  await page.getByRole('button', { name: '刷新概览' }).click();
  const recent = page.getByRole('region', { name: '近期更新', exact: true });
  const latest = (await api.listNotes({ search: '', status: '', sort: 'updated_at', direction: 'desc', page: 1 }, 'mine')).items.slice(0, 5);
  await expect(recent.getByRole('link')).toHaveCount(5);
  for (const note of latest) await expect(recent.getByRole('link', { name: note.title, exact: false })).toBeVisible();
  await chooseOption(page, '统计范围', '最近 30 天');
  await expect(stats.locator('article').filter({ hasText: '本期新增' }).locator('strong')).toHaveText('6');
  await expect(page.getByRole('heading', { name: '笔记活动', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 375 : 1280, height: 720 });
  const details = page.getByRole('region', { name: '笔记明细', exact: true });
  const search = details.getByRole('searchbox', { name: '搜索笔记标题' });
  await search.fill('missing-work-item'); await search.press('Enter');
  await expect(details.getByText('没有匹配的笔记', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: '已完成', exact: true }).click();
  await expect(page.getByRole('combobox', { name: '笔记状态', exact: true })).toContainText('已完成');
  await expect(search).toHaveValue('');
  await expect(page.getByRole('table')).toContainText('Completed research');
  await expect(page.getByRole('table')).not.toContainText('Local release checklist');
  await expect.poll(() => details.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const header = document.querySelector('.topbar')!.getBoundingClientRect();
    return rect.top >= header.bottom - 1 && rect.bottom <= innerHeight + 1;
  })).toBe(true);
  for (const note of latest) await expect(recent.getByRole('link', { name: note.title, exact: false })).toHaveCount(1);
  if (info.project.name === 'chromium') {
    const notes = page.getByRole('table');
    expect(await notes.getByRole('columnheader', { name: '最近更新', exact: true }).evaluate(element => getComputedStyle(element).textAlign)).toMatch(/^(left|start)$/);
    expect(await notes.locator('tbody tr').first().locator('td').last().locator('time').evaluate(element => getComputedStyle(element).textAlign)).toMatch(/^(left|start)$/);
  }
  await assertStatusPlacement(page, '笔记明细', '笔记统计', info.project.name === 'mobile');
  await assertLiveIO(page, await api.monitorSnapshot!());
  await capture(page, info, 'local');
  await page.getByRole('link', { name: /Local release checklist/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Local release checklist', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Completed research', exact: true })).toHaveCount(0);
  await page.goto(instance.url);
  await page.getByRole('link', { name: '新建笔记', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '新建笔记', exact: true });
  await expect(dialog).toBeVisible(); await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.goto(instance.url); await english(page);
  await expect(page.getByRole('heading', { name: 'Continue working', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await capture(page, info, 'local-en');
  const originalAccent = await page.locator('.overview-panel').evaluate(element => getComputedStyle(element).getPropertyValue('--primary'));
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await page.getByRole('dialog', { name: 'Appearance', exact: true }).locator('.preference-accent').getByRole('button', { name: 'Ocean', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'ocean');
  const customAccent = await page.locator('.overview-panel').evaluate(element => getComputedStyle(element).getPropertyValue('--primary'));
  expect(customAccent).not.toBe(originalAccent);
  expect(customAccent).toBe(await page.locator('.sidebar').evaluate(element => getComputedStyle(element).getPropertyValue('--primary')));
});

test('standalone keeps its overview cards in place when a snapshot fails and recovers', async ({ page, instance }, info) => {
  await installStandalone(instance);
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 375 : 1440, height: 960 });
  await page.route('**/api/v1/monitor', route => route.fulfill({
    status: 503, json: { code: 'UNAVAILABLE', message: 'Snapshot unavailable for this test' },
  }), { times: 1 });
  await page.goto(instance.url);
  const runtime = page.getByRole('article', { name: '程序状态' });
  const resources = page.getByRole('article', { name: '主机资源' });
  const retry = runtime.getByRole('button', { name: '重试' });
  await expect(retry).toBeVisible();
  await expect(runtime).toContainText('运行时长');
  const coreValues = runtime.locator('[data-slot="runtime-metrics"] dd');
  await expect(coreValues.nth(6)).toHaveText('—');
  await expect(coreValues.nth(7)).toHaveText('—');
  await expect(resources.locator('[data-slot="resource-ring"] strong')).toHaveText(['—', '—', '—']);
  await assertStatusPlacement(page, '笔记明细', '笔记统计', info.project.name === 'mobile');
  await capture(page, info, 'local-runtime-unavailable');
  const cardPositions = () => Promise.all([runtime, resources].map(card => card.evaluate(element => {
    const { x, top, width } = element.getBoundingClientRect();
    return { x, y: top + window.scrollY, width };
  })));
  const before = await cardPositions();
  await retry.click();
  await expect(runtime).toContainText('运行正常');
  const api = sdkClient(instance.url, 'user');
  await api.bootstrap();
  const { host } = await api.monitorSnapshot!();
  await expect(coreValues.nth(6)).toHaveText(host.cpu_cores_physical ? host.cpu_cores_physical.toLocaleString() : '—');
  await expect(coreValues.nth(7)).toHaveText(host.cpu_cores_logical ? host.cpu_cores_logical.toLocaleString() : '—');
  await expect(resources.locator('[data-slot="resource-ring"] strong').first()).toHaveText(/\d+\.\d%/);
  await assertStatusPlacement(page, '笔记明细', '笔记统计', info.project.name === 'mobile');
  const after = await cardPositions();
  after.forEach((card, index) => {
    expect(card.x).toBeCloseTo(before[index].x, 0);
    expect(card.width).toBeCloseTo(before[index].width, 0);
    expect(Math.abs(card.y - before[index].y)).toBeLessThanOrEqual(2);
  });
});

test('platform governance and personal overviews expose different real data', async ({ page, instance }, info) => {
  test.setTimeout(120000);
  await installPlatform(instance);
  const owner = sdkClient(instance.url); await loginClient(owner, 'admin', 'administrator-password-strong');
  const member = await owner.createUser({ username: 'overview-member', email: 'overview-member@example.test', password: memberPassword, role: 'user' });
  const other = await owner.createUser({ username: 'overview-other', email: 'overview-other@example.test', password: memberPassword, role: 'user' });
  const author = sdkClient(instance.url, 'user'); await loginClient(author, member.username, memberPassword);
  await author.createNote({ title: 'Member working draft', body: 'Private body', status: 'open' });
  await author.createNote({ title: 'Member done', body: '', status: 'done' });
  const unrelated = sdkClient(instance.url, 'user'); await loginClient(unrelated, other.username, memberPassword);
  await unrelated.createNote({ title: 'Other private draft', body: 'Should never appear', status: 'open' });
  const anonymous = sdkClient(instance.url, 'user'); const captcha = await anonymous.captcha();
  await expect(anonymous.login({ username: member.username, password: 'incorrect-test-password', captcha_id: captcha.id, captcha_answer: captchaAnswer(captcha.image) })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  const stats = page.getByRole('region', { name: '平台统计' });
  await expect(stats.locator('article').filter({ hasText: '账号总量' }).locator('strong')).toHaveText('3');
  await expect(stats.getByRole('button', { name: '查看关注事件' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '高频操作 Top 5', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '平台活动', exact: true })).toHaveCount(0);
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 960 });
  await assertStatusPlacement(page, '操作明细', '平台统计', info.project.name === 'mobile');
  await expect(page.getByRole('heading', { name: '继续工作', exact: true })).toHaveCount(0);
  const audit = page.getByRole('region', { name: '操作明细', exact: true }).getByRole('table');
  await stats.getByRole('button', { name: '查看关注事件' }).click();
  await expect(page.getByRole('combobox', { name: '事件状态' })).toContainText('需关注');
  await expect(audit).toContainText('auth.login.failed');
  const search = page.getByRole('searchbox', { name: '搜索操作或操作人' });
  await search.fill('missing-operation'); await search.press('Enter');
  await expect(page.getByText('没有匹配的操作记录', { exact: true })).toBeVisible();
  await search.fill(''); await search.press('Enter');
  await expect(audit).toContainText('auth.login.failed');
  await chooseOption(page, '统计范围', '最近 90 天');
  await expect(audit).toContainText('auth.login.failed');
  await chooseOption(page, '统计范围', '最近 7 天');
  await expect(audit).toContainText('auth.login.failed');
  await chooseOption(page, '事件状态', '全部状态');
  await search.fill(member.username); await search.press('Enter');
  await expect(audit).toContainText(member.username);
  await expect(audit).not.toContainText(member.id);
  await expect(audit).not.toContainText(other.username);
  if (info.project.name === 'chromium') {
    await expect(audit.getByRole('columnheader', { name: '操作人', exact: true })).toBeVisible();
    const header = audit.getByRole('columnheader', { name: '时间', exact: true });
    const time = audit.locator('tbody tr').first().locator('td').last().locator('time');
    expect(await header.evaluate(element => getComputedStyle(element).textAlign)).toMatch(/^(left|start)$/);
    expect(await time.evaluate(element => getComputedStyle(element).textAlign)).toMatch(/^(left|start)$/);
    await expect(time).toHaveCSS('white-space', 'nowrap');
  }
  await search.fill(''); await search.press('Enter');
  await expect(audit).toContainText(other.username);
  const trend = page.getByRole('article', { name: '请求趋势' });
  const requestData = trend.getByRole('table', { name: '每小时请求数据' });
  await expect(requestData).toBeAttached();
  await expect.poll(async () => Number(await requestData.locator('tbody tr:last-child td:first-of-type').textContent())).toBeGreaterThan(0);
  const plot = trend.locator('[data-slot="request-trend-chart"] svg.recharts-surface').first();
  await expect(plot).toBeVisible();
  await assertLiveIO(page, await owner.monitorSnapshot!());
  await capture(page, info, 'management');
  await english(page); await expect(page.getByRole('heading', { name: 'Request trends' })).toBeVisible();
  await capture(page, info, 'management-en');
  // Clearing browser state does not change the isolated SDK authors' datasets.
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await workspaceLogin(page, instance.url, member.username);
  const personal = page.getByRole('region', { name: '笔记统计' });
  await expect(personal.locator('article').filter({ hasText: '全部笔记' }).locator('strong')).toHaveText('2');
  await expect(page.getByRole('heading', { name: '继续工作' })).toBeVisible();
  await expect(page.getByRole('main').getByText('暂无公告', { exact: true })).toBeHidden();
  await expect(page.getByRole('heading', { name: '最新公告' })).toHaveCount(0);
  await expect(page.getByText('Other private draft')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '高频操作 Top 5' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '运行状态摘要' })).toHaveCount(0);
  await capture(page, info, 'personal');
  await english(page); await expect(page.getByRole('heading', { name: 'Continue working' })).toBeVisible();
  await capture(page, info, 'personal-en');
});
