// Author: yunnuo <ymz@ebox.vip>
// Description: Project the project-template tree to the clean business baseline: remove the Notes reference business, its shared wiring, tests, contracts, migrations and docs, then regenerate derived artifacts.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectWorkspaceLinks } from './product-identity.mjs';

export const cleanFlavor = 'clean';

// Paths owned by the Notes demo and safe to delete as a whole. Shared files are
// edited below; keeping this list explicit is what prevents directory heuristics
// from deleting core framework files that merely contain the word "notes".
const removedPaths = [
  'internal/modules/notes',
  'internal/adapter/http/notes.go',
  'internal/adapter/http/notes_disabled.go',
  'internal/adapter/mcp/notes.go',
  'internal/adapter/mcp/notes_disabled.go',
  'internal/bootstrap/filelocal/references.go',
  'internal/bootstrap/filelocal/references_no_notes.go',
  'internal/install/file_references.go',
  'internal/install/file_references_no_notes.go',
  'internal/edition/notes_enabled.go',
  'internal/edition/notes_disabled.go',
  'migrations/modules/notes',
  'examples/notes-tag',
  'packages/web-ui/src/modules/notes',
  'packages/web-ui/src/notes-edition.test.ts',
  'scripts/test-notes.mjs',
  'scripts/test-upgrade.mjs',
  'scripts/test-features.mjs',
  'scripts/build-features.test.mjs',
  'scripts/framework-real.test.mjs',
  'scripts/wiki.test.mjs',
  'scripts/generate-migrations.test.mjs',
  'internal/module/module_test.go',
  'tests/e2e/notes.spec.ts',
  'docs/03-runbooks/business-example.md',
];

const isTestFile = path =>
  /(?:_test\.go|\.test\.(?:ts|tsx|mjs)|\.spec\.(?:ts|tsx))$/.test(path);

function files(root, directory = '') {
  const base = join(root, directory);
  if (!existsSync(base)) return [];
  const output = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(...files(root, path));
    else if (entry.isFile()) output.push(path);
    else if (entry.isSymbolicLink()) throw new Error(`clean template refuses symbolic link: ${path}`);
  }
  return output;
}

function remove(root, path) {
  if (!existsSync(join(root, path))) return false;
  rmSync(join(root, path), { recursive: true, force: true });
  return true;
}

function edit(root, path, transform) {
  const full = join(root, path);
  if (!existsSync(full)) return;
  if (lstatSync(full).isSymbolicLink()) throw new Error(`clean template refuses symbolic link: ${path}`);
  const before = readFileSync(full, 'utf8');
  // Temporary fixture clones may use autocrlf without the framework attributes.
  // Normalize only edited source files; published migration bytes stay untouched.
  const after = transform(before.replaceAll('\r\n', '\n'), path);
  if (after !== before) writeFileSync(full, after);
}

function replace(root, path, pairs) {
  edit(root, path, text => {
    for (const [from, to] of pairs) {
      if (!text.includes(from)) throw new Error(`clean template expected text not found in ${path}: ${from.slice(0, 120)}`);
      text = text.replaceAll(from, to);
    }
    return text;
  });
}

function replacePattern(root, path, patterns) {
  edit(root, path, text => {
    for (const [pattern, replacement] of patterns) {
      const next = text.replace(pattern, replacement);
      if (next === text) throw new Error(`clean template expected pattern not found in ${path}: ${pattern}`);
      text = next;
    }
    return text;
  });
}

function editJSON(root, path, transform) {
  const full = join(root, path);
  if (!existsSync(full)) return;
  const value = JSON.parse(readFileSync(full, 'utf8'));
  transform(value);
  writeFileSync(full, `${JSON.stringify(value, null, 2)}\n`);
}

function removeFrameworkTests(root) {
  // The application template carries the verified framework source and tooling
  // generators, not the framework's exhaustive regression suite. The suite stays
  // in the upstream repository; a business application adds its own unit, browser
  // and database tests. This is also what keeps the clean edition free of the
  // Notes fixtures that shared helpers in those suites depend on.
  for (const path of files(root)) {
    if (path.startsWith('build/') || path.startsWith('node_modules/')) continue;
    if (isTestFile(path)) rmSync(join(root, path), { force: true });
  }
  remove(root, 'tests/e2e');
  // Only metrics_test.go imports prometheus/common directly. Keep template
  // creation offline and preserve the version selected by the source module.
  edit(root, 'go.mod', text => {
    const direct = text.match(/^\tgithub\.com\/prometheus\/common \S+$/m)?.[0];
    if (!direct) return text;
    const anchor = '\tgithub.com/prometheus/procfs ';
    if (!text.includes(anchor)) throw Error('Review clean template Prometheus dependency ordering');
    return text.replace(direct + '\n', '').replace(anchor, direct + ' // indirect\n' + anchor);
  });
  const setup = join(root, 'tests/setup.ts');
  if (existsSync(setup)) writeFileSync(setup, `/** Author: yunnuo <ymz@ebox.vip>\n * Description: Application template Vitest setup; add application-specific matchers here.\n */\n`);
  edit(root, 'vitest.config.ts', text => text.replace("    retry: 0 } });", "    retry: 0, passWithNoTests: true } });"));
}

function pruneOpenAPI(root) {
  editJSON(root, 'packages/contracts/openapi.json', spec => {
    for (const path of Object.keys(spec.paths)) if (/\/notes(?:\/|$)/.test(path)) delete spec.paths[path];
    // Shared file endpoints offered notes:access as an alternative to files:access.
    // The clean template has no Notes grant, so keep only the file permission.
    for (const path of Object.values(spec.paths)) for (const operation of Object.values(path)) {
      if (operation && typeof operation === 'object' && Array.isArray(operation['x-unicore']?.permissions)) {
        operation['x-unicore'].permissions = operation['x-unicore'].permissions.filter(permission => !/^notes:/.test(permission));
      }
    }
    // Remove only the Notes DTOs. Other schemas may be consumed by Go usecases or
    // hand-written SDK methods without appearing in a path $ref; reachability
    // pruning would silently drop those shared contracts from the template.
    for (const name of Object.keys(spec.components.schemas)) {
      if (/^(?:Managed)?Note/.test(name)) delete spec.components.schemas[name];
    }
    for (const name of Object.keys(spec['x-error-codes'] ?? {})) {
      if (/^NOTE_/.test(name)) delete spec['x-error-codes'][name];
    }
  });
}

function pruneValidationCases(root) {
  // The shared fixture is not generated from the spec, so deleting Note DTOs does
  // not remove its Note cases. Both contract validators read this file; leaving a
  // case for an absent schema breaks an application that adds its own tests.
  editJSON(root, 'packages/contracts/validation-cases.json', cases => {
    const kept = cases.filter(item => !/^(?:Managed)?Note/.test(item?.schema ?? ''));
    cases.splice(0, cases.length, ...kept);
  });
}

function pruneSDK(root) {
  const path = 'packages/sdk/src/index.ts';
  edit(root, path, text => {
    // Remove Note* / ManagedNote* tokens from the long generated type imports
    // and exports without touching unrelated identifiers on the same line.
    const lines = text.split('\n').map(line => {
      if (!/^(?:import type|export type|import) \{/.test(line)) return line;
      return line
        .replace(/\b(?:Managed)?Note\w*\b\s*,? ?/g, '')
        .replace(/\{, ?/g, '{').replace(/, ?\}/g, '}').replace(/,\s*,/g, ',');
    });
    // Drop the NoteClient interface by line structure, not a single-line regex:
    // method return types contain braces, so `[^}]*` stopped at the first one.
    const output = [];
    let skipping = false;
    for (const line of lines) {
      if (line === 'export interface NoteClient {') { skipping = true; continue; }
      if (skipping) { if (line === '}') skipping = false; continue; }
      if (/^\s*(?:readonly )?notes\?:\s*NoteClient;/.test(line)) continue;
      if (/^\s*readonly notes:NoteClient=this;/.test(line)) continue;
      if (/^\s*(?:async )?(?:notesOverview|listNotes|createNote|updateNote|deleteNote)\(/.test(line)) continue;
      if (/^\s*(?:listNoteManagement|previewManagedNote|editManagedNote|updateNoteManagementStatus|deleteManagedNote)\(/.test(line)) continue;
      if (/^\s*"(?:listNotes|createNote|updateNote|deleteNote|updateNoteManagementStatus)":/.test(line)) continue;
      if (/^\s*(?:NotesOverview|ListNotes|CreateNote|UpdateNote|DeleteNote)\?\(/.test(line)) continue;
      output.push(line);
    }
    text = output.join('\n');
    text = text.replaceAll("businessFiles?(scope:'notes'|'avatar')", "businessFiles?(scope:'avatar')");
    text = text.replaceAll("businessFiles(scope:'notes'|'avatar')", "businessFiles(scope:'avatar')");
    text = text.replaceAll("fileCalls(scope?:'notes'|'avatar')", "fileCalls(scope?:'avatar')");
    text = text.replaceAll("uploadFile(file:File,options?:UploadOptions,scope?:'notes'|'avatar')", "uploadFile(file:File,options?:UploadOptions,scope?:'avatar')");
    // The Wails transport's businessFiles bridge is Notes-specific; keep only the
    // HTTP business-file route for account avatar files.
    text = text.replace(/\n businessFiles\(scope:'avatar'\):FileClient \{\n  if\(scope!=='notes'\)[^\n]*\n  return this\.files;\n \}\n/, '\n');
    return text;
  });
}

function prunePackage(root) {
  editJSON(root, 'package.json', pkg => {
    pkg.scripts ??= {};
    delete pkg.scripts['test:notes'];
    delete pkg.scripts['test:features'];
    delete pkg.scripts['test:migrations'];
    delete pkg.scripts['test:e2e'];
    delete pkg.scripts['test:ui-system'];
    delete pkg.scripts['test:tooling'];
  });
  editJSON(root, 'distribution/manifest.json', manifest => {
    manifest.template_files ??= [];
    manifest.documents ??= [];
    manifest.template_files = manifest.template_files.filter(entry => {
      const target = typeof entry === 'string' ? entry : entry.target;
      return existsSync(join(root, target));
    });
    // Keep public-site/public-wiki entries for documentation that is not part of
    // this template: the residue scanner uses them as allowed attribution links.
    manifest.documents = manifest.documents.filter(entry => entry.target !== 'docs/03-runbooks/business-example.md' && (!entry.target.startsWith('docs/product/') || existsSync(join(root, entry.target))));
  });
}

function pruneFeatureSurfaces(root) {
  // Build, container and release surfaces must not advertise or accept a feature
  // the clean application does not compile. The update schema keeps its
  // notes_disabled field for artifact compatibility, so clean manifests mark
  // notes false rather than dropping the key and silently claiming enabled.
  edit(root, 'packages/web-ui/src/build-flags.d.ts', text => text.replace('declare const __FEATURE_NOTES__: boolean;\n', ''));
  replace(root, 'deploy/docker/Dockerfile', [
    ['ARG FEATURE_NOTES=true\n', ''],
    ['FEATURE_LICENSE=${FEATURE_LICENSE} FEATURE_UPDATER=${FEATURE_UPDATER} FEATURE_NOTES=${FEATURE_NOTES}', 'FEATURE_LICENSE=${FEATURE_LICENSE} FEATURE_UPDATER=${FEATURE_UPDATER}'],
  ]);
  replace(root, 'deploy/docker/compose.yaml', [['        FEATURE_NOTES: ${FEATURE_NOTES:-true}\n', '']]);
  replace(root, 'scripts/container.mjs', [[", FEATURE_NOTES: env.FEATURE_NOTES ?? 'true'", '']]);
  replace(root, 'scripts/release.mjs', [["notes: profile !== 'cli' && edition.features.notes", 'notes: false']]);
  replace(root, 'scripts/test-native-update-windows.mjs', [
    ['const features = {license: false, updater: true, notes: true};', 'const features = {license: false, updater: true, notes: false};'],
    ["for (const [feature, enabled] of Object.entries(features)) {\n  if (compiledFeatures[feature] !== enabled) throw Error('Rebuild the desktop with default features: FEATURE_LICENSE=false, FEATURE_UPDATER=true, FEATURE_NOTES=true');\n}", "for (const feature of ['license', 'updater']) {\n  if (compiledFeatures[feature] !== features[feature]) throw Error('Rebuild the desktop with default features: FEATURE_LICENSE=false, FEATURE_UPDATER=true');\n}"],
    ['    license: false, updater: true,\n    size: bytes.length,', '    license: false, updater: true, notes_disabled: true,\n    size: bytes.length,'],
  ]);
  // Both native OTA fixtures build a target whose notes_disabled is true in the
  // clean edition; their signed artifact and packaged manifest must agree.
  replace(root, 'scripts/test-native-update.mjs', [
    ['features:{license:false,updater:true}', 'features:{license:false,updater:true,notes:false}'],
    ['license:false,updater:true,size:bytes.length', 'license:false,updater:true,notes_disabled:true,size:bytes.length'],
  ]);
  replace(root, 'scripts/test-windows-startup.ps1', [
    ["if ($names.Contains('工作台概览') -and $names.Contains('我的笔记')) { $ready = $true; break }", "if ($names.Contains('工作台概览')) { $ready = $true; break }"],
  ]);
  replace(root, 'internal/module/module.go', [
    ['// disabled_tag for default-enabled modules such as notes.', '// disabled_tag for default-enabled business modules.'],
  ]);
  replace(root, 'internal/adapter/http/inbox.go', [
    ['// single "local" recipient (mirroring the notes local actor convention) and', '// single "local" recipient (mirroring the local actor convention) and'],
  ]);
  replace(root, 'internal/mcp/errors.go', [
    ['// "notes_invalid"); other categories use the category constant.', '// "module_invalid"); other categories use the category constant.'],
  ]);
  // A business route may legitimately be named /notes; the demo's edition guard
  // would hide it because the clean build has no Notes edition constant.
  edit(root, 'internal/platform/operations.go', text => text
    .replace('\t"github.com/yunnuo/unicore/internal/edition"\n', '')
    .replace('\n\t\tif !edition.Notes && (strings.Contains(key, "/notes")) {\n\t\t\tcontinue\n\t\t}\n', '\n'));
  replace(root, 'migrations/README.md', [
    ['当前包含 core 的 @1–@2、platform 的 @1–@6 与 module.notes 的 @1，共二十七份三方言 SQL；', '当前包含 core 的 @1–@2 与 platform 的 @1–@6，共二十四份三方言 SQL；'],
    ['| module.notes | web-platform / web-standalone / desktop（Notes edition 开启时） | 1 |\n', ''],
    ['pnpm test:migrations\n', ''],
  ]);
}

function projectWorkflows(root) {
  edit(root, '.github/workflows/ci.yml', text => {
    // Keep workflow pins, platform jobs and the application test environment
    // in one source. Do not infer which steps to drop from a job's display name.
    const lines = [];
    let frameworkOnly = false;
    for (const line of text.split('\n')) {
      const marker = line.trim().match(/^# (BEGIN|END) framework-only$/);
      if (marker) {
        if (frameworkOnly === (marker[1] === 'BEGIN')) throw Error('Unbalanced framework-only CI markers');
        frameworkOnly = !frameworkOnly;
      } else if (!frameworkOnly) lines.push(line);
    }
    if (frameworkOnly) throw Error('Unclosed framework-only CI block');
    return lines.join('\n').replace('      - run: make test\n', '      - run: make docs && make test\n');
  });
  // The framework rehearsal uses Notes. A derived application must verify
  // its own business data before the release bundle can be assembled.
  replace(root, '.github/workflows/release.yml', [
    ['notes and an uploaded attachment', 'application data and an uploaded attachment'],
    ['        run: node scripts/test-upgrade.mjs', [
      '        run: |',
      '          hook=scripts/application-upgrade.mjs',
      '          if [ ! -f "$hook" ]; then',
      '            echo "::error::Implement $hook to test upgrade, restart and restore. See docs/product/framework-upgrade.md."',
      '            exit 1',
      '          fi',
      '          node "$hook"',
    ].join('\n')],
  ]);
}

function pruneMakefile(root) {
  edit(root, 'Makefile', text => {
    text = text.replace('FEATURE_NOTES ?= true\n', '');
    text = text.replace('export FEATURE_LICENSE FEATURE_UPDATER FEATURE_NOTES', 'export FEATURE_LICENSE FEATURE_UPDATER');
    text = text.replace(/^\.PHONY:.*$/m, line => line.split(/\s+/).filter(token => !['test-features', 'test-notes', 'test-e2e', 'test-upgrade'].includes(token)).join(' '));
    text = text.replace("\tgo test -race -tags no_notes ./internal/modules/notes ./internal/modules/notes/desktop ./migrations/runner ./internal/adapter/http -run 'TestNotesEdition|TestAPIRoutesMatchContract'\n", '');
    text = text.replace(/\ntest-notes:\n\tpnpm test:notes\n/, '\n');
    text = text.replace(/\ntest-features:\n\tpnpm test:features\n/, '\n');
    text = text.replace(/\ntest-e2e: build-web\n\tpnpm test:e2e\n/, '\n');
    text = text.replace(/\ntest-upgrade:\n\tUPGRADE_FROM_REF='\$\(FROM_REF\)' node scripts\/test-upgrade\.mjs\n/, '\n');
    text = text.replace('\tpnpm test:tooling\n', '');
    text = text.replace('\tpnpm test:migrations\n', '');
    return text;
  });
}


function writeDoc(root, path, lines) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), `${lines.join('\n')}\n`);
}

function writeCleanDocs(root) {
  remove(root, 'docs/product/first-feature.md');
  writeDoc(root, 'docs/product/index.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# 快速开始',
    '',
    'Unicore 是应用开发框架，可用于构建 Web、桌面与 CLI 产品。本业务应用模板不包含个人笔记参考业务；业务模块从 `internal/modules/<slug>` 接入，框架提供安装、平台身份、设置、文件存储、通知、运行监控与更新等能力。',
    '',
    '## 选择产品形态',
    '',
    '| 形态 | 载体 / profile | 账号与管理 | 数据库 |',
    '| --- | --- | --- | --- |',
    '| Platform | Web / `web-platform` | 统一账号、多角色、用户与管理工作台 | SQLite、PostgreSQL、MySQL |',
    '| Standalone | Web / `web-standalone` | 单用户，无平台账号或管理后台 | SQLite、PostgreSQL、MySQL |',
    '| Standalone | 原生桌面 / `desktop` | 与单机 Web 相同的本地业务 | 自动初始化 SQLite |',
    '| CLI | 命令行 / `cli` | 无界面，直接调用共享 Core | 无自身持久化 |',
    '',
    'Web 的形态在安装向导中确定，安装后不能切换。Standalone Web 面向本机回环访问，远程访问请选用 Platform。详细支持范围见 [支持与兼容性](https://unicore.ebox.vip/support)。',
    '',
    '## 准备环境',
    '',
    '安装 Go 1.26.12+、Node.js 22.22.2+、pnpm 11.25.0、Git、Make 和 ripgrep（`rg`）。Node.js 的其他支持版本见根目录 `package.json` 的 `engines`。Windows 开发 Web/CLI 可使用 WSL2；原生桌面开发需在目标系统安装 [Wails 依赖](https://wails.io/docs/gettingstarted/installation)。',
    '',
    '```sh',
    'make install',
    'make docs',
    '```',
    '',
    '## 第一次启动',
    '',
    '在仓库根目录同时启动前后端：',
    '',
    '```sh',
    'make dev',
    '```',
    '',
    '打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。按 Ctrl+C 停止两个进程。端口被占用时可执行 `make dev DEV_API_PORT=3001 DEV_WEB_PORT=5174`，以命令打印的地址为准。需要分别调试时仍可运行 `make dev-server` 和 `make dev-web`。',
    '',
    '1. 首次打开会进入 `/install`。读取 `data/bootstrap.token`，将一次性安装凭据填入向导。',
    '2. 选择 Platform 或 Standalone，再选择 SQLite 或已准备的数据库。Platform 需要创建管理员账号；Standalone 直接进入本地工作区。',
    '3. 完成安装后打开工作台。平台检查账号安全、文件存储、通知和管理端运行监控；单机在本机访问时检查概览的主机资源与程序状态。',
    '4. 按 [应用开发](development.md) 把自己的业务模块接入 `internal/modules/<slug>`。',
    '',
    '安装会在 `data/` 保存数据库、配置、文件及密钥。保留完整目录，正常重启无需再次安装。一次性安装凭据用于保护向导，与数据库密码和数据加密密钥不同。',
    '',
    '::: warning 数据库初始化',
    '试用请使用新建的专用数据库。非空库只有在勾选清空并精确确认库名后才会初始化；其他 Unicore 实例的数据受归属保护。清空会删除目标库的数据，安装前务必核对目标。',
    ':::',
    '',
    '## 进入工作台',
    '',
    '用户入口为 `/login`，管理入口默认为 `/admin`（可在安装时修改）。二者共用账号、密码和会话，管理权限由角色授权决定。Standalone 不提供登录或平台管理工作台。',
    '',
    '账号安全、公告、文件与通知见 [使用手册](workspace.md)。',
    '',
    '## 运行命令行样板',
    '',
    'CLI 的文本分析调用共享 Core，无需启动 Web 或安装数据库：',
    '',
    '```sh',
    "make dev-cli ARGS='execute --text \"Hello Unicore\"'",
    '```',
    '',
    '## 接下来',
    '',
    '- [创建自己的应用](development.md)：设置产品名称、代码仓库与桌面标识。',
    '- [功能开关](features.md)：配置可选的授权与更新集成。',
    '- [部署到服务器](deployment.md)：配置数据库、持久化目录和 HTTPS。',
    '- [从源码构建](build.md)：生成 Web、桌面和 CLI 发行包。',
    '',
    '启动失败时先查看终端日志，并检查端口、目录权限和数据库连接。常见问题见 [FAQ](faq.md)。',
  ]);
  writeDoc(root, 'docs/product/workspace.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# 工作台与使用手册',
    '',
    'Platform 提供用户与管理工作台；Standalone 的 Web 和桌面载体提供相同的本地工作台，无需平台账号。CLI 无界面。',
    '',
    '## 工作台概览',
    '',
    '工作台外壳、KPI、趋势、面板与筛选规范由共享组件提供。应用通过 `DashboardWidgetRegistry` 注册唯一 id 的 widget，并传入对应的 `Workspace` 或 `AdminWorkspace`；widget 按形态、工作台和授权读取真实数据，服务端独立鉴权。没有数据来源时不显示虚构的零指标或占位统计。',
    '单机主业务组件使用 `placement: "primary"`。有业务内容时默认显示资源趋势、含机器架构的程序状态及业务区右侧的主机资源三张定制卡，窄屏堆叠，无业务时聚合双卡居中，系统更新只保留在侧栏。用 `new DashboardWidgetRegistry({ standaloneStatus: false })` 省略默认组合，再从 `@unicore/web-ui/widgets/standalone` 引入 `StandaloneStatus`。已有卡片注册时设 `framed: false`，避免重复包框。',
    '用 `<StandaloneStatus cards={["cpu", "memory", "disk", "network", "machine"]} />` 按需选用和排列指标，也可在子函数中把共享快照传给 `CpuUsageCard`、`MemoryUsageCard`、`DiskUsageCard`、`NetworkCard`、`MachineInfoCard`、`HostResourcesCard` 或 `AppStatusCard`。',
    '',
    'Platform 用户工作台只呈现本人可访问的入口；管理工作台只呈现已授权的治理页面。Standalone 工作台使用本地业务数据与同一套外观偏好。',
    '',
    '## 账号安全与通知',
    '',
    '账号安全包含密码、邮箱、双重验证、恢复码和登录设备管理。通知支持站内信、邮件、企业微信与 Webhook；投递与失败记录在系统日志中查看。',
    '',
    '## 文件与监控',
    '',
    '文件服务支持本地与对象存储、上传规则、授权下载、迁移和到期清理；业务保存 `file_id`，不保存磁盘路径或临时 URL。平台管理端运行监控提供进程、Go Runtime、数据库、存储、任务和主机资源视图。单机不设监控页或菜单。',
    '',
    '文件存储见 [文件与对象存储](storage.md)，通知配置见 [通知与邮件](notifications.md)，安全边界见 [安全加固](security.md)。',
  ]);
  writeDoc(root, 'docs/product/features.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# 功能开关',
    '',
    '本业务应用模板不包含个人笔记参考业务。业务模块由应用代码接入，框架基础功能（账号、设置、文件、通知、监控）不提供通用裁剪开关。',
    '',
    '模板也不携带框架自身的回归测试套件：其中共享夹具依赖 Notes 示例，不能作为纯业务基线。应用应为自己的模块补充 Go、Vitest 与 E2E 测试；初始模板的 `make test` 仍执行生成、文档、类型和构建检查。',
    '',
    '## 可选集成开关',
    '',
    '| 环境变量 | 默认值 | 作用 |',
    '| --- | --- | --- |',
    '| `FEATURE_UPDATER` | `true` | 应用内签名更新及后台定时检查；关闭后保留版本号，无系统更新入口 |',
    '| `FEATURE_LICENSE` | `false` | 授权服务预留入口；尚无完整商业授权实现 |',
    '',
    '值只接受 `true` 或 `false`，未知的 `FEATURE_*` 名称会使构建失败。Make、Vite 和发行工具读取同一组开关；直接运行 `pnpm`/Vite 或 `go build` 时需传入对应环境变量或构建标签，建议统一使用 Make。',
    '',
    '例如生成不含应用内更新的 Web 包：',
    '',
    '```sh',
    'FEATURE_UPDATER=false make package RELEASE_TARGETS=linux/amd64 RELEASE_PROFILES=web-platform',
    '```',
    '',
    '关闭开关只停止对应集成的装配，不删除已写入的业务数据；调整发行配置时按 [构建](build.md)、[部署](deployment.md) 与 [更新](updates.md) 的完整流程人工发布。',
    '',
    '接入业务模块、API、页面和迁移见 [应用开发](development.md)。',
  ]);
  writeDoc(root, 'docs/README.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# 应用文档',
    '',
    '从 [快速开始](product/index.md) 了解运行形态与本地启动，按 [创建应用](product/development.md) 接入自己的业务，按 [功能开关](product/features.md) 配置可选集成。',
    '',
    '## 使用与部署',
    '',
    '- [框架能力与工作台](product/workspace.md)',
    '- [Web 部署](product/deployment.md)与[配置参数](product/configuration.md)',
    '- [桌面与 CLI 安装](product/install-desktop.md)',
    '- [文件存储](product/storage.md)、[备份恢复](product/backup.md)与[应用更新](product/updates.md)',
    '',
    '## 开发',
    '',
    '- [框架内置能力与扩展点速查](product/development.md#框架内置能力与扩展点速查)（新增业务前必读）',
    '- [UI 组件](product/ui-components.md)与[表单交互](product/form-interaction.md)',
    '- [API 认证](product/api-authentication.md)、[MCP 接入](product/mcp.md)与[通知接入](product/notifications.md)',
    '- [框架源码升级与问题反馈](product/framework-upgrade.md)',
    '',
    '## 协作说明',
    '',
    '贡献和维护约定见 [AGENTS](../AGENTS.md)。编程助手的任务指令在 `.agents/skills/`，按任务使用 develop-application 或 framework-upstream；它们不替代应用使用文档。',
  ]);
  edit(root, 'docs/product/development.md', text => text
    .replace('创建后可以先 [裁剪笔记 demo 与可选能力](features.md)，再接入自己的业务；需要练习完整开发流程时，可选做 [笔记标签教程](first-feature.md)。', '创建后按 [功能开关](features.md) 配置可选集成，再接入自己的业务模块。')
    .replace('| `internal/modules/notes/desktop` | 笔记模块的 Wails 桥贡献 |', '| `internal/modules/<slug>/desktop` | 业务模块的 Wails 桥贡献 |')
    .replace('完整示例见 [笔记模块源码导读](https://unicore.ebox.vip/03-runbooks/business-example)，分层规则见', '参考实现见上游框架源码，分层规则见')
    .replace('笔记管理（`internal/adapter/http/notes.go`）是完整参考实现。', '业务管理接口按同样的权限、数据范围与事务锁校验实现。')
    .replace('当前三个图形 profile 均包含 `core`、`platform` 和默认开启的 `module.notes` 命名空间；Standalone 创建相应表不表示装配平台账号或管理能力。', '当前三个图形 profile 均包含 `core` 与 `platform`；业务模块按自己的命名空间追加迁移。Standalone 创建相应表不表示装配平台账号或管理能力。')
    .replace('笔记附件同时支持 Platform 与 Standalone，见 [文件存储](storage.md)。', '业务附件同时支持 Platform 与 Standalone，见 [文件存储](storage.md)。')
    .replace('## 替换示例业务\n\n笔记与 CLI 文本分析均为参考业务。关闭笔记的构建命令、永久移除源码的入口以及既有实例的数据处理，见 [裁剪示例与可选能力](features.md)。笔记模块的角色配置示例见 [源码导读](https://unicore.ebox.vip/03-runbooks/business-example#角色与权限示例)。', '## 接入自己的业务\n\n本模板已移除 Notes 参考业务。业务模块进入 `internal/modules/<slug>`，CLI 文本分析是共享 Core 的无状态调用示例。接入步骤、权限和迁移边界见本页相关小节与 [功能开关](features.md)。')
    .replace('框架提供按管理、个人及本地上下文区分的概览外壳和共享可视化，不要求派生产品保留笔记。管理页在 `pages/admin/overview.tsx` 单独装配，通用个人/本地入口在 `pages/overview.tsx`，共享 KPI、趋势、面板和表面规范位于 `components/overview/`。默认笔记业务模板独立放在 `modules/notes/overview.tsx`，用于演示真实数据、继续工作、筛选与近期更新；`FEATURE_NOTES=false` 时该 chunk 与笔记请求一并移除，框架入口仍可使用。', '框架提供按管理、个人及本地上下文区分的概览外壳和共享可视化。管理页在 `pages/admin/overview.tsx` 单独装配，通用个人/本地入口在 `pages/overview.tsx`，共享 KPI、趋势、面板和表面规范位于 `components/overview/`。')
    .replace('接入自己的业务时，先关闭或替换 Notes demo，再通过 `DashboardWidgetRegistry` 注册唯一 id 的 widget，并将 registry 传入对应的 `Workspace` 或 `AdminWorkspace`。', '接入自己的业务时，通过 `DashboardWidgetRegistry` 注册唯一 id 的 widget，并将 registry 传入对应的 `Workspace` 或 `AdminWorkspace`。'));
  edit(root, 'docs/product/storage.md', text => text
    .replace('正在被品牌设置、头像或笔记引用的文件不能删除', '正在被品牌设置、头像或业务数据引用的文件不能删除')
    .replace(/## 在笔记 demo 中体验附件[\s\S]*?## 业务接入与备份/m, '## 业务附件\n\n应用通过 `AppClient.businessFiles(\'avatar\')` 或 files service 使用共享上传、下载与引用检查；数据库保存 `file_id`，不拼磁盘路径，也不持久保存临时签名 URL。上传支持暂停、放弃与分片续传，Web 下载使用有时效的授权链接，桌面使用系统保存对话框。\n\n## 业务接入与备份')
    .replace('接口和恢复语义见 [配置参数](configuration.md) 与 [笔记源码导读](https://unicore.ebox.vip/03-runbooks/business-example)。', '接口和恢复语义见 [配置参数](configuration.md) 与 [备份恢复](backup.md)。'));
  edit(root, 'docs/product/mcp.md', text => text
    .replace('| 笔记只读示例 | `notes.search`、`notes.get`，按角色数据范围和归属返回数据 |\n| 笔记裁剪 | `FEATURE_NOTES=false` 时不注册笔记工具，MCP 底座保留 |\n', '')
    .replace('| 需要本人确认的工具 | 当前拒绝执行；笔记更新示例属于此类，开启写入开关也不能绕过 |', '| 需要本人确认的工具 | 当前拒绝执行；开启写入开关也不能绕过 |')
    .replace('源码入口为 `internal/adapter/mcp/handler.go`、`internal/mcp/registry.go` 和 `internal/adapter/mcp/notes.go`。', '源码入口为 `internal/adapter/mcp/handler.go` 与 `internal/mcp/registry.go`；业务模块在自己的 adapter 目录注册工具。'));
  edit(root, 'docs/product/faq.md', text => text
    .replace('与一个笔记业务样板，你基于它构建自己的产品', '并提供一个不含示例业务的应用模板，你基于它构建自己的产品'));
  edit(root, 'scripts/test-deployment.mjs', text => text
    .replace("expect(metadata.current_user.roles).toEqual(['user']);expect([...metadata.current_user.permissions].sort()).toEqual(['notes:access','notes:create','notes:delete','notes:update']);", "expect(metadata.current_user.roles).toEqual(['user']);expect(metadata.current_user.permissions).toEqual([]);"));
  edit(root, 'docs/product/build.md', text => text
    .replace('使用 `FEATURE_NOTES=false` 可关闭笔记 demo，`FEATURE_UPDATER=false` 可关闭应用内更新；完整开关、开发模式和发行包命令见 [功能裁剪](features.md)。', '使用 `FEATURE_UPDATER=false` 可关闭应用内更新；完整开关、开发模式和发行包命令见 [功能开关](features.md)。'));
  edit(root, 'docs/product/api-authentication.md', text => text
    .replace("const notes = await client.call('listNotes');", "const files = await client.call('listFiles');")
    .replace('api/v1/notes', 'api/v1/files')
    .replace("const notes = await api.call('listNotes');", "const files = await api.call('listFiles');"));
  writeDoc(root, 'README.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# Unicore business application template',
    '',
    '**简体中文** · [English](README.en.md)',
    '',
    '本模板包含框架核心，不含可选的 Notes 参考业务。产品身份、构建、部署和框架源码升级沿用框架的同一套入口。Notes 示例保留在上游框架源码中，仅作参考，不属于本模板基线。',
    '',
    '开发：',
    '',
    '```sh',
    'make install',
    'make docs',
    'make test',
    'make dev',
    '```',
    '',
    '首次启动访问 /install（桌面自动初始化本地数据库，CLI 不连接数据库）。开发入口见 [应用开发](docs/product/development.md)，可选构建开关见 [功能开关](docs/product/features.md)。',
  ]);
  writeDoc(root, 'README.en.md', [
    '<!-- Author: yunnuo <ymz@ebox.vip> -->',
    '# Unicore business application template',
    '',
    '[简体中文](README.md) · **English**',
    '',
    'This template contains the framework core without the optional Notes reference business. Product identity, builds, deployment and framework source upgrades use the same entry points as the framework. The Notes sample remains in the upstream framework source for reference and is not part of this template baseline.',
    '',
    'Development:',
    '',
    '```sh',
    'make install',
    'make docs',
    'make test',
    'make dev',
    '```',
    '',
    'Open /install on first Web launch (desktop initializes its local database; CLI has no database). See [application development](docs/product/development.md) and [feature flags](docs/product/features.md).',
  ]);
}

export function applyCleanTemplate(root) {
  root = resolve(root);
  for (const path of removedPaths) remove(root, path);
  removeFrameworkTests(root);
  edit(root, 'packages/web-ui/src/shell-tools.tsx', text => projectWorkspaceLinks(text));
  writeCleanDocs(root);
  // Backend assembly and shared hooks.
  edit(root, 'cmd/server/main.go', text => text
    .replace('\tnotesmodule "github.com/yunnuo/unicore/internal/modules/notes"\n', '')
    .replace('\tmodule.Register(notesmodule.Module)\n', '')
    .replace(/\n\tif err := mcpadapter\.RegisterNotes\(mcpRegistry, manager, mcpOperations\); err != nil \{\n\t\treturn fmt\.Errorf\("mcp capability registration failed: %w", err\)\n\t\}\n/, '\n'));
  edit(root, 'cmd/desktop/main.go', text => text
    .replace('\tnotesmodule "github.com/yunnuo/unicore/internal/modules/notes"\n', '')
    .replace('\t_ "github.com/yunnuo/unicore/internal/modules/notes/desktop"\n', '')
    .replace('\t"github.com/yunnuo/unicore/internal/module"\n', '')
    // The registration call moved between indentation depths across framework
    // changes (852170dc lifted it to the runDesktop top level), so strip it at
    // any depth instead of matching an exact leading-tab count.
    .replace(/^[ \t]*module\.Register\(notesmodule\.Module\)\n/gm, ''));
  remove(root, 'internal/adapter/desktop/notes.go');
  edit(root, 'internal/adapter/http/web.go', text => text.replace('\tmountNotes(api, config)\n', ''));
  edit(root, 'internal/adapter/http/storage.go', text => text
    .replace('for _, prefix := range []string{"", "/admin", "/notes", "/account/avatar"} {', 'for _, prefix := range []string{"", "/admin", "/account/avatar"} {')
    .replace('\n\t\tif prefix == "/notes" && !edition.Notes {\n\t\t\tcontinue\n\t\t}\n', '\n')
    .replace('business := prefix == "/notes" || prefix == "/account/avatar"', 'business := prefix == "/account/avatar"')
    .replace('\t"github.com/yunnuo/unicore/internal/edition"\n', '')
    .replace(/\n\t\t\t\/\/ The contract allows files:access OR notes:access here\.[\s\S]*?\n\t\t\tsession, _ := r\.Context\(\)\.Value\(policySessionKey\{\}\)\.\(contracts\.Session\)\n\t\t\tnoteID := strings\.TrimSpace\(r\.URL\.Query\(\)\.Get\("note_id"\)\)\n\t\t\tif !business && !platform\.Has\(session\.User, "files:access"\) && noteID == "" \{\n\t\t\t\twebError\(w, platform\.ErrForbidden\)\n\t\t\t\treturn\n\t\t\t\}\n/, '\n\t\t\t// Plain file signing needs the files grant; avatar files use the local business surface.\n\t\t\tsession, _ := r.Context().Value(policySessionKey{}).(contracts.Session)\n\t\t\tif !business && !platform.Has(session.User, "files:access") {\n\t\t\t\twebError(w, platform.ErrForbidden)\n\t\t\t\treturn\n\t\t\t}\n')
    .replace(/\n\t\t\tif noteID != "" \{\n\t\t\t\tscopePermission = "notes:access"\n\t\t\t\}\n/, '\n')
    .replace('if !a.Admin && session.User.ID != "" && (!business || noteID != "" && prefix == "/notes") {', 'if !a.Admin && session.User.ID != "" && !business {')
    .replace(/\n\t\t\tif noteID != "" && prefix != "\/account\/avatar" \{[\s\S]*?\n\t\t\t\}\n/, '\n'));
  edit(root, 'internal/adapter/http/web.go', text => text
    .replace('\n\tcase noteErrorCode(err) != "":\n\t\tcode = noteErrorCode(err)\n', '\n'));
  replace(root, 'internal/bootstrap/filelocal/service.go', [['service.References = localFileReferenceCheckers(store)', 'service.References = nil']]);
  replace(root, 'internal/install/manager.go', [['m.files.References = []files.ReferenceChecker{repository, notesFileReferenceChecker(store)}', 'm.files.References = []files.ReferenceChecker{repository}']]);
  mkdirSync(join(root, 'internal/edition'), { recursive: true });
  writeFileSync(join(root, 'internal/edition/notes.go'), `// Author: yunnuo <ymz@ebox.vip>\n// Description: The business application baseline excludes the optional reference module.\npackage edition\n\nconst Notes = false\n`);
  editJSON(root, 'internal/module/manifest.json', manifest => { manifest.modules = []; });
  edit(root, 'internal/adapter/desktop/bridge.go', text => {
    text = text.replace(/\n\/\/ NotesAPI is the native surface[\s\S]*?\n\}\n/, '\n');
    text = text.replace('\tnotes         NotesAPI\n', '');
    text = text.replace(/\n\/\/ AttachNotes installs[\s\S]*?func \(b \*Bridge\) AttachNotes\(api NotesAPI\) \{ b\.notes = api \}\n/, '\n');
    text = text.replace(/\nfunc \(b \*Bridge\) NotesOverview\([\s\S]*?\nfunc \(b \*Bridge\) DeleteNote\(id string, in contracts\.NoteVersion\) contracts\.ActionResultResponse \{[\s\S]*?\n\}\n/, '\n');
    return text;
  });

  // Frontend: module registration, routes and generic overview wiring.
  replace(root, 'packages/web-ui/src/routes.ts', [
    ["import { notes } from './modules/notes';\n", ''],
    ['  ...(__FEATURE_NOTES__ ? notes.routes : {} as typeof notes.routes),\n', ''],
    ["  if ((page === 'notes' || page === 'note-management') && (!__FEATURE_NOTES__ || !metadata?.capabilities.features?.notes)) return false;\n", ''],
    ['NotebookPen, ', ''],
  ]);
  replace(root, 'packages/web-ui/src/router.tsx', [
    ["    ...(__FEATURE_NOTES__ ? [\n      pageRoute('/notes', () => import('./modules/notes/notes').then(module => ({ default: module.NotesPage })), { search: { search: '', create: '' } }),\n      pageRoute('/note-management', () => import('./modules/notes/management'), { adminEligible: true }),\n    ] : []),\n", ''],
  ]);
  replace(root, 'packages/web-ui/src/modules/index.ts', [["import './notes';\n", '']]);
  replace(root, 'packages/web-ui/src/admin-app.tsx', [
    ["  ...( __FEATURE_NOTES__ ? { 'note-management': registerAdminLoader('note-management', () => import('./modules/notes/management')) } : {}),\n", ''],
    ["  if (props.page === 'note-management' && !__FEATURE_NOTES__) return null;\n", ''],
  ]);
  edit(root, 'packages/web-ui/src/pages/overview.tsx', text => text
    .replace("// Description: Framework overview assembly; the optional Notes demo is omitted from disabled builds.\n", '// Description: Framework overview assembly for applications that provide their own business widgets.\n')
    .replace("import { lazy, Suspense } from 'react';\n", '')
    .replace("const NotesOverview = __FEATURE_NOTES__ ? lazy(() => import('../modules/notes/overview').then(module => ({ default: module.NotesOverview }))) : null;\n\n", '')
    .replace("  const available = NotesOverview && canAccess('notes', metadata) && !!client.notes?.notesOverview && metadata.identity_realm !== 'administrator';\n", '')
    .replace("  const permitted = metadata.profile !== 'web-platform' || !!metadata.current_user?.roles.includes('super_admin') || !!metadata.current_user?.operation_ids?.includes('notesOverview');\n", '')
    .replace("  const notes = available && permitted;\n", '')
    .replace("import { canAccess } from '../routes';\n", '')
    .replace('OverviewHeader, OverviewLoading', 'OverviewHeader')
    .replace('    {notes ? <>\n      <Extensions {...props} placement="primary" />\n      {personal && <RecentAnnouncements web={client.web!} />}\n      <Suspense fallback={<OverviewLoading variant="personal" />}><NotesOverview {...props} showRuntime={showRuntime} /></Suspense>\n      <Extensions {...props} />\n    </> : personal ? <>\n', '    {personal ? <>\n'));
  edit(root, 'packages/web-ui/src/navigation-status.ts', text => text
    .replace("      if ((page === 'notes' || page === 'note-management') && (!__FEATURE_NOTES__ || !metadata.capabilities.features?.notes)) reasons.add('feature');\n", ''));
  edit(root, 'packages/web-ui/src/queries.ts', text => text
    .replace("'bootstrap', 'notes', 'files', 'note-files'", "'bootstrap', 'files'")
    .replace("'bootstrap', 'notes', 'files', 'note-files'", "'bootstrap', 'files'"));
  edit(root, 'packages/web-ui/src/pages/admin/audit-labels.ts', text => text
    .replace("  'notes.created': '新增笔记', 'notes.updated': '更新笔记', 'notes.deleted': '删除笔记',\n", ''));
  edit(root, 'packages/web-ui/src/navigation.ts', text => text
    .replace("id === 'note-management' || group === 'administration'", "group === 'administration'"));
  edit(root, 'packages/web-ui/src/pages/admin/role-editor.tsx', text => text
    .replace("'数据范围决定角色成员在笔记、文件等业务列表中能看到的数据。'", "'数据范围决定角色成员在业务数据、文件等列表中能看到的数据。'"));
  edit(root, 'packages/web-ui/src/pages/admin/departments.tsx', text => text
    .replace("'新建第一个部门，让笔记与文件按组织范围可见。'", "'新建第一个部门，让业务数据与文件按组织范围可见。'"));

  editJSON(root, 'packages/web-ui/src/locales/en.json', catalog => {
    const replacements = {
      '数据范围决定角色成员在业务数据、文件等列表中能看到的数据。': 'The data scope controls what role members see in business lists such as records and files.',
      '新建第一个部门，让业务数据与文件按组织范围可见。': 'Create the first department so business data and files follow the org scope.',
    };
    for (const [key, to] of Object.entries(replacements)) catalog[key] = to;
  });

  pruneSDK(root);
  pruneOpenAPI(root);
  pruneValidationCases(root);
  editJSON(root, 'migrations/catalog.json', catalog => {
    catalog.namespaces = catalog.namespaces.filter(item => item.id !== 'module.notes');
    for (const profile of Object.values(catalog.profiles)) profile.namespaces = profile.namespaces.filter(id => id !== 'module.notes');
  });
  edit(root, 'scripts/generate-migrations.mjs', text => text
    .replace(
      "if (!ids.includes('core') || !ids.includes('platform') || !ids.includes('module.notes')) fail('required namespaces missing');",
      "if (!ids.includes('core') || !ids.includes('platform')) fail('required namespaces missing');")
    .replace(
      "if (id === 'cli' ? members.length : !members.includes('core') || !members.includes('module.notes')) fail('profile required membership mismatch');",
      "if (id === 'cli' ? members.length : !members.includes('core')) fail('profile required membership mismatch');"));
  edit(root, 'migrations/runner/runner.go', text => text
    .replace('\t"github.com/yunnuo/unicore/internal/edition"\n', '')
    .replace('\n\t\tif id == "module.notes" && !edition.Notes {\n\t\t\tcontinue\n\t\t}\n', '\n'));
  // The embed tree must exist for a template that has no business SQL yet; the
  // application adds its own files under this directory.
  mkdirSync(join(root, 'migrations/modules'), { recursive: true });
  writeFileSync(join(root, 'migrations/modules/README.md'), `<!-- Author: yunnuo <ymz@ebox.vip> -->\n# Application migrations\n\nBusiness modules add their SQL under \`modules/<slug>/\` and register the namespace in \`migrations/catalog.json\`. The template ships no example module.\n`);
  edit(root, 'scripts/build-features.mjs', text => text
    .replace('    define: { __FEATURE_LICENSE__: JSON.stringify(features.license), __FEATURE_UPDATER__: JSON.stringify(features.updater), __FEATURE_NOTES__: JSON.stringify(features.notes) },', '    define: { __FEATURE_LICENSE__: JSON.stringify(features.license), __FEATURE_UPDATER__: JSON.stringify(features.updater) },'));
  edit(root, 'scripts/build-features.d.mts', text => text
    .replace('{ features: { license: boolean; updater: boolean; notes: boolean }; tags: string }', '{ features: { license: boolean; updater: boolean }; tags: string }'));
  pruneFeatureSurfaces(root);
  projectWorkflows(root);
  pruneMakefile(root);
  prunePackage(root);

  // Regenerate every derived projection after the source edits. The template is
  // a fresh checkout without node_modules, so these generators must stay
  // dependency-free Node scripts (they are). Pass the script path relative to a
  // cwd at the staging root: an absolute /tmp/... path resolves through a macOS
  // symlink differently from import.meta.url, and the generators' CLI guard then
  // exits successfully without regenerating anything.
  for (const script of ['scripts/generate-contracts.mjs', 'scripts/generate-migrations.mjs', 'scripts/ai-context.mjs']) {
    if (existsSync(join(root, script))) execFileSync(process.execPath, [script], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  }
  return cleanFlavor;
}

export function writeTemplateFlavor(root) {
  writeFileSync(join(root, 'template.flavor.json'), `${JSON.stringify({ flavor: cleanFlavor }, null, 2)}\n`);
}

// Resolve the CLI path through realpath so macOS /tmp and /var symlinks do not
// silently skip execution, the same guard failure fixed in the generators.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  applyCleanTemplate(process.cwd());
  console.log(`PASS clean template projection (${cleanFlavor})`);
}
