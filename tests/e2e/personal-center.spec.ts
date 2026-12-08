// Author: yunnuo <ymz@ebox.vip>
// Description: Real Go-backed personal-center modal, authenticator, recovery and device flows on PC and mobile.
import {createHmac} from 'node:crypto';
import jsQR from 'jsqr';
import {PNG} from 'pngjs';
import {mkdir} from 'node:fs/promises';
import {test,expect,openPersonalCenter,installPlatform,sdkClient,loginClient,memberPassword,workspaceLogin} from './fixtures';

function code(secret:string,step:number){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of secret)bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');
 const key=Buffer.from(bits.match(/.{8}/g)!.map(v=>parseInt(v,2)));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const hash=createHmac('sha1',key).update(counter).digest();const offset=hash.at(-1)!&15;
 return ((hash.readUInt32BE(offset)&0x7fffffff)%1000000).toString().padStart(6,'0');
}

test('personal center modal supports profile, TOTP recovery login and device revocation',async({page,instance},info)=>{
 test.setTimeout(90000);
 expect((await page.request.post(`${instance.url}/api/v1/install/complete`,{headers:{'X-Bootstrap-Token':instance.token},data:{profile:'web-platform',database:{driver:'sqlite',dsn:''},site_name:'Unicore',base_url:instance.url,admin_username:'admin',admin_email:'admin@example.test',admin_password:'test-password-strong'}})).status()).toBe(200);
 await page.goto(`${instance.url}/admin`);
 let boot=(await(await page.request.get(`${instance.url}/api/v1/admin/bootstrap`)).json()).data;
 expect((await page.request.patch(`${instance.url}/api/v1/admin/settings`,{headers:{'X-CSRF-Token':boot.csrf_token},data:{changes:[{key:'security.login_captcha',value:'false'}]}})).status()).toBe(200);
 // The personal center lives in the settings modal opened from the account menu.
 const center=await openPersonalCenter(page);
 await expect(center.getByText('admin',{exact:true})).toBeVisible();
 // The nickname row commits on blur and floats the saved toast.
 const profileSave=page.waitForResponse(r=>r.request().method()!=='GET'&&r.url().includes('/account/profile'));
 await center.getByLabel('昵称',{exact:true}).fill('My display name');
 await center.getByLabel('昵称',{exact:true}).blur();
 await profileSave;await expect(page.getByText('已保存',{exact:true})).toBeVisible();
 await page.reload();
 const reopened=await openPersonalCenter(page);
 await expect(reopened.getByLabel('昵称',{exact:true})).toHaveValue('My display name');
 await reopened.getByRole('button',{name:'更换邮箱',exact:true}).click();const email=page.getByRole('dialog',{name:'更换邮箱',exact:true});
 await expect(email.getByLabel('邮箱验证码',{exact:true})).toBeFocused();
 await expect(email.getByRole('button',{name:'验证并继续',exact:true})).toBeDisabled();
 await email.getByRole('button',{name:'发送验证码',exact:true}).click();await expect(page.getByText('请先保存 SMTP 配置并成功发送测试邮件，再启用邮件账号流程',{exact:true})).toBeVisible();
 await expect(email).toBeVisible();await page.keyboard.press('Escape');await expect(email).toHaveCount(0);
 // Escape belongs to the nested dialog first: the modal itself stays open.
 await expect(reopened).toBeVisible();
 await reopened.getByRole('button',{name:'安全设置',exact:true}).click();
 await reopened.getByRole('button',{name:'设置身份验证器',exact:true}).click();const setup=page.getByRole('dialog',{name:'设置身份验证器',exact:true});
 await setup.getByLabel('当前密码',{exact:true}).fill('test-password-strong');await setup.getByRole('button',{name:'验证并开始设置',exact:true}).click();
 await expect(setup.getByAltText('身份验证器设置二维码')).toBeVisible();
 const secret=await setup.getByLabel('手动密钥',{exact:true}).inputValue();expect(secret).toMatch(/^[A-Z2-7]{32}$/);
 const png=PNG.sync.read(Buffer.from((await setup.getByAltText('身份验证器设置二维码').getAttribute('src'))!.split(',')[1], 'base64'));
 const decoded=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);expect(decoded).toBeTruthy();
 const uri=new URL(decoded!.data);expect(uri.protocol).toBe('otpauth:');expect(uri.hostname).toBe('totp');expect(uri.searchParams.get('secret')).toBe(secret);expect(uri.searchParams.get('digits')).toBe('6');expect(uri.searchParams.get('period')).toBe('30');
 // A scanned enrollment key must survive the next code period without being replaced.
 await page.clock.install();await page.clock.fastForward(31000);await expect(setup.getByLabel('手动密钥',{exact:true})).toHaveValue(secret);

 // The server reads its verification clock after the enrollment queries, so
 // under load the accepted window drifts forward: submit the current window's
 // code (a previous-window code falls out of range across a 30s boundary).
 await setup.getByLabel('身份验证器验证码',{exact:true}).fill(code(secret,Math.floor(Date.now()/30000)));await setup.getByRole('button',{name:'开启双重验证',exact:true}).click();
 await expect(setup).toHaveCount(0);await expect(reopened.getByRole('button',{name:'下载恢复码',exact:true})).toBeVisible();
 const administrators=(await(await page.request.get(`${instance.url}/api/v1/admin/administrators`)).json()).data;
 expect(administrators.items.find((user:{username:string})=>user.username==='admin').totp_enabled).toBe(true);
 const recovery=await reopened.locator('code').allTextContents();expect(recovery).toHaveLength(10);
 const downloadPromise=page.waitForEvent('download');await reopened.getByRole('button',{name:'下载恢复码',exact:true}).click();expect((await downloadPromise).suggestedFilename()).toBe('recovery-codes.txt');
 await reopened.getByRole('button',{name:'已保存，关闭',exact:true}).click();await expect(reopened.locator('code')).toHaveCount(0);
 // A second login is restricted until one unused recovery code is consumed.
 const extraLogin=await instance.request.post('/api/v1/admin/auth/login',{data:{username:'admin',password:'test-password-strong',captcha_id:'',captcha_answer:''}});expect(extraLogin.status()).toBe(200);
 const extra=(await extraLogin.json()).data;expect(extra.mfa_pending).toBe(true);
 expect((await instance.request.get('/api/v1/admin/account/profile')).status()).toBe(401);
 expect((await instance.request.post('/api/v1/admin/auth/mfa',{headers:{'X-CSRF-Token':extra.csrf_token},data:{code:recovery[0]}})).status()).toBe(200);
 await reopened.getByRole('button',{name:'登录会话',exact:true}).click();
 await expect(reopened.getByText('当前会话',{exact:true})).toBeVisible();await reopened.getByRole('button',{name:'下线其他设备',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认下线',exact:true}).click();
 await expect(page.getByRole('alertdialog')).toHaveCount(0);expect((await instance.request.get('/api/v1/admin/auth/session')).status()).toBe(401);
 await instance.restart();await page.reload();
 const sessions=await openPersonalCenter(page,'登录会话');
 await expect(sessions.getByText('当前会话',{exact:true})).toBeVisible();
 const directory=`build/acceptance/personal-center/${info.project.name}`;await mkdir(directory,{recursive:true});await page.screenshot({path:`${directory}/sessions-zh.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // Release the modal before driving the topbar: its backdrop covers the bar.
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog',{name:'个人中心',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'账号菜单',exact:true}).click();const __out=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/auth/logout'));const __item=page.getByRole('menuitem',{name:'退出登录',exact:true});await expect(__item).toBeVisible();await __item.click();await __out;
 await page.getByLabel('账号或邮箱',{exact:true}).fill('admin');await page.getByLabel('密码',{exact:true}).fill('test-password-strong');await page.getByRole('button',{name:'登录工作空间',exact:true}).click();
 await expect(page.getByRole('heading',{name:'双重验证',exact:true})).toBeVisible();await expect(page.getByLabel('身份验证器验证码',{exact:true})).toBeVisible();
 // Exercise a genuine six-digit authenticator login before recovery fallback.
 await page.getByLabel('身份验证器验证码',{exact:true}).fill('000000');await page.getByRole('button',{name:'验证并登录',exact:true}).click();await expect(page.getByRole('heading',{name:'双重验证',exact:true})).toBeVisible();
 // The enrollment consumed this window's step, so submit the next window's
 // code: it verifies under the server's ±1 window skew whatever the current
 // phase is and always beats the replay guard (step > last consumed step).
 await page.getByLabel('身份验证器验证码',{exact:true}).fill(code(secret,Math.floor(Date.now()/30000)+1));await page.getByRole('button',{name:'验证并登录',exact:true}).click();await expect(page.getByRole('heading',{name:'工作台概览'})).toBeVisible();
 await page.getByRole('button',{name:'账号菜单',exact:true}).click();const __out2=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/auth/logout'));const __item2=page.getByRole('menuitem',{name:'退出登录',exact:true});await expect(__item2).toBeVisible();await __item2.click();await __out2;
 await page.getByLabel('账号或邮箱',{exact:true}).fill('admin');await page.getByLabel('密码',{exact:true}).fill('test-password-strong');await page.getByRole('button',{name:'登录工作空间',exact:true}).click();await expect(page.getByRole('heading',{name:'双重验证',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'使用恢复码',exact:true}).click();await page.getByLabel('恢复码',{exact:true}).fill(recovery[0]);await page.getByRole('button',{name:'验证并登录',exact:true}).click();await expect(page.getByRole('heading',{name:'双重验证',exact:true})).toBeVisible();
 await page.getByLabel('恢复码',{exact:true}).fill(recovery[1]);await page.getByRole('button',{name:'验证并登录',exact:true}).click();await expect(page.getByRole('heading',{name:'工作台概览'})).toBeVisible();
 await page.evaluate(()=>{const key='unicore.preferences.v1';const v=JSON.parse(localStorage.getItem(key)||'{}');v.locale='en';v.theme='dark';localStorage.setItem(key,JSON.stringify(v));});
 await page.reload();
 const security=await openPersonalCenter(page,'Security','topbar','en');
 await expect(security.getByRole('button',{name:'Disable two-factor authentication',exact:true})).toBeVisible();
 await page.screenshot({path:`${directory}/security-en-dark.png`,fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // The personal center keeps no sidebar presence on either workspace: the
 // business region carries the shared entries only, and the modal is the
 // single surface opened from the account menus.
 const businessSection=page.locator('.sidebar section[data-nav-section="business"]');
 await expect(businessSection.locator('h2')).toHaveText('Business');
 await expect(businessSection.getByRole('button',{name:'Personal center',exact:true})).toHaveCount(0);
 await expect(page.locator('.sidebar').getByRole('button',{name:'Profile',exact:true})).toHaveCount(0);
});

test('forced enrollment opens the pinned modal for ordinary users and preserves recovery codes across policy refresh',async({page,instance},info)=>{
 test.setTimeout(60000);
 expect((await page.request.post(`${instance.url}/api/v1/install/complete`,{headers:{'X-Bootstrap-Token':instance.token},data:{profile:'web-platform',database:{driver:'sqlite',dsn:''},site_name:'Unicore',base_url:instance.url,admin_username:'admin',admin_email:'admin@example.test',admin_password:'test-password-strong'}})).status()).toBe(200);
 const boot=(await(await page.request.get(`${instance.url}/api/v1/admin/bootstrap`)).json()).data;
 const headers={'X-CSRF-Token':boot.csrf_token};
 expect((await page.request.post(`${instance.url}/api/v1/admin/users`,{headers,data:{username:'member',email:'member@example.test',password:'member-password-strong',role:'user'}})).status()).toBe(200);
 expect((await page.request.patch(`${instance.url}/api/v1/admin/settings`,{headers,data:{changes:[{key:'security.login_captcha',value:'false'},{key:'security.force_user_2fa',value:'true'}]}})).status()).toBe(200);
 expect((await page.request.get(`${instance.url}/api/v1/admin/users`)).status()).toBe(200);
 expect((await page.request.post(`${instance.url}/api/v1/auth/login`,{data:{username:'member',password:'member-password-strong',captcha_id:'',captcha_answer:''}})).status()).toBe(200);
 // Install the clock before mounting the shell so its polling interval is controlled.
 await page.clock.install();
 // Enrollment pins the modal on its security page instead of redirecting.
 await page.goto(`${instance.url}/notes`);await expect(page).toHaveURL(`${instance.url}/notes`);
 const center=page.getByRole('dialog',{name:'个人中心',exact:true});
 await expect(center).toBeVisible();
 await expect(page.getByText('实例要求启用双重验证，请先完成安全设置。',{exact:true}).first()).toBeVisible();
 expect((await page.request.get(`${instance.url}/api/v1/notes`)).status()).toBe(403);
 await center.getByRole('button',{name:'设置身份验证器',exact:true}).click();const dialog=page.getByRole('dialog',{name:'设置身份验证器',exact:true});
 await dialog.getByLabel('当前密码',{exact:true}).fill('member-password-strong');await dialog.getByRole('button',{name:'验证并开始设置',exact:true}).click();
 const secret=await dialog.getByLabel('手动密钥',{exact:true}).inputValue();
 // The server reads its verification clock after the enrollment queries, so
 // under load the accepted window drifts forward: submit the current window's
 // code (a previous-window code falls out of range across a 30s boundary).
 // Enabling refetches the profile; the fastForward below advances the mocked
 // clock past this request's 20s AbortSignal.timeout, so let the reload land
 // first or the cancelled profile query unmounts the one-time recovery codes.
 const profileRefresh=page.waitForResponse(response=>response.request().method()==='GET'&&response.url().includes('/api/v1/account/profile'));
 await dialog.getByLabel('身份验证器验证码',{exact:true}).fill(code(secret,Math.floor(Date.now()/30000)));await dialog.getByRole('button',{name:'开启双重验证',exact:true}).click();
 await expect(page.locator('code')).toHaveCount(10);
 await profileRefresh;
 const policyRefresh=page.waitForResponse(response=>response.url()===`${instance.url}/api/v1/bootstrap` && response.request().method()==='GET');
 await page.clock.fastForward(31000);
 expect((await policyRefresh).status()).toBe(200);
 await expect(page.getByText('实例要求启用双重验证，请先完成安全设置。',{exact:true})).toHaveCount(0);
 await expect(page.locator('code')).toHaveCount(10); // A bootstrap refresh must not unmount the one-time recovery-code display.
 await expect(center.getByRole('button',{name:'关闭双重验证',exact:true})).toBeDisabled();
 await center.getByRole('button',{name:'已保存，关闭',exact:true}).click();await expect(center.locator('code')).toHaveCount(0);
 expect((await page.request.get(`${instance.url}/api/v1/notes`)).status()).toBe(200);
 const current=(await(await page.request.get(`${instance.url}/api/v1/bootstrap`)).json()).data.current_user;
 expect(current.username).toBe('member');expect(current.totp_enabled).toBe(true);
 expect((await page.request.get(`${instance.url}/api/v1/admin/users`)).status()).toBe(403);
 // Enrollment is satisfied: release the pinned modal before driving the shell.
 await page.keyboard.press('Escape');await expect(center).toHaveCount(0);
 if(info.project.name==='mobile')await page.getByRole('button',{name:'打开导航',exact:true}).click();
 // The member workspace keeps a single 业务 region without the personal
 // directory: the modal is the only personal-center surface.
 const memberBusiness=page.locator('.sidebar section[data-nav-section="business"]');
 await expect(memberBusiness.locator('h2')).toHaveText('业务');
 await expect(memberBusiness.getByRole('button',{name:'个人中心',exact:true})).toHaveCount(0);
 await expect(page.locator('.sidebar').getByRole('button',{name:'个人资料',exact:true})).toHaveCount(0);
 await expect(page.locator('.sidebar').getByRole('button',{name:'系统设置',exact:true})).toHaveCount(0);
 // Management-flavoured pages never render on the user surface, even though a
 // persisted legacy menu tree still carries their nodes.
 for(const name of ['基础设置','API 文档','公告','文件管理'])await expect(page.locator('.sidebar').getByRole('button',{name,exact:true})).toHaveCount(0);
});

for (const navigationChanges of [false, true]) {
test(`zero-page forced enrollment retains recovery codes${navigationChanges ? ' across navigation access changes' : ''}`, async ({ page, instance }) => {
  await installPlatform(instance);
  const admin = sdkClient(instance.url, 'administrator');
  await loginClient(admin, 'admin', 'administrator-password-strong');
  await admin.bootstrap();
  const nav = await admin.menuConfig();
  const overview = nav.nodes.find(node => node.route_id === 'overview')!;
  if (navigationChanges) await admin.saveMenuConfig({ version: nav.version, sections: nav.sections, nodes: nav.nodes.map(node => node.id === overview.id ? { ...node, visible: false } : node) });
  const role = await admin.createRole({ name: 'Parked enrollment', realm: 'user', permissions: [], menu_ids: navigationChanges ? [overview.id] : [], action_ids: [], operation_ids: [] });
  await admin.createUser({ username: 'parkedmfa', email: 'parkedmfa@example.test', password: memberPassword, role_ids: [role.id] });
  await admin.patchSettings({ changes: [{ key: 'security.force_user_2fa', value: 'true' }] });
  await page.clock.install();
  await workspaceLogin(page, instance.url, 'parkedmfa', memberPassword);
  const center = page.getByRole('dialog', { name: '个人中心', exact: true });
  await expect(center).toBeVisible();
  await center.getByRole('button', { name: '设置身份验证器', exact: true }).click();
  const setup = page.getByRole('dialog', { name: '设置身份验证器', exact: true });
  await setup.getByLabel('当前密码', { exact: true }).fill(memberPassword);
  await setup.getByRole('button', { name: '验证并开始设置', exact: true }).click();
  const secret = await setup.getByLabel('手动密钥', { exact: true }).inputValue();
  const profileRefresh = page.waitForResponse(response => response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/account/profile'));
  await setup.getByLabel('身份验证器验证码', { exact: true }).fill(code(secret, Math.floor(Date.now() / 30000)));
  await setup.getByRole('button', { name: '开启双重验证', exact: true }).click();
  await expect(page.getByRole('heading', { name: '暂无可访问的工作台', exact: true })).toBeVisible();
  await expect(center.locator('code')).toHaveCount(10);
  const recovery = await center.locator('code').allTextContents();
  await profileRefresh;
  await expect(center.getByRole('button', { name: '关闭个人中心', exact: true })).toBeVisible();
  // Enrollment is complete; a later policy refresh must keep the same codes.
  await page.clock.fastForward(31000);
  await expect(center.locator('code')).toHaveText(recovery);
  if (navigationChanges) {
    // The page gate changes in both directions while recovery codes are open.
    // Recreating the modal in either branch would lose this one-time result.
    for (const visible of [true, false]) {
      const current = await admin.menuConfig();
      await admin.saveMenuConfig({ version: current.version, sections: current.sections, nodes: current.nodes.map(node => node.id === overview.id ? { ...node, visible } : node) });
      await page.clock.fastForward(31000);
      await expect(page.getByRole('heading', { name: visible ? '工作台概览' : '暂无可访问的工作台', exact: true })).toBeVisible();
      await expect(center.locator('code')).toHaveText(recovery);
    }
  }
  const download = page.waitForEvent('download');
  await center.getByRole('button', { name: '下载恢复码', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('recovery-codes.txt');
  await center.getByRole('button', { name: '已保存，关闭', exact: true }).click();
  await expect(center.locator('code')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(center).toBeHidden();
  await page.getByRole('button', { name: /退出登录/ }).click();
  await expect(page.getByRole('link', { name: '登录工作空间' }).first()).toBeVisible();
});
}
