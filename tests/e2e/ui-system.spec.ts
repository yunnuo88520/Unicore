// Author: yunnuo <ymz@ebox.vip>
// Description: Real DEV catalog flows and structural axe scans at desktop/375px; screenshots are evidence, not visual baselines.
import type { Page, TestInfo } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { baseIds, chartIds, compositeIds } from '../../packages/web-ui/src/pages/ui-preview/catalog';
import { test, expect } from './ui-system-fixtures';

type Locale = 'en' | 'zh-CN';
const categories = ['foundations', 'base', 'chart', 'composite', 'data-grid'] as const;
async function category(page: Page, id: typeof categories[number]) {
  const button = page.getByTestId(`catalog-category-${id}`);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
}
async function noPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth), { message: 'Horizontal overflow must stay inside local component scrollers' }).toBeLessThanOrEqual(1);
}
async function evidence(page: Page, info: TestInfo, locale: Locale, theme: string, name: string) {
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  const directory = join('build/ui-system', info.project.name, locale, theme);
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${name}.png`);
  await page.screenshot({ path, fullPage: false, animations: 'disabled' });
  await info.attach(`${locale}-${theme}-${name}`, { path, contentType: 'image/png' });
}

test('the development catalog opens directly without a business menu entry', async ({ page, uiSystem }, info) => {
  await page.goto(`${uiSystem.devURL}/ui-preview`);
  await expect(page.getByRole('heading', { level: 1, name: '组件预览', exact: true })).toBeVisible();
  if (info.project.name === 'mobile') await page.getByRole('button', { name: '打开导航', exact: true }).click();
  const sidebar = page.locator('.sidebar');
  await expect(sidebar.getByRole('button', { name: '工作台概览', exact: true })).toBeVisible();
  await expect(sidebar.getByText('组件预览', { exact: true })).toHaveCount(0);
});

test('settings and navigation adapt to available space, with draft and keyboard recovery', async ({ page, uiSystem }, info) => {
  await page.goto(`${uiSystem.devURL}/ui-preview`);
  await category(page, 'base');
  const search = page.getByRole('searchbox', { name: '查找组件与实现名称' });
  await search.fill('SettingsDialog');
  await search.press('Enter');
  const sample = page.locator('#sample-settings-modal');
  await expect(sample).toBeFocused();
  const trigger = sample.getByRole('button', { name: '打开设置' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '项目设置' });
  await expect(dialog).toBeVisible();
  const mobile = info.project.name === 'mobile';
  const bounds = await dialog.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width - 30);
  if (!mobile) expect(bounds!.width).toBeGreaterThanOrEqual(600);
  const field = dialog.getByRole('textbox', { name: /项目名称/ });
  const nav = dialog.getByRole('navigation');
  const formBox = await field.boundingBox();
  const navBox = await nav.boundingBox();
  if (mobile) expect(formBox!.y).toBeGreaterThan(navBox!.y + navBox!.height);
  else expect(formBox!.width).toBeGreaterThan(320);
  for (const area of [nav, page.locator('#sample-sidebar nav')]) {
    const heights = await area.locator('button').evaluateAll(buttons => buttons.map(button => button.clientHeight));
    expect(heights.length).toBeGreaterThan(1);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(36);
  }
  await field.fill('Example');
  await nav.getByRole('button', { name: '通知偏好' }).click();
  await dialog.getByRole('switch', { name: '任务提醒' }).click();
  await nav.getByRole('button', { name: '基本信息' }).click();
  await expect(field).toHaveValue('Example');
  await dialog.getByRole('button', { name: '保存设置' }).click();
  await expect(sample).toContainText('已关闭任务提醒');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await field.fill('Discard');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await expect(field).toHaveValue('Example');
  await page.keyboard.press('Escape');
  const stats = page.locator('#sample-stat-cards [data-sample-surface]');
  const cards = stats.getByRole('article');
  await expect(cards).toHaveCount(2);
  const edgeGap = await stats.evaluate(el => el.getBoundingClientRect().right - el.querySelectorAll('article')[1].getBoundingClientRect().right);
  expect(Math.abs(edgeGap)).toBeLessThan(2);
  if (mobile) {
    const calendar = page.locator('#sample-calendar');
    const tableWidth = (await calendar.getByRole('table').boundingBox())!.width;
    expect(tableWidth).toBeLessThanOrEqual((await calendar.boundingBox())!.width + 1);
    await calendar.getByRole('button', { name: /13.*的日程/ }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: '设计评审' })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await noPageOverflow(page);
});

for (const locale of ['en', 'zh-CN'] as const) {
  test(`catalog navigation and accessible local flows (${locale})`, async ({ page, uiSystem }, info) => {
    await page.addInitScript(({ locale }) => {
      localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme: 'system' }));
    }, { locale });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto(`${uiSystem.devURL}/ui-preview`);
    await expect(page.getByRole('heading', { level: 1, name: locale === 'en' ? 'Component preview' : '组件预览', exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    expect(page.viewportSize()?.width).toBe(info.project.name === 'mobile' ? 375 : 1280);

    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const id of categories) {
        await category(page, id);
        const expectedIds = id === 'base' ? [...baseIds] : id === 'chart' ? [...chartIds] : id === 'composite' ? compositeIds.filter(value => value !== 'data-grid') : id === 'data-grid' ? ['data-grid'] : ['color', 'typography'];
        await expect(page.locator('[data-catalog-id]')).toHaveCount(expectedIds.length);
        expect(await page.locator('[data-catalog-id]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-catalog-id')))).toEqual(expectedIds);
        for (const family of expectedIds) await expect(page.locator(`[data-catalog-id="${family}"]`).getByRole('heading', { level: 2 }).first().locator('code')).toHaveText(family);
        await noPageOverflow(page);
        if (id === 'composite') {
          const profile = page.locator('[data-catalog-id="agent-creator"] form');
          const width = await profile.evaluate(element => element.getBoundingClientRect().width);
          expect(width).toBeLessThanOrEqual(577);
          expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
        }
        if (id === 'base') await expect(page.getByText(/one · false · 42/)).toHaveCount(0);
        await evidence(page, info, locale, theme, id);
        const featured = id === 'composite' ? ['composer-panel', 'calendar', 'agent-creator'] : id === 'chart' ? ['area', 'radial'] : id === 'data-grid' ? ['data-grid'] : [];
        for (const family of featured) {
          const section = page.locator(`[data-catalog-id="${family}"]`);
          await section.scrollIntoViewIfNeeded();
          const directory = join('build/ui-system', info.project.name, locale, theme);
          const path = join(directory, `component-${family}.png`);
          // Sticky workspace chrome must not paint over tall component captures.
          await page.addStyleTag({ content: '.topbar { visibility: hidden !important; }' });
          try { await section.screenshot({ path, animations: 'disabled' }); }
          finally { await page.locator('style').filter({ hasText: '.topbar { visibility: hidden !important; }' }).evaluateAll(nodes => nodes.forEach(node => node.remove())); }
          await info.attach(`${locale}-${theme}-component-${family}`, { path, contentType: 'image/png' });
        }
      }
    }

    await category(page, 'composite');
    const selectionSample = page.locator('[data-catalog-id="selection-bar"]');
    await selectionSample.scrollIntoViewIfNeeded();
    await selectionSample.getByRole('button', { name: locale === 'en' ? 'Simulate selection' : '模拟选择', exact: true }).click();
    const selectionBar = page.getByRole('region', { name: locale === 'en' ? 'Bulk actions' : '批量操作', exact: true });
    await expect(selectionBar).toBeVisible();
    await expect(selectionBar.getByRole('status')).toContainText('3');
    await expect(selectionBar.getByRole('button', { name: locale === 'en' ? 'Delete selected' : '删除选中项', exact: true })).toBeVisible();
    await noPageOverflow(page);
    await evidence(page, info, locale, 'dark', 'selection-bar');
    await selectionBar.getByRole('button', { name: locale === 'en' ? 'Clear selection' : '取消选择', exact: true }).click();
    await expect(selectionBar).toHaveCount(0);

    await category(page, 'base');
    const input = page.locator('[data-catalog-id="input"]').getByRole('textbox', { name: locale === 'en' ? 'Account' : '账号', exact: true });
    await input.fill('sample-local-input');
    await expect(input).toHaveValue('sample-local-input');
    const dropdown = page.locator('[data-catalog-id="dropdown"]');
    await dropdown.getByRole('button', { name: locale === 'en' ? 'Open menu' : '打开菜单', exact: true }).click();
    await page.getByRole('menuitem', { name: locale === 'en' ? 'New note' : '新建笔记', exact: true }).click();
    await expect(dropdown.getByRole('status')).toContainText(locale === 'en' ? 'New note' : '新建笔记');
    const calendar = page.locator('[data-catalog-id="date-calendar"]');
    const day = calendar.getByRole('grid').first().getByRole('button', { name: /14/ }).first();
    await day.click();
    await expect(day.locator('..')).toHaveAttribute('aria-selected', 'true');
    await expect(calendar.getByRole('status').first()).toContainText('2026-11-14');
    await day.press('ArrowRight');
    await expect(calendar.locator('button[data-date="2026-11-15"]').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(calendar.getByRole('status').first()).toContainText('2026-11-15');
    await noPageOverflow(page);

    await category(page, 'data-grid');
    const sample = page.locator('[data-catalog-id="data-grid"]');
    const grid = sample.getByRole('grid');
    await expect(grid).toHaveAttribute('aria-rowcount', '121');
    await grid.getByRole('gridcell', { name: 'Sample 1', exact: true }).click();
    await grid.press('Enter');
    const editor = grid.getByRole('textbox', { name: locale === 'en' ? 'Edit Name' : '编辑 名称', exact: true });
    await editor.fill('Edited sample');
    await editor.press('Enter');
    await expect(grid.getByRole('gridcell', { name: 'Edited sample', exact: true })).toBeVisible();
    await sample.getByRole('button', { name: locale === 'en' ? 'Undo' : '撤销', exact: true }).click();
    await expect(grid.getByRole('gridcell', { name: 'Sample 1', exact: true })).toBeVisible();
    await sample.getByRole('button', { name: locale === 'en' ? 'Redo' : '重做', exact: true }).click();
    await expect(grid.getByRole('gridcell', { name: 'Edited sample', exact: true })).toBeVisible();
    const search = sample.getByRole('textbox', { name: locale === 'en' ? 'Search rows' : '搜索行', exact: true });
    await search.fill('Edited sample');
    await expect(grid).toHaveAttribute('aria-rowcount', '2');
    await sample.getByRole('button', { name: locale === 'en' ? 'Export CSV' : '导出 CSV', exact: true }).click();
    await expect(sample.getByRole('status')).toContainText('Edited sample');
    await noPageOverflow(page);
    await evidence(page, info, locale, 'dark', 'grid-edited');
  });
}

for (const locale of ['zh-CN', 'en'] as const) for (const theme of ['light', 'dark']) {
  test(`form audit: shared control states (${locale}, ${theme})`, async ({ page, uiSystem }, info) => {
    const width = info.project.name === 'mobile' ? 375 : 1440;
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.addInitScript(prefs => localStorage.setItem('unicore.preferences.v1', JSON.stringify(prefs)), { locale, theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${uiSystem.devURL}/ui-preview`);
    await category(page, 'base');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const dir = `build/form-audit/${width}/${locale}-${theme}`;
    await mkdir(dir, { recursive: true });
    const shot = (id: string) => page.screenshot({ path: `${dir}/${id}.png`, animations: 'disabled' });
    const center = async (id: string) => {
      const sample = page.locator(`#sample-${id}`);
      await sample.evaluate(el => el.scrollIntoView({ block: 'center' }));
      return sample;
    };
    const input = await center('input');
    const invalid = input.locator('input[aria-invalid=true]');
    await invalid.focus();
    const danger = await invalid.evaluate(el => getComputedStyle(el).borderColor);
    const caption = input.locator('label').last();
    await expect(caption).toHaveCSS('font-size', '13px');
    expect(await caption.evaluate(el => getComputedStyle(el).color)).not.toEqual(danger);
    await expect(input.getByRole('alert')).toHaveCSS('font-size', '12px');
    await shot('floating-error-disabled');
    const number = (await center('number-field')).getByRole('spinbutton');
    await expect(number).toHaveCSS('appearance', 'textfield');
    await shot('number');
    const checks = await center('radio');
    for (const role of ['switch', 'checkbox', 'radio'] as const) await expect(checks.getByRole(role).last()).toHaveCSS('border-color', danger);
    await shot('choices');
    const tags = (await center('tag-group')).getByRole('textbox');
    await tags.fill('Design'); await tags.press('Enter'); await tags.fill('Design'); await tags.press('Enter');
    await expect(tags).toHaveCSS('font-size', '14px');
    await expect(tags.locator('..')).toHaveCSS('border-color', danger);
    await shot('tags');
    const selects = await center('select');
    const readOnly = selects.locator('[aria-readonly=true]');
    await expect(readOnly).toHaveCount(4);
    const background = await readOnly.first().evaluate(el => getComputedStyle(el).backgroundColor);
    for (const trigger of await readOnly.all()) {
      const idle = await trigger.evaluate(el => getComputedStyle(el).borderColor);
      await trigger.hover(); await expect(trigger).toHaveCSS('border-color', idle);
      await trigger.click(); await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expect(trigger).toHaveCSS('background-color', background);
    }
    await shot('readonly');
    const combo = selects.locator('input[role=combobox]').first();
    const clear = combo.locator('..').getByRole('button');
    expect((await clear.boundingBox())!.height).toBeLessThan((await combo.boundingBox())!.height);
    await expect(combo.locator('..').locator('svg.lucide-chevron-down')).toBeVisible();
    const focus = await input.locator('#preview-input').evaluate(el => { (el as HTMLElement).focus(); return getComputedStyle(el).borderColor; });
    for (const [id, trigger] of [
      ['select', selects.locator('[data-slot=select-trigger]').first()], ['auto-combobox', combo],
      ['multi-select', selects.locator('button[aria-haspopup=listbox]:not([data-slot])').first()],
      ['cascader', page.locator('#sample-tree-view button[aria-haspopup=dialog]').first()],
      ['date-picker', page.locator('#sample-date-picker button[aria-haspopup=dialog]').first()],
    ] as const) {
      await trigger.evaluate((el, date) => { el.scrollIntoView({ block: 'center' }); if (date) window.scrollBy(0, innerHeight / 2 - 140); }, id === 'date-picker');
      await trigger.click();
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await expect(trigger).toHaveCSS('font-size', '14px');
      await expect(trigger).toHaveCSS('border-color', focus);
      if (id !== 'date-picker') {
        const option = page.locator('[data-radix-popper-content-wrapper] [role=option]').first();
        await expect(option).toHaveCSS('font-size', '14px');
        if (id === 'cascader' || id === 'multi-select') await option.click();
      } else {
        const popup = page.locator('[data-radix-popper-content-wrapper] [role=dialog]');
        await expect(popup).toBeInViewport({ ratio: 0.99 });
        await expect(popup.getByRole('grid')).toBeVisible();
        await expect(popup.locator('[id$="-format"]')).toHaveCSS('font-size', '12px');
      }
      await shot(id);
      await page.keyboard.press('Escape');
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    }
    await noPageOverflow(page);
  });
}

test('shared form controls support slot editing, ranges, tags and cascading choices', async ({ page, uiSystem }, info) => {
  await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en', theme: 'dark' })));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${uiSystem.devURL}/ui-preview`);
  await category(page, 'base');
  const otp = page.locator('[data-catalog-id="input-otp"]');
  const code = otp.getByRole('textbox', { name: 'Code', exact: true });
  await code.pressSequentially('123');
  await code.press('Backspace');
  await expect(code).toHaveValue('12');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('123456'));
  await code.press('ControlOrMeta+A');
  await code.press('ControlOrMeta+V');
  await expect(code).toHaveValue('123456');
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  const bounds = (await code.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width * 2.5 / 6, bounds.y + bounds.height / 2);
  await page.keyboard.type('9');
  await expect(code).toHaveValue('129456');
  const slider = page.locator('[data-catalog-id="slider"]');
  const lower = slider.getByRole('spinbutton', { name: 'Minimum', exact: true });
  await lower.fill('25');
  await expect(slider.getByRole('slider', { name: /Minimum/ })).toHaveValue('25');
  await slider.getByRole('slider', { name: /Minimum/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(lower).toHaveValue('26');
  const tags = page.locator('[data-catalog-id="tag-group"]');
  const tag = tags.getByRole('textbox', { name: 'Tags', exact: true });
  await tag.fill('TypeScript'); await tag.press('Enter');
  await expect(tags.getByRole('button', { name: 'Remove TypeScript', exact: true })).toBeVisible();
  await tags.getByRole('button', { name: 'Remove TypeScript', exact: true }).click();
  await expect(tags.getByRole('button', { name: 'Remove TypeScript', exact: true })).toHaveCount(0);
  const dates = page.locator('[data-catalog-id="date-picker"]');
  const birthday = dates.getByRole('group', { name: 'Date of birth', exact: true });
  await birthday.getByRole('listbox', { name: 'Year', exact: true }).selectOption('2000');
  await birthday.getByRole('listbox', { name: 'Month', exact: true }).selectOption('2');
  await birthday.getByRole('listbox', { name: 'Day', exact: true }).selectOption('29');
  await expect(dates.getByRole('status').last()).toContainText('2000-02-29');
  await birthday.getByRole('listbox', { name: 'Year', exact: true }).selectOption('2001');
  await expect(birthday.getByRole('listbox', { name: 'Day', exact: true })).toHaveValue('28');
  const directory = join('build/ui-system', info.project.name, 'en', 'dark');
  await mkdir(directory, { recursive: true });
  await birthday.screenshot({ path: join(directory, 'form-birth-date.png'), animations: 'disabled' });
  await page.locator('[data-catalog-id="tree-view"]').getByRole('button', { name: 'Cascading selection', exact: true }).click();
  const cascade = page.getByRole('dialog', { name: 'Cascading selection', exact: true });
  await cascade.getByRole('option', { name: 'Option one', exact: true }).click();
  await cascade.getByRole('option', { name: 'Option two', exact: true }).click();
  await expect(cascade.getByRole('listbox')).toHaveCount(3);
  await page.screenshot({ path: join(directory, 'form-cascader.png'), animations: 'disabled' });
  await cascade.getByRole('option', { name: 'Option three', exact: true }).click();
  await expect(cascade).toHaveCount(0);
  await noPageOverflow(page);
});

test('rich notifications expose named controls, pause on hover and pass an axe scan', async ({ page, uiSystem }) => {
  await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en', theme: 'light' })));
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto(`${uiSystem.devURL}/ui-preview`);
  await category(page, 'base');
  const sample = page.locator('[data-catalog-id="notification-viewport"]');
  await sample.scrollIntoViewIfNeeded();
  for (const name of ['Information notification', 'Success notification', 'Error notification', 'Notification with actions']) {
    await sample.getByRole('button', { name, exact: true }).click();
  }
  const region = page.locator('[data-notification-position]');
  await expect(region.getByRole('group')).toHaveCount(4);
  await expect(region.getByRole('alert')).toHaveCount(1);
  await expect(region.getByRole('alert').getByRole('button')).toHaveCount(0);
  const closeButtons = region.getByRole('button', { name: /^Dismiss notification:/ });
  await expect(closeButtons).toHaveCount(4);
  expect(new Set(await closeButtons.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).size).toBe(4);
  const first = region.getByRole('group').first();
  const countdown = first.locator('[data-notification-countdown]');
  await first.hover();
  await expect(countdown).toHaveCSS('animation-play-state', 'paused');
  await page.mouse.move(10, 10);
  await expect(countdown).toHaveCSS('animation-play-state', 'running');
  await first.getByRole('button', { name: /^Dismiss notification:/ }).focus();
  await expect(countdown).toHaveCSS('animation-play-state', 'paused');
  await sample.getByRole('button', { name: 'Information notification', exact: true }).focus();
  await expect(countdown).toHaveCSS('animation-play-state', 'running');
  const results = await new AxeBuilder({ page })
    .include('[data-catalog-id="notification-viewport"]')
    .include('[data-notification-position]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map(violation => violation.id)).toEqual([]);
  await region.getByRole('button', { name: 'Dismiss notification: New version available', exact: true }).click();
  await expect(region.getByRole('group')).toHaveCount(3);
});

test('catalog component surfaces pass structural axe scans', async ({ page, uiSystem }) => {
  await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en', theme: 'light' })));
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto(`${uiSystem.devURL}/ui-preview`);
  for (const id of categories) {
    await category(page, id);
    // Existing shared palette contrast is a separate design-token remediation;
    // this gate covers component roles, names, ARIA relationships and semantics.
    const results = await new AxeBuilder({ page }).include('[data-catalog-id]').disableRules(['color-contrast']).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map(violation => ({ id: violation.id, targets: violation.nodes.map(node => node.target) })), `axe violations on ${id}`).toEqual([]);
  }
});
