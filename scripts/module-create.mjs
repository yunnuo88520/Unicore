// Author: yunnuo <ymz@ebox.vip>
// Description: Plan and optionally install a read-only Platform module in a clean application.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { regularFile } from './distribution.mjs';

const [slug, title, english, ...flags] = process.argv.slice(2);
const usage = 'pnpm module:create <slug> <中文名> <EnglishTitle> [--apply]';
if (slug === '--help' || slug === undefined) {
  console.log(usage + '\nPlan a Platform user page with a permission and a read-only session API. No database or grants.');
  process.exit(0);
}
if (!/^[a-z]{2,30}$/.test(slug ?? '') || !/^[\p{Script=Han}A-Za-z0-9 ]{1,40}$/u.test(title ?? '') ||
    !/\p{Script=Han}/u.test(title) || !/^[A-Za-z][A-Za-z0-9 -]{0,59}$/.test(english ?? '') ||
    title !== title.trim() || english !== english.trim() ||
    flags.length > 1 || flags.some(flag => flag !== '--apply')) throw Error(usage);
if (!existsSync('project.provenance.json') || !existsSync('template.flavor.json') || readJSON('template.flavor.json').flavor !== 'clean') {
  throw Error('Run in the root of a clean derived application.');
}
const identity = readJSON('product.identity.json');
const author = identity.author;
const base = identity.go.module;
if (!/^[^\r\n]+ <[^<>\s]+@[^<>\s]+>$/.test(author) || !/^[\w./-]+$/.test(base)) throw Error('Invalid application identity');
const type = slug[0].toUpperCase() + slug.slice(1) + 'Viewer';
const operation = 'get' + type;
const point = slug + ':read';
const api = '/api/v1/' + slug + '/viewer';
const ui = 'packages/web-ui/src';
const manifest = 'internal/module/manifest.json';
const contract = 'packages/contracts/openapi.json';
const changes = new Map();
function read(file) { return readFileSync(regularFile('.', file), 'utf8'); }
function readJSON(file) { return JSON.parse(read(file)); }
function plan(file, after, before = null) {
  if (before === null) {
    for (let path = file; path !== '.'; path = dirname(path)) {
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (stat && (path === file || !stat.isDirectory())) throw Error('Occupied or unsafe path: ' + path);
    }
  }
  if (before === null && file.endsWith('.go')) after = execFileSync('gofmt', [], { input: after, encoding: 'utf8' });
  changes.set(file, { before, after });
}
function edit(file, transform) {
  const before = read(file);
  const after = transform(before.replaceAll('\r\n', '\n'));
  if (after !== before) plan(file, after, before);
}
function updateJSON(file, transform) {
  edit(file, text => {
    const data = JSON.parse(text);
    transform(data);
    return JSON.stringify(data, null, 2) + '\n';
  });
}
function insert(text, anchor, extra) {
  if (text.split(anchor).length !== 2) throw Error('Review changed integration point: ' + anchor);
  return text.replace(anchor, () => anchor + extra);
}
const routes = read(ui + '/routes.ts');
const router = read(ui + '/router.tsx');
if (['api','admin','workspaces','assets','static','settings','mcp','constructor','prototype','notes','con','prn','aux','nul'].includes(slug) ||
    new RegExp(`(?:^|\\s)['"]?${slug}['"]?\\s*:`, 'm').test(routes) ||
    router.includes(`'/${slug}'`) || router.includes(`"/${slug}"`) ||
    existsSync('internal/modules/' + slug) || existsSync(ui + '/modules/' + slug)) throw Error('Reserved or used name: ' + slug);

updateJSON(manifest, data => {
  if (data.modules.some(item => item.slug === slug)) throw Error('Duplicate module: ' + slug);
  if (data.modules.some(item => item.title === title)) throw Error('Duplicate module title: ' + title);
  data.modules.push({slug, edition: '', default: true, title});
});
const translations = [
  [title, english], ['查看' + title, 'View ' + english],
  ['查看当前登录账号', 'View the signed-in username'], ['当前登录账号', 'Signed-in username'],
];
if (new Set(translations.map(([key]) => key)).size !== translations.length) throw Error('Reserved title: ' + title);
updateJSON(ui + '/locales/en.json', catalog => {
  for (const [key, value] of translations) {
    if (Object.hasOwn(catalog, key) && catalog[key] !== value) throw Error('Conflicting translation: ' + key);
    catalog[key] = value;
  }
});
const ref = name => ({ $ref: '#/components/schemas/' + name });
const object = properties => ({type: 'object', additionalProperties: false, required: Object.keys(properties), properties});
const response = (description, name) => ({ description, content: { 'application/json': { schema: ref(name) } } });
updateJSON(contract, spec => {
  const schemas = spec.components.schemas;
  const conflict = Object.values(spec.paths).some(item => Object.values(item).some(op =>
    op?.operationId === operation || op?.['x-unicore']?.permissions?.includes(point)));
  if (conflict || spec.paths[api] || schemas[type] || schemas[type + 'Response']) throw Error('Contract collision: ' + operation);
  const string = {type: 'string'};
  schemas[type] = object({username: string});
  schemas[type + 'Response'] = object({code: string, message: string, data: ref(type), request_id: string});
  spec.paths[api] = {get: {
    operationId: operation, summary: '查看' + title, security: [{SessionCookie: []}, {BearerToken: []}],
    'x-permission': point,
    'x-unicore': { profiles: ['web-platform'], access: 'session', permissions: [point],
      permissionMode: 'all', superAdmin: false, csrf: false, identityRealm: 'user', uiPage: slug },
    responses: {200: response('Success', type + 'Response'), default: response('Stable error code', 'ErrorResponse')},
  }};
});

const header = '// Author: ' + author + '\n';
plan(`internal/modules/${slug}/module.go`, header + `// Description: User workspace registration for ${english}.
package ${slug}module

import (
  "${base}/internal/contracts"
  "${base}/internal/module"
)

var Module = module.Module{
  Slug: "${slug}", Title: "${title}", Icon: "Package", Enabled: true,
  Permissions: []contracts.PermissionDefinition{
    {ID: "${point}", Name: "查看${title}", Group: "业务权限", Description: "查看当前登录账号", Assignable: false},
  },
  Navigation: []contracts.NavigationPage{
    {ID: "${slug}", Permission: "${point}", Surfaces: []string{"user"}},
  },
}
`);
edit('cmd/server/main.go', text => {
  const imports = insert(text, `"${base}/internal/module"\n`, `\t${slug}module "${base}/internal/modules/${slug}"\n`);
  return insert(imports, 'func run(args []string) (result error) {\n', `\tmodule.Register(${slug}module.Module)\n`);
});
const handler = `internal/adapter/http/business_${slug}`;
plan(handler + '.go', header + `// Description: Read the caller from the authenticated session, never from request parameters.
package httpadapter

import (
  "net/http"
  "github.com/go-chi/chi/v5"
  "${base}/internal/contracts"
  "${base}/internal/runtime"
)

func mount${type}(api chi.Router, config Config) {
  api.Get("/${slug}/viewer", func(w http.ResponseWriter, r *http.Request) {
    if _, _, _, profile := config.Install.Services(); profile != runtime.WebPlatform {
      failure(w, http.StatusNotFound, "NOT_AVAILABLE", "此运行形态不提供该功能")
      return
    }
    session, ok := require(config.Install, w, r, "${point}")
    if !ok { return }
    success(w, contracts.${type}{Username: session.User.Username})
  })
}
`);
edit('internal/adapter/http/web.go', text => insert(text, 'func mountWeb(api chi.Router, config Config) {\n', `\tmount${type}(api, config)\n`));
plan(handler + '_test.go', header + `// Description: Exercise the mounted route, its grants and the authenticated response.
package httpadapter

import (
  "encoding/json"
  "net/http"
  "net/http/httptest"
  "testing"
  "testing/fstest"
  "${base}/internal/bootstrap"
  "${base}/internal/contracts"
  "${base}/internal/module"
  "${base}/internal/modules/${slug}"
)

func Test${type}Access(t *testing.T) {
  module.Register(${slug}module.Module)
  manager, admin, member := newPolicyFixture(t)
  if admin == "" || member == "" { t.Fatal("missing test sessions") }
  root := New(Config{Core: bootstrap.Core(), Install: manager, Assets: fstest.MapFS{"index.html": {Data: []byte("app")}}, Logger: discardLogger()})
  check := func(cookie string, status int, username string) {
    t.Helper()
    r := httptest.NewRequest("GET","http://localhost${api}?username=member",nil)
    if cookie != "" { r.AddCookie(&http.Cookie{Name:sessionCookie,Value:cookie}) }
    w := httptest.NewRecorder()
    root.ServeHTTP(w,r)
    if w.Code != status { t.Fatalf("want %d got %d %s", status,w.Code,w.Body.String()) }
    if status == 200 {
      var result contracts.${type}Response
      if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Data.Username != username {
        t.Fatalf("expected signed-in account, got %s", w.Body.String())
      }
    }
  }
  check("",401,"")
  check(member,403,"")
  check(admin,200,"admin")

  // A super-admin success alone would miss an operation that no regular role can use.
  ctx := t.Context()
  _, _, identity, _ := manager.Services()
  actor, err := identity.Session(ctx, admin)
  if err != nil { t.Fatal(err) }
  subject, err := identity.Session(ctx, member)
  if err != nil { t.Fatal(err) }
  role, err := identity.Store.CreateRole(ctx, contracts.RoleSaveInput{
    Name: "Viewer", Permissions: []string{"${point}"}, OperationIds: &[]string{"${operation}"},
  }, actor.User.ID)
  if err != nil { t.Fatal(err) }
  signInWith := func(roles ...string) string {
    t.Helper()
    user, err := identity.Store.UpdateUser(ctx, subject.User.ID, contracts.UserUpdate{
      Version: subject.User.Version, Status: "active", RoleIds: &roles,
    }, actor.User.ID)
    if err != nil { t.Fatal(err) }
    subject.User = user
    _, token, err := identity.Issue(ctx, user, 1)
    if err != nil { t.Fatal(err) }
    return token
  }
  check(signInWith("user", role.ID),200,"member")
  check(signInWith("user"),403,"")
}
`);

edit('packages/sdk/src/index.ts', text => {
  if (text.includes(operation + '(')) throw Error('SDK operation already exists');
  const client = insert(text, 'export interface WebClient extends InboxClient {\n', ` ${operation}(): Promise<OperationData['${operation}']>;\n`);
  return insert(client, 'export class HttpTransport implements AppClient, WebClient, FileClient, StorageClient {\n',
    `  ${operation}() { return this.call('${operation}'); }\n`);
});
const directory = ui + '/modules/' + slug;
plan(directory + '/index.ts', header + `// Description: Register the user workspace page and its navigation metadata.
import { Package } from 'lucide-react';
import { defineMessages } from '../../i18n';
import { registerUiModule, type UiModule } from '../../module-registry';

export const routes = defineMessages({
  ${slug}: { label: '${title}', title: '${title}', description: '查看当前登录账号', permission: '${point}', icon: Package, skeleton: 'detail' as const },
});
const contribution: UiModule<typeof routes> = {
  slug: '${slug}', routes, order: ['${slug}'], icons: { ${slug}: 'Package' },
};
registerUiModule(contribution);
`);
edit(ui + '/modules/index.ts', text => text.trimEnd() + `\nimport './${slug}';\n`);
edit(ui + '/routes.ts', text => {
  const imports = insert(text, "import {defineMessages} from './i18n';\n", `import { routes as ${slug}Routes } from './modules/${slug}';\n`);
  return insert(imports, 'export const routes = defineMessages({\n', `  ...${slug}Routes,\n`);
});
edit(ui + '/router.tsx', text => insert(text, '  const tree = rootRoute.addChildren([\n',
  `    pageRoute('/${slug}', () => import('./modules/${slug}/page')),\n`));
plan(directory + '/page.tsx', header + `// Description: Display the session-bound response in the shared workspace.
import { useQuery } from '@tanstack/react-query';
import { Button, PageContainer } from '@unicore/ui';
import { useI18n } from '../../i18n';
import type { PageProps } from '../../router';

export default function ${type}Page({ client, metadata }: PageProps) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['${operation}', metadata.current_user?.id],
    queryFn: () => client.web!.${operation}(),
    retry: false,
  });
  return <PageContainer>
    {query.isPending ? <p role="status">{t('页面加载中…')}</p> : query.isError ?
      <div role="alert">{t('加载失败')} <Button onClick={() => void query.refetch()}>{t('重试')}</Button></div> :
      <dl><dt>{t('当前登录账号')}</dt><dd className="break-all">{query.data.username}</dd></dl>}
  </PageContainer>;
}
`);
plan(directory + '/registration.test.ts', header + `// Description: Verify the real route table, lazy loader and profile guard.
import { expect, it } from 'vitest';
import { createMemoryHistory } from '@tanstack/react-router';
import { canAccess, routes } from '../../routes';
import { createWorkspaceRouter } from '../../router';
import { uiModules } from '../../module-registry';

it('mounts ${slug} in the user workspace and excludes standalone', async () => {
  expect(uiModules().some(item => item.slug === '${slug}')).toBe(true);
  expect(routes.${slug}.permission).toBe('${point}');
  const router = createWorkspaceRouter({ history: () => createMemoryHistory({ initialEntries: ['/${slug}'] }), shell: () => null });
  await router.load();
  const match = router.state.matches.find(item => item.pathname === '/${slug}');
  expect(match?.status).toBe('success');
  expect(match?.routeId).toBe('/${slug}');
  for (const profile of ['web-standalone', 'desktop']) {
    expect(canAccess('${slug}', { profile } as Parameters<typeof canAccess>[1])).toBe(false);
  }
});
`);

plan(`tests/e2e/${slug}.spec.ts`, header + `// Description: Open the actual user workspace on a disposable Platform instance.
import { test, expect, installPlatform, installStandalone, memberPassword, navigate, workspaceLogin } from './fixtures';

test('Standalone does not expose the ${slug} API', async ({ instance }) => {
  await installStandalone(instance);
  const response = await instance.request.get('${api}');
  expect(response.status()).toBe(404);
  expect((await response.json()).code).toBe('NOT_FOUND');
});

test('${slug} shows the signed-in account after navigation and reload', async ({ instance, page }) => {
  await installPlatform(instance, { username: 'admin', email: 'admin@example.test', password: memberPassword });
  await workspaceLogin(page, instance.url, 'admin', memberPassword);
  await navigate(page, '${title}');
  await expect(page).toHaveURL(instance.url + '/${slug}');
  const account = page.locator('dl').filter({ hasText: '当前登录账号' }).locator('dd');
  await expect(account).toHaveText('admin');
  await page.reload();
  await expect(account).toHaveText('admin');
  await page.getByRole('button', { name: '切换语言', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  await expect(page.getByText('Signed-in username', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '${english}', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
`);

// Validate every path and anchor before writing. Never overwrite an existing module.
for (const [file, {before}] of changes) console.log(before === null ? 'create' : 'update', file);
if (flags.includes('--apply')) {
  const written = [];
  const createdDirs = [];
  try {
    for (const [file, {before, after}] of changes) {
      if (before !== null && read(file) !== before) throw Error('File changed: ' + file);
      const missing = [];
      for (let dir = dirname(file); dir !== '.' && !existsSync(dir); dir = dirname(dir)) missing.push(dir);
      mkdirSync(dirname(file), {recursive: true});
      createdDirs.push(...missing.reverse());
      writeFileSync(file, after, {flag: before === null ? 'wx' : 'w'});
      written.push(file);
    }
  } catch (error) {
    for (const file of written.reverse()) {
      const {before, after} = changes.get(file);
      if (read(file) === after) {
        if (before === null) unlinkSync(file);
        else writeFileSync(file, before);
      }
    }
    for (const dir of createdDirs.reverse()) {
      try { rmdirSync(dir); } catch {}
    }
    throw error;
  }
  console.log('Run make docs, make test and make build-web. Check the diff and verify route access with real accounts.');
} else console.log('Preview only. Append --apply to write these files.');
