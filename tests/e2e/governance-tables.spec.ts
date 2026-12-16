// Author: yunnuo <ymz@ebox.vip>
// Description: Real bulk role guards, menu handle sorting and responsive MCP metadata in both viewports and locales/themes.
import { mkdir } from 'node:fs/promises';
import { test, expect, installPlatform, sdkClient, loginClient, adminLogin, invokeMcpTool, memberPassword } from './fixtures';

test.use({ trace: 'off' });
test('role selection excludes super administrator and bulk operations preserve builtin and member guards', async ({ page, instance }) => {
  await installPlatform(instance);
  const owner = sdkClient(instance.url, 'administrator');
  await loginClient(owner, 'admin', 'administrator-password-strong');
  const first = await owner.web!.createRole({ name: 'Bulk alpha', permissions: [], menu_ids: [], action_ids: [], operation_ids: [], data_scope: 'self' });
  const second = await owner.web!.createRole({ name: 'Bulk beta', permissions: [], menu_ids: [], action_ids: [], operation_ids: [], data_scope: 'self' });
  await owner.web!.createUser({ username: 'role-member', email: 'role-member@example.test', password: memberPassword, role_ids: ['user', first.id] });
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  await page.goto(`${instance.url}/admin/roles`);
  await expect(page.getByRole('checkbox', { name: '选择角色 超级管理员', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: '选择角色 Bulk alpha', exact: true }).check();
  await page.getByRole('checkbox', { name: '选择角色 Bulk beta', exact: true }).check();
  await page.getByRole('button', { name: '批量停用', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: '批量停用角色', exact: true });
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click();
  await expect(dialog).toContainText('成功 2 项，跳过 0 项，失败 0 项。');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('switch', { name: '点击启用角色 Bulk alpha', exact: true })).not.toBeChecked();
  await page.getByRole('checkbox', { name: '选择本页角色', exact: true }).check();
  await page.getByRole('button', { name: '删除选中项', exact: true }).click();
  dialog = page.getByRole('dialog', { name: '批量删除角色', exact: true });
  await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(dialog).toContainText('成功 1 项，跳过 2 项，失败 0 项。');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: '选择角色 Bulk beta', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '选择角色 Bulk alpha', exact: true })).toBeChecked();
  const roles = (await owner.web!.roles()).items;
  expect(roles.find(role => role.id === first.id)).toMatchObject({ enabled: false, user_count: 1 });
  expect(roles.find(role => role.id === 'user')).toMatchObject({ builtin: true, enabled: true });
  expect(roles.some(role => role.id === second.id)).toBe(false);
});

test('menu handles sort safely and MCP call tables stay readable in Chinese/English and light/dark', async ({ page, instance }, info) => {
  test.setTimeout(120000);
  await installPlatform(instance);
  const owner = sdkClient(instance.url, 'administrator');
  await loginClient(owner, 'admin', 'administrator-password-strong');
  const role = await owner.web!.createRole({ name: 'MCP layout reader', permissions: ['mcp:access', 'notes:access'], menu_ids: [], action_ids: [], operation_ids: ['listNotes'], data_scope: 'self' });
  const member = await owner.web!.createUser({ username: `layout-${'member'.repeat(7)}`, email: 'layout@example.test', password: memberPassword, role_ids: ['user', role.id] });
  const token = await owner.web!.adminCreatePersonalToken({ user_id: member.id, role_id: role.id, name: `Layout automation ${'long-name-'.repeat(5)}`, remark: '', expires_in_days: 1 });
  const config = await owner.web!.getMcpConfig!();
  await owner.web!.patchMcpConfig!({ expected_revision: config.revision, enabled: true, pat_enabled: true });
  const tool = (await owner.web!.listMcpTools!()).items.find(tool => tool.name === 'notes.search')!;
  await owner.web!.patchMcpToolPolicy!('notes.search', { expected_version: tool.policy.version, expected_fingerprint: tool.fingerprint, enabled: true });
  expect((await invokeMcpTool(instance.url, token.token, 'notes.search')).isError).not.toBe(true);
  await adminLogin(page, instance.url, 'admin', 'administrator-password-strong');
  await page.goto(`${instance.url}/admin/menus`);
  await page.getByRole('button', { name: '展开全部', exact: true }).click();
  const original = await owner.web!.menuConfig();
  const candidates = original.nodes.filter(node => node.type === 'page' && node.surfaces.includes('administrator') && !node.disabled);
  const siblingsOf = (node: typeof candidates[number]) => candidates.filter(other => other.id !== node.id && other.parent_id === node.parent_id && other.section_id === node.section_id);
  const source = candidates.find(node => siblingsOf(node).some(other => other.sort < node.sort) && siblingsOf(node).some(other => other.sort > node.sort))!;
  const from = page.locator(`tr[data-node="${source.id}"]`);
  await from.scrollIntoViewIfNeeded();
  const handle = from.locator('[draggable="true"]');
  // Arrow keys and native mouse drag both use the same protected subtree move.
  const rowIndex = () => from.evaluate(row => [...row.parentElement!.children].indexOf(row));
  const beforeKeyboard = await rowIndex();
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(rowIndex).toBeGreaterThan(beforeKeyboard);
  // Read the keyboard-updated sibling order and drag across the immediately
  // preceding row. A stale, distant target made the touch branch scroll the
  // source handle out of the viewport before pointerdown.
  const afterKeyboard = await owner.web!.menuConfig();
  const movedSource = afterKeyboard.nodes.find(node => node.id === source.id)!;
  const movedSiblings = afterKeyboard.nodes.filter(node => node.type === 'page' && node.section_id === movedSource.section_id && node.parent_id === movedSource.parent_id).sort((a, b) => a.sort - b.sort);
  const movedIndex = movedSiblings.findIndex(node => node.id === source.id);
  const target = movedSiblings[movedIndex - 1];
  expect(target).toBeDefined();
  const to = page.locator(`tr[data-node="${target.id}"]`);
  if (info.project.name === 'chromium') {
    // Keep adjacent rows in view after the keyboard reorder.
    await to.scrollIntoViewIfNeeded();
    const start = (await handle.boundingBox())!;
    const end = (await to.boundingBox())!;
    await expect(handle).toBeInViewport();
    await expect(to).toBeInViewport();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2 + 8, start.y + start.height / 2, { steps: 2 });
    await page.mouse.move(end.x + 90, end.y + 8, { steps: 8 });
    await page.mouse.up();
  } else {
    await to.scrollIntoViewIfNeeded();
    await handle.scrollIntoViewIfNeeded();
    const start = (await handle.boundingBox())!;
    const end = (await to.boundingBox())!;
    await expect(handle).toBeInViewport();
    await expect(to).toBeInViewport();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end.x + 90, y: end.y + 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  await expect(page.getByText('有未保存的更改', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '保存菜单配置', exact: true }).click();
  await expect(page.getByText('菜单配置已保存', { exact: true }).first()).toBeVisible();
  const saved = await owner.web!.menuConfig();
  expect(saved.version).toBeGreaterThan(original.version);
  const savedSource = saved.nodes.find(node => node.id === source.id)!;
  const savedTarget = saved.nodes.find(node => node.id === target.id)!;
  expect(savedSource.parent_id).toBe(savedTarget.parent_id);
  expect(savedSource.sort).toBeLessThan(savedTarget.sort);
  await instance.restart();
  expect((await owner.web!.menuConfig()).nodes.find(node => node.id === source.id)?.sort).toBe(savedSource.sort);
  for (const locale of ['zh-CN', 'en']) for (const theme of ['light', 'dark']) {
    const en = locale === 'en';
    await page.addInitScript(({ locale, theme }) => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale, theme })), { locale, theme });
    const directory = `build/acceptance/governance-tables/${info.project.name}/${locale}-${theme}`;
    await mkdir(directory, { recursive: true });
    await page.goto(`${instance.url}/admin/menus`);
    await expect(page.getByRole('heading', { name: en ? 'Menu configuration' : '菜单配置', exact: true })).toBeVisible();
    await page.getByRole('button', { name: en ? 'Expand all' : '展开全部', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.getByRole('table').evaluate(table => table.parentElement!.scrollWidth <= table.parentElement!.clientWidth)).toBe(true);
    expect(await page.getByRole('columnheader', { name: en ? 'Allow display' : '允许显示', exact: true }).evaluate(header => {
      const range = document.createRange(); range.selectNodeContents(header);
      const box = header.getBoundingClientRect();
      return [...range.getClientRects()].every(rect => rect.left >= box.left && rect.right <= box.right);
    })).toBe(true);
    await expect(page.getByText(en ? 'Enabled' : '已开启', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: `${directory}/menus.png` });
    await page.goto(`${instance.url}/admin/ai-calls`);
    await expect(page.getByRole('button', { name: en ? 'Details' : '详情', exact: true })).toBeVisible();
    const filters = page.locator('[data-slot="data-table-toolbar"]');
    expect(await filters.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${directory}/calls.png` });
    await page.getByRole('button', { name: en ? 'Details' : '详情', exact: true }).click();
    const detail = page.getByRole('dialog', { name: en ? 'Call details' : '调用详情', exact: true });
    await expect(detail).toContainText(member.username);
    await expect(detail).toContainText(token.credential.name);
    expect(await detail.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
  }
  if (info.project.name === 'chromium') for (const width of [768, 1024, 1536]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${instance.url}/admin/menus`);
    await page.getByRole('button', { name: 'Expand all', exact: true }).click();
    expect(await page.getByRole('table').evaluate(table => table.parentElement!.scrollWidth <= table.parentElement!.clientWidth)).toBe(true);
    await page.screenshot({ path: `build/acceptance/governance-tables/chromium/en-dark/menus-${width}.png` });
  }
  await owner.web!.adminRevokePersonalToken(token.credential.id, true);
  const history = await owner.web!.listMcpCalls!();
  expect(history.items).toHaveLength(1);
  expect(history.items[0]).toMatchObject({ name: 'notes.search', credential_deleted: true, status: 'succeeded' });
});
