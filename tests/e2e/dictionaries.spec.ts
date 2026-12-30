// Author: yunnuo <ymz@ebox.vip>
// Description: Real bilingual dictionary CRUD, item status, revision conflicts and responsive directory/table layouts.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, sdkClient, loginClient, adminLogin, memberPassword, chooseOption } from './fixtures';

for (const locale of ['zh-CN', 'en'] as const) {
  test(`dictionary directory, item drawers and status persist (${locale})`, async ({ page, instance }, info) => {
    test.setTimeout(120000);
    await installPlatform(instance);
    const owner = sdkClient(instance.url, 'administrator');
    await loginClient(owner, 'admin', 'administrator-password-strong');
    await owner.web!.createUser({ username: 'dict-reader', email: 'dict-reader@example.test', password: memberPassword, role_ids: ['user'] });
    const reader = sdkClient(instance.url, 'user'); await loginClient(reader, 'dict-reader', memberPassword);
    await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
    await page.addInitScript(locale => { const preferences = JSON.parse(localStorage.getItem('unicore.preferences.v1') || '{}'); localStorage.setItem('unicore.preferences.v1', JSON.stringify({ ...preferences, locale, theme: preferences.theme || 'light' })); }, locale);
    await page.goto(`${instance.url}/admin/dictionaries`);
    const en = locale === 'en';
    await expect(page.getByRole('heading', { name: en ? 'Data dictionaries' : '数据字典', exact: true })).toHaveCount(1);
    const directoryPanel = page.getByRole('complementary', { name: en ? 'Dictionary directory' : '字典目录', exact: true });
    await directoryPanel.getByRole('button', { name: en ? 'Add type' : '新增类型', exact: true }).click();
    let editor = page.getByRole('dialog', { name: en ? 'Add dictionary' : '新增字典', exact: true });
    await editor.getByRole('textbox', { name: en ? 'Dictionary name' : '字典名称', exact: true }).fill('Order status');
    await editor.getByRole('textbox', { name: en ? 'Type code' : '类型编码', exact: true }).fill('order_status');
    await editor.getByRole('textbox', { name: en ? 'Description (optional)' : '描述（可选）', exact: true }).fill('Order lifecycle choices');
    await editor.getByRole('button', { name: en ? 'Create' : '创建', exact: true }).click();
    await expect(editor).toHaveCount(0);
    const region = page.getByRole('region', { name: en ? 'Dictionary items' : '字典项', exact: true });
    await expect(region.getByRole('heading', { name: 'Order status', exact: true })).toBeVisible();
    for (const [label, value, enabled] of [['Pending', 'pending', true], ['Done', 'done', false]] as const) {
      await region.getByRole('button', { name: en ? 'Add dictionary item' : '新增字典项', exact: true }).click();
      editor = page.getByRole('dialog', { name: en ? 'Add dictionary item' : '新增字典项', exact: true });
      await editor.getByRole('textbox', { name: en ? 'Label' : '显示标签', exact: true }).fill(label);
      await editor.getByRole('textbox', { name: en ? 'Value' : '值', exact: true }).fill(value);
      await editor.getByRole('textbox', { name: en ? 'Note' : '备注', exact: true }).fill(`Remark for ${label}`);
      if (!enabled) await editor.getByRole('switch', { name: en ? 'Enable' : '启用', exact: true }).click();
      const directory = `build/acceptance/dictionaries/${info.project.name}/${locale}-light`;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/item-drawer.png`, fullPage: true });
      await editor.getByRole('button', { name: en ? 'Save' : '保存', exact: true }).click();
      await expect(editor).toHaveCount(0);
    }
    const dictionary = (await owner.web!.dictionaries()).items.find(item => item.code === 'order_status')!;
    const pending = region.getByRole('switch', { name: en ? 'Enable dictionary item Pending' : '启用字典项 Pending', exact: true });
    const done = region.getByRole('switch', { name: en ? 'Enable dictionary item Done' : '启用字典项 Done', exact: true });
    await expect(done).not.toBeChecked();
    expect((await reader.web!.dictionaryByCode('order_status')).items.map(item => item.value)).toEqual(['pending']);
    await pending.click(); await expect(pending).not.toBeChecked();
    expect((await reader.web!.dictionaryByCode('order_status')).items).toEqual([]);
    await pending.click(); await expect(pending).toBeChecked();
    // Sorting persists via the shared handle, including the keyboard fallback on mobile.
    const firstHandle = region.getByRole('button', { name: en ? 'Reorder Done' : '排序 Done', exact: true });
    await firstHandle.focus(); await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await owner.web!.dictionary(dictionary.id)).items[0]?.value).toBe('done');
    await expect(firstHandle).toBeEnabled();
    const target = region.getByRole('row').filter({ has: page.getByRole('switch', { name: en ? 'Enable dictionary item Pending' : '启用字典项 Pending', exact: true }) });
    await target.scrollIntoViewIfNeeded();
    const start = (await firstHandle.boundingBox())!;
    const end = (await target.boundingBox())!;
    if (info.project.name === 'chromium') {
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(start.x + start.width / 2 + 8, start.y + start.height / 2, { steps: 2 });
      await page.mouse.move(end.x + 90, end.y + end.height - 3, { steps: 8 });
      await page.mouse.up();
    } else {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end.x + 90, y: end.y + end.height - 3 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    }
    await expect.poll(async () => (await owner.web!.dictionary(dictionary.id)).items[0]?.value).toBe('pending');

    // An open editor keeps its original precondition even after another administrator writes.
    await region.getByRole('button', { name: en ? 'Edit dictionary item Pending' : '编辑字典项 Pending', exact: true }).click();
    editor = page.getByRole('dialog', { name: en ? 'Edit dictionary item' : '编辑字典项', exact: true });
    await editor.getByRole('textbox', { name: en ? 'Label' : '显示标签', exact: true }).fill('My pending draft');
    const before = await owner.web!.dictionary(dictionary.id);
    await owner.web!.replaceDictionaryItems(dictionary.id, { expected_revision: before.revision, items: before.items.map(item => item.value === 'pending' ? { ...item, remark: 'Concurrent edit' } : item) });
    await editor.getByRole('button', { name: en ? 'Save' : '保存', exact: true }).click();
    await expect(editor.getByRole('alert')).toBeVisible();
    await expect(editor.getByRole('textbox', { name: en ? 'Label' : '显示标签', exact: true })).toHaveValue('My pending draft');
    expect((await owner.web!.dictionary(dictionary.id)).items.find(item => item.value === 'pending')?.remark).toBe('Concurrent edit');
    await expect(page.locator('[data-floating-error], [data-message-type=error]')).toHaveCount(1);
    await expect(editor.locator('form [role=alert]')).toHaveCount(0);
    await expect(editor.getByRole('button', { name: en ? 'Save' : '保存', exact: true })).toBeDisabled();
    await editor.locator('[data-floating-error]').getByRole('button', { name: en ? 'Refresh' : '刷新', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: en ? 'Confirm refresh' : '确认刷新', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(page.locator('[data-floating-error]')).toHaveCount(0);
    const latest = await owner.web!.dictionary(dictionary.id);
    await owner.web!.replaceDictionaryItems(dictionary.id, { expected_revision: latest.revision, items: [...latest.items, ...Array.from({ length: 23 }, (_, index) => ({ id: '', label: `Choice ${index}`, value: `choice_${index}`, remark: `Description ${index}`, sort: index + 3, status: 'active' as const }))] });
    await page.getByRole('button', { name: en ? 'Refresh dictionaries' : '刷新字典', exact: true }).click();
    const footer = region.locator('[data-slot="data-table-pagination"]');
    await expect(footer).toContainText(en ? '25 items' : '共 25 条');
    await region.getByRole('checkbox', { name: en ? 'Select dictionary items on this page' : '选择当前页字典项', exact: true }).check();
    await chooseOption(page, en ? 'Rows per page' : '每页条数', en ? '10 / page' : '10 条/页', footer);
    await expect(region.getByRole('table').locator('tbody tr')).toHaveCount(10);
    await expect(page.getByRole('region', { name: en ? 'Bulk actions' : '批量操作', exact: true })).toHaveCount(0);
    await chooseOption(page, en ? 'Rows per page' : '每页条数', en ? '100 / page' : '100 条/页', footer);
    await expect(region.getByRole('table').locator('tbody tr')).toHaveCount(25);
    if (info.project.name === 'chromium') await page.setViewportSize({ width: 1920, height: 1080 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(({ locale, theme }) => { localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme })); }, { locale, theme });
      await page.reload();
      await expect(region.getByRole('table').locator('tbody tr')).toHaveCount(20);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const actionOffsets = await region.getByRole('table').evaluate(table => {
        const header = table.querySelector('th[data-column="actions"]')!;
        const button = table.querySelector('tbody td[data-column="actions"] button')!;
        const range = document.createRange(); range.selectNodeContents(header);
        return { heading: range.getBoundingClientRect().left, button: button.getBoundingClientRect().left };
      });
      expect(Math.abs(actionOffsets.heading - actionOffsets.button)).toBeLessThan(1);
      if (info.project.name === 'chromium') {
        expect((await directoryPanel.boundingBox())!.width).toBeGreaterThanOrEqual(320);
        const tableBox = (await region.getByRole('table').boundingBox())!;
        const label = (await region.getByRole('table').locator('th[data-column="label"]').boundingBox())!;
        expect(label.width).toBeLessThan(tableBox.width * 0.3);
      }
      expect(await region.getByRole('table').locator('th').evaluateAll(headers => headers.flatMap(header => {
        const bounds = header.getBoundingClientRect();
        if (!bounds.width) return [];
        const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
        const clipped: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only')) continue;
          const range = document.createRange(); range.selectNodeContents(node);
          if (range.getBoundingClientRect().right > bounds.right + 1) clipped.push(`${node.textContent}: ${range.getBoundingClientRect().right} > ${bounds.right}`);
        }
        return clipped;
      }))).toEqual([]);
      const directory = `build/acceptance/dictionaries/${info.project.name}/${locale}-${theme}`;
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/directory.png`, fullPage: true });
    }
    const search = page.getByRole('searchbox', { name: en ? 'Search dictionary names or codes' : '搜索字典名称或编码', exact: true });
    await search.fill('not-found');
    await expect(page.getByText(en ? 'No matching dictionaries' : '没有匹配的字典', { exact: true })).toBeVisible();
    await search.fill('order_status');
    await expect(page.getByRole('button', { name: /Order status.*order_status/ })).toBeVisible();
    const itemSearch = region.getByRole('searchbox', { name: en ? 'Search dictionary items' : '搜索字典项', exact: true });
    await itemSearch.fill('Choice 22');
    await region.getByRole('checkbox', { name: en ? 'Select dictionary item Choice 22' : '选择字典项 Choice 22', exact: true }).check();
    const bulk = page.getByRole('region', { name: en ? 'Bulk actions' : '批量操作', exact: true });
    await bulk.getByRole('button', { name: en ? 'Delete' : '删除', exact: true }).click();
    const confirmation = page.getByRole('alertdialog', { name: en ? 'Delete selected dictionary items' : '删除选中字典项', exact: true });
    await confirmation.getByRole('button', { name: en ? 'Confirm' : '确认', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    expect((await owner.web!.dictionary(dictionary.id)).items.some(item => item.value === 'choice_22')).toBe(false);
    await itemSearch.fill('');
    await directoryPanel.getByRole('button', { name: en ? 'Edit type' : '编辑类型', exact: true }).click();
    editor = page.getByRole('dialog', { name: en ? 'Edit dictionary type' : '编辑字典类型', exact: true });
    await editor.getByRole('textbox', { name: en ? 'Dictionary name' : '字典名称', exact: true }).fill('Order states');
    await editor.getByRole('button', { name: en ? 'Save' : '保存', exact: true }).click();
    await expect(region.getByRole('heading', { name: 'Order states', exact: true })).toBeVisible();
    await region.getByRole('button', { name: en ? 'Delete dictionary item Done' : '删除字典项 Done', exact: true }).click();
    const removeItem = page.getByRole('alertdialog', { name: en ? 'Delete dictionary item' : '删除字典项', exact: true });
    await removeItem.getByRole('button', { name: en ? 'Confirm' : '确认', exact: true }).click();
    await expect(removeItem).toHaveCount(0);
    expect((await owner.web!.dictionary(dictionary.id)).items.some(item => item.value === 'done')).toBe(false);
  });
}
