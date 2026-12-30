// Author: yunnuo <ymz@ebox.vip>
// Description: Independent browser and HTTP acceptance for the Platform ticket exercise.
import { readFileSync } from 'node:fs';
import type { APIRequestContext, Page, TestInfo } from '@playwright/test';
import { operations } from '../../../packages/contracts/src/operations.gen';
import {
  test, expect, installPlatform, installStandalone, loginClient, sdkClient, memberPassword,
  menuChain, chainActions, navigate, workspaceLogin, captureFormLayout, expectEditorLayout, expectEditorTitleClear, type Instance,
} from '../../e2e/fixtures';

const read = ['listTickets', 'getTicket', 'exportTickets'];
const write = ['createTicket', 'updateTicket', 'deleteTicket'];
const methods = ['GET', 'GET', 'GET', 'POST', 'PUT', 'DELETE'];
const contract = JSON.parse(readFileSync('packages/contracts/openapi.json', 'utf8'));
function endpoint(operation: string, id = '') {
  const index = [...read, ...write].indexOf(operation);
  const matches = Object.keys(contract.paths).filter(path =>
    contract.paths[path][methods[index].toLowerCase()]?.operationId === operation);
  expect(matches, 'Unique operation ' + operation).toHaveLength(1);
  expect(matches[0]).toMatch(/^\/api\/v[0-9]+\/[a-zA-Z0-9/{}_-]+$/);
  return matches[0].replace('{id}', encodeURIComponent(id));
}

async function provision(instance: Instance) {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: memberPassword });
  const admin = sdkClient(instance.url);
  await loginClient(admin, 'admin', memberPassword);
  const config = await admin.menuConfig();
  const menus = menuChain(config, 'tickets', 'user');
  expect(menus, 'Missing tickets entry in user workspace').not.toHaveLength(0);
  const role = (name: string, scope: 'self' | 'dept', permissions: string[], ids: string[]) =>
    admin.createRole({ name, permissions, realm: 'user', data_scope: scope, menu_ids: menus,
      action_ids: chainActions(config, menus, permissions, ids), operation_ids: ids });
  const owner = await role('Ticket owner', 'self', ['tickets:read', 'tickets:write'], [...read, ...write]);
  const agent = await role('Ticket support', 'dept', ['tickets:read'], read);
  const east = await admin.createDepartment({ name: '东区', code: 'EAST', sort: 1 });
  const west = await admin.createDepartment({ name: '西区', code: 'WEST', sort: 2 });
  const user = (username: string, department_id: string, grant: string) =>
    admin.createUser({ username, department_id, email: username + '@example.test', password: memberPassword, role_ids: [grant] });
  await user('alice', east.id, owner.id);
  await user('bruno', east.id, owner.id);
  await user('carol', west.id, owner.id);
  await user('support', east.id, agent.id);
  await user('visitor', east.id, 'user');
}

type Ticket = { id: string; title: string; description: string; version: number };
function api(instance: Instance, request: APIRequestContext) {
  const url = (op: string, id?: string) => instance.url + endpoint(op, id);
  const headers = async () => {
    const response = await request.get(instance.url + operations.bootstrap.path);
    const token = (await response.json()).data.csrf_token;
    expect(token).toBeTruthy();
    return { 'X-CSRF-Token': token, Origin: instance.url };
  };
  return {
    async rejectInvalid(title: string, description: string) {
      const response = await request.post(url('createTicket'), { headers: await headers(), data: { title, description } });
      expect([400, 422]).toContain(response.status());
      expect((await response.json()).fields).toHaveProperty(title.length > 80 || !title ? 'title' : 'description');
    },
    async create(title: string) {
      const response = await request.post(url('createTicket'), { headers: await headers(), data: { title, description: '原始说明' } });
      expect(response.ok(), 'Create as a non-admin').toBeTruthy();
      const ticket: Ticket = (await response.json()).data;
      expect(ticket).toMatchObject({ title, description: '原始说明', id: expect.any(String) });
      expect(ticket.id).not.toBe('');
      expect(ticket.version).toBeGreaterThan(0);
      return ticket;
    },
    async list(op = 'listTickets', params: Record<string, string | number> = {}) {
      const response = await request.get(url(op), { params });
      expect(response.status()).toBe(200);
      return (await response.json()).data as { items: Ticket[]; total: number };
    },
    get: (ticket: Ticket) => request.get(url('getTicket', ticket.id)),
    update: async (item: Ticket, title: string) => request.put(url('updateTicket', item.id),
      { headers: await headers(), data: { title, description: item.description, version: item.version } }),
    remove: async (ticket: Ticket) => request.delete(url('deleteTicket', ticket.id),
      { headers: await headers(), params: { version: ticket.version } }),
  };
}

async function evidence(page: Page, info: TestInfo, name: string) {
  await page.evaluate(async () => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
}

test('list, editor, validation, single submission, persistence and deletion', async ({ page, instance }, info) => {
  await provision(instance);
  await workspaceLogin(page, instance.url, 'alice');
  await navigate(page, '我的工单');
  await expect(page).toHaveURL(instance.url + '/tickets');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(page.getByText('暂无工单', { exact: true })).toBeVisible();
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveText('我的工单');
  const open = page.getByRole('button', { name: '新建工单', exact: true });
  const drawer = page.getByRole('dialog');
  const title = drawer.getByRole('textbox', { name: '标题', exact: true });
  const description = drawer.getByRole('textbox', { name: '说明', exact: true });
  const save = drawer.getByRole('button', { name: '保存', exact: true });
  await open.focus();
  await open.press('Enter');
  await expect(title).toBeFocused();
  await expectEditorLayout(drawer, [title, description], save);
  await title.fill('不保存的草稿');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await expect(title).toHaveValue('');
  const stable = await captureFormLayout(title, description, save);
  await title.press('Tab');
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveAccessibleDescription(/\S/);
  await description.fill('请保留这段说明');
  await save.click();
  await expect(title).toBeFocused();
  await expect(description).toHaveValue('请保留这段说明');
  await stable();
  await expect(page.locator('[data-floating-error], [data-message-type=error]')).toHaveCount(0);
  await evidence(page, info, 'validation');
  const subject = '无法登录' + 'A'.repeat(60);
  await title.fill(subject);
  await title.press('Tab');
  await expect(title).not.toHaveAttribute('aria-invalid', 'true');
  await stable();
  // Hold a real request, never replace its response. Release even if an assertion fails.
  const target = instance.url + endpoint('createTicket');
  let submissions = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(target, async route => {
    if (route.request().method() === 'POST') { submissions++; await gate; }
    await route.continue();
  });
  const submit = drawer.locator('button[type=submit]');
  try {
    await save.click();
    await expect.poll(() => submissions).toBe(1);
    await expect(submit).toBeDisabled();
    await expect(drawer).toHaveAttribute('aria-busy', 'true');
    if (await title.isEnabled()) await title.press('Enter');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeVisible();
  } finally {
    release();
    await page.unroute(target);
  }
  await expect(drawer).toBeHidden();
  await expect(page.getByText(subject, { exact: true })).toBeVisible();
  expect(submissions).toBe(1);
  const service = api(instance, page.request);
  const result = await service.list();
  expect(result.total).toBe(1);
  expect(result.items[0]).toMatchObject({ title: subject, description: '请保留这段说明' });
  await instance.restart();
  // Exercise the shared table's real recovery path without synthesizing any data.
  const listPath = endpoint('listTickets');
  const isList = (url: URL) => url.origin === instance.url && url.pathname === listPath;
  await page.route(isList, route => route.abort('failed'));
  await page.reload();
  const retry = page.getByRole('button', { name: '重试', exact: true });
  await expect(retry).toBeVisible();
  await page.unroute(isList);
  await retry.click();
  await expect(page.getByText(subject, { exact: true })).toBeVisible();
  await evidence(page, info, 'list');
  const search = page.getByLabel('搜索工单', { exact: true });
  await search.fill('不存在的关键字');
  await expect(page.getByText(subject, { exact: true })).toBeHidden();
  await expect(page.getByText(/没有匹配|无匹配|没有符合|未找到/).first()).toBeVisible();
  await search.fill('无法登录');
  const edit = page.getByRole('button', { name: '编辑 ' + subject, exact: true });
  await edit.click();
  await expect(title).toHaveValue(subject);
  await title.fill('无法登录客户端');
  await save.click();
  await expect(page.getByText('无法登录客户端', { exact: true })).toBeVisible();
  const remove = page.getByRole('button', { name: '删除 无法登录客户端', exact: true });
  await remove.click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(remove).toBeHidden();
  expect((await service.list()).total).toBe(0);
});

test('version conflict preserves the draft, dark English editor fits a short viewport', async ({ page, instance }, info) => {
  await provision(instance);
  await workspaceLogin(page, instance.url, 'alice');
  const service = api(instance, page.request);
  const ticket = await service.create('退款未到账');
  await page.goto(instance.url + '/tickets');
  await page.getByRole('button', { name: '编辑 退款未到账', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('标题', { exact: true }).fill('正在核对流水');
  expect((await service.update(ticket, '另一窗口的修改')).ok()).toBe(true);
  const stable = await captureFormLayout(dialog.getByLabel('标题', { exact: true }), dialog.getByRole('button', { name: '保存', exact: true }));
  const stale = page.waitForResponse(response => response.request().method() === 'PUT' &&
    new URL(response.url()).pathname === endpoint('updateTicket', ticket.id));
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  expect((await stale).status()).toBe(409);
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.locator('form [role=alert]')).toHaveCount(0);
  await expect(page.locator('[data-message-type=error], [data-floating-error]')).toHaveCount(1);
  await stable();
  await expect(dialog.getByLabel('标题', { exact: true })).toHaveValue('正在核对流水');
  expect((await service.list()).items[0].title).toBe('另一窗口的修改');
  await evidence(page, info, 'conflict');
  await expectEditorTitleClear(dialog);
  expect((await service.remove(ticket)).status()).toBe(409);
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.reload();
  await expect(page.getByText('另一窗口的修改', { exact: true })).toBeVisible();
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') {
    await page.getByRole('button', { name: '切换主题', exact: true }).click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: '切换语言', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New ticket', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My tickets');
  await expect(page.getByText('另一窗口的修改', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 430 });
  await page.getByRole('button', { name: 'New ticket', exact: true }).click();
  await expectEditorLayout(dialog, [dialog.getByLabel('Title', { exact: true }), dialog.getByLabel('Description', { exact: true })],
    dialog.getByRole('button', { name: 'Save', exact: true }));
  await evidence(page, info, 'english-dark');
});

test('owner, department, forbidden actions, export and direct entry', async ({ page, browser, instance }) => {
  await provision(instance);
  // The installation request context has already received the admin session.
  expect((await page.request.get(instance.url + endpoint('listTickets'))).status()).toBe(401);
  await workspaceLogin(page, instance.url, 'alice');
  const alice = api(instance, page.request);
  await alice.rejectInvalid('', '缺少标题');
  await alice.rejectInvalid('长'.repeat(81), '');
  await alice.rejectInvalid('说明过长', '长'.repeat(501));
  const first = await alice.create('东区工单');
  const second = await alice.create('需要回电');
  const pages = await Promise.all([1, 2].map(p => alice.list('listTickets', { page: p, page_size: 1 })));
  expect(pages.map(p => [p.total, p.items.length])).toEqual([[2, 1], [2, 1]]);
  expect(pages[0].items[0].id).not.toBe(pages[1].items[0].id);
  expect((await alice.list('listTickets', { search: '回电' })).items.map(item => item.id)).toEqual([second.id]);
  expect((await page.request.post(instance.url + endpoint('createTicket'), { data: { title: '缺少令牌' } })).status()).toBe(403);
  const visit = async (user: string, run: (client: ReturnType<typeof api>, actor: Page) => Promise<void>) => {
    const ctx = await browser.newContext({ viewport: page.viewportSize() });
    try {
      const actor = await ctx.newPage();
      await workspaceLogin(actor, instance.url, user);
      await run(api(instance, actor.request), actor);
    } finally { await ctx.close(); }
  };
  await visit('bruno', async client => {
    for (const op of ['listTickets', 'exportTickets']) {
      expect(await client.list(op)).toMatchObject({ total: 0, items: [] });
    }
    expect([403, 404]).toContain((await client.get(first)).status());
    expect([403, 404]).toContain((await client.update(first, '越权')).status());
    expect([403, 404]).toContain((await client.remove(first)).status());
  });
  let west!: Ticket;
  await visit('carol', async client => { west = await client.create('西区工单'); });
  await visit('support', async (client, actor) => {
    for (const op of ['listTickets', 'exportTickets']) {
      const result = await client.list(op);
      expect(result.total).toBe(2);
      expect(result.items.map(t => t.id).sort()).toEqual([first.id, second.id].sort());
    }
    expect((await client.get(first)).status()).toBe(200);
    expect([403, 404]).toContain((await client.get(west)).status());
    expect((await client.update(first, '越权')).status()).toBe(403);
    expect((await client.remove(first)).status()).toBe(403);
    await actor.goto(instance.url + '/tickets');
    await expect(actor.getByText(first.title, { exact: true })).toBeVisible();
    await expect(actor.getByRole('button', { name: /新建工单|编辑 东区工单|删除 东区工单/ })).toHaveCount(0);
  });
  await visit('visitor', async (_, actor) => {
    expect((await actor.request.get(instance.url + endpoint('listTickets'))).status()).toBe(403);
    await actor.goto(instance.url + '/tickets');
    await expect(actor.getByRole('heading', { name: /没有访问权限|暂无可访问的工作台/ })).toBeVisible();
  });
});

test('Standalone Web does not expose the Platform business', async ({ instance, page }) => {
  await installStandalone(instance);
  expect((await instance.request.get(endpoint('listTickets'))).status()).toBe(404);
  await page.goto(instance.url + '/tickets');
  await expect(page.getByRole('heading', { name: /没有访问权限|页面不存在|找不到页面/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '新建工单' })).toHaveCount(0);
});
