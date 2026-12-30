// Author: yunnuo <ymz@ebox.vip>
// Description: Real Go UI validation of bilingual local appearance and responsive navigation.
import { mkdir } from 'node:fs/promises';
import { test, expect, installStandalone } from './fixtures';

const chinese = /[\u3400-\u9fff]/;

for (const outcome of ['loaded', 'failed'] as const) {
  test(`persisted English cold start keeps the splash until the catalog has ${outcome}`, async ({ page, instance }) => {
    await installStandalone(instance);
    await page.addInitScript(() => localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en' })));
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let requested!: () => void;
    const loading = new Promise<void>(resolve => { requested = resolve; });
    await page.route(/\/assets\/en-[^/]+\.js$/, async route => {
      requested();
      await pending;
      if (outcome === 'loaded') await route.continue();
      else await route.abort('failed');
    });
    try {
      await page.goto(`${instance.url}/notes`);
      await loading;
      // No workspace frame or cached loading label mounts before its English chunk settles.
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.getByRole('heading')).toHaveCount(0);
      await expect(page.locator('#boot')).toHaveCount(1);
      await expect(page.locator('#boot')).not.toHaveClass(/boot-out/);
      release();
      await expect(page.locator('#boot')).toHaveCount(0);
      if (outcome === 'loaded') {
        await expect(page.getByRole('heading', { name: 'My notes', exact: true })).toBeVisible();
        expect(await untranslated(page)).toEqual([]);
      } else {
        await page.getByLabel('搜索笔记').fill('Usable while offline');
        await expect(page.getByLabel('搜索笔记')).toHaveValue('Usable while offline');
      }
    } finally { release(); }
  });
}

async function untranslated(page: import('@playwright/test').Page) {
  // Wait for the cold-load #boot splash fade-out to finish before scanning UI text.
  await expect(page.locator('#boot')).toHaveCount(0);
  // User content, product names and release notes are authored data, not interface copy.
  return page.locator('body').evaluate(body => {
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walk.nextNode()) {
      const node = walk.currentNode as Text;
      if (!/[\u3400-\u9fff]/.test(node.textContent ?? '')) continue;
      const parent = node.parentElement;
      if (!parent || !parent.checkVisibility() || parent.closest('textarea,input,script,style,.update-notes,.note-body,.rich-surface')) continue;
      found.push(node.textContent!.trim());
    }
    return found;
  });
}
test.setTimeout(90_000);test('bilingual drafts, local drawer, persistence and responsive layouts', async ({ page, context, instance }, info) => {
  await installStandalone(instance);
  const failures: string[] = []; page.on('pageerror', error => failures.push(error.message));
  await page.goto(instance.url);
  await page.goto(`${instance.url}/notes`);
  await page.getByLabel('搜索笔记').fill('A draft retained across language changes.');
  await page.getByRole('button', { name: '切换语言', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  await expect(page.getByLabel('Search notes')).toHaveValue('A draft retained across language changes.');
  await expect(page).toHaveTitle('Unicore · Workspace');
  expect(await untranslated(page)).toEqual([]);
  const another = await context.newPage(); await another.goto(instance.url);
  const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Appearance', exact: true });
  await expect(drawer.getByRole('button', { name: 'Close appearance settings' })).toBeFocused();
  await drawer.locator('.preference-theme').getByRole('button', { name: 'Dark', exact: true }).click();
  const brandSwatch = await drawer.locator('.palette-brand').evaluate(element=>getComputedStyle(element).backgroundColor);
  await drawer.locator('.preference-accent').getByRole('button', { name: 'Ocean', exact: true }).click();
  await expect(drawer.locator('.palette-brand')).toHaveCSS('background-color',brandSwatch);
  await drawer.locator('.preference-radius').getByRole('button', { name: 'Round', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'ocean');
  await expect(another.locator('html')).toHaveAttribute('data-accent', 'ocean');
  const directory = `build/acceptance/preferences/${info.project.name}`; await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/drawer-dark.png` });
  await page.keyboard.press('Escape'); await expect(drawer).toHaveCount(0); await expect(trigger).toBeFocused();
  await another.close(); await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-radius', 'round');
  await trigger.click();
  for (const [section, value, attribute, expected] of [
    ['density', 'Larger text', 'density', 'large'], ['sidebar', 'Floating', 'sidebar', 'floating'],
    ['content', 'Centered', 'content', 'centered'],
  ]) {
    await drawer.locator(`.preference-${section}`).getByRole('button', { name: value, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute(attribute === 'dir' ? 'dir' : `data-${attribute}`, expected);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.screenshot({ path: `${directory}/drawer-layout.png` });
  await drawer.getByRole('button', { name: 'Reset appearance', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await drawer.locator('.preference-layout').getByRole('button', { name: 'Full width', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await page.getByRole('button', { name: 'My notes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My notes' })).toBeVisible();
  await trigger.click(); await drawer.getByRole('button', { name: 'Reset appearance', exact: true }).click(); await page.keyboard.press('Escape');
  for (const route of ['', 'notes']) {
    await page.goto(`${instance.url}/${route}`);
    await expect(page.locator('.state-card.error-state')).toHaveCount(0);
    await expect(page.locator('#boot')).toHaveCount(0);
    expect(await untranslated(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.goto(instance.url); await expect(page.getByRole('heading', {name:'Overview',exact:true})).toBeVisible();
  await page.screenshot({ path: `${directory}/workspace-light.png` });
  expect(failures).toEqual([]);
});

test('English administrator pages retain appearance settings while authentication only offers language', async ({ page, browser, instance }, info) => {
  const installed = await page.request.post(`${instance.url}/api/v1/install/complete`, { headers: { 'X-Bootstrap-Token': instance.token }, data: { profile:'web-platform', database:{driver:'sqlite',dsn:''}, site_name:'Unicore', base_url:instance.url, admin_username:'admin', admin_email:'admin@example.test', admin_password:'test-password-strong' } });
  expect(installed.status()).toBe(200);
  await page.goto(`${instance.url}/admin`);
  await page.getByRole('button', { name:'切换语言', exact:true }).click(); await page.getByRole('menuitemradio', { name:'English', exact:true }).click();
  for (const route of ['users','administrators','roles','site','site?tab=branding','site?tab=security','site?tab=registration','site?tab=maintenance','site?tab=oidc','mail','mail-templates','announcements','storage','storage?provider=minio','storage?provider=s3','storage?provider=oss','storage?provider=cos','storage?tab=rules','logs']) {
    await page.goto(`${instance.url}/admin/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('#main-content h1')).toHaveCount(0);
    await expect(page.locator('.topbar h1')).toBeVisible();
    await expect(page.locator('.topbar nav')).toHaveCount(0);
    await expect(page.locator('[data-page-header] > p')).toHaveCount(0);
    if (route === 'site' && info.project.name === 'chromium') {
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ width: 2048, height: viewport.height });
      const title = await page.locator('.topbar h1').boundingBox();
      const form = await page.locator('[data-shell="form-page"]').boundingBox();
      expect(title!.x).toBeCloseTo(form!.x, 0);
      await page.setViewportSize(viewport);
    }
    await expect(page.locator('[role=status]').filter({hasText:/Loading/})).toHaveCount(0);
    const leftovers = await untranslated(page);
    expect(leftovers, route).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
  }
  await page.goto(`${instance.url}/admin/edition`); await expect(page.locator('.update-release')).not.toHaveCount(0);
  const other = await browser.newContext({ viewport:page.viewportSize()! });
  try {
    const user = await other.newPage(); await user.goto(`${instance.url}/login`);
    await user.getByRole('button',{name:'切换语言',exact:true}).click(); await user.getByRole('menuitemradio',{name:'English',exact:true}).click();
    await expect(user.getByRole('heading',{name:'Sign in to Unicore',exact:true})).toBeVisible();
    expect(await untranslated(user)).toEqual([]);
    await expect(user.getByRole('button', { name: /^(Appearance|Toggle theme)$/ })).toHaveCount(0);
    await user.screenshot({ path:`build/acceptance/preferences/${info.project.name}/login.png` });
  } finally { await other.close(); }
});

test('installation keeps persisted local language switching without theme controls', async ({ page, instance }) => {
  await page.goto(`${instance.url}/install`);
  await page.getByRole('button',{name:'切换语言',exact:true}).click(); await page.getByRole('menuitemradio',{name:'English',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Setup wizard',exact:true})).toBeVisible();
  expect(await untranslated(page)).toEqual([]);
  await expect(page.getByRole('button', { name: /^(Appearance|Toggle theme)$/ })).toHaveCount(0);
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('lang','en');
});
