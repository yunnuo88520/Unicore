<!-- Author: yunnuo <ymz@ebox.vip> -->
# 功能适用性清单

本清单按功能领域盘点现有功能在三种产品形态（Platform / Standalone / CLI）下的实际支持情况，是产品形态矩阵的功能级细则。形态定义、状态语义与硬边界见 [产品形态与能力边界规范](product-forms.md)；呈现与访问规则见 [功能呈现与访问规范](feature-presentation.md)。功能归属变化时先更新本清单并按 [功能分类模板](feature-proposal-template.md) 声明。

标记语义（已实现/条件支持/受限/不装配/不适用/待决策）见 [形态规范第 2 节](product-forms.md#2-能力状态语义)。Standalone 列覆盖 Web 与 GUI 两个载体，载体差异以 ¹² 脚注标注（¹ = 仅 Standalone Web 载体，² = 仅 Standalone GUI 载体，¹² = 两载体同此差异），允许差异清单见 [形态规范第 5 节](product-forms.md#5-载体层允许的差异)。

派生项目的 [module:create](../product/first-feature.md) 是开发工具，不随产品运行。按需生成的身份卡仅用于 Platform，读取已登录且持有对应权限和 API 授权的当前账号，不增加业务持久化。Standalone 两载体和 CLI 不装配该业务。

## A. 身份与访问治理（Platform 专属）

装配省略点：`internal/install/manager.go` attach 仅在 web-platform 创建 identity/Accounts/OIDC/mailer；策略层对非平台形态的会话请求一律 404（`internal/adapter/http/policy.go`）。这里的“不装配”指治理服务和入口，不指物理表不存在：当前 Catalog 的三个 UI profile 均包含 platform，platform 包含 ADR-0042 整合后的 @1 终态基线（含收件箱 actions、角色版本列与 MCP 治理/OAuth 存储），并追加 @2 统一 MySQL 个人安全关联键排序规则、@3 收件箱去重键编码、@4 部门档案/状态列、@5 角色目录档案/状态列与 @6 账号/部门/岗位并发版本列；Standalone 同步迁移但不装配身份治理，CLI 无数据库。数据库隔离另行决策，见 [ADR-0046](../adr/ADR-0046-credential-delegation-role-concurrency.md)。

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 登录认证（密码/邮箱验证码/MFA/验证码） | 已实现（用户与管理员登录、注册和找回密码共用随主题变化的认证背景与表单布局，右上只提供语言切换，统一账号与共享会话；MySQL 个人安全关联键由 platform@2 显式统一排序规则，保留旧数据） | 不装配 | 不装配 | unicore_sessions 等 | `internal/platform/service.go`、`internal/platform/security.go`、`migrations/platform/mysql/0002_personal_key_collations.sql`、`packages/web-ui/src/pages/auth.tsx` |
| 注册 / 找回密码 / 邮箱验证 | 已实现，默认关闭，依赖 SMTP 测试通过；找回密码分为输入邮箱和验证码重置两步 | 不装配 | 不装配 | unicore_account_tokens | `internal/platform/accounts.go`、`packages/web-ui/src/pages/auth.tsx` |
| OIDC 企业登录与账号绑定 | 已实现，默认关闭；实际连接 IP 拒绝私网/元数据，显式回环 Issuer 仅允许同字面 IP 的本机端点，HTTPS 还须匹配有效端口 | 不装配 | 不装配 | unicore_oidc_flows | `internal/platform/oidc.go`、[OIDC 需求](feature-oidc.md) |
| 用户管理（含 XLSX 导入导出） | 已实现，users:*；列表突出账号/归属/角色/状态，手机合并组织摘要；角色与岗位为可搜索多选下拉；支持组合筛选面板、当前页多选及逐账号 CAS 的批量启停/部门/岗位调整，逐项结果不自动重试；详情按需加载权限诊断；XLSX 操作集中在“更多操作”，导出复用全部筛选与既有列 | 不装配 | 不装配 | unicore_users | `internal/adapter/http/accounts.go`、`internal/adapter/http/xlsx.go`、`packages/web-ui/src/pages/admin/users.tsx`、[ADR-0059](../adr/ADR-0059-role-catalog-status-and-login-methods.md) |
| 管理员账号管理 | 已实现，保护实际可登录的超管及本地密码恢复入口 | 不装配 | 不装配 | unicore_users 与 unicore_user_roles | `internal/platform/roles.go` |
| 管理端凭据委派 | 已实现：users:credentials:write 独立范围，邮箱另需 users:update 范围；完整管理目标（含停用的管理角色）仅超管，PAT 禁止，旧角色不自动授予 | 不装配 | 不装配 | 复用 unicore_users 与安全状态表 | `internal/adapter/storage/platformsql/repository.go`、[ADR-0046](../adr/ADR-0046-credential-delegation-role-concurrency.md) |
| 角色与操作级授权（RBAC） | 已实现：基础资料（含可编辑名称及数据范围下拉）与独立授权抽屉分开保存 + 支持搜索/半选/展开折叠的菜单树 + 完整高级 API 选择器 + 显式撤销；更新强制 version CAS，内置 user 可改显示名称与数据范围（治理决策，编码/启停仍保护）；模块可声明预置角色并按“只补缺失”幂等种子（永不改写既有角色）；角色目录含编码/说明/排序/状态/时间与成员数，停用立即停止权限投影并撤销成员会话，不能新分配或绑定 PAT，超管可直接移除既有停用角色 | 不装配 | 不装配 | unicore_roles 等（platform@5 增补目录列） | `internal/platform/roles.go`、`internal/platform/operations.go`、`internal/adapter/storage/platformsql/role_seeds.go`、[角色需求](feature-roles.md)、[ADR-0059](../adr/ADR-0059-role-catalog-status-and-login-methods.md)、[ADR-0064](../adr/ADR-0064-module-preset-roles-and-user-data-scope.md)、[权限契约](../api/permissions.md) |
| 菜单与导航授权 | 已实现：共享导航树 CAS + 菜单节点角色补丁（导航 version/expected_role_ids，实际改变角色也递增其版本）；停用模块后保留既有菜单绑定及授权，其他菜单仍可保存；允许显示是配置意图，提示当前账号实际侧栏及多个失败条件；超管默认访问不绕过 surface/隐藏禁用祖先 | 不装配（导航由客户端默认树生成） | 不适用 | unicore_navigation_state | `internal/platform/navigation.go`、`internal/adapter/storage/platformsql/navigation.go`、`packages/web-ui/src/navigation.ts` |
| 部门治理与数据范围 | 已实现：组织树 + 编码、账号关联负责人（键盘搜索/分页选择、旧姓名兼容、当前客户端账号变更后刷新展示）、备注、状态与子树成员计数；部门单选支持按名称或编码搜索、展开层级和路径回显；停用部门级联禁止新分配并撤销子树会话/API 凭据；权限特定五值范围、显式部门 ID（含空部门）、事务读写交集及源/目标转移校验，PAT 单角色 | 不装配部门治理 | 不装配 | unicore_departments（platform@4 档案、@7 负责人账号引用） | `internal/adapter/storage/platformsql/departments.go`、`internal/platform/datascope.go`、[ADR-0058](../adr/ADR-0058-department-profile-status.md)、[ADR-0061](../adr/ADR-0061-department-leader-account.md) |
| 岗位管理 | 已实现（组织人事岗位，非内容帖子）：编码/名称/在岗人数/排序/状态/创建时间/说明，搜索、状态筛选与行内启停；不新增部门所有权、主岗或有效期 | 不装配 | 不装配 | unicore_posts | `internal/adapter/http/posts.go`、[ADR-0059](../adr/ADR-0059-role-catalog-status-and-login-methods.md) |
| 数据字典 | 已实现（加宽可搜索目录并集中类型操作、字典项抽屉与分页、直接行操作、启停/批量操作/排序、修订前置校验；用户端仅返回启用项；共享消费组件 useDictionaryOptions/DictionarySelect，profile 门控，仅 Platform 页面挂载） | 不装配 | 不装配 | unicore_dict_types | `internal/adapter/http/dictionaries.go`、`packages/web-ui/src/dictionaries.tsx` |
| 个人中心（资料/换邮箱/TOTP/会话设备，账号菜单弹窗承载） | 已实现，双域各自 19 operation | 不装配 | 不装配 | unicore_personal_accounts | `internal/platform/personal.go`、[个人中心](../03-runbooks/personal-center.md) |
| 人机验证（Turnstile/腾讯/阿里） | 已实现，设置门控 | 不装配 | 不装配 | security.human_check_* | `internal/platform/humancheck.go` |
| 登录防护（IP 封禁/会话策略/强制 2FA） | 已实现：会话有效期、用户/管理员空闲时限及管理员绝对上限默认均为 24 小时；超管在账户安全配置，保留旧实例显式值 | 不装配 | 不装配 | settings security.* | `internal/platform/login_guard.go`、`internal/platform/service.go` |

客户端 JWT / Refresh Token 与个人 API 令牌：Platform 已实现；Standalone / CLI 不装配。持久化为 platform@1 的 unicore_api_credentials、unicore_api_refresh_tokens、unicore_api_token_keys；个人中心弹窗的访问令牌分区管理单角色令牌，支持固定有效期、永久、备注、续期、作废和删除，以及当前页多选批量作废/删除、逐项结果与失败保留；超级管理员管理全部令牌并可代用户签发；创建时先输入用户名或邮箱搜索，空搜索不枚举用户，选择后才加载绑定角色。客户端认证与刷新走独立 API，见 [API 认证](../product/api-authentication.md) 与 [ADR-0044](../adr/ADR-0044-role-bound-personal-tokens.md)。

## B. 通知与消息（外部渠道仅 Platform）

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| SMTP 邮件投递（持久队列/重试） | 已实现 | 不装配（mail.queue 任务注册但 Mailer 为 nil 空转） | 不装配 | unicore_mail_jobs | `internal/mailer/mailer.go`、`cmd/server/main.go` |
| 邮件模板（5 用途富文本） | 已实现 | 不装配 | 不装配 | settings mail.template.* | `internal/mailcontent/template.go` |
| 事件通知（14 个内置事件，可登记业务事件；邮件/企业微信/Webhook 独立路由；全部事件通知统一受系统通知总开关控制；原子 outbox 与分区设置保存） | 已实现 | 不装配 | 不装配 | settings notifications.* | `internal/notifycontent/catalog.go`、`internal/adapter/storage/platformsql/notifications.go`、[通知细节](../03-runbooks/notifications.md) |
| 通用通知投递与收件箱 | 已实现（模块事件幂等入队、站内消息搜索与未读筛选、公告去重；无管理员群发 UI） | 已实现（Web coreAccess / 原生 Wails 桥；本地收件人 `local`、持久化、搜索与已读等效，无公告和外发） | 不装配（无数据库；CLI 组合根不含 notify） | unicore_inbox_messages | `internal/notify/event.go`、`internal/adapter/storage/inboxsql/inbox.go`、`internal/adapter/desktop/inbox.go`、`internal/adapter/http/inbox.go` |
| 收件箱实时刷新（Web SSE / GUI Wails） | 已实现（进程内单实例语义） | 已实现（web 载体，本地收件人 `local`，契约声明 web-standalone；GUI 以原生 `inbox.new` 事件刷新，无 HTTP 通道）¹ | 不适用 | 无 | `internal/realtime/hub.go`、`internal/adapter/http/events.go` |
| 通知默认详情入口、呈现与独立操作 | 已实现（UI 模块按类型登记只读目标与可选状态/图标/文案，用户域与管理员域共用；单页签隐藏切换条；目标资源继续鉴权） | 已实现（Web / 原生桥共用呈现扩展、消息激活与独立按钮；无目标时展开正文，单页签直接展示列表） | 不适用（无 UI） | 复用收件箱记录，无新增字段或迁移 | `packages/web-ui/src/module-registry.ts`、`packages/web-ui/src/announcement-center.tsx`、[接入说明](../product/notifications.md#消息入口与场景操作) |

## C. 内容运营（Platform 专属）

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 产品首页（`/home`） | 已实现，默认开启；访客与已登录账号均可访问，根路径按登录状态分流，支持切换产品形态介绍和复制快速开始命令 | 不装配 | 不适用 | settings site.home_enabled | `packages/web-ui/src/pages/home.tsx`、`App.tsx` |
| 公告管理（草稿/定时/受众/预览/发布确认/启停/受众阅读统计） | 已实现 | 不装配 | 不装配 | unicore_platform_announcements | `internal/usecase/announcements.go`、[公告手册](../03-runbooks/announcements.md) |
| 公告安全渲染（受限 Markdown/HTML） | 已实现 | 不装配 | 不装配 | 无 | `internal/adapter/content/announcement.go` |

## D. 业务文件与平台存储治理

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 文件服务（上传/下载/签名访问/清理） | 已实现，支持本地及云位置；物理对象键统一由服务端生成（`objects/{目录}/{年}/{月}/{随机ID}.{扩展名}`，业务相对目录受白名单与穿越清洗约束），服务端异步迁移任务（暂停/恢复/取消/失败重试，仅平台），任务终态写入创建者通知中心并保留最近 20 条历史记录；失败数按当前逐文件失败记录统计，重复失败不累加 | 已实现：固定本地位置，Web/原生桥等效 | 不装配 | core 的文件六表（含迁移任务与失败明细）+ blob | `internal/files/service.go`、`internal/files/migration.go`、`internal/files/worker.go`、`internal/bootstrap/filelocal/service.go`、[ADR-0043](../adr/ADR-0043-business-file-boundaries.md) |
| 平台文件治理 | 已实现：超级管理员全实例目录、用途/类型/位置筛选、内联预览（安全 MIME 白名单）、详情审计、引用保护删除；一级菜单位于监控与 AI 之间 | 不装配 | 不装配 | 复用文件元数据和位置，无新增表 | `internal/files/catalog.go`、`packages/web-ui/src/pages/admin/files/`、[ADR-0051](../adr/ADR-0051-platform-file-governance.md) |
| 分片断点续传 | 已实现 | 已实现：本地分片与重启续传，原生桥支持与 Web 相同的 5–64 MiB 分片策略 | 不装配 | unicore_file_upload_sessions | `internal/files/multipart.go`、`internal/adapter/desktop/files.go` |
| 对象存储位置管理（local/minio/s3/oss/cos） | 已实现 | 不装配 | 不装配 | unicore_storage_locations | `internal/blob/store.go`、`internal/adapter/blobcloud/` |
| 品牌图片资源（logo/favicon/accent） | 已实现：Logo 最大 500 KB，按解码内存预算接收高分辨率图片并等比规范化，错误区分格式/文件大小/解码容量；高度 32px、宽度自适应至 120px 的 Logo + 单行省略名称或独立字标，字标与版本纵向间距 8px、版本左内边距 2px、收起按钮固定于 Header 右上角；折叠时仅方形站点图标或名称首字居中、顶栏展开；真实组件预览 | 不装配运行时品牌：使用构建期品牌与共享侧栏布局 | 不适用 | branding.*（含 display_mode）+ 对象命名空间 | `internal/branding/service.go` |
| 业务附件（如笔记附件 file_id 校验） | 已实现：笔记内直接上传/选择，按 notes 权限，服务端校验归属 | 已实现：两载体上传、下载、ready/归属校验 | 不装配 | file_id 随业务表，元数据在 core | `internal/files/attachment.go`、`internal/adapter/http/notes.go`、`internal/modules/notes/desktop/notes.go` |

## E. 安装、设置与运维

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 声明式装配形态（载体/发行工具） | 已实现：声明 Web allowlist，服务端启动与安装校验 | 已实现：声明 Web/GUI 载体，业务等效；单 Web 固定选择 | 已实现：声明独立 CLI 是否交付，不增加持久化 | product.identity.json；无数据库变更 | `scripts/product-identity.mjs`、`internal/runtime/profile.go`、[ADR-0067](../adr/ADR-0067-declared-application-profiles.md) |
| 安装向导 | 已实现（含管理员种子、profile 固化、可选证书与主机名校验，完成安装单独设置初始化时限） | 已实现：web 向导无账号步骤¹；desktop 自动初始化² | 不装配 | installation.json + unicore_install_state | `internal/install/manager.go`、`internal/bootstrap/local/local.go`、[安装规范](feature-installation.md) |
| 基础设置 | 已实现：实例设置，仅管理端；模块描述符注册业务分组并自动呈现 | 不提供实例设置，外观仅设备偏好 | 不装配 | unicore_system_settings | `internal/settings/service.go`、[设置需求](feature-settings.md) |
| 维护模式 | 已实现（应用内 + 离线开关） | 不装配（设置组不可见） | 不适用（运维命令面向平台实例） | maintenance.* | `internal/settings/service.go`、`internal/webmanage/instance.go` |
| 定时任务管理 | 已实现（内置任务 + 白名单执行器） | 不装配（web 仅 localCron 日志保留¹；desktop 无²） | 不装配 | unicore_scheduled_jobs | `internal/scheduler/scheduler.go`、`cmd/server/main.go` |
| 系统更新 | 条件支持：编译期 updater；管理端（updates:read/apply），配置来源后每 6 小时检查；tar 可更新、Docker 仅检查 | 条件支持：同一编译开关与后台检查；web `/updates` 仅 loopback¹；desktop 原生更新²；关闭时两载体只保留版本号 | 不装配 | 更新缓存（含检查尝试时间）+ 任务状态；日志展开与语言选择不持久化 | `packages/web-ui/src/pages/edition.tsx`、`internal/updates/service.go`、`internal/adapter/http/updates.go`、[更新指南](../product/updates.md) |
| 审计日志 | 已实现（写入 + 元数据 + 查询/导出/流式跟踪） | 受限：仅写 core 审计表，无查询面（D17 已裁决为设计现状） | 不装配 | unicore_audit_logs(+metadata) | `internal/adapter/storage/sqlstore/audit.go`、`internal/adapter/http/logs.go` |
| 管理工作台概览 | 已实现：super_admin 全站账号/新增/事件/安全关注，7/30/90 日范围，安全关注可筛选明细，第二排应用 API 小时请求趋势与程序状态卡（含机器架构）、明细右侧主机资源卡（三项使用率圆环及网络、磁盘 I/O），两排对齐，按操作/账号名搜索和筛选分页明细，操作人使用可读名称，时间左对齐；受限管理员仅已授权入口 | 不装配 | 不适用 | 现有账号与审计表只读聚合，请求计数按小时保存在实例内存 | `internal/adapter/http/dashboard.go`、`internal/adapter/storage/platformsql/dashboard.go`、`internal/observability/request_hours.go` |
| 角色高级 API 目录（无独立页面） | 已实现（roles:read；授权需超管） | 不装配 | 不适用 | 契约派生 | `internal/platform/operations.go` |
| Prometheus 指标 | 条件支持（--monitor-listen） | 条件支持（web 载体 --monitor-listen，仅 loopback；GUI 无指标面）¹ | 不适用 | 内存 | `internal/observability/metrics.go`、`internal/config/config.go` |
| 日志保留策略 | 已实现（logging.retention_days 设置） | 受限：启动时限值¹；desktop 固定保留² | 不适用 | 日志文件 | `internal/settings/logging.go`、`cmd/server/main.go` |

## F. 发行包内运维命令（Web 形态实例运维，非 CLI 形态）

`unicore`（cmd/server 二进制）子命令与独立工具 `unicore-ops`（cmd/ops，源码构建/模板分发）。它们操作**实例数据目录与数据库**，不属于 CLI 产品形态的能力（见 [形态规范第 1 节](product-forms.md#1-三种产品形态)）。

| 功能单元 | 适用实例 | 证据 |
| --- | --- | --- |
| 离线加密备份/校验/恢复（backup/verify/restore） | Platform 与 Standalone 实例（含桌面快照分支）；CLI 形态不装配 | `internal/maintenance/command.go`、[备份指南](../product/backup.md) |
| 服务管理（service/start/stop/restart/logs） | Web 实例（systemd） | `internal/webmanage/service.go` |
| 实例运维（admin 重置密码/sessions revoke/database/site/doctor） | Web 实例；账号类命令限 web-platform 实例 | `internal/webmanage/instance.go` |
| 交互管理菜单（manage）与配置生成（config） | Web 实例 | `internal/webmanage/menu.go`、`internal/config` |

## G. 共享核心（全形态基线）

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 文本分析 Execute | 已实现（会话内） | 已实现（本地开放）¹² | 已实现（`unicore execute`） | 无 | `internal/usecase/execute.go`、`internal/adapter/cli/command.go` |
| Bootstrap 元数据 | 已实现 | 已实现¹² | 不适用（无 HTTP/桥） | 无 | `internal/runtime/profile.go`、`internal/adapter/desktop/bridge.go` |
| 应用帮助与部署链接 | 按链接配置显示 | Web 与桌面按同一规则显示 | 不适用 | 无 | `packages/web-ui/src/shell-tools.tsx`、`scripts/product-identity.mjs` |
| 健康检查 | 已实现 | 已实现¹ | 不适用 | 无 | `internal/adapter/http/policy.go` |
| Notes 业务模块 | 「我的笔记」只列本人；「笔记管理」按标题、作者及状态即时筛选，列显隐使用设备偏好，列表不返回正文或附件；按权限和数据范围预览正文、编辑标题和正文、修改状态、软删除；写入留审计；管理入口仅在管理员工作台业务区；用户工作区只呈现「我的笔记」；FEATURE_NOTES 可裁剪；应用模板由 clean `framework-template` 导出，不含 Notes（框架源码保留 demo） | 已实现（local scope）；两载体同开关¹²，不提供管理页 | 不装配（模块特性关闭） | unicore_example_notes（复用，无迁移） | `internal/modules/notes/`、[业务样板](../03-runbooks/business-example.md)、[ADR-0055](../adr/ADR-0055-clean-application-template-baseline.md) |
| Notes demo 概览（可裁剪示例） | Notes 能力与显式授权下只统计本人，含本期 KPI、继续工作卡片、快捷筛选、最近 5 篇更新及明细；不扩大部门范围 | 已实现，local scope；Web 与 Wails 等效，随 Notes 一并裁剪 | 不适用 | 现有笔记表只读聚合，无迁移 | `internal/modules/notes/storage/notessql/overview.go`、`packages/web-ui/src/modules/notes/overview.tsx` |
| 工作台概览外壳与扩展 | 已实现：双工作台支持 DashboardWidgetRegistry 主区与末尾组件，用户端展示最新公告，复用通知中心详情及回执 | 已实现，两载体共享本地工作台与主区、末尾扩展；有业务内容时采用资源趋势、程序状态、主机资源三卡布局，窄屏堆叠，无业务时聚合双卡居中，独立于 Notes，可在装配时整体省略 | 不适用 | 无新增持久化 | `packages/web-ui/src/pages/overview.tsx`、`packages/web-ui/src/components/overview/shared.tsx`、`packages/web-ui/src/components/overview/standalone-status.tsx`、`packages/web-ui/src/registry.tsx` |
| 可注册业务控制台 | Platform 派生应用可注册独立入口、布局、导航和页面准入；`ConsoleShellProps.workspaces` 与 `WorkspaceSwitcher` 提供会话权限过滤后的 user/admin/custom 工作台切换目标；复用统一会话与既有 API 权限 | 不装配 | 不装配 | 代码注册，无新持久化 | `packages/web-ui/src/console-registry.tsx`、`packages/web-ui/src/workspace-switcher.tsx` |

### 共享设计系统（UI 基础能力，非新增业务）

共享表单在 Platform 两工作台与 Standalone Web/GUI 默认静态顶置标签、红色必填星号，采用 `Label → Hint → Control → Error` 固定反馈槽；失焦/提交校验后修改正确立即清错，新密码强度从挂载起占位。非字段失败与附件/目录读取失败使用共享浮层并保留草稿，明确的验证码错误关联到验证码字段，不在表单顶部插入错误块。沿用既有主体与业务授权，无新增持久化、契约或菜单，CLI 不适用。实现见 `packages/form/src/form.tsx`、`packages/ui/src/input.tsx` 与[表单交互规范](../product/form-interaction.md)。

消息反馈在 Platform 两工作台和 Standalone Web/GUI 使用同一内存队列。Message 与 FloatingError 按模态上下文投递，同类文本去重、默认最多 3 条普通消息，阅读与窗口失焦时暂停计时。字段错误固定占位，恢复操作持续保留，初次加载失败与后台刷新失败分别处理；刷新失败保留列表、概览、资料、详情和草稿，上传状态/错误与并发确认提示预留高度。不同消息纵向追加，相同类型文本去重、相同 id 更新；恢复消息存在时仅显示最新一条，原消息仍在队列中。沿用当前访问主体，无新增权限、接口、设置、菜单或持久化，CLI 不适用。实现见 `packages/ui/src/message.tsx`，选型与校验见 [前端规范](../02-standards/frontend.md#消息与业务内容)。

共享工作区的页面骨架沿用目标页容器宽度，页面淡入不改变浮动批量操作条的视口定位；导航图标注册接受 Lucide 与普通 React SVG 组件。Platform 两工作台与 Standalone Web/GUI 复用这些呈现能力，沿用各自业务授权，无新增持久化或 API，CLI 不适用。

共享路由不向 sessionStorage 持久化滚动位置，跨路径提交复位文档与正文滚动，同页 search 更新保留位置；DrawerContent 的 ReactNode 标题用于可访问名称，兼容既有字符串标题。这些基础行为适用于 Platform 两工作台与 Standalone 两载体，CLI 无 UI，不新增权限、接口、业务持久化或菜单。

共享路由与导航消费当前 UI 模块注册表，在路由树创建时执行模块挂载；Session 代际结束时释放 history 与订阅，目录展开状态随组件重置。共享表单组合调用方 ref，Tooltip 共用应用 Provider；移动导航提供焦点限制与关闭回焦。提示、关闭按钮及监控数字格式跟随应用语言。适用形态与现有业务授权保持一致，无新增持久化、API 或菜单能力。

共享语言目录按需加载，恢复英文偏好的冷启动在目录加载成功或失败后解除启动遮罩，中文零等待；支持模块词典注册与已挂载组件更新；默认导航与完整图标选择器分包，图表依赖独立加载。适用于 Platform 与 Standalone 两载体的既有访问主体，仅使用设备语言偏好，不新增权限、服务端数据或菜单；CLI 无 UI。桌面构建省略 Web 安装、认证与平台管理页面，不改变本地业务。派生开发工具接受多作者署名、标准 HTTPS Git 地址和独立镜像地址，doctor 接受同主版本 pnpm；这些工具属于开发流程。

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 共享原语、独立控件、图表、日历、组合件、浮动选择条与可编辑网格 | 已实现 UI 层（用户/管理员域按既有业务授权接入） | 已实现 UI 层（Web/GUI 共享；不增加平台身份与治理能力） | 不适用（无 UI） | 无新增业务持久化；组件本地状态与现有设备偏好分离 | `packages/ui/src/controls/`、`packages/ui/src/charts/`、`packages/ui/src/calendar/`、`packages/ui/src/composites/`、`packages/ui/src/selection-action-bar.tsx`、`packages/ui/src/data-grid/`、`packages/web-ui/src/components/data-table/`、[UI 参考](../product/ui-components.md) |

这是共享呈现基础能力，不新增 operation、权限点、设置键、数据库表、业务菜单或仪表盘 widget。Agent/Composer/认证/通知/预约等组件名称不代表相应服务已装配；由业务页提供真实数据、SDK 调用与授权。Standalone 两载体仅在开发环境注册 `/ui-preview` 直达路由，默认菜单不显示该页面。预览支持跨类别搜索本地化名称、组件 ID 与实现名，设置示例仅在页面内存保留草稿及已保存值。family 范围以 `packages/web-ui/src/pages/ui-preview/catalog.ts` 显式登记为准，不把变体计为新业务功能或把登记视为视觉验收。

Platform 两工作台与 Standalone 两载体共用紧凑页头（单一页面标题与全局工具同行，无默认面包屑和副标题）、连续的顶栏/正文背景、圆角侧栏与本地菜单筛选，以及工作台 Card/StatCard 的柔和表面变体；不新增外观设置或持久化，CLI 不适用。几何与表面规范见 [设计系统](../02-standards/design-system.md)。

## H. 桌面载体专属（Standalone GUI 实现层）

| 功能单元 | 载体 | 证据 |
| --- | --- | --- |
| Wails 桥设置兼容方法（空列表、拒绝写入） | Standalone(GUI) | `internal/adapter/desktop/bridge.go` |
| macOS DMG 安装包（保留 Finder 拖拽安装布局；从独立镜像副本压缩，避免原工作镜像残留锁阻断转换；压缩后校验完整性） | Standalone(GUI)，macOS 分发载体 | `scripts/desktop-downloads.mjs`、`scripts/release-assets.test.mjs`、[打包验证](../03-runbooks/release.md) |
| 原生签名更新（native 部署） | Standalone(GUI)，需 `updater`；默认不要求 OS 证书，发布者验签必需 | `internal/adapter/desktop/updates.go`、`cmd/desktop/updates_enabled.go` |
| 单实例锁 | Standalone(GUI) | `internal/bootstrap/local/local.go` |
| 窗口关闭后台运行（关闭=隐藏；macOS Dock/菜单栏图标恢复，Windows/Linux 托盘恢复/退出） | Standalone(GUI) | `cmd/desktop/main.go`、`cmd/desktop/tray_enabled.go`、`cmd/desktop/tray_darwin.go`，见 [ADR-0048](../adr/ADR-0048-desktop-close-background-tray.md) |

## I. 运行监控（P0 已实现；P1/P2 规划见 [设计草案](design-runtime-monitor.md)）

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 运行概览（状态/版本/时长/核心健康/最近失败） | 已实现（super_admin，工作台资源行右侧状态卡含单行运行时长、机器架构及八项指标，设独立「运行监控」目录；详细页刷新状态与操作共用紧凑工具栏） | 已实现（`@unicore/web-ui/widgets/standalone` 公开组合、主机资源卡和程序状态卡，显示健康、单行运行时长、机器架构及八项指标，已启用的分区在快照不可用时保留卡位） | 不适用 | 无（拉取式快照） | `internal/monitor/`、`internal/adapter/http/monitor.go` |
| 服务健康（HTTP/数据库/存储/后台任务） | 已实现（HTTP/DB 全量；存储卡、任务卡按装配呈现；任务管理仍在定时任务页） | 仅保留快照能力，不提供服务健康页 | 不适用 | 无 | 同上 + `internal/observability/metrics.go` |
| 资源监控（进程/Go Runtime） | 已实现（Prometheus Go/Process collectors 同源；图表卡片） | 保留采样，不提供进程图表 | 不适用 | 无 | `internal/observability/metrics.go`、`monitor.StdlibRuntime` |
| 运行事件流（环形缓冲 + 事件页；任务事件由调度器源头投递） | 已实现（super_admin「运行事件」页，容量 200 仅内存） | 已实现（保留内存缓冲，不提供事件页） | 不适用 | 无（重启即清） | `internal/monitor/events.go`、`GET /api/v1/admin/monitor/events` |
| 服务健康完整化（连接池上限/等待耗时、存储逐位置手动探活、失败任务运行记录关联） | 已实现 | 无详情页及平台探活入口 | 不适用 | 无 | `internal/monitor/monitor.go`（`ProbeStorage`）、`internal/adapter/http/monitor.go`（存储探活 handler） |

| 宿主机硬件视图（身份/CPU 逐核/内存/Swap/磁盘/负载/网络累计+服务端速率/温度/cgroup 限额，图表卡片 + 会话趋势） | 已实现（gopsutil 只读采样，D20 追记上提 P0；P1 补深度指标） | 默认摘要显示 CPU、逻辑核心、内存及数据盘；另可单独选用 CPU、内存、数据盘、网络和机器信息卡 | 不适用 | 无（拉取式，不落库） | `internal/monitor/host.go`、`packages/web-ui/src/widgets/monitor-charts.tsx`、`packages/web-ui/src/components/overview/standalone-status.tsx` |
| 告警（规则/检测/事件） | 已实现（T4 方案二：superAdmin 规则端点 + 后台检测 + notifycontent 通知，见 [设计 §9.3](design-runtime-monitor.md)） | 已实现（T4 方案二：内置默认规则本地告警，写入运行事件，不发外部通知；Web/GUI 等效） | 不适用（CLI 不装配） | 告警事件=运行事件缓冲（进程内，200 条）；Platform 规则=Settings 基建（`alerts.rules` 内部键）；Standalone 规则=内置常量 | `internal/monitor/alert.go`、`GET/PUT /api/v1/admin/monitor/alert-rules` |
| 本地只读快照接口 | —（走超管接口） | 已实现（`GET /api/v1/monitor`，access local + loopback（Host 与对端本机回环），只读脱敏，D19 随 D3 修订） | 不装配 | 无 | `packages/contracts/openapi.json`（monitorSnapshot） |

完整监控界面仅在 Platform 管理端装配。运行事件对接口最近返回的窗口提供搜索、类型/级别筛选、分页与完整详情；暂停和手动刷新同时作用于快照及事件。Platform 告警规则采用分组字段与上置标签，数据库/任务规则不显示不适用的百分比阈值，读取失败可重试、保存失败保留草稿。无新契约或持久化。

## J. 平台集成（Platform 专属）

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| MCP Server（PAT 只读底座，P1） | 已实现：`/mcp` 固定入口（2026-07-28 基准档，go-sdk v1.8.0），默认关闭；PAT-only 认证、`mcp:access` + operation 显式授权、数据范围沿用、只读阶段门、限流/并发/体积/超时（身份与窗口缓存各限 20,000 项，满容量扫描最短间隔 1 秒）、调用元数据与 CAS 治理 | 不装配（`/mcp` 404，无 MCP 管理菜单） | 不装配 | unicore_mcp_control / capability_policies / calls（platform 基线）+ settings mcp.* | `internal/mcp/`、`internal/adapter/mcp/`、`internal/platform/mcpauth/`、`internal/adapter/storage/platformsql/mcp.go`、[ADR-0047](../adr/ADR-0047-mcp-server.md) |
| MCP 动态客户端注册（P4，部分完成） | 已实现（默认关闭，`mcp.dcr_enabled`）：RFC 7591 子集 `POST /oauth/mcp/register` 仅注册公开 PKCE 客户端，注册即启用并纳入既有治理；按地址限流，发现文档条件公告。原规划的 Resources 与 Prompts 能力未交付，DCR 不能替代 | 不装配 | 不装配 | settings mcp.dcr_enabled | `internal/adapter/mcp/oauth.go`、`internal/platform/mcpoauth/service.go`、[ADR-0047](../adr/ADR-0047-mcp-server.md) |
| MCP 写阶段（P3，部分完成） | 已实现（默认关闭，`mcp.write_enabled`）：write 效果工具执行门、OAuth 令牌 mcp.write 传输预算、destructive 始终关闭、业务错误以 IsError 结果返回；样例写工具 notes.update 声明需本人确认——确认工作流未实现，该类工具当前一律拒绝执行且不进目录；持久幂等、执行状态与未知结果恢复未交付 | 不装配 | 不装配 | settings mcp.write_enabled | `internal/mcp/service.go`、`internal/adapter/mcp/notes.go`、[ADR-0047](../adr/ADR-0047-mcp-server.md) |
| MCP OAuth 授权服务（P2） | 已实现（默认关闭，`mcp.oauth_enabled`）：发现端点（RFC 9728 + AS metadata）、授权码 + PKCE(S256)、单角色同意复用、不透明令牌（仅存摘要）、refresh 一次性轮换 + 同族重放撤销、RFC 7009 撤销、按小时清扫；`ucm_` 令牌与 PAT 同链鉴权，scope 仅 mcp.read/offline_access | 不装配 | 不装配 | unicore_mcp_oauth_clients / grants / codes / tokens（platform 基线）+ settings mcp.oauth_enabled | `internal/platform/mcpoauth/`、`internal/adapter/mcp/oauth.go`、`internal/adapter/storage/platformsql/mcp_oauth.go`、[ADR-0047](../adr/ADR-0047-mcp-server.md) |
| OAuth 客户端管理与个人授权（P2） | 已实现：MCP 管理「OAuth 接入」页（注册/编辑 CAS/启停/密钥轮换/全局撤销，`mcp:clients:read|write`）；同意页 `/authorize`（登录墙原位继续、单角色选择）；个人中心「已授权应用」（本人授权与自撤销），中英双语；个人接口仅浏览器会话，写入另需 CSRF，拒绝 Authorization 头 | 不呈现 | 不装配 | 同上 | `packages/web-ui/src/pages/admin/ai/oauth.tsx`、`packages/web-ui/src/pages/authorize.tsx`、`packages/web-ui/src/account-settings/apps.tsx`、`internal/adapter/http/mcp_oauth.go` |
| MCP 管理三页（接入配置/工具目录/调用记录） | 已实现（super_admin；MCP 管理目录三页，中英双语；接入配置为响应式分组表单，草稿固定编辑快照与 CAS 版本，冲突保留草稿，显式重新加载后复核） | 不呈现 | 不适用 | 无 | `packages/web-ui/src/pages/admin/ai/`、`internal/adapter/http/mcp.go` |
| 能力注册（代码显式注册 + 指纹审查） | 已实现：notes.search/get 只读样例，`FEATURE_NOTES` 裁剪联动 | 不装配 | 不装配 | unicore_mcp_capability_policies | `internal/adapter/mcp/notes.go`、`internal/mcp/registry.go` |

## 已知差距与待决策

以下条目为「当前实现与设计目标可能存在差距」的功能级记录，详情与候选方案见 [待维护者决策清单](pending-decisions.md)：

- D1/D12 已解决：本地业务附件与平台存储治理分离，见 ADR-0043。
- files:* 不再作为默认用户业务权限（Assignable=false），保留文件 API 的显式授权；全局文件治理仅超级管理员可用。头像使用本人账号接口，业务附件使用对应业务授权。
- Standalone(GUI) 文件服务已使用实例 secret.Store；设置仍无敏感值，新增敏感设置前须按 D4 接线。
- 更新兼容性使用 Catalog 世代与完整 SQL 指纹（D5 已解决）；包含迁移的版本需停服备份后人工升级。
- 实例默认外观（appearance.theme）、bootstrap theme 和外观页面已移除（D13）：单机/桌面外观只走设备级偏好，右上角切换不受影响。

共享表单交互在 Platform 与 Standalone 两载体统一提供上置/浮动标签、六格一次性代码（邮箱/短信/动态口令）、普通图形验证码输入与刷新图片、常驻帮助、失焦校验（窗口失焦或页面隐藏时解除错误行等待）、按候选数量选控件、范围/出生日期、双端滑块、自动补全、级联、标签与真实文件进度；实体编辑默认使用固定头尾、正文独立滚动的 FormDrawer 表单模式，字段采用单列、固定上置标签、surface 底色与细边框。数据列表统一为工具栏、单层边框表格与分页，采用默认 14px 正文、13px 深色表头、收敛的选择/操作列与响应式常用动作；直接操作按钮及表头左对齐，三个点菜单及表头右对齐；总数、每页条数与数字页码统一放在表格下方右侧，空列表和单页也保留。用户分页接真实 page_size 并保留 URL，角色与岗位在完整目录上分页，筛选/改条数回到第一页。认证与安装页及共享编辑、上传表单统一使用不透明 surface（浅色纯白），静止状态保留可辨认的边框。Web 安装向导在宽屏使用左侧步骤导航，在窄屏使用顶部进度条。数据库类型可直接比较，输入框统一上置标签，TLS 和端口限宽。仅为 UI 能力，无新增身份、短信服务或业务资料持久化；CLI 不适用。见 [表单交互规范](../product/form-interaction.md)。

| 框架扩展单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 部门业务产物受控下载端口 | 已实现：签发/消费复核主体与资源，私有字节转发及同范围 ZIP；模块实现资源仓储/引用/清理 | 不装配部门治理 | 不装配 | 模块自管，无框架 metadata 迁移 | `internal/files/controlled.go`、[ADR-0052](../adr/ADR-0052-department-resources-controlled-downloads.md) |
| 显式 API 根版本注册 | 已实现，完整契约叶子及共享安全门控 | Web 载体可登记本地业务，desktop 无 HTTP 根；不增加平台身份 | 不适用 | 无 | `internal/adapter/http/api_versions.go`、[ADR-0053](../adr/ADR-0053-explicit-api-version-registration.md) |
| 按 operation 声明 JSON 请求体预算 | 已实现：具名 JSON operation 可声明 1 KiB–4 MiB，通用默认 64 KiB，运行时超限 413 | Web 使用同一传输预算；desktop 原生桥不经过 HTTP，业务字段约束保持等效 | 不适用（无 HTTP server） | 无新增持久化、设置或权限点 | `scripts/contract-artifacts.mjs`、`internal/adapter/http/web.go`、[接口契约](../02-standards/api-contract.md) |
| 工作台落点解析与无权限终态 | 已实现：Bootstrap 按页面及祖先菜单授权解析 `workspace_home`，根路径/已登录登录页及 OIDC 登录成功回调重定向落点；零授权账号进终态（退出/重检/可选产品首页），深链保留带出口的 403；绑定与 2FA 回调先进入个人中心，弹窗保留一次性恢复码 | 不适用（无账号与工作台门禁，共享类型不消费该字段） | 不适用 | 无新表；Bootstrap 契约新增可选 `workspace_home` | `internal/platform/navigation.go`、`internal/adapter/http/web.go`、`packages/web-ui/src/App.tsx`、[ADR-0056](../adr/ADR-0056-workspace-landing-no-access-terminal.md) |

## 独立开发者工具

| 功能单元 | Platform | Standalone | CLI | 持久化 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 独立 API 开发者文档 | 条件支持：默认关闭，启用后公开只读 | Web 条件支持；desktop 无 HTTP 端点 | 不适用 | 无新表；启动定向清理退役页面绑定 | [开发者文档](../product/api-reference.md)、[ADR-0054](../adr/ADR-0054-independent-api-reference.md) |

账号与组织治理完善（Platform）：岗位有成员时阻止删除并提供可聚焦的原因，确认只说明对象与不可撤销后果，并发成员变更仍由服务端拒绝。账号、部门、岗位通过 version 拒绝过期草稿；部门停用与账号变更保护实际可登录的恢复超管。角色/部门/岗位成员入口联通带筛选 URL 的账号编辑，列表与导出共享全部筛选，受限目录只读并保留归属，密码重置提供持续可复制结果，375px 组织选择区限制高度。用户详情默认展示资料；“权限诊断”标签要求用户和角色查看权限及 userAccess API，按需展示角色来源与菜单，技术明细折叠 API 和各权限点范围。Standalone Web/desktop 只同步 platform@6 结构，不装配治理；CLI 无 UI/自身持久化。具体边界见 [角色权限](feature-roles.md) 与 [ADR-0060](../adr/ADR-0060-identity-governance-recovery-and-revisions.md)。

角色目录支持除 super_admin 外的当前页多选与受内置/成员/版本校验约束的批量启停、删除。菜单管理使用中性树表与共享拖拽手柄（鼠标、触屏、键盘）；MCP 调用记录使用有界长文本、等高筛选和手机合并摘要。均仅 Platform 装配；共享表格拖拽原语可用于 Standalone 两载体，CLI 无 UI。
