// Author: yunnuo <ymz@ebox.vip>
// Description: Real installer and authentication regressions for visible fields and image CAPTCHA semantics.
import type { Locator } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { captureFormLayout, test, expect, captchaAnswer, sdkClient, loginClient } from './fixtures';
import english from '../../packages/web-ui/src/locales/en.json';

import { expectFormSurface, expectOutlinedFormControl } from './form-surface';

async function expectRaisedLabel(field: Locator) {
  await expect.poll(() => field.evaluate(element => {
    const input = element as HTMLInputElement;
    const label = input.labels?.[0];
    if (!label) return false;
    const labelBox = label.getBoundingClientRect();
    const inputBox = input.getBoundingClientRect();
    return labelBox.top < inputBox.top && labelBox.top + labelBox.height / 2 < inputBox.top + 4;
  }), { message: 'The label must stay above the input area.' }).toBe(true);
}

for (const locale of ['zh-CN', 'en'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`installer and auth fields stay readable in ${locale} ${theme}`, async ({ page, instance }, info) => {
    test.setTimeout(120000);
    const t = (message: string) => locale === 'en' ? (english as Record<string, string>)[message] ?? message : message;
    const expectVisibleField = (field: Locator) => expectOutlinedFormControl(field, theme);
    const field = (label: string) => page.getByLabel(t(label), { exact: true });
    const button = (label: string) => page.getByRole('button', { name: t(label), exact: true });
    const directory = `build/acceptance/public-forms/${info.project.name}/${locale}-${theme}`;
    await mkdir(directory, { recursive: true });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(preferences => localStorage.setItem('unicore.preferences.v1', JSON.stringify(preferences)), { locale, theme });
    const capture = async (name: string) => {
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Both rects must come from the same layout pass: two separate locator round-trips
      // can straddle a font-swap reflow and report an overlap that never existed on the
      // page (CI run 45084557823 failed this way once). A genuine overlap still fails.
      const overlap = await page.evaluate(label => {
        const title = document.querySelector('h1')?.getBoundingClientRect();
        const trigger = Array.from(document.querySelectorAll('button'))
          .find(node => (node.getAttribute('aria-label') ?? node.textContent ?? '').trim() === label);
        const controls = trigger?.getBoundingClientRect();
        if (!title || !controls) return null;
        return title.top < controls.bottom && controls.top < title.bottom
          && title.left < controls.right && controls.left < title.right;
      }, t('切换语言'));
      expect(overlap, 'Public controls must not cover the page title after step focus or scrolling.').toBe(false);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true, animations: 'disabled' });
    };
    const checkSteps = async (count: number) => {
      const progress = page.getByRole('navigation', { name: t('安装步骤'), exact: true });
      const items = progress.getByRole('listitem');
      await expect(items).toHaveCount(count);
      const current = await items.evaluateAll(nodes => nodes.findIndex(node => node.getAttribute('aria-current') === 'step') + 1);
      await expect(progress.getByText(t('第 {{current}} 步，共 {{total}} 步').replace('{{current}}', String(current)).replace('{{total}}', String(count)), { exact: true })).toHaveCount(1);
      const rail = (await progress.boundingBox())!;
      const form = (await page.locator('main form').boundingBox())!;
      const first = (await items.first().boundingBox())!;
      const last = (await items.last().boundingBox())!;
      if (info.project.name === 'mobile') {
        expect(rail.height).toBeLessThan(110);
        expect(rail.y + rail.height).toBeLessThanOrEqual(form.y);
        expect(first.width).toBeCloseTo(last.width, 0);
        expect(last.x).toBeGreaterThan(first.x);
      } else {
        expect(rail.x + rail.width).toBeLessThanOrEqual(form.x);
        expect(first.x).toBe(last.x);
        expect(last.y).toBeGreaterThan(first.y);
      }
    };

    await page.goto(`${instance.url}/install`);
    await checkSteps(5);
    await expectFormSurface(page.locator('[data-slot="installation-panel"]'), theme);
    const token = field('一次性安装凭据');
    await expectVisibleField(token);
    await expect(token).toHaveAccessibleDescription(/32/);
    await capture('install-credentials-empty');
    const credentialsLayout = await captureFormLayout(token, button('下一步'));
    await token.fill('short');
    await button('下一步').click();
    await expect(token).toHaveAttribute('aria-invalid', 'true');
    await expect(token).toHaveAccessibleDescription(/32/);
    await credentialsLayout();
    await capture('install-credentials-error');
    await token.fill(instance.token);
    await expect(token).not.toHaveAttribute('aria-invalid', 'true');
    await credentialsLayout();
    await expectRaisedLabel(token);
    await button('下一步').click();
    await expect(page.getByRole('radio', { name: t('多用户平台'), exact: true })).toBeChecked();
    await page.getByRole('radio', { name: t('单机模式'), exact: true }).check();
    await checkSteps(4);
    await page.getByRole('radio', { name: t('多用户平台'), exact: true }).check();
    await checkSteps(5);
    await capture('install-profile');
    await button('下一步').click();
    const driver = page.getByRole('radiogroup', { name: t('数据库类型') });
    const tls = page.getByRole('combobox', { name: t('TLS 加密') });
    await expect(driver.getByRole('radio')).toHaveCount(3);
    await expect(driver.getByRole('radio', { name: 'MySQL' })).toBeChecked();
    await expectVisibleField(driver.getByRole('radio', { name: 'SQLite' }));
    await expectVisibleField(tls);
    await expect(page.getByRole('heading', { name: t('连接数据库') })).toBeFocused();
    const controlHeight = (await field('主机地址').boundingBox())!.height;
    for (const label of ['主机地址', '端口', '数据库名', '用户名', '密码']) {
      await expectVisibleField(field(label));
      await expectRaisedLabel(field(label));
      expect((await field(label).boundingBox())!.height, label).toBe(controlHeight);
    }
    const encryption = (await tls.boundingBox())!;
    expect(encryption.height).toBe(controlHeight);
    expect(encryption.width).toBeLessThanOrEqual(160);
    const port = (await field('端口').boundingBox())!;
    expect(port.width).toBeLessThanOrEqual(160);
    if (info.project.name === 'chromium') {
      const host = (await field('主机地址').boundingBox())!;
      const type = (await driver.boundingBox())!;
      expect(encryption.y).toBe((await field('数据库名').boundingBox())!.y);
      expect(encryption.x).toBe(port.x);
      expect(encryption.width).toBe(port.width);
      expect(port.y).toBe(host.y);
      expect(port.x + port.width).toBeCloseTo(type.x + type.width, 0);
    }
    await expect(tls).toHaveAccessibleDescription(t('远程连接建议选择“加密并验证”，以校验证书和主机名。'));
    await capture('install-database');
    if (info.project.name === 'mobile' && locale === 'en') {
      const original = page.viewportSize()!;
      await page.setViewportSize({ width: 480, height: original.height });
      await capture('install-database-480');
      const name = (await field('数据库名').boundingBox())!;
      const type = (await driver.boundingBox())!;
      expect(name.y).toBeGreaterThanOrEqual(type.y + type.height);
      await page.setViewportSize(original);
    }
    await tls.click();
    await page.getByRole('option', { name: t('仅加密'), exact: true }).click();
    await expect(tls).toHaveAccessibleDescription(t('此模式不校验证书，仅适用于可信网络。'));
    await tls.click();
    await page.getByRole('option', { name: t('加密并验证'), exact: true }).click();
    await expect(tls).toHaveAccessibleDescription(t('校验证书与主机名。使用私有 CA 时，请将其加入服务器和备份工具的信任库。'));
    await expect(tls).toContainText(t('加密并验证'));
    const selected = tls.getByText(t('加密并验证'), { exact: true });
    expect(await selected.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await driver.getByRole('radio', { name: 'SQLite' }).check();
    await expect(tls).toHaveCount(0);
    await button('测试连接').click();
    await expect(page.getByText(t('连接测试成功'), { exact: true }).first()).toBeVisible();
    await expect(button('下一步')).toBeEnabled();
    await driver.getByRole('radio', { name: 'PostgreSQL' }).check();
    await expect(field('端口')).toHaveValue('5432');
    await expect(button('下一步')).toHaveCount(0);
    await expect(button('测试连接')).toBeEnabled();
    await driver.getByRole('radio', { name: 'SQLite' }).check();
    await button('测试连接').click();
    await button('下一步').click();
    for (const label of ['站点名称', '管理员账号', '管理员邮箱', '管理员密码']) await expectVisibleField(field(label));
    const passwordField = field('管理员密码').locator('xpath=ancestor::*[@data-app-field]');
    const adminLayout = await captureFormLayout(field('管理员邮箱'), field('管理员密码'), passwordField, button('下一步'));
    await expect(passwordField.locator(':scope > label [aria-hidden=true]')).toHaveText('*');
    await expect(passwordField.locator(':scope > *').nth(1)).toHaveText(t('12–128 个字符；请使用独立且足够长的密码。'));
    const passwordID = await field('管理员密码').getAttribute('id');
    await expect(passwordField.locator('[data-field-feedback]')).toHaveAttribute('id', `${passwordID}-error`);
    await capture('install-admin-empty');
    await button('下一步').click();
    await expect(field('管理员账号')).toHaveAttribute('aria-invalid', 'true');
    await expect(field('管理员邮箱')).toHaveAttribute('aria-invalid', 'true');
    await adminLayout();
    await expect(page.locator('[data-floating-error], [data-message-type=error]')).toHaveCount(0);
    await capture('install-admin-error');
    await field('管理员密码').fill('short');
    await expect(field('管理员密码')).toHaveAttribute('aria-invalid', 'true');
    await adminLayout();
    await field('管理员账号').fill('admin');
    await field('管理员邮箱').fill('admin@example.test');
    await field('管理员密码').fill('administrator-password-strong');
    await expect(field('管理员密码')).toHaveAttribute('aria-invalid', 'false');
    await expect(field('管理员密码')).toHaveAccessibleDescription(t('12–128 个字符；请使用独立且足够长的密码。') + ' ' + t('密码强度') + ' ' + t('密码强度：强'));
    await adminLayout();
    await field('管理员密码').fill('');
    await adminLayout();
    await field('管理员密码').fill('administrator-password-strong');
    await adminLayout();
    await expectRaisedLabel(field('管理员密码'));
    await capture('install-admin-filled');
    await button('下一步').click();
    await capture('install-confirm');
    await button('完成安装').click();
    await expect(page.getByRole('heading', { name: t('安装完成'), exact: true })).toBeVisible();
    await capture('install-complete');

    const admin = sdkClient(instance.url);
    await loginClient(admin, 'admin', 'administrator-password-strong');
    await admin.bootstrap();
    await admin.patchSettings({ changes: [{ key: 'account.registration_enabled', value: 'true' }] });
    await page.context().clearCookies();
    await page.goto(`${instance.url}/register`);
    await expectFormSurface(page.locator('main.account-panel'), theme);
    for (const label of ['账号', '密码', '确认密码', '邮箱', '图形验证码']) await expectVisibleField(field(label));
    await capture('register-empty');

    for (const [realm, path] of [['user', '/login'], ['administrator', '/admin/login']] as const) {
      await page.context().clearCookies();
      await page.goto(`${instance.url}${path}`);
      await expectFormSurface(page.locator('main.account-panel'), theme);
      for (const label of ['账号或邮箱', '密码', '图形验证码']) await expectVisibleField(field(label));
      const captcha = field('图形验证码');
      // Image challenges have one ordinary textbox. Email/TOTP retain their own OTP component.
      await expect(captcha).toHaveAttribute('maxlength', '6');
      await expect(captcha).toHaveAttribute('autocomplete', 'off');
      await expect(captcha).toHaveAttribute('inputmode', 'numeric');
      await expect(captcha).not.toHaveCSS('opacity', '0');
      const image = page.getByAltText(t('六位数字验证码，点击刷新'), { exact: true });
      await expect(image).toBeVisible();
      const inputBox = (await captcha.boundingBox())!;
      const refreshBox = (await button('刷新验证码').boundingBox())!;
      expect(Math.abs(inputBox.y - refreshBox.y)).toBeLessThan(2);
      expect(refreshBox.x).toBeGreaterThan(inputBox.x + inputBox.width);
      await capture(`${realm}-login-empty`);

      await field('账号或邮箱').fill('admin');
      await field('密码').fill('administrator-password-strong');
      const loginLayout = await captureFormLayout(captcha, button('登录工作空间'));
      await captcha.fill('12');
      await button('登录工作空间').click();
      await expect(captcha).toHaveAttribute('aria-invalid', 'true');
      await expect(captcha).toHaveAccessibleDescription(new RegExp(t('请输入 6 位图形验证码')));
      await loginLayout();
      await capture(`${realm}-login-error`);
      const oldImage = await image.getAttribute('src');
      await button('刷新验证码').click();
      await expect(captcha).toHaveValue('');
      await expect(image).toBeVisible();
      await expect(image).not.toHaveAttribute('src', oldImage!);
      await captcha.fill(captchaAnswer((await image.getAttribute('src'))!));
      await captcha.blur();
      await expectRaisedLabel(captcha);
      await expect(captcha).not.toHaveAttribute('aria-invalid', 'true');
      await loginLayout();
      const answer = captchaAnswer((await image.getAttribute('src'))!);
      await captcha.fill(answer === '000000' ? '111111' : '000000');
      await button('登录工作空间').click();
      await expect(captcha).toHaveAttribute('aria-invalid', 'true');
      await expect(captcha).toHaveAccessibleDescription(t('验证码不正确或已过期，请刷新后重试'));
      await expect(captcha).toBeFocused();
      await expect(page.locator('[data-floating-error]')).toHaveCount(0);
      await loginLayout();
      await capture(`${realm}-login-captcha-rejected`);

      await field('密码').fill('incorrect-password-for-regression');
      await expect(image).toBeVisible();
      await captcha.fill(captchaAnswer((await image.getAttribute('src'))!));
      await button('登录工作空间').click();
      const rejection = page.getByRole('alert', { name: t('表单校验'), exact: true });
      await expect(rejection).toHaveText(t('账号或密码不正确'));
      expect(await rejection.evaluate(node => node.closest('form') === null)).toBe(true);
      await expect(page.locator('main form [role="alert"]')).toHaveCount(0);
      await loginLayout();
      await capture(`${realm}-login-non-field-rejected`);

      await field('密码').fill('administrator-password-strong');
      await expect(image).toBeVisible();
      await captcha.fill(captchaAnswer((await image.getAttribute('src'))!));
      await expectRaisedLabel(field('账号或邮箱'));
      await expectRaisedLabel(field('密码'));
      await capture(`${realm}-login-filled`);
      await button('登录工作空间').click();
      await expect(page.getByRole('heading', { name: t('工作台概览'), exact: true })).toBeVisible();
    }
  });
}
