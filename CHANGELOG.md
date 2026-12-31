<!-- Author: yunnuo <ymz@ebox.vip> -->
# Changelog

All notable changes to Unicore are documented here. 本文件只记录面向使用者的版本级变更；开发过程记录不在此保留。

## Unreleased

### 中文

- 共享表单默认静态上置标签、红色必填标记与固定反馈槽；修正后即时清除字段错误，刷新失败保留内容与草稿，统一页面加载超时与重试。修复 DrawerContent 的 JSX 标题类型，以及关闭内置滚动恢复时仍写入 sessionStorage 的问题；保留跨页复位与同页筛选滚动位置。
- 声明式应用形态：`product.identity.json.profiles` 与创建器 `--profiles` 统一控制运行时 Web 校验、单形态安装向导、CI 原生/Docker 作业及发布产物矩阵；省略配置保持四个 profile，源码目录与派生同步配置保留，无新增数据库迁移。
- 模板发布可配置带工作流写权限的 `FRAMEWORK_TEMPLATE_TOKEN`，未配置时回退默认令牌；补充包含工作流变更时的权限说明与本地补推命令。
- 模板导出禁用临时 Git 命令的后台自动维护，避免 macOS 清理临时 `.git` 时与后台写入发生竞态；不修改使用者 Git 配置。

### English

- Default shared forms to stacked labels, required indicators, and reserved feedback slots; clear corrected field errors immediately, preserve content and drafts on refresh failures, and align page-loading timeouts and retry. Fix JSX title typing in DrawerContent and unwanted sessionStorage writes when built-in scroll restoration is disabled, retaining cross-page resets and same-page search scroll.
- Declarative application profiles: `product.identity.json.profiles` and creator `--profiles` align Web runtime validation, locked single-profile installation, native/Docker CI jobs, and release matrices. Omission retains all four profiles; source directories and downstream sync configuration are preserved, with no new database migrations.
- Template publication accepts an optional workflow-capable `FRAMEWORK_TEMPLATE_TOKEN` and falls back to the default token. Document the permissions needed for workflow changes and manual local push recovery.
- Disable background automatic maintenance for template-export Git commands to prevent macOS cleanup racing with writes to temporary `.git` directories, without changing user Git configuration.

## 0.2.6 — 2026-12-30

### 中文

- 共享界面、表单反馈与移动端无障碍：统一浮动反馈与字段预留校验行，修复切换窗口或弹窗遮蔽后提示定时器延迟/暂停的问题；`DataTable` 固定操作列并锁定宽表列宽；模块可通过 `UiModule.inboxMeta` 扩展通知中心状态色、图标与显示文案，单页签时隐藏切换条；打通 `registerUiModule` 的运行期路由、挂载与导航扩展，修复跨 Session GET 去重竞态、Router/侧栏状态泄漏、`AppField` ref 覆盖与共享 `TooltipProvider`，补齐移动导航抽屉焦点限制/回焦与双语漏翻。
- 前端首屏减负与按需加载：英文词典、完整图标选择器目录、`recharts` 图表依赖与本地静态 Swagger UI 资产均改为按需加载，桌面端排除平台专属管理/认证/安装页面，入口静态 JS 体积降低 31%–34%；新增 `registerMessages` 支持模块独立注册双语词典，英文冷启动保持 `#boot` 遮罩至词典就绪消除中文短闪；构建转换绕开 Zod 4.6.7 注释引发的 Rollup 警告。
- 后端安全、并发与可靠性加固：禁止客户端 JWT 非交互签发 MCP OAuth 授权，MCP OAuth 协议端点补齐 HTTP 方法校验、请求体上限、按 IP 限流、严格重定向 URI 校验、事务化授权吊销与安全孤立族清理；OIDC 客户端阻断私网与云元数据 SSRF 并校验 HTTPS 回环端口一致；修复超百人创建者范围的文件分页重复计数、释放文件上传/完成阶段的全局互斥锁 I/O、修复存储迁移重试失败计数虚增、品牌删除引用锁竞态、桌面 64 MiB 分片 base64 限制、监控告警规则先落盘后生效、安装失败服务指针清理与禁用定时任务更新返回状态；Web 安装向导为慢速数据库预留更长初始化时间，满容量限流/登录保护清理增加冷却节流。
- 开源模板与开发体验：派生应用在初始提交中生成自身品牌、接口文档与版本历史，保留共享组件 jsdom 测试环境并验证真实导出应用的 Table/DataGrid 渲染；派生项目支持多贡献者合法 `Author: Name <email>` 头、通用 HTTPS Git 仓库地址（GitLab/Gitea/自建服务）与独立容器镜像配置，`doctor` 接受同主版本 pnpm；支持 `config.yaml` 自动发现与模块示例配置，修复 `umask 077` 下服务安装目录权限，发布候选按最近正式版校验三方言升级与恢复证据。
- 兼容性与迁移：相对 v0.2.5 无新增数据库迁移，迁移目录与 schema 指纹不变，升级与回退均不涉及跨迁移数据降级；升级前照常停服备份数据库、私有数据目录与密钥，回退仍须使用升级前快照与匹配的旧程序。

### English

- Shared UI, form feedback, and mobile accessibility: unify floating feedback and reserved field validation slots, fixing delayed or stuck toast timers after switching windows or closing modals; pin `DataTable` action columns and lock wide-table column widths; allow modules to customize notification status, icons, and copy via `UiModule.inboxMeta` while hiding single-tab filter bars; wire runtime `registerUiModule` routes, mounts, and navigation dynamically; fix cross-session GET dedup races, router/sidebar leaks, `AppField` ref overwriting, shared `TooltipProvider`, mobile navigation focus containment/restoration, and remaining localization gaps.
- Frontend bundle optimization and on-demand loading: defer the English catalog, full icon picker library, `recharts` chart dependencies, and local static Swagger UI assets on demand while pruning platform-only admin/auth/install pages from desktop builds, cutting initial JS payload by 31%–34%; export `registerMessages` for module-owned translations and hold `#boot` on cold English loads until the catalog settles to eliminate Chinese flashes; keep production builds free of Rollup warnings from Zod 4.6.7 prose comments.
- Backend security, concurrency, and reliability hardening: block client JWTs from minting MCP OAuth grants without browser consent, enforce HTTP methods, body caps, rate limits, strict redirect URI validation, transactional grant revocation, and safe orphan-family sweeps on MCP OAuth endpoints; block private/metadata SSRF and cross-port HTTPS loopback requests in OIDC; fix duplicate rows and inflated totals in scoped file listings over 100 creators, move file upload/completion blob I/O out of the global mutex, fix migration retry failure counts, guard `brandStore.Delete` with `referenceMu`, raise desktop multipart base64 limits to match 64 MiB parts, persist monitor alert rules before mutating memory, detach closed stores on failed install completion, preserve disabled task state and zero `NextRunAt` in `UpdateTask`, extend Web installer deadlines for slow databases, and throttle full-map sweeps at capacity.
- Open-source templates and developer workflow: generate derived application branding, API reference, and version history in the initial commit, preserve the jsdom component test setup with exported Table/DataGrid regressions; support valid multi-contributor `Author: Name <email>` headers, generic HTTPS Git repositories (GitLab, Gitea, self-hosted), and independent container image references in derived projects, and accept same-major pnpm versions in `doctor`; add `config.yaml` auto-discovery and module examples, enforce explicit directory modes under `umask 077` in service install, and gate release candidates on three-dialect upgrade and recovery evidence against the latest stable release.
- Compatibility and migrations: no new database migrations relative to v0.2.5 — the migration catalog and schema fingerprint are unchanged, so upgrading or rolling back to 0.2.5 involves no cross-migration data downgrade; stop the service and back up the database, private data directory, and keys as usual before upgrading, and roll back using the pre-upgrade snapshot with the matching previous binary.

## 0.2.5 — 2026-12-21

### 中文

- 重设计页面加载与单启动页交接：HTML 首屏启动页移至 `#root` 同级覆盖层，采用随系统明暗与主题预设联动的非品牌四球弹跳动画，等待首屏就绪后再一次性淡出，消除冷启动和刷新时重复加载页、动画重置与白屏闪烁；顶部路由加载条改为 GPU 驱动的平滑 `0–100%` 渐进条；数据表格在翻页与筛选慢响应期间保留旧行并叠加半透明防误点忙碌遮罩。
- 标准化路由骨架屏与可扩展图标体系：路由骨架屏收敛为 `dashboard` / `list` / `cards` / `form` / `detail` 五类通用原型并支持直接在 `UiRoute` 声明骨架与容器宽度，新增 120ms CSS 延迟淡入防止快切闪烁；激活全套 token 驱动的浮层与弹窗动效、统一明暗主题下的表单表面层级；新增 `Icon` / `IconBadge` 原子与 `registerNavigationIcons` / `UiModule.iconComponents` 扩展机制，升级分组搜索图标选择器并去重内置菜单图标。
- 业务模块角色与数据权限：支持业务模块在注册时声明预设角色并自动初始化，开放内置用户数据范围由管理员配置，同时修复部门树下拉焦点可达性与负责人名称实时刷新。
- 运行状态与概览改进：将实例运行状态、磁盘 I/O 与请求趋势融入概览视图，并裁切概览图表容器防止瞬时尺寸变化撑宽工作区壳层。
- 界面细节与跨平台修复：收紧工作区页头与工具栏对齐，隐藏共享密码输入框在 Windows WebView2 下的原生显隐按钮，桌面端启用原生单实例锁（程序运行中或最小化到托盘时再次双击会直接唤起已有窗口，不再弹出数据目录占用报错），修复模板裁剪在任意目录深度移除 Notes 注册的问题，并为派生项目新增应用级残留白名单扩展点。
- 依赖与安全更新：同步更新 Go 依赖补丁组、修补 VitePress / Vite 与 semver 安全通告，并加固派生项目校验与 Windows 启动冒烟的 CI 超时边界。
- 兼容性与迁移：相对 v0.2.4 无新增数据库迁移，迁移目录与 schema 指纹不变，升级与回退均不涉及跨迁移数据降级；升级前照常停服备份数据库、私有数据目录与密钥，回退仍须使用升级前快照与匹配的旧程序。

### English

- Redesign page loading and single-splash handoff: move the pre-React HTML `#boot` overlay out of `#root` as a sibling layer with a non-brand four-orb bouncing animation driven by system light/dark mode and theme presets, fading out once after the first ready view commits so cold loads and refreshes no longer stack duplicate loaders, reset animations, or flash blank frames; replace the top navigation indicator with a GPU-composited smooth `0–100%` progress bar; add a non-destructive translucent busy overlay to `DataTable` during slow pagination and filtering.
- Standardize route skeletons and extensible icons: consolidate route skeletons into five reusable prototypes (`dashboard`, `list`, `cards`, `form`, `detail`) declared directly on `UiRoute` alongside container width, paired with a 120ms CSS reveal delay to prevent fast-transition flashes; activate token-driven motion utilities across shared overlays and enforce consistent form surfaces across themes; add `Icon`/`IconBadge` primitives, `registerNavigationIcons`/`UiModule.iconComponents` runtime registration, a categorized icon picker, and deduplicated built-in menu icons.
- Module preset roles and data scope: allow business modules to declare seeded preset roles and make the built-in user data scope operator-configurable, while keeping combobox focus reachable and refreshing department leader names live.
- Runtime status and overview improvements: fold runtime status, disk I/O, and request trends into overview views, and clip overview chart containers so transient resizes cannot widen the workspace shell.
- Interface polish and tooling fixes: compact workspace headers and align page toolbars, hide the native WebView2 password reveal button on shared password inputs, enable native desktop single-instance activation so relaunching a running or tray-hidden app focuses the existing window instead of showing a data-directory lock error, strip optional Notes registration at any depth during clean template exports, and add an application-owned residue allow extension point for derived projects.
- Dependencies and security: apply the Go minor/patch dependency refresh, patch VitePress/Vite and semver security advisories, and tighten CI timeout budgets for derived-project verification and Windows startup smoke checks.
- Compatibility and migrations: no new database migrations relative to v0.2.4 — the migration catalog and schema fingerprint are unchanged, so upgrading or rolling back to 0.2.4 involves no cross-migration data downgrade; stop the service and back up the database, private data directory, and keys as usual before upgrading, and roll back using the pre-upgrade snapshot with the matching previous binary.

## 0.2.4 — 2026-12-15

### 中文

- Platform 公开产品首页改为直接呈现在站点根路径 `/`，用户工作空间概览入口迁至 `/workspace`：`/home` 保留兼容重定向（启用站点首页时跳转 `/`，关闭站点首页时跳转 `/workspace`），已登录访问 `/` 提供「进入工作空间」入口；OIDC 回调落点同步对齐，非管理账号使用管理员 OIDC 登录时获得明确的「无管理权限」提示而不是含混错误。
- 新增分组 v1 启动配置 schema：config.yaml 按 app、server、logging、monitoring、updates、standalone.upload 与 modules 分组；旧扁平 v0 键继续兼容，未知或非法配置在启动时严格拒绝（fail-closed）。模块可通过 `module.Module.ConfigSection` 声明自己的配置段；`config generate --profile`（web-platform / web-standalone / desktop）生成双语注释模板；桌面载体支持可选的 `<数据目录>/config.yaml`，更新器配置覆盖同时作用于 Web 与桌面。
- HTTP 会话与 OIDC Cookie 名称改为按产品 slug 派生（`<slug>_<后缀>`）：同一主机上并行运行的多套派生系统不再互相覆盖会话 Cookie。官方 Unicore 的 Cookie 名称不变；派生应用升级后用户需重新登录一次。
- 重设计公开流程与共享界面：安装向导、产品首页、登录注册、找回密码与系统更新页统一表单结构与响应式布局，系统更新页将更新状态与版本历史分离、更新说明本地化显示并保持确认绑定所选版本；认证页新增主题背景并收窄桌面表单，同时移除认证页主题切换控件（语言切换保留）；系统设置页改用统一页壳、居中更宽画布与分组字段。
- 界面修复与小改进：修复移动端账号菜单越出视口、退出按钮落在触点下方的问题；修复路由把延迟提交的页面拉回顶部的问题（慢设备上首次跳转不再重置已滚动位置）；登录页不再常驻「重发验证邮件」入口，直链 `/resend-verification` 仍可用；组件预览目录改由直链访问，不再出现在默认工作区菜单。
- 部门治理与通知改进：部门表单对齐并共享可搜索的部门树选择器；工作台概览精简并支持不依赖 Notes 演示的主业务 widget，管理员活动摘要可直接跳转筛选后的审计记录，公告详情与通知铃共用。通知投递重构为原子模块事件门面：重放安全的收件写入、可信收件人解析与按目的地划分的信道任务，要求显式邮件收件人并提供 NotifyAdmin 专用入口；新增可搜索的收件历史、公告发布确认与受众回执统计。
- 个人令牌的结构性范围拒绝改用新的 `TOKEN_SCOPE_DENIED` 错误码（角色级权限缺口仍为 `PERMISSION_DENIED`），令牌签发抽屉披露调用范围，修复新装实例上「令牌看似全能、实际大半接口不可用」的困惑。
- 修复：启用点击式人机验证后管理员被锁在管理控制台之外的问题（后端密码登录、邮箱验证码登录与管理员认证策略与管理端登录页对齐，管理员登录跳过点击式验证）；修复 Zod 契约适配器丢弃整数上下界与数组约束（minimum/maximum/minItems/maxItems/uniqueItems）导致前端校验静默失效的问题（#159）；安装向导完成失败时在日志记录底层数据库原因并发出 `install.complete_failed` 事件（对外响应仍为稳定的 `DATABASE_UNAVAILABLE`）。
- 派生应用与模板：修复无仓库地址的派生应用创建与同步时的帮助链接残留；clean 模板同步补齐裁剪自动化检查、修正 Go 依赖分类，跨版本发布改用应用自身的升级演练。
- 依赖刷新：Wails v2.17.2、SQLite 驱动 modernc.org/sqlite v1.64.0 及云厂商 SDK 等常规 Go 依赖更新，前端依赖组同步升级。
- 兼容性与迁移：相对 v0.2.3 无新增迁移，迁移目录与 schema 指纹不变，OTA 自动安装不再像 0.2.3 那样因指纹变化被拒绝（渠道等其余门禁照常生效）；从 0.2.2 及更早版本升级仍会跨越 0.2.3 已记录的 platform@4–@7 迁移与指纹变化。升级后需注意：派生应用用户因 Cookie 改名需重新登录一次；站点根路径变为公开首页、工作空间位于 `/workspace`，反向代理路径规则与书签需相应更新（`/home` 继续重定向）；分组 v1 配置 schema 兼容旧扁平键但严格拒绝未知键，升级前建议用 `config generate --profile` 生成对应 profile 的模板核对现有 config.yaml。升级前照常停服备份；本版未变更迁移目录，回退到 0.2.3 不涉及跨迁移数据降级，回退仍须使用升级前快照与匹配的旧程序。

### English

- The Platform public product homepage is now served directly at the site root `/`, and the user workspace overview moves to `/workspace`: `/home` stays as a compatibility redirect (to `/` when the site homepage is enabled, to `/workspace` when it is disabled), signed-in visits to `/` offer a "enter workspace" entry. OIDC callback landings are aligned, and accounts without management rights that use administrator OIDC sign-in now get a clear "no management permission" message instead of an opaque error.
- Add the grouped v1 startup config schema: config.yaml is organized into app, server, logging, monitoring, updates, standalone.upload and modules sections; legacy flat v0 keys remain compatible while unknown or invalid configuration is strictly rejected at startup (fail-closed). Modules can declare their own config sections through `module.Module.ConfigSection`; `config generate --profile` (web-platform / web-standalone / desktop) produces bilingual commented templates; the desktop carrier loads an optional `<data_dir>/config.yaml`, and updater configuration overrides now apply to both Web and desktop.
- HTTP session and OIDC cookie names are now derived from the product slug (`<slug>_<suffix>`): multiple derived systems running side by side on one host no longer overwrite each other's session cookies. Cookie names for official Unicore are unchanged; users of derived applications need to sign in again once after upgrading.
- Redesign the public flows and shared surfaces: installation, product homepage, sign-in/registration, password recovery and system updates share one form structure and responsive layout; the updates page separates update status from release history, renders localized notes and keeps confirmation tied to the selected version. Authentication pages gain themed backgrounds and narrower desktop forms while the theme switcher is removed from them (language switching stays); system settings move onto the shared page shells with a centered wider canvas and grouped fields.
- Interface fixes and small improvements: the mobile account menu no longer overflows the viewport with the sign-out item under the tap point; the router no longer snaps delayed commits back to the top (the first slow-device redirect keeps the scrolled position); the login page no longer keeps a permanent "resend verification email" entry while the direct `/resend-verification` URL remains available; the component preview catalog is reached by direct URL only and no longer appears in default workspace menus.
- Department governance and notification improvements: department forms are aligned and share a searchable department tree picker; workspace overviews are streamlined with support for primary business widgets independent of the Notes demo, admin activity summaries link straight to filtered audit records, and announcement details are shared with the notification bell. Notification delivery is rebuilt on an atomic module event facade: replay-safe inbox insertion, trusted recipient resolution and destination-bound channel jobs, explicit email recipients and a dedicated NotifyAdmin entry point; searchable inbox history, announcement publication confirmation and audience-scoped receipt statistics are added.
- Structural scope refusals for personal tokens now return the new `TOKEN_SCOPE_DENIED` code (role-level permission gaps keep `PERMISSION_DENIED`), and the token creation drawer discloses the calling scope, fixing the fresh-install confusion of tokens that look all-powerful but cannot reach most of the API.
- Fixes: administrators locked out of the management console when click-through human verification is enabled (backend password login, email-code login and the administrator auth policy now match the admin login page, and administrator sign-in skips click-through verification); the Zod contract adapter silently dropping integer bounds and array constraints (minimum/maximum/minItems/maxItems/uniqueItems) from client-side validation (#159); installer completion failures now log the underlying database cause and emit `install.complete_failed` (the external response stays the stable `DATABASE_UNAVAILABLE`).
- Derived applications and templates: hide leftover help links when creating and syncing derived apps without a repository address; clean-template sync gains trimmed automation checks and a corrected Go dependency classification, and cross-version releases now use the application's own upgrade drill.
- Dependency refresh: routine Go updates including Wails v2.17.2, the modernc.org/sqlite v1.64.0 driver and cloud SDKs, plus the frontend dependency groups.
- Compatibility and migrations: no new migrations relative to v0.2.3 — the migration catalog and schema fingerprint are unchanged, so OTA automatic installation is no longer rejected for a fingerprint change the way 0.2.3 was (channel and other gates still apply); upgrading from 0.2.2 or earlier still crosses the platform@4–@7 migrations and fingerprint change recorded there. After upgrading: derived-application users must sign in again once because of the cookie renaming; the site root becomes the public homepage and the workspace lives at `/workspace`, so reverse-proxy path rules and bookmarks need updating (`/home` keeps redirecting); the grouped v1 config schema accepts legacy flat keys but strictly rejects unknown ones, so compare your existing config.yaml against the template produced by `config generate --profile` before upgrading. Stop the instance and back up as usual before upgrading; this version does not change the migration catalog, so rolling back to 0.2.3 involves no cross-migration data downgrade, but rollback still requires the pre-upgrade snapshot and the matching old application.

## 0.2.3 — 2026-12-11

### 中文

- MCP 治理目录更名：「AI 管理」更名为「MCP 管理」，页面标题、权限组与相关显示名同步；导航节点 ID、路由与权限点标识不变，既有菜单树与角色授权无需迁移。Notes 样例工具照常可裁剪，MCP 底座与四页管理面不受模板裁剪影响。
- 修复零页面授权账号登录后困在 403 死循环：Bootstrap 新增 `workspace_home` 落点解析，工作台根与已登录访问的登录页重定向到第一个有权页面；无任何可达页面的账号进入带退出登录、重新检查与可选产品首页入口的终态，页面级 403 保留「返回我的工作台」出口；持有管理工作台的账号在另一域深链无权页面时同样保留页面级 403 并提供「返回管理工作台」出口，仅两个工作台皆无可达页面的账号才进入终态。混合版本安全：旧前端忽略新字段，旧后端缺失字段时终态兜底。
- 角色编辑器保存零页面授权、菜单编辑器保存使某工作台失去全部配置可达页面时需显式确认（允许故意停放，运行时终态兜底不依赖提示）；个人中心弹窗提升为 shell 单实例，强制 2FA 注册与一次性恢复码在页面门禁翻转间保持稳定。
- 产品首页与框架真实能力对齐并重设计：特性区呈现契约生成、身份与权限、通知与文件、可选 MCP 接入四条框架级能力并标注适用形态；新增「开箱即用的管理后台」能力清单与「为长期维护而生」工程化事实区块；hero 提供可复制的快速开始命令与渐变标题，帮助与部署链接指向文档站；三形态卖点改为业务数据口径，相关文本替换上移框架源，派生项目无需再补丁首页、模板裁剪的替换面随之缩小；`site.description` 设置默认值与首页兜底文案统一。
- 数据字典交付完整闭环：管理页改为可搜索目录并集中类型操作，字典项支持抽屉编辑、分页、行内启停、批量启停/删除、拖动排序与修订前置校验，冲突返回 409 并保留草稿；新增用户端按编码读取启用项的 `GET /api/v1/dictionaries/{code}` 与 profile 门控的共享表单组件，仅 Platform 页面挂载，Standalone 不装配。
- 重构运行监控界面：Platform 四页与 Standalone 单页四标签共享细边框面板与响应式分组；运行事件支持搜索、类型/级别筛选、分页与完整详情，暂停与手动刷新同时作用于快照和事件窗口；告警规则改为分组上置标签，自动隐藏不适用的百分比阈值，保存失败保留草稿。路由加载骨架新增监控与目录变体。
- 审计列表、导出与工作台概览改为解析历史操作人名称：账号改名或删除不改变已记录名称，旧记录缺失快照时尝试匹配现有账号，无法匹配显示「未知操作人」，首次安装、系统操作与未登录访客使用明确文字；操作人搜索使用同一名称来源并保留按 ID 检索的 API 兼容性。
- 重构部门治理与角色管理：部门新增编码、备注、状态与子树成员计数，停用部门级联隐藏并撤销子树会话与 API 凭据；负责人可关联真实账号并保留旧姓名兼容。角色目录新增编码、说明、排序、状态与成员数，更新强制版本 CAS，停用立即停止权限投影并撤销成员会话。
- 升级通知与表格交互：新增富浮动通知（角落定位、堆叠与操作按钮）、统一堆叠消息、可编辑表面复选框，并加固通知与共享组件的无障碍检查；数据表格直接操作默认左对齐、三点菜单右对齐，行选择批量操作移入固定浮动选择条，管理页批量启停与调整同步补齐。
- 改善派生应用开发体验：新增《前端页面装配基础》随模板分发并注入派生项目 AI 上下文（标准配方、硬性规则与高频反模式），首个功能教程新增「新建业务列表页」路径，编辑业务页面时 AI 守卫提示装配规范，并修复 framework:sync 对生成 version.gen.go 冲突的自动处理。
- 修复 MCP 管理页静默失败并补齐 AI 控制台页面测试；修复 OIDC 绑定后的工作台落点，固定 MCP 接入配置的编辑快照版本。
- 兼容性与迁移：本版本包含 platform@4–@7 迁移，Catalog 指纹变化，OTA 自动安装拒绝本版本属预期行为；须停服备份后人工部署，回退须使用升级前快照和匹配的旧程序。

### English

- The MCP governance console is renamed: "AI Management" becomes "MCP Management" across page titles, the permission group and related display names. Navigation node IDs, routes and permission identifiers are unchanged, so existing menu trees and role grants need no migration. The Notes sample tools keep trimming as before; the MCP foundation and its four console pages are unaffected by template pruning.
- Fix the dead-end 403 loop for accounts without page grants: Bootstrap resolves a `workspace_home` landing path, and the workspace root plus the signed-in login path redirect to the first granted page. Accounts without any reachable page reach a terminal state with sign-out, recheck and an optional product-home entry, while page-level 403 keeps a back-to-workspace exit; accounts holding the management workspace keep the page-level 403 with a management-workspace exit on cross-realm deep links, and only accounts without any reachable page in either workspace reach the terminal state. Mixed versions stay safe: old frontends ignore the field, and a missing field degrades to the terminal state.
- Saving a zero-page role in the role editor and menu saves that leave a workspace without configured reachable pages now ask for explicit confirmation (parking stays allowed; the runtime terminal state does not rely on the prompts). The personal center modal becomes a single shell-level instance, keeping forced 2FA enrollment and one-time recovery codes stable across gate changes.
- Align the product homepage with the framework's real capabilities and redesign it: the feature section presents contract generation, identity and permissions, notification and file infrastructure, and optional MCP access as four framework-level capabilities with their applicable forms. New sections list the out-of-the-box admin console capabilities and the engineering facts behind long-term maintenance. The hero ships a copyable quick-start command and a gradient headline, and help/deployment links point to the documentation site. The form tabs describe business data instead of the Notes demo, and the related text replacements move into the framework source, so derived projects no longer patch the homepage and the template-pruning replacement surface shrinks. The `site.description` setting default matches the homepage fallback copy.
- Complete the data dictionary loop: the admin page becomes a searchable directory with centralized type operations, and items gain drawer editing, pagination, inline status toggles, batch enable/disable/delete, drag sorting and revision-checked saves (conflicts return 409 and keep drafts). Add the user-realm `GET /api/v1/dictionaries/{code}` read for active items plus profile-gated shared form components mounted only on Platform pages; Standalone does not assemble them.
- Rework the runtime monitor UI: the four Platform pages and the Standalone single-page tabs share bordered panels and responsive grouping. Runtime events add search, type and level filters, pagination and full details, with pause and manual refresh applying to both the snapshot and the event window. Alert rules use grouped top-label fields that hide inapplicable percentage thresholds and keep drafts on failed saves. Route loading skeletons gain monitor and catalog variants.
- Resolve historical actor names in the audit list, exports and the admin dashboard: renaming or deleting an account no longer changes recorded names, legacy rows without snapshots fall back to a best-effort account match showing "Unknown actor" otherwise, and bootstrap, system and anonymous actors get explicit labels. Actor search uses the same name source while keeping API compatibility for ID-based retrieval.
- Rework department governance and role administration: departments gain code, remark, status and subtree member counts, and disabling a department cascades hiding while revoking subtree sessions and API credentials; leaders can bind real accounts with legacy-name compatibility. The role catalog gains code, description, order, status and member counts, updates enforce version CAS, and disabling immediately stops the permission projection and revokes member sessions.
- Upgrade notification and table interactions: rich floating notifications with corner positions, stacking and action buttons, unified stacked messages, editable-surface checkboxes and hardened accessibility checks for notifications and shared components. Data tables align inline actions left and kebab menus right, row selection moves batch operations into a fixed floating bar, and admin pages gain matching batch enable/disable and reassignment flows.
- Improve the derived-application experience: ship "Frontend Foundations" with the template and inject it into derived project AI contexts (standard recipe, hard rules and common anti-patterns), add a new-business-list-page path to the first-feature tutorial, remind AI guards about page assembly when editing business pages, and fix framework:sync auto-resolution of generated version.gen.go conflicts.
- Fix silent failures on the MCP management pages and cover the AI console pages with tests; fix the workspace landing after OIDC binding and pin the MCP access configuration edit snapshot version.
- Compatibility and migrations: this version contains platform@4–@7 migrations and changes the catalog fingerprint, so OTA automatic installation rejecting this version is expected. Deploy manually after stopping the instance and taking a backup; rollback requires the pre-upgrade snapshot and the matching old application.

## 0.2.2 — 2026-12-03

### 中文

- 站内通知支持由 UI 模块按类型声明默认详情入口，点击消息内容或键盘激活标题即可打开；保留独立操作按钮与无入口消息的展开行为。
- 修复并发站内通知投递及 MySQL 去重键冲突，刷新保留已读状态。包含 platform@3 的版本须停服备份后人工部署，回退须使用升级前快照和匹配的旧程序。
- 将 API 文档移为默认关闭的独立 Web 公开只读入口，定向清理旧内置菜单且保留业务配置；菜单管理明确允许显示与当前账号实际可见性，并显示多个限制原因。

- 新增部门资源范围与事务转移授权 API，保留空部门及 PAT 单角色；业务产物可通过受控下载端口在签发和消费时重新鉴权，批量 ZIP 保持同范围。
- 新增显式 API 根版本注册入口，统一契约策略、维护模式、会话/权限、凭证限制和审计；既有 v1 路径保持兼容。
- 修复派生 CLI 的出站 HTTP 客户端被依赖检查误拒绝；保留领域、用例和服务端装配边界，并说明标准库服务端调用需要额外审查。
- 修复个人中心弹窗状态变化时抢走正在编辑的输入焦点，避免未提交的昵称被恢复。
- 修复 macOS 桌面 DMG 打包时源镜像残留文件锁导致的转换失败；使用独立镜像副本保留安装器布局并完成压缩校验。
- 应用模板改为 clean 基线：`framework-template` 不再导出 Notes demo、相关接线/契约/迁移/测试及框架回归套件，`pnpm create:project` 直接生成干净业务项目；兼容 Windows CRLF 源码且保持已发布迁移原字节。旧 full 模板应用需显式执行 `framework:sync --accept-template-flavor`，已有 Notes 数据的应用保留自有模块与迁移。
- 新增分工作台业务概览，统一页面、工具栏与分页布局；笔记 demo 的概览随模块裁剪，普通用户统计保持本人范围。
- 文件上传弹窗支持多文件队列与逐文件状态，笔记附件复用相同上传流程；修复单机首次启动的上传配置。
- 具名 JSON operation 可通过 `x-unicore.maxBodyBytes` 显式声明最高 4 MiB 请求体，通用默认仍为 64 KiB；超限继续返回 413，部署代理需单独允许对应业务路径的预算。
- 将间接 Echo 依赖升级至 4.16.3，并更新 Go 与前端依赖组；适配 MCP SDK 1.9.0 的精确 JSON 数字解码，保留现有协议与授权校验。

### English

- Let UI modules declare a default detail destination for each inbox type, opened through message content or keyboard title activation; preserve independent action buttons and expansion for informational messages.
- Fix concurrent inbox delivery and MySQL deduplication key collisions while preserving read status. Deploy versions containing platform@3 manually after stopping and backing up the instance. Rollback requires the pre-upgrade snapshot and matching old application.
- Move API documentation to an independent public read-only Web entry, disabled by default; retire only obsolete built-in menus while preserving business configuration, and explain simultaneous current-account sidebar restrictions.

- Add department resource scopes and transactional transfer authorization while retaining empty departments and PAT single-role boundaries; controlled artifact downloads reauthorize issuance and consumption, including scoped ZIP archives.
- Add explicit API root registration with shared contract policy, maintenance, session/permission, credential and audit gates while preserving existing v1 paths.
- Allow derived CLI adapters to use outbound HTTP clients while retaining domain, use case, and server assembly boundaries; document the separate review needed for standard-library server calls.
- Keep focus in an active account settings field when the modal state changes, so a nickname being edited is not restored prematurely.
- Fix macOS desktop DMG conversion failures caused by lingering source-image locks; compress an independent image copy while preserving the installer layout and integrity checks.
- Switch the application template to a clean baseline: `framework-template` no longer exports the Notes demo, its wiring/contracts/migrations/tests, or the framework regression suite, and `pnpm create:project` produces a clean business project directly. Support Windows CRLF source files while preserving published migration bytes. Existing full-template applications require explicit `framework:sync --accept-template-flavor` adoption; applications that use Notes keep their own modules and migrations.
- Add workspace-specific business dashboards and consistent page, toolbar, and pagination layouts. Notes demo dashboards follow module trimming, and personal statistics remain scoped to the current owner.
- Support multi-file queues and individual upload states in the shared upload dialog, reuse that flow for note attachments, and fix upload configuration on first standalone startup.
- Let named JSON operations explicitly declare body limits up to 4 MiB through `x-unicore.maxBodyBytes`, retaining the shared 64 KiB default and 413 overflow errors. Deployment proxies must separately allow the declared budget for each affected business route.
- Upgrade the indirect Echo dependency to 4.16.3 and refresh Go and frontend dependency groups; accommodate exact JSON number decoding in MCP SDK 1.9.0 while retaining protocol and authorization checks.

## 0.2.1 — 2026-11-26

### 中文

- 新增平台文件治理页（超级管理员）：全实例文件目录、用途/类型/存储位置筛选、表格与网格视图、内联预览、详情审计（含完整存储路径）、批量删除与业务引用保护。
- 新增服务端异步存储迁移：本地↔云按批扫描迁移、断点续传（服务重启自动暂停）、暂停/恢复/取消、失败重试与失败明细、最近 20 条迁移记录；任务完成或失败推送创建管理员的通知中心并附跳转入口。迁移前需先将目标位置设为全局默认，迁移期间新文件直接写入目标。
- 统一上传对象键由服务端生成（`{目录}/{年}/{月}/{随机ID}.{扩展名}`）：业务相对目录受白名单与路径穿越清洗约束，显示名与物理名分离，历史文件读取不受影响。
- 修复 PDF 内联预览被 Chrome 沙箱策略屏蔽的问题，预览弹窗新增“新标签页打开”兜底。
- 修复登录、注册页在宽 Logo 下站名被截断的问题；PC 端显示完整名称，移动端优雅省略，侧边栏不受影响。
- 修复数据库迁移无法执行包含内部分号的触发器和函数的问题；新迁移可显式分隔完整语句，已发布迁移的执行规则保持不变。
- 修复 Platform 已有实例关闭笔记 demo 后无法保存菜单树的问题；保留原有模块菜单、自定义配置和角色授权，重新启用后继续使用，其他菜单仍可正常编辑。
- 修复 MySQL 库默认排序规则为 `utf8mb4_unicode_ci` 时 Platform 登录及个人安全数据关联失败的问题；通过追加迁移统一关联键并保留已有数据。包含此迁移的版本须停服备份后人工部署，回退使用匹配旧程序的完整快照。
- 修复派生应用模板遗漏追加迁移 SQL 及相关回归测试的问题，确保三系统桌面打包可校验完整 Catalog；分发检查直接验证导出产物的迁移与生成元数据。
- 升级间接 WebSocket 依赖至安全修复版本，修复客户端掩码密钥使用弱随机数的问题。

### English

- New platform file governance page (super administrators): instance-wide file catalog with purpose/type/location filters, table and grid views, inline previews, detail audit including the full storage path, batch delete and business-reference protection.
- New server-side asynchronous storage migration: batched local↔cloud migration with a resumable cursor (runs auto-pause after restarts), pause/resume/cancel, failure retry with per-file details, and the last 20 runs as history; completion or failure is delivered to the creating administrator's notification center with a jump action. Set the global default to the target before migrating so new files land there during the run.
- Upload object keys are now generated server-side (`{folder}/{year}/{month}/{random}.{extension}`): business relative directories pass whitelist and traversal sanitization, display names stay separate from physical names, and existing files keep reading as before.
- Fixed PDF inline preview blocked by Chrome's sandbox policy; the preview dialog gains an open-in-new-tab fallback.
- Fixed the site name being truncated next to wide logos on login and register pages; roomy viewports show the full name, mobile falls back to an ellipsis, and the sidebar is unaffected.
- Fixed database migrations containing triggers and functions with internal semicolons by supporting explicit statement blocks; published migration splitting remains unchanged.
- Fixed menu-tree saves on existing Platform instances after disabling the notes demo. Module menus, customizations, and role grants are retained for re-enabling, while other menus remain editable.
- Fixed Platform login and personal-security joins on MySQL databases using `utf8mb4_unicode_ci` by aligning association keys in an appended migration while retaining existing data. Deploy this migration with a stopped instance and a backup; rollback requires the matching old binary and a complete snapshot.
- Fixed missing appended migration SQL and related regression tests in derived application templates so desktop packaging can validate the complete catalog on all three operating systems. Distribution checks now validate migrations and generated metadata in the exported output.
- Upgraded the indirect WebSocket dependency to the security fix for weak randomness in client masking keys.

## 0.2.0 — 2026-11-22

### 中文

首个正式版本：三种产品形态（Platform、Standalone、CLI）、统一账号与显式授权、可注册业务工作台与派生项目体系的首发基线。

- **产品形态与装配**：Platform（web-platform）提供完整多租户管理面；Standalone 以 web-standalone 与 desktop 两个载体交付等效产品能力；CLI 独立提供无界面运维与业务命令。profile 是装配概念，不改变形态边界。
- **安装与生命周期**：安装向导（bootstrap 令牌门控、数据库校验、管理员初始化）覆盖 SQLite/PostgreSQL/MySQL；失败安装保持可恢复状态；数据目录含密钥、备份与账本，支持 `ops backup`/`restore` 与跨实例恢复。
- **统一账号与显式授权**：单一账号体系 + 多角色；权限点、operation 授权、菜单/动作授权与数据范围全部来自显式保存的角色授权并集（超级管理员保留集不可委派）；授权变更可撤销会话；登录/MFA/OIDC/个人令牌/API 令牌对与会话设备管理齐备。
- **业务工作台注册**：共享页面注册表 + `defineConsoles` 允许一个权限点进入多个工作台，工作台只决定呈现（侧栏/顶签外壳、子路由深链、切换时查询缓存隔离）；服务端资源授权按"权限点 + 数据范围 + 主体关系"由模块自行校验，前端输入一律不可信。
- **可移除参考业务与特性裁剪**：个人笔记作为完整三层参考实现（含附件、版本、管理面）；模块可按编译标签与目录裁剪，裁剪回归覆盖前后端装配与数据保留。
- **平台治理面**：用户/部门/岗位/角色、站点与安全设置、字典、公告（受众与已读）、审计日志、文件存储（多 provider、直传与签名下载）、监控快照与告警规则、计划任务、邮件模板与投递、MCP 能力治理（OAuth 客户端、授权、令牌族撤销）。
- **数据库与迁移**：Catalog 单轨执行器，分方言初始基线 + 追加式迁移、账本校验 fail-closed、迁移锁与世代锚点；已发行 SQL 字节冻结。
- **更新与分发**：tar 与 Docker 更新通道、签名清单与来源证明、桌面原生包（签名/公证可配置）、更新失败自动回滚与状态持久化、离线发行历史。
- **派生项目体系**：创建器生成带身份/作者/来源证明的可持续升级项目；framework-template 白名单同步（三方合并、冲突人工解决、备份分支）；升级/回退演练与派生项目回归在三平台 CI 运行。
- **工程门禁**：契约驱动生成（OpenAPI→SDK/UI/Go）、双语界面与 i18n 门禁、作者头与残留检查、依赖审计、跨平台 CI（ubuntu/macos/windows 原生矩阵 + Docker）。

### English

The first stable release: three product forms (Platform, Standalone, CLI), unified accounts with explicit authorization, registerable business consoles, and the derived-project system as the first-release baseline.

- **Product forms and assembly**: Platform (web-platform) ships the full multi-tenant management surface; Standalone delivers equivalent product capability through the web-standalone and desktop carriers; the CLI provides standalone headless operations. A profile is an assembly concept and does not move form boundaries.
- **Installation and lifecycle**: the install wizard (bootstrap-token gated, database verified, administrator initialized) covers SQLite/PostgreSQL/MySQL; failed installs stay recoverable; the data directory holds keys, backups and ledgers with `ops backup`/`restore` and cross-instance recovery.
- **Unified accounts and explicit authorization**: one account system with multiple roles; permission points, operation grants, menu/action grants and data scopes all come from explicitly saved role authorization unions (the super-administrator reserved set is non-delegable); authorization changes may revoke sessions; login/MFA/OIDC/personal tokens/API token pairs and session device management are complete.
- **Registerable business consoles**: the shared page registry plus `defineConsoles` lets one permission point enter several workbenches while the console decides presentation only (sidebar/top-tab shells, sub-route deep links, query-cache isolation on switch); server-side resource authorization is enforced per module as "permission point + data scope + subject relation", never trusting client input.
- **Removable reference business and feature trimming**: personal notes ship as the complete three-layer reference implementation (attachments, versions, management surface); modules trim by build tags and directories, with trimming regression covering assembly and data retention.
- **Platform governance surface**: users/departments/posts/roles, site and security settings, dictionaries, announcements (audiences and read state), audit logs, file storage (multiple providers, direct upload and signed downloads), monitor snapshots and alert rules, scheduled tasks, mail templates and delivery, MCP capability governance (OAuth clients, grants, token-family revocation).
- **Database and migrations**: the single-track catalog executor with per-dialect initial baselines and append-only migrations, checksum-verified ledgers failing closed, migration locks and generation anchors; distributed migration SQL is frozen from this release on.
- **Updates and distribution**: tar and Docker update channels, signed manifests and provenance, native desktop packages (configurable signing/notarization), automatic rollback with persisted state on failed updates, offline release history.
- **Derived-project system**: the creator generates a sustainably upgradable project with identity, authorship and provenance; framework-template whitelist sync (three-way merge, manual conflict resolution, backup branches); upgrade/rollback drills and derived-project regression run on three-platform CI.
- **Engineering gates**: contract-driven generation (OpenAPI→SDK/UI/Go), bilingual interfaces with an i18n gate, author-header and residue checks, dependency audit, cross-platform CI (ubuntu/macos/windows native matrix plus Docker).
