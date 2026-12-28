// Author: yunnuo <ymz@ebox.vip>
// Description: Every browser test owns a fresh process, data directory and bootstrap credential.
import { test as base, expect, type APIRequestContext, type Page, type Locator, type PlaywrightWorkerArgs } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { HttpTransport, type AppClient, type MenuList, type NavigationNode } from '../../packages/sdk/src';
import { operations } from '../../packages/contracts/src/operations.gen';
import { productSlug } from '../../packages/web-ui/src/product.gen';

export type { MenuList };
export const sessionCookieName = `${productSlug.replaceAll('-', '_')}_session`;

/** User directories keep editing in the row action menu at both viewport sizes. */
export async function openUserEditor(page: Page, row: Locator, label = '编辑') {
  if (await page.getByRole('menu').isVisible()) await page.keyboard.press('Escape');
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: label === 'Edit' ? 'Actions' : '操作', exact: true }).click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

export type Instance = { url: string; token: string; request: APIRequestContext; directory: string; restart: () => Promise<void>; unlockForReinstall: () => Promise<string> };
type InstanceFixtures = { instance: Instance; instanceNoDocs: Instance };

async function freePort(): Promise<number> {
  const allocator = createServer();
  await new Promise<void>(resolve => allocator.listen(0, '127.0.0.1', resolve));
  const port = (allocator.address() as { port: number }).port;
  await new Promise<void>(resolve => allocator.close(() => resolve()));
  return port;
}

async function spawnInstance({ playwright }: Pick<PlaywrightWorkerArgs, 'playwright'>, project: string, apiDocs: boolean, workerIndex: number, use: (instance: Instance) => Promise<void>) {
  // Fully-parallel workers can grab each other's just-freed port (TOCTOU
  // between the allocator close and the child bind), so every project/worker
  // pair owns a disjoint listen range (projects run concurrently and worker
  // indexes repeat per project); the in-loop token probe below is the second
  // line of defense: a fresh foreign instance answers 401 and an installed
  // one 409, while our own uninitialized instance answers 400.
  const directory = await mkdtemp(join(tmpdir(), 'unicore-e2e-'));
  // Browser tests use synthetic channels; background checks must never contact
  // the framework's real release repository or inherit a developer's channel.
  const updateTrust = join(directory, 'update-trust.json');
  await writeFile(updateTrust, JSON.stringify({ repository: '', channel: 'stable', keys: {}, allow_unsigned_platform: true }), { mode: 0o600 });
  const logDirectory = join('build', 'test-results', 'servers', `${project}-${workerIndex}`);
  await mkdir(logDirectory, { recursive: true });
  // Keep first-install expectations independent of the last release/native build's default profile.
  // Restarts use the persisted installation choice, including standalone installations.
  const start = (listenPort: number, firstInstall = false) => spawn('build/bin/server', [...(firstInstall ? ['--profile', 'web-platform'] : []), '--listen', `127.0.0.1:${listenPort}`, '--data-dir', directory, `--api-docs=${apiDocs}`], { stdio: ['ignore', openSync(join(logDirectory, 'stdout.log'), 'a'), openSync(join(logDirectory, 'stderr.log'), 'a')], env: { ...Object.fromEntries(Object.entries(globalThis.process.env).filter(([key]) => !key.startsWith('APP_'))), APP_UPDATE_TRUST_FILE: updateTrust } });
  // Fully-parallel workers can grab each other's just-freed port (TOCTOU
  // between the allocator close and the child bind), so every spawned server
  // must prove its identity with its own bootstrap token before the fixture
  // hands the URL out; a collision retries on a fresh port.
  const stopChild = async (child: ReturnType<typeof spawn>) => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    await new Promise<void>(resolve => {
      const deadline = setTimeout(() => child.kill('SIGKILL'), 6000);
      child.once('exit', () => { clearTimeout(deadline); resolve(); });
      child.kill('SIGTERM');
    });
  };
  let process: ReturnType<typeof spawn>;
  let url = '';
  let listenPort = 0;
  let request = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:0' });
  let fixtureToken = '';
  const projectOffset = project.includes('mobile') ? 250 : 0;
  for (let attempt = 0; ; attempt++) {
    listenPort = 41000 + projectOffset + workerIndex * 25 + attempt % 25;
    url = `http://127.0.0.1:${listenPort}`;
    process = start(listenPort, true);
    await request.dispose();
    request = await playwright.request.newContext({ baseURL: url });
    let live = false;
    let token = '';
    for (let i = 0; i < 30; i++) {
      try {
        if ((await request.get('/api/v1/health/live')).status() === 200) {
          token = (await readFile(join(directory, 'bootstrap.token'), 'utf8')).trim();
          if (token) { fixtureToken = token; live = true; break; }
        }
      } catch {}
      await new Promise<void>(resolve => setTimeout(resolve, 500));
    }
    if (!live) { await stopChild(process); continue; }
    const probe = await request.post('/api/v1/install/verify-db', { headers: { 'X-Bootstrap-Token': token }, data: { driver: 'sqlite', dsn: '' } }).catch(() => undefined);
    // Identity proof: only our own token passes authorization (fresh foreign
    // instance -> 401, installed foreign instance -> 409 before token check),
    // so an accepted probe means the URL belongs to this fixture's server.
    if (probe?.status() === 200 || probe?.status() === 400) break;
    await stopChild(process);
  }
  const stop = () => stopChild(process);
  try {
    await use({ url, token: fixtureToken, request, directory,
      restart: async () => { await stop(); process = start(listenPort); await expect.poll(async () => { try { return (await request.get('/api/v1/health/ready')).status(); } catch { return 0; } }, { timeout: 15000 }).toBe(200); },
      unlockForReinstall: async () => {
        await stop();
        await rm(join(directory, 'install.lock'));
        process = start(listenPort);
        await expect.poll(async () => { try { return (await request.get('/api/v1/health/live')).status(); } catch { return 0; } }, { timeout: 15000 }).toBe(200);
        expect((await request.get('/api/v1/health/ready')).status()).toBe(503);
        return (await readFile(join(directory, 'bootstrap.token'), 'utf8')).trim();
      },
    });
  } finally {
    await stop();
    await request.dispose(); await rm(directory, { recursive: true, force: true });
  }
}
export const test = base.extend<InstanceFixtures>({
  instance: [async ({ playwright }, use, testInfo) => { await spawnInstance({ playwright }, testInfo.project.name, true, testInfo.workerIndex, use); }, { auto: false }],
  // A default instance with the contract reference unpublished, for gating tests.
  instanceNoDocs: [async ({ playwright }, use, testInfo) => { await spawnInstance({ playwright }, testInfo.project.name, false, testInfo.workerIndex, use); }, { auto: false }],
});
export { expect };

export const memberPassword = 'test-password-strong';

// Compare document coordinates, allowing focus to scroll a short viewport.
export async function captureFormLayout(...controls: Locator[]) {
  const measure = async () => Promise.all(controls.map(control => control.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const body = node.closest('[data-slot="app-form-body"]');
    return { top: rect.top + scrollY + (body?.scrollTop ?? 0), height: rect.height };
  })));
  await controls[0].evaluate(async node => {
    await document.fonts.ready;
    const dialog = node.closest('[role="dialog"], [role="alertdialog"]');
    await Promise.allSettled((dialog?.getAnimations() ?? [])
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map(animation => animation.finished));
  });
  const initial = await measure();
  return async () => {
    const current = await measure();
    for (const [i, rect] of current.entries()) {
      expect(Math.abs(rect.top - initial[i].top), 'Feedback moved ' + controls[i]).toBeLessThanOrEqual(1);
      expect(Math.abs(rect.height - initial[i].height), 'Feedback resized ' + controls[i]).toBeLessThanOrEqual(1);
    }
  };
}

// Read the title text bounds, since its enclosing block can span the drawer width.
export async function expectEditorTitleClear(dialog: Locator) {
  const obscured = await dialog.getByRole('heading').first().evaluate(heading => {
    const range = document.createRange();
    range.selectNodeContents(heading);
    const title = range.getBoundingClientRect();
    return Array.from(document.querySelectorAll('[data-message-type], [data-floating-error]')).some(message => {
      const box = message.getBoundingClientRect();
      return title.left < box.right && title.right > box.left && title.top < box.bottom && title.bottom > box.top;
    });
  });
  expect(obscured, 'A floating message covers the editor title').toBe(false);
}

/** Check the actual shared drawer after its opening transition, including short viewports.
 * Pass stacked text controls in reading order, excluding intentionally paired fields.
 */
export async function expectEditorLayout(dialog: Locator, controls: Locator[], submit: Locator) {
  const page = dialog.page();
  expect(controls.length, 'Pass the stacked editor controls in reading order').toBeGreaterThan(0);
  await expect(dialog).toBeVisible();
  await dialog.evaluate(node => Promise.allSettled(node.getAnimations()
    .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .map(animation => animation.finished)).then(() => undefined));
  await expect(submit).toBeVisible();
  const body = dialog.locator('[data-slot="app-form-body"]');
  const footer = dialog.locator('[data-slot="app-form-footer"]');
  await expect(body).toBeVisible();
  await expect(footer).toBeVisible();
  await expect.poll(async () => dialog.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1
      && document.documentElement.scrollWidth <= innerWidth + 1;
  }), { message: 'The drawer and page must fit inside the viewport' }).toBe(true);
  const bounds = async (element: Locator) => element.evaluate(node => {
    const { top, bottom, left, right } = node.getBoundingClientRect();
    return { top, bottom, left, right };
  });
  const area = await bounds(body);
  const actions = await bounds(footer);
  expect(area.bottom).toBeGreaterThan(area.top);
  expect(area.bottom).toBeLessThanOrEqual(actions.top + 1);
  await expect(footer).toBeInViewport({ ratio: 1 });
  expect(await body.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  const color = await dialog.evaluate(node => getComputedStyle(node).backgroundColor);
  expect(color).toMatch(/^rgb\(/);
  if (await page.locator('html').getAttribute('data-theme') === 'light') expect(color).toBe('rgb(255, 255, 255)');
  let previousBottom = -Infinity;
  for (const field of controls) {
    await expect(field).toBeVisible();
    await expect(field).toHaveAccessibleName(/\S/);
    await expect(field).toHaveCSS('background-color', color);
    expect(await field.evaluate(node => {
      const css = getComputedStyle(node);
      return parseFloat(css.borderTopWidth) > 0 && css.borderTopStyle !== 'none'
        && css.borderTopColor !== css.backgroundColor && css.borderTopColor !== 'rgba(0, 0, 0, 0)';
    }), 'Each resting control needs a visible outline').toBe(true);
    const fieldRect = await bounds(field);
    expect(fieldRect.left).toBeGreaterThanOrEqual(area.left - 1);
    expect(fieldRect.right).toBeLessThanOrEqual(area.right + 1);
    expect(fieldRect.top).toBeGreaterThanOrEqual(previousBottom);
    previousBottom = fieldRect.bottom;
  }
  await expect(submit).toBeInViewport({ ratio: 1 });
  const button = await bounds(submit);
  expect(button.top).toBeGreaterThanOrEqual(actions.top);
  expect(button.bottom).toBeLessThanOrEqual(actions.bottom);
  const original = await body.evaluate(node => {
    const before = node.scrollTop;
    node.scrollTop = node.scrollHeight;
    return before;
  });
  try {
    expect(await body.evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop <= 1),
      'The last field must be reachable by scrolling the form body').toBe(true);
    expect(Math.abs((await bounds(footer)).top - actions.top)).toBeLessThanOrEqual(1);
    await expect(submit).toBeInViewport({ ratio: 1 });
  } finally {
    await body.evaluate((node, top) => { node.scrollTop = top; }, original);
  }
}

// Install the web-platform profile with the shared synthetic administrator.
export async function installPlatform(instance: Instance, admin = { username: 'admin', email: 'admin@example.test', password: 'administrator-password-strong' }) {
  const response = await instance.request.post('/api/v1/install/complete', { headers: { 'X-Bootstrap-Token': instance.token }, data: { profile: 'web-platform', database: { driver: 'sqlite', dsn: '' }, site_name: 'Unicore', base_url: instance.url, admin_username: admin.username, admin_email: admin.email, admin_password: admin.password } });
  expect(response.status()).toBe(200);
}

export async function installStandalone(instance: Instance) {
  const response = await instance.request.post('/api/v1/install/complete', { headers: { 'X-Bootstrap-Token': instance.token }, data: { profile: 'web-standalone', database: { driver: 'sqlite', dsn: '' }, site_name: 'Unicore', base_url: instance.url, admin_username: '', admin_email: '', admin_password: '' } });
  expect(response.status()).toBe(200);
}

// Bootstrap from the browser's own session: page.request shares the page's
// cookie jar, so its CSRF token matches the requests made through it.
export async function pageBoot(page: Page, url: string) {
  return (await (await page.request.get(`${url}/api/v1/admin/bootstrap`, { headers: {} })).json()).data as { csrf_token: string; current_user: { id: string; version: number } };
}

export function captchaAnswer(image: string) {
  return [...Buffer.from(image.split(',')[1], 'base64').toString().matchAll(/>([0-9])<\/text>/g)].map(match => match[1]).join('');
}

async function submitLogin(page: Page, username: string, password: string, operation: 'login' | 'adminLogin') {
  await page.getByLabel('账号或邮箱').fill(username);
  await page.getByLabel('密码', { exact: true }).fill(password);
  const image = await page.getByAltText('六位数字验证码，点击刷新').getAttribute('src');
  await page.getByLabel('图形验证码', { exact: true }).fill(captchaAnswer(image!));
  const login = operations[operation];
  const endpoint = new URL(login.path, page.url()).href;
  // Password verification can outlast the default five-second DOM assertion
  // on a busy runner. Observe the actual response within the SDK's request
  // deadline first, and fail immediately if authentication was rejected.
  const [response] = await Promise.all([
    page.waitForResponse(response => response.url() === endpoint && response.request().method() === login.method, { timeout: 20000 }),
    page.getByRole('button', { name: '登录工作空间' }).click(),
  ]);
  expect(response.status(), 'login must succeed before waiting for the workspace').toBe(200);
}

// Administrator sessions start at /admin; members land on the workspace home.
// The post-login surface is one of: the granted overview, a granted landing
// page (workspace chrome with the account menu), the standalone 403 for a
// denied deep link, or the no-access terminal state for an account without
// any granted page.
function workspaceArrived(page: Page) {
  return page.getByRole('heading', { name: '工作台概览' })
    .or(page.getByRole('heading', { name: '没有访问权限' }))
    .or(page.getByRole('heading', { name: '暂无可访问的工作台' }))
    .or(page.getByRole('button', { name: '账号菜单', exact: true })).first();
}

export async function adminLogin(page: Page, url: string, username: string, password: string) {
  await page.goto(`${url}/admin`);
  await submitLogin(page, username, password, 'adminLogin');
  await expect(workspaceArrived(page)).toBeVisible();
}

export async function workspaceLogin(page: Page, url: string, username: string, password = memberPassword) {
  await page.goto(`${url}/login`);
  await submitLogin(page, username, password, 'login');
  await expect(workspaceArrived(page)).toBeVisible();
}

// The SDK runs in Node without a cookie jar: capture the session cookie between
// calls so the client exercises the real CSRF + session path.
export function sdkClient(url: string, realm: 'user' | 'administrator' = 'administrator') {
  let cookie = '';
  const fetcher: typeof fetch = async (input, init) => {
    // Headers instances have no enumerable own properties; flatten them so the
    // SDK's Content-Type and CSRF headers survive the cookie injection.
    const response = await fetch(input, { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), ...(cookie ? { cookie } : {}) } });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length) cookie = setCookies.map(entry => entry.split(';')[0]).join('; ');
    return response;
  };
  return new HttpTransport(url, fetcher, realm);
}

export async function loginClient(client: ReturnType<typeof sdkClient>, username: string, password: string) {
  const captcha = await client.captcha();
  await client.login({ username, password, captcha_id: captcha.id, captcha_answer: captchaAnswer(captcha.image) });
}

// Mirrors platform.MaterializedOperations: the operation grants a role's
// permission points already unlock. The generator carries no catalogue id on
// the entry itself (it is the object key) and no realm, so the management
// prefix stands in for the identity realm.
export function materializedOperations(realm: 'user' | 'administrator', permissions: string[]) {
  return Object.entries(operations)
    .filter(([id, operation]) => operation.superAdmin === false
      && operation.permissions.length > 0
      && !/\/(auth|account)\b|\/bootstrap/.test(operation.path)
      && ['session', 'authenticated', 'platform-session'].includes(operation.access)
      && (operation.permissionMode === 'any'
        ? operation.permissions.some(needed => permissions.includes(needed))
        : operation.permissions.every(needed => permissions.includes(needed))))
    .map(([id]) => id).sort();
}

// Open the actual navigation and expand every collapsed ancestor (outermost
// first) so entries nested in directories become reachable, then click.
export async function navigate(page: Page, name: string) {
  const sidebar = page.locator('.sidebar');
  const open = page.getByRole('button', { name: '打开导航', exact: true });
  // A navigation immediately after install/login can precede the shell mount.
  // Wait for either real desktop navigation or the mobile drawer control first.
  await expect.poll(async () => await sidebar.isVisible() || await open.isVisible()).toBe(true);
  const expand = page.getByRole('button', { name: '展开导航', exact: true });
  if (await expand.isVisible()) await expand.click();
  if (!await sidebar.isVisible()) await open.click();
  const target = sidebar.getByRole('button', { name, exact: true });
  // Directories start collapsed, so the target button stays outside the
  // accessibility tree until its ancestors expand; walk the collapsed toggles
  // until the target is reachable (getByRole cannot see through [hidden]).
  for (let guard = 0; guard < 8 && !await target.isVisible(); guard++) {
    const collapsed = sidebar.locator('button[aria-expanded="false"]');
    if (!await collapsed.count()) break;
    await collapsed.first().click();
  }
  await target.click();
}

// Registered route labels: the display fallback the shell applies when a node
// carries no operator label.
const routeLabels: Record<string, string> = {
  overview: '工作台概览', notes: '我的笔记', site: '基础设置', storage: '对象存储',
  users: '用户列表', administrators: '管理员列表', announcements: '平台公告', 'account-policy': '账户安全', mail: '邮件设置',
  'mail-templates': '邮件模板', 'notification-channels': '通知渠道', 'notification-templates': '通知模板',
  'system-notifications': '系统通知', logs: '操作日志', edition: '系统更新', roles: '角色权限', posts: '岗位管理',
  'api-operations': 'API 操作目录', departments: '部门管理', tasks: '定时任务', menus: '菜单管理', dictionaries: '数据字典',
  'api-docs': 'API 文档',
};

// Seeded directories carry localized display names like the workspace fallback.
// The personal center keeps no directory: it opens from the account menus.
const directoryLabels: Record<string, string> = { administration: '超级管理员', settings: '系统设置' };

// The label a node renders with: the operator override, the registered route
// label or the seeded directory fallback.
export function nodeDisplayLabel(node: { label: string; route_id?: string; id: string }): string {
  return node.label.trim() || (node.route_id ? routeLabels[node.route_id] ?? node.route_id : directoryLabels[node.id] ?? node.id);
}

// The personal center opens from either account menu and lands on the modal's
// profile page; the four panes are one rail click away. Works on desktop and
// mobile because the topbar trigger renders on both. Pass locale='en' for
// pages running under the English preference pack.
const personalCenterLabels = {
  zh: { topbar: '账号菜单', sidebar: '侧栏账号菜单', item: '个人中心', dialog: '个人中心' },
  en: { topbar: 'Account menu', sidebar: 'Sidebar account menu', item: 'Personal center', dialog: 'Personal center' },
} as const;
export async function openPersonalCenter(page: Page, section?: string, entry: 'topbar' | 'sidebar' = 'topbar', locale: 'zh' | 'en' = 'zh') {
  const labels = personalCenterLabels[locale];
  // Tall pages can carry the topbar out of view; the menu anchors to the
  // trigger, so bring the page back to the top before opening it.
  await page.evaluate(() => window.scrollTo(0, 0));
  const trigger = entry === 'sidebar'
    ? page.getByRole('button', { name: labels.sidebar, exact: true })
    : page.getByRole('button', { name: labels.topbar, exact: true });
  await trigger.click();
  try {
    await page.getByRole('menuitem', { name: labels.item, exact: true }).click({ timeout: 8000 });
  } catch (error) {
    await page.screenshot({ path: 'build/acceptance/open-personal-center-hang.png' }).catch(() => {});
    throw error;
  }
  const dialog = page.getByRole('dialog', { name: labels.dialog, exact: true });
  await dialog.waitFor({ state: 'visible' });
  if (section) await dialog.getByRole('button', { name: section, exact: true }).click();
  return dialog;
}

export function pageNode(config: MenuList, routeId: string, surface?: 'user' | 'administrator'): NavigationNode | undefined {
  const sections = new Set(config.sections.filter(section => !surface || section.surfaces.includes(surface)).map(section => section.id));
  const candidates = config.nodes.filter(node => node.type === 'page' && node.route_id === routeId && sections.has(node.section_id));
  return (!surface ? candidates.find(node => config.sections.some(section => section.id === node.section_id && section.surfaces.includes('user'))) : undefined) ?? candidates[0];
}

// Role menu authorization needs the full ancestor chain: the server suppresses
// nodes whose ancestors are not granted as well.
export function menuChain(config: MenuList, routeId: string, surface?: 'user' | 'administrator'): string[] {
  const node = pageNode(config, routeId, surface);
  if (!node) return [];
  const byId = new Map(config.nodes.map(item => [item.id, item]));
  const chain = [node.id];
  let parent = node.parent_id ? byId.get(node.parent_id) : undefined;
  while (parent) { chain.unshift(parent.id); parent = parent.parent_id ? byId.get(parent.id) : undefined; }
  return chain;
}

// Action nodes the role can explicitly hold: children of the granted pages
// whose permission point is in the set and whose operations are all granted —
// the same bound the role editor and the server enforce on save.
export function chainActions(config: MenuList, menuIds: string[], permissions: string[], operationIds: string[]): string[] {
  const grantedPages = new Set(menuIds);
  const ops = new Set(operationIds);
  const points = new Set(permissions);
  return config.nodes
    .filter(node => node.type === 'action' && node.parent_id && grantedPages.has(node.parent_id)
      && !!node.permission && points.has(node.permission)
      && node.operation_ids.length > 0 && node.operation_ids.every(op => ops.has(op)))
    .map(node => node.id).sort();
}

// Follow the shared control's semantic presentation, keeping option names visible in tests.
export async function chooseOption(page: Page, label: string, option: string | RegExp, scope: Page | Locator = page) {
  const group = scope.getByRole('radiogroup', { name: label, exact: true });
  if (await group.count()) { await group.getByRole('radio', { name: option, exact: typeof option === 'string' }).check(); return; }
  const control = scope.getByRole('combobox', { name: label, exact: true });
  const role = await control.getAttribute('aria-haspopup') === 'tree' ? 'treeitem' : 'option';
  if (await control.evaluate(element => element.tagName === 'INPUT')) await control.fill(typeof option === 'string' ? option : '');
  else await control.click();
  await page.getByRole(role, { name: option, exact: typeof option === 'string' }).click();
}

// Saving a role whose draft grants no page asks for confirmation: the parked
// state is legitimate but strands its members on the no-access terminal state,
// so the save goes through only after an explicit follow-up click. The probe
// keeps saves that grant pages (no dialog) on the direct path.
export async function saveRoleEditor(scope: Locator, page: Page) {
  await scope.getByRole('button', { name: /^保存(?:权限)?$/, exact: true }).click();
  const parked = page.getByRole('button', { name: '仍然保存' });
  await parked.waitFor({ state: 'visible', timeout: 500 })
    .then(() => parked.click())
    .catch(() => { /* pages granted: the save went straight through */ });
}

/** Toggle one value in a searchable multi-choice field without submitting its containing form. */
export async function toggleMultiOption(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  const list = page.getByRole('listbox', { name: label, exact: true });
  await list.getByRole('option', { name: option, exact: false }).click();
  await page.keyboard.press('Escape');
  // Radix retains the panel during its exit animation; finish this field's
  // interaction before the next searchable field opens.
  await expect(list).toBeHidden();
}

/** Real public MCP protocol client for producing metadata without database fixtures. Never persist secrets. */
export async function invokeMcpTool(url: string, token: string, name: string, args: Record<string, unknown> = {}) {
  const send = async (id: number, method: string, params: Record<string, unknown>) => {
    const response = await fetch(new URL('/mcp', url), {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...(method === 'tools/call' ? { 'Mcp-Name': name } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'Layout fixture', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} } } }),
    });
    if (!response.ok) throw new Error(`MCP ${method} returned HTTP ${response.status}`);
    const body = await response.text();
    const messages = response.headers.get('content-type')?.includes('text/event-stream')
      ? body.split('\n').filter(line => line.startsWith('data:')).map(line => JSON.parse(line.slice(5)))
      : [JSON.parse(body)];
    const message = messages.find(message => message.id === id);
    if (!message || message.error) throw new Error('MCP protocol rejected the request');
    return message.result as { isError?: boolean };
  };
  await send(1, 'server/discover', {});
  return send(2, 'tools/call', { name, arguments: args });
}
