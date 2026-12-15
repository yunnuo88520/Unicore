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
    }
  }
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
  await expect(page.getByRole('heading', { name: '高频操作 Top 5', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '继续工作', exact: true })).toHaveCount(0);
  await stats.getByRole('button', { name: '查看关注事件' }).click();
  await expect(page.getByRole('combobox', { name: '事件状态' })).toContainText('需关注');
  await expect(page.getByRole('table')).toContainText('auth.login.failed');
  const search = page.getByRole('searchbox', { name: '搜索操作或操作人' });
  await search.fill('missing-operation'); await search.press('Enter');
  await expect(page.getByText('没有匹配的操作记录', { exact: true })).toBeVisible();
  await search.fill(''); await search.press('Enter');
  await expect(page.getByRole('table')).toContainText('auth.login.failed');
  await chooseOption(page, '统计范围', '最近 90 天');
  await expect(page.getByRole('table')).toContainText('auth.login.failed');
  await page.getByText('查看每日数据', { exact: true }).click();
  await expect(page.getByRole('table').first().getByRole('row')).toHaveCount(91);
  await page.getByText('查看每日数据', { exact: true }).click();
  await chooseOption(page, '统计范围', '最近 7 天');
  await expect(page.getByRole('table')).toContainText('auth.login.failed');
  await chooseOption(page, '事件状态', '全部状态');
  await search.fill(member.username); await search.press('Enter');
  const audit = page.getByRole('table');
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
  await capture(page, info, 'management');
  await english(page); await expect(page.getByRole('heading', { name: 'Top 5 operations' })).toBeVisible();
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
  await capture(page, info, 'personal');
  await english(page); await expect(page.getByRole('heading', { name: 'Continue working' })).toBeVisible();
  await capture(page, info, 'personal-en');
});
