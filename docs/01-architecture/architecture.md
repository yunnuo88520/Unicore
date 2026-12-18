<!-- Author: yunnuo <ymz@ebox.vip> -->
# 当前架构

共享业务依赖链：`entry → adapter → usecase → domain`。`internal/contracts` 从 OpenAPI 生成；domain 无传输/DB/身份依赖。CLI 只调用 bootstrap.Core；Web 装配 install、业务 Repository 与按安装 profile 初始化的平台身份；桌面装配 bootstrap/local 的 SQLite、笔记 Repository 与 filelocal 本地附件，不引入平台模块。当前开发基座见 [ADR-0017](../adr/ADR-0017-developer-kit-business-backup.md)，下方保留历史增量的决策来由。

数据库采用 [ADR-0024](../adr/ADR-0024-pre1-migration-squash.md) 的 core/platform/module.notes 与统一 namespace 账本，0.x 开发库不保证兼容。安装与启动已统一执行 `migrations/runner.Apply`（Catalog 单轨，基线直接定义 `unicore_` 前缀终态），旧 42+4 份 SQL 与旧执行器已删除；写前拒绝矩阵见 [ADR-0025](../adr/ADR-0025-baseline-catalog-semantics.md) 的 R1.0c 补记。顺序由依赖拓扑生成。

```text
React web-ui → AppClient → HTTP adapter → install / platform / settings / notes
                      └→ Wails bridge → local notes / files
CLI / HTTP / Wails → usecase.Executor → domain.Analyze
HTTP / Wails → modules/notes usecase → domain.Note / NoteRepository port → SQL adapter（自包含模块树 internal/modules/notes）
离线 unicore-ops → maintenance → 加密快照 / 新目标恢复（不进入业务 CLI）
```

| 模块 | 责任 |
| --- | --- |
| internal/domain / usecase | 文本分析、共享实体基座、Execute 用例、context 与 DTO 映射；笔记业务位于自包含模块树 internal/modules/notes（domain/usecase/storage/desktop） |
| internal/install | 安装状态/凭据/恢复、DB 配置加密、按 profile 装配 |
| internal/platform | Argon2id、会话、权限策略、限流/验证码、operation 目录与数据范围解析、identity ports |
| internal/settings | Definition 注册、类型/范围校验与持久化 port |
| internal/mailcontent / audit | 受限邮件内容、变量转义 / 服务端审计元数据 context |
| internal/secret | AES-256-GCM 与受限密钥/原子配置文件 |
| adapter/storage/sqlstore | 无驱动/身份依赖的 SQL、迁移、设置与审计基础 |
| adapter/storage/platformsql | 平台身份 SQL 实现 |
| adapter/storage/sqlite / webdb | 桌面只 SQLite；Web 组合所有 DB 驱动 |
| modules/notes/storage/notessql | 笔记身份域、版本冲突与事务审计 |
| bootstrap/local | 桌面自动 SQLite、业务迁移、进程锁、profile 校验，不 import platform |
| cmd/ops / internal/maintenance | 停服锁边界的离线加密备份、校验和新目标恢复 |
| packages/contracts / sdk / web-ui | 唯一契约源、双 transport、共享界面 |

## 安装与迁移

`UNINITIALIZED → INSTALLING → INSTALLED`，失败为 INSTALL_FAILED。私有 data dir 使用跨平台 flock；token 首次由文件/环境提供；不提供匿名凭据轮换 API，需服务器所有者停服更换私有文件。准备操作先持久化 intent；确认空库或显式清空目标成功、保存 schema ownership 后才迁移。非空库必须独立勾选和精确库名确认，其他实例数据库始终拒绝，失败重试不能绕过此检查。DB 的 install_state 与默认设置/管理员同一事务提交。重启恢复以唯一 DB 安装标记和实例 ID 为依据；profile 与实例不匹配拒绝接管。INSTALLED 后数据库或标记缺失在迁移前拒绝，不回到安装状态。结构化连接字段、默认 MySQL、自动 origin 和清空边界见 [ADR-0013](../adr/ADR-0013-installation-experience.md)。

SQLite 使用 WAL、5 秒 busy timeout、单连接；PostgreSQL/MySQL 使用 bounded pool。分方言迁移嵌入二进制，版本 checksum 不可修改。SQLite/PostgreSQL DDL 事务；MySQL DDL 隐式提交，采用幂等 SQL，完全成功再记录版本。只创建本 profile 所需表；不自动回滚或 drop 数据。M2b 平台新增 0003 的 account_tokens/mail_jobs，M2a 迁移 checksum 不变，单机/桌面停留 framework。此为历史 M2b 边界；当前离线工具见 ADR-0017。

SQLite adapter 统一将文件路径绝对化并生成空 authority、正确转义的 file URI；Windows 盘符保留在路径中，避免 file://C:/ 被解析成主机名。Windows 普通桌面启动失败使用原生对话框报告，无 schema 或存量数据迁移。CI 在 Windows 原生 runner 实际打开 Wails、读取渲染内容并重启同一隔离数据目录，再验证失败提示；脚本入口为 scripts/test-windows-startup.ps1，结果以当前CI与目标系统执行为准。

## 认证与 API

公开 bootstrap 仅返回脱敏基础信息；安装 token 不暴露。平台 bootstrap 只对有效 session 回传用户/权限与 CSRF token。服务器 session token 仅哈希入库，Cookie 为 HttpOnly/SameSite；Secure 根据受验证的 base_url 决定。写操作校验 same-origin 和会话派生 CSRF。API 权限见 [permissions](../api/permissions.md)。改变用户角色/禁用使旧 session 失效，最后超管规则在锁安装标记的事务内检查。登录按真实连接 IP/账号限流，不信任可伪造的 X-Forwarded-For；反代应另有边缘限流。

未知/不适用 API 返回 JSON 错误，绝不 SPA fallback。未安装业务页跳转 /install；安装后 /install 回到首页。默认后台 /admin，设置更新后旧默认路径 404，新路径承载独立管理员 SPA，API 使用固定 admin 前缀且权限不变。APP_ADMIN_PATH 可作恢复覆盖。

文本 Execute 平台需登录，其他形态直接调用相同 Core；最多 65,536 UTF-8 字节。词是 Unicode 空白分隔，行计数规范化 CRLF/CR，摘要基于原始字节。输入不写 DB/日志。HTTP body 有大小限制、拒绝未知字段与尾随 JSON。

## 界面与扩展

HttpTransport 管理 cookie/CSRF 与 WebClient；页面不直接 fetch。WailsTransport 提供 bootstrap/execute/设备级外观/notes，没有 Web 身份/安装接口。SessionBoundary 按会话代际隔离 Query cache/组件状态，SDK epoch 拒绝旧响应，多标签页同步失效；routes.ts 登记元数据、router.tsx 以 TanStack Router 代码式路由树挂载页面（Web history 导航、桌面 hash、管理端动态 basepath），canAccess 在壳层门禁裁剪；packages/form/src/form.tsx 的 RHF 表单经 constraintsToZod 契约校验处理提交错误。TanStack Query 管理状态；DashboardWidgetRegistry 以唯一 id 扩展业务首页。工作台概览为默认首页，不再提供重复平台仪表盘；操作与投递记录通过独立系统日志页读取真实数据。

平台主题只存在当前客户端 localStorage，不读取/保存全局默认主题；普通用户只渲染本地外观卡片。单机/桌面的本地默认主题仍在设置注册表，设备偏好优先。设置使用共享可键盘操作的单层 Tabs，品牌图片使用三张并列卡片，外观卡片合并到设置、兼容旧 #settings 地址；主标签由 #site?tab=… 保留；按当前分组构造 PATCH，跨标签保留表单/图片预览草稿。UI 路由在桌面端以 hash history 复用，Web 使用 history 导航；/install、可配置后台入口由服务器处理，深链依赖既有 SPA fallback。light/dark/system 与 375px 浏览器测试，表格可横向滚动但页面不溢出。

桌面入口 `desktop || bindings`；绑定生成用编译期标记跳过真实用户存储。代码不使用环境变量来绕过该边界。CLI、Core 与桌面依赖隔离在 scripts/check-boundaries 中按实际 Go 依赖图验证。

Web 退出由 `internal/lifecycle.ServeHTTP` 先等待在途 HTTP 请求排空（默认5秒，可配置上限），再由组合根等待 worker 结束并关闭存储；超时关闭连接，handler 需响应 context。监听失败与退出错误向 main 返回，避免 os.Exit 跳过组合根清理。配置、日志、回环指标与契约文档端点见 [运行基座](../02-standards/runtime.md)，实现范围和验证边界见 [支持范围](../support.md)。runtime 的历史 stage 标签不构成成熟度证明。

## 邮件与账号流程

internal/platform/Accounts 编排独立注册/邮箱验证策略、后缀与黑名单、验证码/限流、注册与令牌；无需验证时事务创建 active 普通用户且不产生邮件任务；mailer 定义 Sender/队列 port，adapter/mail 实现 SMTP，platformsql 实现账号与投递事务。仅 Web 平台装配，服务进程每秒最多认领 8 个到期任务（账号邮件优先于事件通知，并发投递上限 4、每渠道串行），结构化失败码与取消原因见事件通知手册；桌面/CLI 不导入 SMTP 或队列模块。

设置注册表声明 Sensitive，SecretStore 用原实例密钥 AES-GCM 加密；API 敏感值始终为空并返回 configured，空输入保留，clear:true 显式清除。SMTP 测试记录绑定主机/端口/TLS/发件人/用户名及随机密文版本，避免保存 SMTP 密码的快速哈希。更改配置会使测试记录不匹配；已开启的邮件流程须先关闭再更换配置。

注册事务固定创建普通用户；邮箱验证关闭时直接 active，开启时创建 pending 用户、verify 凭据与加密邮件，完成验证后 active。用户名和邮箱在本身份域内归一化判重，重复返回 ACCOUNT_EXISTS/409 与字段提示，数据库唯一约束拦截并发冲突，不伪报成功或覆盖原账号。重发/重置申请对未知、禁用、已存在账号返回相同成功；重发会吊销同用途旧令牌。验证 30 分钟，重置 15 分钟；完成时锁安装标记并原子消费，禁止跨用途/过期/重放。重置撤销全部会话和账号令牌；登录创建会话在事务内重新比对已验证密码哈希，防止并发旧密码登录越过改密。

队列 60 秒租约、单次 10 秒超时、最多 5 次尝试，失败间隔 10/20/40/80 秒，超时/终止/成功清除加密载荷；脱敏任务元信息保留最多 7 天。崩溃后可重领租约，SMTP 接受后进程崩溃可能重复投递，因此只承诺至少一次；账号令牌仍只可消费一次。测试发送直接等待 SMTP DATA 确认，不将入队视为发送成功。

邮件链接的 token 放 URL fragment，页面初次捕获后立刻移除，提交用 JSON POST；无自动 GET 消费，无 token 日志，API no-store。TLS 校验使用系统根证书并要求 TLS1.2+；STARTTLS 缺失即失败，plain 只允许 loopback。外部服务商投递率/垃圾邮件判定不属于本机 SMTP 协议验收。

## M2c 设计和六位码增量

[ADR-0005](../adr/ADR-0005-design-email-codes.md) 定义统一设计编译链与挑战事务。tokens.json → CSS/嵌入 JSON → React/Go 邮件/图形验证码/原生窗口；identity.json → Resvg → 网站/原生/邮件同源图标。M2b 长链接保留兼容，新 UI 走 /auth/email/*；平台迁移增加 0004，framework-only 形态不引入 email_challenges。邮箱登录开启需测试 SMTP，session 与码消费同事务提交。

## 平台角色与权限目录

当前身份与授权以 [ADR-0037](../adr/ADR-0037-unified-user-identity.md) 和 [角色需求](../00-product/feature-roles.md) 为准：统一 users/user_roles/session/account 安全存储，用户与管理工作台共用账号；角色可以跨工作台组合业务与管理权限，多角色各类授权分别取并集。前端隐藏不构成权限控制，服务端始终校验契约、权限点、operation grant、超级管理员保留策略和 CSRF。角色变更仅超管执行，事务重查身份与权限，保护最后启用及最后有本地密码超管。角色/状态/密码变化撤销共享会话。

[ADR-0059](../adr/ADR-0059-role-catalog-status-and-login-methods.md) 为角色增加编码、说明、排序、状态与创建/更新时间（platform@5），编码跨 realm 唯一、内置编码固定；停用角色保留成员关系但不再贡献权限点、菜单、动作、operation 或数据范围，新分配与 PAT 绑定被拒绝，既有 PAT 与 MCP 主体复核按启用状态失效。用户列表的登录方式由本地密码哈希与企业身份关联推导为 `local_password` / `enterprise_sso`，不是账号来源；部门/状态/登录方式筛选只收窄 users:read 既有范围。岗位管理只呈现既有编码、状态、在岗人数与时间字段，不新增部门所有权或主岗语义。

导航仍采用 ADR-0036 的 surface=user|administrator 区域树，两种 surface 描述工作台而非独立账号域；笔记与业务文件归属为 user，头像使用独立 avatar 文件域。部门、岗位与数据范围面向统一账号。公开注册与 JIT 只能创建 user，外部身份声明不自动授权。非平台形态不装配账号体系。旧双域 ADR 仅保留历史决策背景。

## M3a 企业身份

[ADR-0007](../adr/ADR-0007-oidc-identity.md)：install 仅在平台装配 platform.OIDC + adapter/oidc + platformsql。浏览器用 SDK 发起，返回固定 callback。state/browser 哈希及加密 verifier/nonce/context 持久化五分钟；外部 ID token 只在内存中验证，账号以 issuer/sub 识别。JIT 固定 user，显式绑定需本地密码与企业新鲜认证；提交在安装锁下复核配置、账号和原 session。0006 增加平台两张表，其他组合不变化，最后本地密码超管受保护。

## AI 开发入口

[ADR-0008](../adr/ADR-0008-ai-foundations.md) 将 manifest、AGENTS、文档/Skills 导航和生成漂移检查纳入仓库。OpenAPI 同源生成模型、typed operation、约束表、错误目录与离线文档，实际 Chi 路由比对契约；服务端权限与业务实现仍显式维护。`make docs` 生成，`make test` 检查；任务流程见 [AI 开发工作流](../04-ai/development.md)。

## M3b 实例品牌

[ADR-0009](../adr/ADR-0009-runtime-branding.md) 定义共享 internal/branding、私有规范化 PNG 与 DB 托管引用。管理端使用生成 DTO，通过 AppClient 驱动品牌预览/保存/恢复面板；本地形态使用构建品牌；BrandProvider 覆盖工作台和账号分支。平台公开当前哈希图片；Wails 不装配运行时品牌桥接，无 HTTP 模拟。邮件创建时快照图片字节到加密队列，SMTP CID 和预览同源；存储/清理顺序与恢复边界见 [需求](../00-product/feature-branding.md)。

[ADR-0010](../adr/ADR-0010-settings-edition.md) 补齐 ICP/别名/ICO/内部系统通知队列。授权仍由 license tag 默认关闭；更新以 [ADR-0018](../adr/ADR-0018-signed-updates.md) 取代占位，updater tag 默认通过 Make 开启。internal/updates 隔离 Provider/Cache/Installer ports，adapter/updatechannel 与 updateinstall 分别实现渠道和安全安装，bootstrap/updating 按形态装配；updater 仅编译期启停，关闭时只保留版本号。启用并配置渠道时，进程生命周期内后台检查（启动约 1 分钟后、之后每 6 小时），复用手动检查、签名和缓存，成功/失败尝试均节流，退出取消请求；缓存读取不被慢速渠道阻塞，安装仍须明确确认。HTTP 使用窄 updateport 并独立鉴权，原生 bridge 直接调用。内置日志、私有缓存、签名清单和 helper 原子切换不依赖平台身份模块；CLI 不装配。设置矩阵见 [规范](../00-product/feature-settings.md)。

Web 启动参数、APP_* 环境与可选 YAML/JSON 配置由 internal/config.LoadWeb 统一解析校验（flag > 环境 > 显式文件 > 默认值）；仅显式指定配置路径时读取，数据库和管理员仍由安装向导管理。Web 发行包统一使用 unicore 二进制，help/config generate 与离线 backup/verify/restore 共用入口；前端内嵌，不重复打包静态目录，不进入无数据库的业务 CLI。原生桌面面向用户提供 macOS DMG、Windows 便携 EXE，原有 tar 仍供签名 OTA；下载文件在桌面 manifest.downloads 与总校验和中关联，派生产品沿用品牌源。

版本与交付由 VERSION → scripts/version.mjs → 各端投影，Docker/归档读取相同元数据。Nginx 仅直接处理指纹资源，其余请求交 Go 保持安装/身份/动态品牌边界；详见 [ADR-0011](../adr/ADR-0011-release-deployment.md)。

原生 runner 将桌面结果归档后与同一 main 提交的 Web/CLI 包汇总；release-assets.mjs 检查版本、来源、矩阵和摘要，候选 workflow 为全部归档生成 GitHub 来源证明。CI 安全扫描包含桌面导入包和前端开发依赖。来源证明不替代平台代码签名或 OTA 签名，具体流程与限制见 [发版](../03-runbooks/release.md) 及 [安全政策](../../SECURITY.md)。

## 统一账号与多个工作台

[ADR-0037](../adr/ADR-0037-unified-user-identity.md) 定义统一 users/user_roles 及会话、安全存储。安装创建持 super_admin 角色的账号，角色可叠加，管理员资格由授权决定。HTTP 两种路径选择工作台接口，两端共用 Cookie、凭据和个人资源；无 SQL 表名映射。写事务从统一账号表重查操作者；角色分配与关键操作保留给超管，JIT 只创建默认 user。两工作台共享登录防护和会话失效通知，安全时限及强制 MFA 按实际管理权限选择。管理端改密与登录邮箱修改另按完整已分配角色判断凭据保护，停用管理角色仍受超管保护；该分类通过 User.credentials_protected 返回，不恢复停用角色的访问权限（ADR-0059）。当前未发布分支直接调整新安装结构，不兼容旧双身份账本。

React 的独立可折叠导航、Radix dialog 弹层、头像密码/退出、邮件单页与系统日志由 routes.ts/router.tsx 注册；基础设置保持单层业务 Tabs。后台改名同步地址，OIDC 解除不改变当前域路径。共享 shell 适用于 Web/Wails，身份组件仅平台装配。

全局 MessageProvider 位于 SessionBoundary 外，统一五种语义的顶部短消息（默认 3 秒）。QueryScope MutationCache 处理提交异常，业务成功回调提供语义文案；字段错误/可重试加载状态保留在对应页面。消息挂载点跟随原生 dialog，避免顶层遮挡；无平台身份的形态不渲染账号头像。导航二级图标与缩进由共享 shell 管理。

## 文件存储

[ADR-0015](../adr/ADR-0015-file-storage.md) 与 [ADR-0043](../adr/ADR-0043-business-file-boundaries.md)：blob.Store 隔离字节存储，files 通过 Repository/Factory 管理归属、会话、签名与持久清理。Platform 装配本地/云及治理面；Standalone 两载体由 filelocal 装配本地文件，桌面通过原生桥分片和系统保存对话框。文件四表归 core@1；本地 bytes、分片、元数据和实例密钥整体备份。

## 双入口与本地业务界面

当前账号范围见 [ADR-0037](../adr/ADR-0037-unified-user-identity.md)，独立前端构建沿用 ADR-0016。用户 main.tsx 与管理员 admin.tsx 独立构建，管理页仅由 admin-app.tsx 导入，公共 Workspace 通过注入复用。Go 按 admin.path 返回 admin.html，非平台返回 404；用户 bootstrap 不公开后台路径。HttpTransport 构造时显式选域，使用契约中的固定 counterpart；所有页面仍通过 AppClient。旧身份请求头被忽略。管理员 auth/account 是管理员身份端点，管理业务继续逐权限校验。

单机/桌面仅业务与本地外观，SettingDefinition 非平台只允许 appearance，旧站点/品牌记录不再使用。原生品牌由构建源生成；Wails 不再暴露 Branding/UpdateBranding。上传组件与两端 shell 共用，SDK 只提供真实阶段回调。

开发基座与离线维护见 [ADR-0017](../adr/ADR-0017-developer-kit-business-backup.md)：notes usecase/SQL port 共享到 HTTP 与原生桥接，业务账本独立；cmd/ops 在实例锁边界做加密备份和新目标恢复，不进入业务 CLI。

更新没有数据库变更。Tar/GUI 只接受相同迁移级别的签名包，helper 等待 instance.lock、原子交换程序并检查 nonce/version，失败恢复程序。Docker 不修改自身 binary。版本签名与系统签名独立，运行/清理/恢复边界见 [更新手册](../03-runbooks/updates.md)。

## 客户端偏好与双语

[ADR-0019](../adr/ADR-0019-local-preferences-i18n.md)：preferences.ts 白名单管理版本化本地状态与跨标签通知，theme.ts 统一应用生成 tokens、dataset、lang/dir 与系统主题；i18n.ts/locale catalog 只翻译界面文案。Workspace、安装、登录和 Wails 复用 ClientControls 与原生 dialog 抽屉；不在 locale 切换时重建会话、查询缓存或表单。版本气泡仅对有权限的 bootstrap 展示并读取本地更新概览。无 API/数据库迁移，CLI 不受影响。

共享前端结构由 WorkspaceLayout 单独拥有，navigation/header/content/overlays 为内容插槽，几何与偏好属性变体集中在 shell.css；theme.css 是所有 shell 共用的样式入口（Tailwind v4 + 生成令牌映射）。布局、侧栏和内容宽度不再由业务页面各自设置偏移。check:i18n 在 Web/GUI 构建与 CI 中验证翻译来源；工作区与主题控制面板统一 LTR；阅读方向选项已移除，旧 RTL 偏好忽略。

## 审计快照与配置化邮件

[ADR-0020](../adr/ADR-0020-audit-mail-templates.md) 定义平台 audit_metadata 追加表与 schema10，保留 audit_logs 的历史记录；真实连接/身份/操作目标通过服务端 context 传给存储，参数绑定和固定排序支持查询、分页与有上限的 CSV。mail.template.* 在 SettingDefinition 注册，只通过管理员专用 API 校验/保存。独立 mailcontent 统一变量与受限 HTML，mailer 使预览、六位码、通知和测试一致；新邮件入队时快照，不读取未保存草稿。以上都不进入单机/桌面/CLI 组合。

## 业务实体与公告

[ADR-0021](../adr/ADR-0021-business-entities-announcements.md) 统一嵌入式 BaseEntity、软删除/版本及实体/DTO 映射，完整分层示例为公告模块。当前公告/接收人/首次阅读结构已在 Catalog `platform@1` 基线，站内信、任务登记与头像引用均在 `platform@1`；旧轨 0011/0015 不是当前执行入口。用户在顶部铃铛查看；未读统计、接收资格与有效期在 SQL 分页前校验。公告仅平台装配，admin/user 固定接口与最小用户投影，写事务重查管理员，安全 Markdown/HTML 通过渲染 port 接入。规范与例外见 [backend.md](../02-standards/backend.md)。

`internal/realtime` 为当前进程提供 SSE 用户通知；公告事务落库站内信后通知客户端重新查询。无持久事件重放或跨实例总线，站内信与公告阅读分别保存，查询按原公告当前可见性过滤。连接建立及推送/心跳前复核会话与强制两步验证，详情和写入仍单独鉴权。`internal/scheduler` 使用 robfig/cron 管理代码注册任务，数据库保存启停与运行摘要；默认 mail.queue、files.cleanup、announcements.refresh，管理接口只提供查询、启停和触发，不提供任意脚本或分布式调度。详见 [公告](../03-runbooks/announcements.md) 与 [管理工具](../03-runbooks/admin-tools.md)。

持久上传会话采用 blob.Multipart / PartReceiver，files 编排权威分片与安全发布，filesql 持久化不可变几何；长流不持有全局锁，确认复核删除状态。上传会话在 core@1，共享 SDK/FileUploadDialog，见 ADR-0022 与 ADR-0043。

Web 安装完成还写入私有 install.lock，配置中的 lock_version 区分历史无锁版本与明确删锁。只有启动边界检测到已启用锁的已安装实例缺锁，才转为带私有原库归属证明的重装 intent；新凭据、原库显式清空确认及别站/未知库拒绝均由后端执行，见 [ADR-0028](../adr/ADR-0028-explicit-installation-unlock.md)。框架表固定 unicore_，派生身份不参与数据库命名，兼容重命名见 [ADR-0029](../adr/ADR-0029-fixed-framework-table-prefix.md)。

## 个人中心与会话安全

[ADR-0031](../adr/ADR-0031-personal-center-security.md) 在 platform.Personal 与 platformsql 增加本人资料、邮箱换绑、验证器与设备事务；共享 UI/SDK 只调用契约 operation。SQL Session 统一拦截尚未完成 TOTP 的登录，密码/邮件/OIDC 均不能绕过；bootstrap 只给受限挑战状态和 CSRF。安装锁事务原子消费计数器/恢复码，邮箱证明绑定原邮箱与同一会话，审计不含秘密。当前结构在 `platform@1` 基线并包含头像 file_id 引用；`platform@2` 为 MySQL 个人安全表的账号、会话与邮箱验证关联键显式对齐排序规则，保留旧数据及用户名/邮箱比较语义，SQLite/PostgreSQL 对应版本不改结构或数据；个人资料通过同身份域文件服务校验所有权并返回短期访问 URL，不能持久化外部 URL。单机/桌面不装配身份。

管理员工作台 `GET /admin/dashboard` 由 admin:access + superAdmin 保护，SQL 事务内聚合账号、审计及安全关注，返回 UTC 7/30/90 日趋势、高频操作和有界明细；受限管理员不调用全站接口。个人/本地首页经 `notesOverview`（HTTP）或 `NotesOverview`（Wails）只读聚合本人/local 未删除笔记，最近编辑按版本与时间去重，不扩大部门范围。管理首页独立装配于 admin-app，以 KPI 和筛选明细呈现治理数据，下方呈现应用 API 小时请求趋势和含机器架构的程序状态两卡，明细右侧呈现主机资源卡；通用首页负责外壳、授权入口和扩展装配；Platform 超级管理员与 Standalone 在独立资源行与明细侧栏复用同一份 `AppClient.monitorSnapshot()`，平台经授权管理 API、单机 Web 经回环 HTTP、桌面经原生桥读取。仅管理端加载完整监控页面；可裁剪的 `modules/notes/overview.tsx` 独立承载本人/本地笔记 Demo，以继续工作卡片、快捷筛选和近期更新取代个人趋势图，关闭 Notes 时不生成该 chunk。近期更新经已有 `listNotes(view=mine)` 独立订阅最新 5 篇笔记，不受明细筛选影响，不伪造编辑历史。页面经 AppClient/Query 呈现，WorkspaceLayout 统一提供概览画布，失败不使用样例数据兜底。用户与文件 XLSX 由 HTTP adapter 用 excelize 处理有界工作簿，SDK 负责带会话/CSRF 的二进制下载或 multipart 导入。列可见性复用设备偏好；Platform 的独立 403 与 404 区分已登记页面权限和未知地址；Standalone 未提供的页面统一为 404，不显示管理员权限提示。在线 API 文档以本地打包的 Swagger UI 读取受配置开关控制的 `/openapi.json`，离线生成参考继续保留。

## 事件通知

[ADR-0062](../adr/ADR-0062-module-event-delivery.md) 定义可选的 `Notifier.Emit/EmitTx`。模块声明 `Inbox: true` 时同一事件同时登记站内类型；使用现有收件箱唯一键控制首次入队，平台通过组合根注入接收账号解析与外发任务写入，单机只接受 `local`。普通消息查询在计数前排除公告副本，不改变正式回执。渠道任务仅在目的地指纹匹配时发出。

平台设置通过专用管理员 API 管理通知渠道、纯文本模板和用户邮件/管理员邮件/管理员渠道事件矩阵。`notifycontent` 定义纯规则，`mailer.Plan` 生成邮件/渠道消息，`platformsql` 在身份业务事务内快照并加密写入既有 mail_jobs。共享 worker 按租约重试，`adapter/notify` 实现 DNS 固定、公网 HTTPS、WeCom 响应校验与 HMAC webhook；发送不在数据库事务中进行。无新表、无 schema 升级；默认关闭自动事件通知，其他 profile 不装配。边界、事件目录及扩展协议见 [事件通知](../03-runbooks/notifications.md)。


Web 发行入口另提供 `internal/webmanage` 终端运维适配器，通过配置解析、既有 SQL repository 与实例密钥执行离线恢复，并在 Linux 生成 systemd unit。它不进入业务 CLI 或桌面；服务生命周期仍交给 systemd/Docker，程序不实现第二套后台守护器。OS owner 恢复边界与实例锁见 [ADR-0032](../adr/ADR-0032-web-management.md)。

账号/部门/岗位聚合以 platform@6 的整数 version 做管理更新 CAS。安装锁事务序列化授权复核、源版本校验、写入、实际可登录恢复超管校验、会话撤销与审计；事务失败整体回滚。恢复口径包含部门祖先状态，普通部门权限不能间接禁用超管。读取账号可返回归属名称，不等于目录授权；实际权限说明在双读取权限、operation 与账号范围内用服务端角色及 NavigationFor 投影生成，不改变 PAT 主体。见 [ADR-0060](../adr/ADR-0060-identity-governance-recovery-and-revisions.md)。
