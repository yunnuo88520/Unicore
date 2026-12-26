// Author: yunnuo <ymz@ebox.vip>
// Description: Real browser registration/recovery against the Go server and an isolated SMTP sink.
import { createServer, type Socket } from 'node:net';
import type { Page } from '@playwright/test';
import { chooseOption, test, expect, installPlatform, sdkClient, loginClient, workspaceLogin, sessionCookieName, type Instance } from './fixtures';
import { capture } from './visual';

async function smtpSink() {
  const messages: string[] = []; const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket); socket.on('close', () => sockets.delete(socket));
    socket.write('220 localhost SMTP test\r\n');
    let buffer = ''; let body: string[] | null = null;
    socket.on('data', data => {
      buffer += data.toString();
      for (;;) {
        const index = buffer.indexOf('\r\n'); if (index < 0) break;
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
        if (body) { if (line === '.') { messages.push(body.join('\n')); body = null; socket.write('250 Accepted\r\n'); } else body.push(line.replace(/^\.\./, '.')); continue; }
        const command = line.split(' ')[0].toUpperCase();
        if (command === 'EHLO') socket.write('250-localhost\r\n250 OK\r\n');
        else if (command === 'DATA') { body = []; socket.write('354 Continue\r\n'); }
        else if (command === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { messages, port: (server.address() as { port: number }).port, close: async () => { for (const socket of sockets) socket.destroy(); await new Promise<void>(resolve => server.close(() => resolve())); } };
}
async function solveCaptcha(page: Page) {
  const image = page.getByAltText('六位数字验证码，点击刷新'); await expect(image).toBeVisible();
  const source = (await image.getAttribute('src'))!;
  const answer = [...Buffer.from(source.split(',')[1], 'base64').toString().matchAll(/>([0-9])<\/text>/g)].map(match => match[1]).join('');
  await page.getByLabel('图形验证码', { exact: true }).fill(answer);
}

async function prepareMailFlow(instance: Instance, smtp: Awaited<ReturnType<typeof smtpSink>>) {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: 'test-password-strong' });
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'test-password-strong');
  await admin.bootstrap();
  await admin.patchSettings({ changes: Object.entries({
    'site.name': 'Mail Unicore', 'mail.host': '127.0.0.1', 'mail.port': String(smtp.port),
    'mail.tls': 'plain', 'mail.from': 'sender@example.test',
  }).map(([key, value]) => ({ key, value })) });
  await admin.web!.testMail('recipient@example.test');
  await admin.patchSettings({ changes: Object.entries({
    'account.registration_enabled': 'true', 'account.email_verification_required': 'true',
    'account.email_login_enabled': 'true', 'account.password_reset_enabled': 'true',
  }).map(([key, value]) => ({ key, value })) });
  return admin;
}

function latestMailCode(messages: string[]) {
  const raw = messages.at(-1)!.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(raw, 'binary').toString('utf8').match(/验证码：([0-9]{6})/)![1];
}

test('SMTP settings validate saved secrets, delivery and mail-flow controls', async ({ page, instance }, info) => {
  const smtp = await smtpSink();
  try {
    const installed = await instance.request.post('/api/v1/install/complete', { headers: { 'X-Bootstrap-Token': instance.token }, data: { profile: 'web-platform', database: { driver: 'sqlite', dsn: '' }, site_name: 'Mail Unicore', base_url: instance.url, admin_username: 'admin', admin_email: 'admin@example.test', admin_password: 'test-password-strong' } });
    expect(installed.status()).toBe(200);
    await page.context().addCookies((await instance.request.storageState()).cookies);
    await page.goto(`${instance.url}/admin/mail`);
    await page.getByLabel('SMTP 主机').fill('127.0.0.1');
    await page.getByLabel('SMTP 端口').fill(String(smtp.port));
    await chooseOption(page, 'SMTP 加密方式', '明文（仅本机）');
    await page.getByLabel('发件邮箱').fill('sender@example.test');
    await page.getByLabel('发件人别名', { exact: true }).fill('Unicore Notices');
    await page.getByLabel('SMTP 密钥', { exact: true }).fill('synthetic-smtp-secret');
    await page.getByRole('button', { name: '保存设置' }).click();
    await expect(page.getByText('设置已保存', { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel('SMTP 密钥', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('SMTP 密钥', { exact: true })).toHaveAccessibleDescription('已配置 · 留空保留');
    await page.getByRole('button', { name: '发送测试', exact: true }).click();
    await page.getByLabel('测试收件邮箱').fill('recipient@example.test');
    await page.getByRole('button', { name: '发送测试邮件', exact: true }).click();
    await expect(page.getByText('测试邮件已发送，可开启邮件账号流程。')).toBeVisible();
    expect(smtp.messages[0]).toContain('From: "Unicore Notices" <sender@example.test>');
    await expect(page.getByRole('dialog',{name:'发送测试邮件',exact:true})).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole('tab')).toHaveCount(0);
    await capture(page, info, 'mail-settings');
    // The mail-flow toggles live outside the mail page: recovery under 安全与控制, email-code login under 账户安全.
    await page.goto(`${instance.url}/admin/site?tab=security`);
    await page.getByRole('switch', { name: '邮件找回密码', exact: true }).check();
    await page.getByRole('button', { name: '保存设置' }).click();
    await expect(page.getByRole('button', { name: '保存设置' })).toBeDisabled();
    await page.goto(`${instance.url}/admin/account-policy`);
    await page.getByRole('switch', { name: '邮箱验证码登录', exact: true }).check();
    await page.getByRole('button', { name: '保存设置' }).click();
    await expect(page.getByRole('button', { name: '保存设置' })).toBeDisabled();
    await page.goto(`${instance.url}/admin/site?tab=registration`);
    await page.getByRole('switch',{name:'开放注册',exact:true}).check();
    await page.getByRole('switch',{name:'注册邮箱验证',exact:true}).check();
    await page.getByRole('button',{name:'保存设置',exact:true}).click();
    await expect(page.getByRole('button',{name:'保存设置',exact:true})).toBeDisabled();
  } finally { await smtp.close(); }
});

test('verified registration enforces email proof before password login', async ({ page, instance }, info) => {
  const smtp = await smtpSink();
  try {
    await prepareMailFlow(instance, smtp);
    const mailCode = () => latestMailCode(smtp.messages);
    await page.goto(`${instance.url}/login`);
    // Resend is no longer advertised as a permanent login-page entry; failures surface
    // in the flow that attempted delivery.
    await expect(page.getByAltText('六位数字验证码，点击刷新')).toBeVisible();
    await expect(page.getByRole('link', { name: '重发验证邮件', exact: true })).toHaveCount(0);
    await page.goto(`${instance.url}/resend-verification`);
    await expect(page.getByRole('heading', { name: '重新验证邮箱' })).toBeVisible();
    await capture(page, info, 'resend-form');
    await page.getByRole('link', { name: '返回登录', exact: true }).click();
    await page.getByRole('link', { name: '注册账号', exact: true }).click();
    await capture(page, info, 'register-form');
    await page.getByLabel('账号', { exact: true }).fill('browsermember');
    await page.getByLabel('邮箱', { exact: true }).fill('browsermember@example.test');
    await page.getByLabel('密码', { exact: true }).fill('original-password-strong');
    await page.getByLabel('确认密码', { exact: true }).fill('original-password-strong');
    await solveCaptcha(page);
    await page.getByRole('button', { name: '注册并验证邮箱' }).click();
    await expect(page.getByRole('heading', { name: '验证邮箱', exact: true })).toBeVisible();
    await expect.poll(() => smtp.messages.length).toBe(2);
    await capture(page, info, 'register-code');
    await page.getByLabel('邮箱验证码', { exact: true }).fill(mailCode());
    await page.getByRole('button', { name: '确认验证邮箱' }).click();
    await expect(page.getByRole('status')).toContainText('邮箱验证成功');
    await capture(page, info, 'register-success');
    await page.getByRole('link', { name: '返回登录' }).first().click();
    await page.getByLabel('账号或邮箱').fill('browsermember');
    await page.getByLabel('密码', { exact: true }).fill('original-password-strong');
    await solveCaptcha(page);
    await page.getByRole('button', { name: '登录工作空间' }).click();
    await expect(page.getByRole('heading', { name: '工作台概览' })).toBeVisible();
    await page.getByRole('button', { name: '账号菜单', exact: true }).click();
    await page.getByRole('menuitem', { name: '退出登录', exact: true }).click();
    await expect(page).toHaveURL(`${instance.url}/`);
    await page.getByRole('link', { name: '登录工作空间', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: '登录 Mail Unicore' })).toBeVisible();
  } finally { await smtp.close(); }
});

test('email-code login rejects incorrect proof and preserves role boundaries', async ({ page, instance }, info) => {
  const smtp = await smtpSink();
  try {
    const admin = await prepareMailFlow(instance, smtp);
    await admin.web!.createUser({ username: 'browsermember', email: 'browsermember@example.test', password: 'original-password-strong', role: 'user' });
    const mailCode = () => latestMailCode(smtp.messages);
    await page.goto(`${instance.url}/login`);
    await page.getByRole('link', { name: '邮箱验证码登录', exact: true }).click();
    await page.getByLabel('邮箱', { exact: true }).fill('browsermember@example.test');
    await solveCaptcha(page);
    await capture(page, info, 'email-login-form');
    await page.getByRole('button', { name: '发送登录验证码' }).click();
    await expect(page.getByRole('heading', { name: '输入登录验证码' })).toBeVisible();
    await expect.poll(() => smtp.messages.length).toBe(2);
    await capture(page, info, 'email-login-code');
    const actualCode = mailCode();
    await page.getByLabel('邮箱验证码', { exact: true }).fill(actualCode === '000000' ? '000001' : '000000');
    await page.getByRole('button', { name: '验证并登录' }).click();
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await capture(page, info, 'email-code-error');
    await page.getByLabel('邮箱验证码', { exact: true }).fill(actualCode);
    await page.getByRole('button', { name: '验证并登录' }).click();
    await expect(page.getByRole('heading', { name: '工作台概览' })).toBeVisible();
    await page.goto(`${instance.url}/users`);
    await expect(page.getByText('没有访问权限')).toBeVisible();
    await capture(page, info, 'permission-denied');
  } finally { await smtp.close(); }
});

test('password recovery rejects every old session and accepts the replacement password', async ({ page, instance }, info) => {
  const smtp = await smtpSink();
  try {
    const admin = await prepareMailFlow(instance, smtp);
    await admin.web!.createUser({ username: 'browsermember', email: 'browsermember@example.test', password: 'original-password-strong', role: 'user' });
    await workspaceLogin(page, instance.url, 'browsermember', 'original-password-strong');
    const mailCode = () => latestMailCode(smtp.messages);
    const oldCookies = await page.context().cookies();
    // A second browser context requests reset while the first remains authenticated.
    const recovery = await page.context().browser()!.newContext({ viewport: page.viewportSize()! });
    try {
      const resetPage = await recovery.newPage(); await resetPage.goto(`${instance.url}/login`);
      await resetPage.getByRole('link', { name: '找回密码', exact: true }).click();
      await resetPage.getByLabel('邮箱', { exact: true }).fill('browsermember@example.test');
      // Password recovery needs no image captcha; the mailed code is the identity proof.
      await capture(resetPage, info, 'forgot-form');
      await resetPage.getByRole('button', { name: '发送重置验证码' }).click();
      await expect(resetPage.getByRole('heading', { name: '设置新密码', exact: true })).toBeVisible();
      await expect.poll(() => smtp.messages.length).toBe(2);
      const otp = resetPage.getByLabel('邮箱验证码', { exact: true });
      const resend = resetPage.getByRole('button', { name: '发送重置验证码' });
      // The six visible slots must fit the input hit area, clear of the resend action.
      expect(await otp.evaluate(input => input.parentElement!.scrollWidth <= input.parentElement!.clientWidth + 1)).toBe(true);
      const slots = (await otp.boundingBox())!;
      const action = (await resend.boundingBox())!;
      expect(slots.x + slots.width).toBeLessThanOrEqual(action.x);
      await capture(resetPage, info, 'reset-code');
      await resetPage.getByLabel('邮箱验证码', { exact: true }).fill(mailCode());
      await resetPage.getByLabel('新密码', { exact: true }).fill('changed-password-strong');
      await resetPage.getByLabel('确认新密码', { exact: true }).fill('changed-password-strong');
      await resetPage.getByRole('button', { name: '保存新密码' }).click();
      await expect(resetPage.getByRole('status')).toContainText('密码已更新');
      await capture(resetPage, info, 'reset-success');
      await resetPage.getByRole('link', { name: '返回登录' }).first().click();
      await resetPage.getByLabel('账号或邮箱').fill('browsermember');
      await resetPage.getByLabel('密码', { exact: true }).fill('changed-password-strong');
      await solveCaptcha(resetPage);
      await resetPage.getByRole('button', { name: '登录工作空间' }).click();
      await expect(resetPage.getByRole('button', { name: '账号菜单', exact: true })).toBeAttached();
    } finally { await recovery.close(); }
    expect(oldCookies.some(cookie => cookie.name === sessionCookieName)).toBe(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: '登录 Mail Unicore' })).toBeVisible();
    await capture(page, info, 'password-login');
  } finally { await smtp.close(); }
});

test('linked auth pages, confirmation, duplicate feedback and recovery preview', async ({ page, instance }, info) => {
  test.setTimeout(90000);
  const smtp = await smtpSink();
  const password = 'preview-password-strong';
  const newPassword = 'replacement-password-strong';
  const directory = 'build/acceptance/auth-pages/' + info.project.name;
  const { mkdir } = await import('node:fs/promises');
  await mkdir(directory, { recursive: true });
  const diagnostics: string[] = [];
  page.on('console', m => { if (m.type() === 'error') diagnostics.push(`console.error: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', e => diagnostics.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on('requestfailed', r => { if (r.url().includes('/api/')) diagnostics.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`); });
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1440, height: 1000 });
  async function screenshot(name: string) {
    await page.mouse.move(0, 0);
    await expect(page.locator('.nav-progress')).toBeHidden();
    await page.evaluate(() => document.fonts.ready);
    const panel = page.getByRole('main');
    await expect(panel).toBeInViewport();
    await expect(panel.getByRole('button', { name: '切换语言', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^(主题设置|切换主题)$/ })).toHaveCount(0);
    if (info.project.name === 'chromium' && (name === 'login' || name === 'register')) {
      await expect(panel).toHaveCSS('width', '1056px');
      await expect(panel.getByRole('textbox').first()).toHaveCSS('width', '360px');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      await page.screenshot({ path: directory + '/' + name + '-' + theme + '.png', fullPage: true, animations: 'disabled' });
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  }
  try {
    expect((await instance.request.post('/api/v1/install/complete', { headers: { 'X-Bootstrap-Token': instance.token }, data: { profile: 'web-platform', database: { driver: 'sqlite', dsn: '' }, site_name: 'Unicore', base_url: instance.url, admin_username: 'admin', admin_email: 'admin@example.test', admin_password: password } })).status()).toBe(200);
    const boot = (await (await instance.request.get('/api/v1/admin/bootstrap')).json()).data;
    const headers = { Origin: instance.url, 'X-CSRF-Token': boot.csrf_token };
    async function patch(changes: { key: string; value: string }[]) {
      expect((await instance.request.patch('/api/v1/admin/settings', { headers, data: { changes } })).status()).toBe(200);
    }
    await patch([
      { key: 'account.registration_enabled', value: 'true' }, { key: 'security.register_captcha', value: 'false' }, { key: 'security.login_captcha', value: 'false' },
      { key: 'mail.host', value: '127.0.0.1' }, { key: 'mail.port', value: String(smtp.port) }, { key: 'mail.tls', value: 'plain' }, { key: 'mail.from', value: 'notices@example.test' },
    ]);
    expect((await instance.request.post('/api/v1/admin/settings/mail/test', { headers, data: { recipient: 'recipient@example.test' } })).status()).toBe(200);
    await patch([{ key: 'account.password_reset_enabled', value: 'true' }]);
    await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'zh-CN', theme: 'light', accent: 'ocean' })));
    await page.goto(instance.url + '/login');
    await expect(page.getByRole('heading', { name: '登录 Unicore', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '注册账号', exact: true })).toHaveAttribute('href', '/register');
    await expect(page.getByRole('link', { name: '找回密码', exact: true })).toHaveAttribute('href', '/forgot-password');
    await screenshot('login');
    await page.getByRole('link', { name: '注册账号', exact: true }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByText('密码至少 12 个字符，请妥善保管你的登录信息。', { exact: true })).toHaveCount(0);
    const registrationPassword = page.getByLabel('密码', { exact: true });
    await expect(registrationPassword).toHaveAttribute('aria-invalid', 'false');
    await screenshot('register');
    await registrationPassword.fill('short');
    await expect(registrationPassword).toHaveAttribute('aria-invalid', 'false');
    await page.getByLabel('确认密码', { exact: true }).focus();
    await expect(registrationPassword).toHaveAttribute('aria-invalid', 'true');
    await expect(registrationPassword).toHaveAccessibleDescription(/密码长度为 12–128 个字符/);
    await registrationPassword.fill(password);
    await page.getByLabel('确认密码', { exact: true }).focus();
    await expect(registrationPassword).toHaveAttribute('aria-invalid', 'false');
    let registrations = 0;
    page.on('request', request => { if (request.url().endsWith('/auth/email/register')) registrations++; });
    await page.getByLabel('账号', { exact: true }).fill('previewmember');
    await page.getByLabel('邮箱', { exact: true }).fill('preview@example.test');
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await expect(page.getByLabel('确认密码', { exact: true })).toBeFocused();
    expect(registrations).toBe(0);
    await page.getByLabel('确认密码', { exact: true }).fill('different-password-strong');
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await expect(page.getByText('两次输入的密码不一致', { exact: true }).first()).toBeVisible();
    expect(registrations).toBe(0);
    await page.getByRole('button', { name: '显示密码', exact: true }).click();
    await expect(page.getByLabel('密码', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: '隐藏密码', exact: true }).click();
    await page.getByLabel('确认密码', { exact: true }).fill(password);
    diagnostics.push(`pre-click state: ${JSON.stringify(await page.evaluate(() => ({
      confirm: (document.querySelector('input[name="confirm_password"]') as HTMLInputElement | null)?.value,
      password: (document.querySelector('input[name="password"]') as HTMLInputElement | null)?.value,
      registerDisabled: [...document.querySelectorAll('button')].some(b => b.textContent?.trim() === '注册' && b.disabled),
      errorRows: [...document.querySelectorAll('[data-app-field] p')].map(p => `${p.className}::${p.textContent?.slice(0, 24)}`),
    })))}`);
    try {
      await page.getByRole('button', { name: '注册', exact: true }).click();
      await expect(page).toHaveURL(/\/registration-success$/);
    } catch (error) {
      diagnostics.push(`post-fail state: ${JSON.stringify(await page.evaluate(() => ({
        url: location.href,
        confirm: (document.querySelector('input[name="confirm_password"]') as HTMLInputElement | null)?.value,
        errorRows: [...document.querySelectorAll('[data-app-field] p')].map(p => `${p.className}::${p.textContent?.slice(0, 24)}`),
      })))}`);
      await info.attach('registration-diagnostics', { body: diagnostics.join('\n') });
      throw error;
    }
    await expect(page.getByRole('heading', { name: '注册成功', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '返回登录', exact: true })).toHaveCount(1);
    await expect(page.locator('input[type=password]')).toHaveCount(0);
    await screenshot('registration-success');
    await page.reload();
    await expect(page.getByRole('heading', { name: '注册成功', exact: true })).toBeVisible();
    await page.getByRole('link', { name: '返回登录', exact: true }).click();
    await page.getByRole('link', { name: '注册账号', exact: true }).click();
    await page.getByLabel('账号', { exact: true }).fill(' PreviewMember ');
    await page.getByLabel('邮箱', { exact: true }).fill('another@example.test');
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByLabel('确认密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await expect(page.getByLabel('账号', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('账号', { exact: true })).toBeFocused();
    await expect(page.getByText('账号已存在，请使用其他用户名', { exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
    await page.getByLabel('账号', { exact: true }).fill('anothermember');
    await page.getByLabel('邮箱', { exact: true }).fill(' PREVIEW@EXAMPLE.TEST ');
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await expect(page.getByLabel('邮箱', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('邮箱', { exact: true })).toBeFocused();
    await expect(page.getByText('邮箱已注册，请直接登录或找回密码', { exact: true }).first()).toBeVisible();
    await page.getByRole('link', { name: '返回登录', exact: true }).click();
    await page.getByRole('link', { name: '找回密码', exact: true }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByText('账号或邮箱已存在', { exact: true })).toHaveCount(0);
    await page.getByLabel('邮箱', { exact: true }).fill('');
    await expect(page.getByLabel('邮箱验证码', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('新密码', { exact: true })).toHaveCount(0);
    await expect(page.locator('main [aria-current="step"]')).toContainText('输入邮箱');
    await screenshot('forgot-password');
    await page.goBack(); await expect(page).toHaveURL(/\/login$/);
    await page.goForward(); await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel('邮箱', { exact: true }).fill('preview@example.test');
    await page.getByRole('button', { name: '发送重置验证码', exact: true }).click();
    await expect(page.getByRole('heading', { name: '设置新密码', exact: true })).toBeVisible();
    await expect(page.locator('main [aria-current="step"]')).toContainText('设置新密码');
    await expect(page.getByRole('button', { name: '更换邮箱', exact: true })).toBeVisible();
    await expect(page.getByLabel('新密码', { exact: true })).toBeVisible();
    await expect.poll(() => smtp.messages.length).toBe(2);
    const raw = smtp.messages.at(-1)!.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    const code = Buffer.from(raw, 'binary').toString('utf8').match(/验证码：([0-9]{6})/)![1];
    await page.getByLabel('邮箱验证码', { exact: true }).fill(code);
    await page.getByLabel('新密码', { exact: true }).fill(newPassword);
    await page.getByLabel('确认新密码', { exact: true }).fill('different-password-strong');
    await page.getByRole('button', { name: '保存新密码', exact: true }).click();
    await expect(page.getByText('两次输入的密码不一致', { exact: true }).first()).toBeVisible();
    await page.getByLabel('确认新密码', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: '保存新密码', exact: true }).click();
    await expect(page.getByRole('heading', { name: '密码已重置', exact: true })).toBeVisible();
    await page.getByRole('link', { name: '返回登录', exact: true }).click();
    await page.getByLabel('账号或邮箱', { exact: true }).fill('previewmember');
    await page.getByLabel('密码', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: '登录工作空间', exact: true }).click();
    await expect(page.getByRole('heading', { name: '工作台概览' })).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(newPassword);
  } finally { await smtp.close(); }
});
