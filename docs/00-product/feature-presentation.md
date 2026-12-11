<!-- Author: yunnuo <ymz@ebox.vip> -->
# 功能呈现与访问规范

本文定义功能在不同产品形态与用户上下文中的呈现规则：谁看到什么菜单、页面、设置与仪表盘组件，直接访问路由或 API 时服务端如何裁决，以及形态间一致性要求。形态定义与能力矩阵见 [产品形态与能力边界规范](product-forms.md)，功能盘点见 [功能适用性清单](feature-inventory.md)。

## 1. 访问主体上下文

| 上下文 | 形态 | 主体语义 | 会话/凭据 |
| --- | --- | --- | --- |
| Platform 用户域 | Platform | 统一账号（`unicore_users`），业务 + 可叠加管理权限，多角色；普通账号可使用 | `unicore_session` Cookie，user realm |
| Platform 管理员域 | Platform | 通过 `HasManagementAccess` 管理工作台准入的运营者（super_admin 或持有管理权限的角色） | 共享 `unicore_session` Cookie，administrator 工作台（由 `/api/v1/admin/` 路径前缀选择；准入与 API 授权分别校验） |
| Standalone 本地使用者 | Standalone | 无账号主体：本机可达即可用的隐式使用者（`scope="local"`、`actor="local"`） | 无会话；web 受 loopback 边界（Host 与对端本机回环）约束，desktop 无 HTTP 面 |
| CLI 调用者 | CLI | 命令行调用共享 Core 的进程内执行者 | 无 |

规则：

- 单用户 ≠ 超级管理员：Standalone 不继承 Platform 超管能力集；它的能力边界是「本机单机业务 + 本地外观 + 本机更新」，不是「平台全部管理功能去掉了登录」。
- Platform 前端凭 `profile` 与 `identity_realm`（bootstrap 元数据）区分上下文；`capabilities.authentication=false` 时登录/注册流整体不出现（`packages/web-ui/src/session.tsx`、`packages/web-ui/src/App.tsx`）。

公开产品首页 `/home` 仅 Platform 装配，`site.home_enabled` 默认开启。访客访问根路径进入首页，已登录账号的根路径保持工作空间，但仍可访问 `/home`；两工作台的侧栏及顶栏账号菜单均不提供“产品首页”入口。首页按实际会话和公开注册策略显示登录、进入工作空间或注册链接，不展示模拟运行数据。关闭后访客回到登录流、已登录访问 `/home` 返回工作空间。

MySQL 库默认排序规则为 `utf8mb4_unicode_ci` 时，Platform 通过 platform@2 对齐个人安全关联键，恢复登录、设备列表及邮箱验证关联；保留账号、角色、会话与原验证数据，不新增页面或访问权限。Standalone 两载体同步记录该迁移版本但不装配身份治理，CLI 不使用数据库。部署与恢复边界见 [迁移规范](../02-standards/database-migrations.md)。

## 2. 导航与菜单

导航事实源是一棵共享导航树，双端同构镜像：

- 后端种子与持久化：`internal/platform/navigation.go`（`DefaultNavigation`，业务/系统两区域 + 超级管理员/系统设置/运行监控目录；个人中心不留导航，由账号菜单的设置弹窗承载）、`internal/adapter/storage/platformsql/navigation.go`（CAS 版本持久化，reset 仅 super_admin）。
- 前端镜像与默认树：`packages/web-ui/src/navigation.ts`（`defaultNavigation` 与后端种子逐条对应）。

呈现规则：

1. Platform：服务端投影。bootstrap 按 surface（user/administrator）经 `platform.NavigationFor` 投影导航树，非 super_admin 逐节点校验 `menu_ids`；动作节点按 `action_ids` + 权限点校验。前端 `buildNavigation` 仅在 web-platform 采用服务端树。
2. Standalone：客户端本地构建。`defaultNavigation` 按 profile 过滤：剔除 personal/administration 组与 system 组（仅保留 `edition`），不提供外观设置页面。两载体使用同一份本地默认树逻辑；系统更新位于最后。
3. CLI：不适用图形导航规则；呈现即命令树（`unicore --help`）与结构化输出。
4. 页面可见性（`packages/web-ui/src/routes.ts` `canAccess`）在权限点之外有形态硬规则：Platform 用户域永不呈现 `site/announcements`（管理面拆分，[ADR-0016](../adr/ADR-0016-separate-client-admin-surfaces.md)）；API 文档移出工作台，Web 独立公开只读入口按 `api_docs` 开关启用（desktop 无契约端点）；`edition`（系统更新）在 Platform 仅 super_admin，其他形态看 updater 能力。
5. 菜单、页面、功能不是同一概念：菜单授权（menu_ids）只决定入口，不授予 API；按钮动作（action）与接口授权（operation）独立命名空间。前端隐藏只是体验层，服务端才是执行点。
6. Platform 停用可选模块时，持久化菜单仍保留该模块的页面、动作和显式授权，以便重新启用后继续使用原配置；侧栏按当前前端注册及能力过滤，不呈现停用页面，相关模块 API 仍不可用。保存其他菜单可原样保留失效绑定，不自动删除或重授角色配置；新增或改绑失效的启用页面及动作继续拒绝，已注册页面的 surface 和操作权限约束继续生效。

管理员工作台和「系统管理」用于框架与实例治理。派生业务按工作流显式选择用户工作区、管理后台或独立业务工作台，并按业务权限控制谁能操作。未声明的普通业务页面默认在用户工作区；涉及跨用户内容管理的笔记 Demo 明确登记在管理后台的业务区。内置布局是种子，Platform 可在菜单管理中新增业务一级目录并组织已注册页面。派生应用按 [业务导航规划](../product/development.md#业务导航规划) 决定工作台、区域和权限。

## 3. 页面与设置呈现

实例品牌由 Platform 管理端配置，公开登录页、首页与两工作台共用。`branding.display_mode=icon-title` 默认显示高度 32px、宽度自适应且不超过 120px 的 Logo 和可收缩的名称/版本区，展开导航优先显示当前主题 Logo，未配置时使用站点图标；正方形图标维持 32×32px，横版图片等比扩展并完整显示，长名称单行省略，版本与名称左对齐，右侧收起按钮保持固定尺寸并垂直居中。`wordmark` 使用相同限高、最大宽度 120px 的独立字标，不重复并排站名，品牌区显式纵向排列，版本与字标间距 8px、左内边距 2px；收起按钮绝对定位于相对 Header 的右侧 8px、顶部 12px，与字标容器顶部对齐，并预留独立空间。折叠导航仅居中保留 32×32px 站点图标，无图标时使用名称首字；展开按钮位于顶栏。Standalone 两载体继续使用构建品牌与相同侧栏布局，CLI 不适用。共享页脚的版权独立居中，短页贴近视口底部（普通/紧凑布局底部留白 12/16px），长页随内容延展；备案与自定义内容参与自然高度并换行。

Platform 超级管理员在「系统设置 → 账户安全」配置登录会话有效期、用户/管理员空闲时限和管理员最长登录时间，默认均为 24 小时。界面说明各项取最早到期时间：有效期改动影响新登录，空闲/管理员最长时限改动影响后续会话校验；旧实例显式保存的值保持不变。Standalone 与 CLI 不装配平台会话配置。

| 页面组 | Platform 用户域 | Platform 管理员域 | Standalone（两载体） | CLI |
| --- | --- | --- | --- | --- |
| 工作台概览 / 笔记 | 概览；「我的笔记」只列本人；用户工作区不呈现「笔记管理」 | 概览；「笔记管理」位于业务区，与用户列表共用工具栏及分页，关键词、状态即时筛选，按授权预览正文、编辑内容、修改状态或软删除，不开放附件；不呈现「我的笔记」 | 概览与本地笔记，无管理页 | 不装配笔记 |
| 业务控制台 | 已获权限时从账号菜单或自定义 Shell 的工作台切换器进入 `/workspaces/<id>`，拥有独立页面和导航 | 管理工作台保留原后台，角色管理分配业务权限；现有账号入口返回用户工作空间 | 不装配 | 不装配 |
| 平台公告 | 不呈现（管理面拆分） | 已实现（按权限点） | 不装配（导航剔除：canAccess 对带权限点页面在非平台形态返回 false） | 不适用 |
| 系统设置组（用户/角色/部门/岗位/字典/任务/菜单/日志/邮件/通知/存储/账户安全） | 不呈现 | 已实现（按权限点 + super 保留集；通知页消费后端中英文事件目录，渠道测试仅显示当前保存渠道，邮件测试位于邮件设置 / 模板） | 不呈现 | 不适用 |
| 部门治理台（组织树/部门档案/直属下级表） | 不呈现 | 已实现（departments:read/write；负责人以头像标识、姓名与账号展示，支持搜索/分页选人和清空，旧姓名标记未关联；树与直属下级表显示子树成员计数；停用状态保留管理视图并标记，用户与角色选择器隐藏其子树；删除仍要求先清空下级与直属成员） | 不呈现 | 不适用 |
| 顶部通知收件箱 | 已实现（公告与账号通知） | 已实现（仅账号通知） | 已实现（Web / 原生桥、本地通知；无公告） | 不装配 |
| 基础设置（site 与模块业务分组） | 不呈现（管理面拆分） | 已实现（settings:read） | 不呈现（无实例设置项） | 不适用 |
| 系统更新（edition；仅相同 Catalog 指纹可安装，默认不要求 OS 证书） | 仅版本号，无检查操作 | 条件支持（编译期 updater + super_admin；后台每 6 小时检查，安装须确认） | 条件支持（同一编译开关与检查调度；web 本机 loopback / desktop 桥） | 不装配 |
| API 开发者文档 | 不作为菜单 | 不作为菜单 | Web 独立 `/api-docs`，默认关闭；开启后与原始契约均公开只读；desktop 不适用 | 不适用 |
| 个人中心（账号菜单弹窗：个人资料/安全设置/登录会话/访问令牌四分区） | 已实现（侧栏账号卡片与顶栏头像菜单打开；强制 2FA 时钉住安全分区） | 已实现（管理员域镜像） | 不呈现（无账号） | 不适用 |
| 运行监控（概览/服务/资源/运行事件，含主机硬件图表卡片、会话趋势与事件流） | 不呈现（用户域硬排除） | 已实现（仅 super_admin；系统区域末位「运行监控」目录四页） | 已实现（业务区「运行监控」单页 + 单层 Tabs 四页签，两载体等效；不适用卡片不渲染） | 不适用 |
| 告警规则管理与告警通知 | 不呈现（用户域硬排除） | 已实现（规则管理内嵌于资源监控页底部，仅 super_admin 渲染；端点 superAdmin+monitor:read；无独立菜单；通知走既有渠道；运行事件页展示告警触发/恢复/归因转移/通知失败） | 已实现（无配置入口，内置默认规则自动启用；告警事件直接呈现在「运行事件」Tab；Web/GUI 等效） | 不适用 |
| MCP 管理（接入配置/工具目录/调用记录/OAuth 接入） | 不呈现（用户域硬排除） | 已实现（仅 super_admin；系统区域「MCP 管理」目录四页，位于运行监控之后；`mcp:read` / `mcp:logs:read` / `mcp:clients:read`；接入配置固定编辑快照与版本，冲突保留草稿，重新加载后复核） | 不呈现（不装配） | 不适用 |
| OAuth 同意页（/authorize） | 已实现（无工作台框架的独立确认页：应用名、scope 双语说明、单角色选择、同意/拒绝；未登录由登录墙原位接管；OAuth 关闭或请求非法时显示无效状态） | 不呈现（不装配） | 不装配 | 不适用 |
| 个人授权应用（个人中心分区） | 已实现（「已授权应用」分区：本人 OAuth 授权列表、绑定角色、scope、最近使用与自撤销；仅平台形态出现，OAuth 关闭时隐藏） | 不呈现（不装配） | 不呈现（不装配） | 不适用 |
| 个人令牌 MCP 接入提示 | 已实现（访问令牌分区顶部提示：接入地址复制与最小权限角色引导，服务启用且本人视图时显示） | 不呈现（不装配） | 不呈现（不装配） | 不适用 |
| 管理后台 SPA（admin.html） | — | 独立入口，需 identity 服务（standalone 请求 404；desktop 无此入口） | 不适用 | 不适用 |

Standalone 的 macOS 桌面下载使用 DMG，保留应用拖入 Applications 的 Finder 布局；打包从完整工作镜像的独立副本压缩并校验，不改变安装入口或本地使用者的业务权限。验证流程见 [打包与发行](../03-runbooks/release.md)。

顶部通知收件箱在 Platform 用户域、管理员域与 Standalone 两载体采用相同的消息激活规则：UI 模块可用 `UiModule.inboxLinks` 按通知类型登记只读详情目标；点击标题、正文或通过键盘激活标题会标记已读并进入目标。未登记或返回空目标时继续展开正文，不把首个操作按钮推断为默认入口。与默认目标 URL 完全相同的旧按钮隐藏，其他场景按钮及正文内控件保持独立。目标页面与 API 仍按当前主体和形态鉴权，激活消息不会直接执行业务变更；CLI 无 UI，不适用。

派生应用的自定义控制台独立提供 Shell，框架不替它放置侧栏或品牌入口。`ConsoleShellProps.workspaces` 提供当前会话可达的用户、可用管理和已授权控制台目标；Shell 可在合适位置渲染 `WorkspaceSwitcher`。管理入口使用 bootstrap 的 `admin_path`，跨 Web 入口重新加载；切换其他自定义控制台使用应用路由。管理后台仍通过现有账号菜单返回 `/` 用户工作空间，再进入自定义控制台；注册表不扩展到管理员 SPA，也不改变身份或 API realm。

关闭 `FEATURE_UPDATER` 后保留共享版本号，不显示系统更新菜单、日志页或任何检查/安装操作，不请求更新 API；没有运行期更新启停设置。单独开启 `FEATURE_LICENSE` 时，原 edition 预留页以「应用授权」呈现，不恢复更新按钮。

设置呈现（`internal/settings/service.go` `applies` + `packages/web-ui/src/pages/appearance.tsx`）：

- Platform：无 appearance 定义或外观 Tab，外观仅设备级（客户端偏好，localStorage）；其余组实例级，仅管理端可写，敏感值只写不回读（仅返回 `Configured` 布尔）。
- Standalone：无实例设置项、设置页面或侧栏底部身份/形态胶囊。Web 与 desktop 等效；兼容设置接口返回空列表并拒绝写入。设备级偏好在全部图形形态一致，见 [客户端偏好](../03-runbooks/client-preferences.md)。
- 内置设置分组与描述受双语门禁约束（`pnpm check:i18n`）；模块业务分组经 `module.Module.Settings` 注册，API 返回分组/字段/选项双语元数据，基础设置自动呈现并只保存当前组。注册阶段拒绝缺少英文或重复定义，不增加新作用域或绕过既有设置权限。

## 4. 仪表盘与组件

概览随工作台职责呈现，复用 `@unicore/ui`、TanStack Query 与 Recharts，不按角色名称复制整页。框架外壳和共享组件不依赖 Notes 业务；以下个人/本地数据界面是默认的可裁剪 Demo，派生应用应接入自己的业务：

- Platform 管理端：`super_admin` 展示全站账号、期间新增账号、审计事件和安全关注事件；下方为每日趋势、高频操作 Top 5 和可搜索/按状态筛选/分页的审计明细。`GET /admin/dashboard` 同时要求 `admin:access` 与 superAdmin；受限管理员只展示 `canAccess` 允许的管理入口，不请求全站统计。
- Platform 用户端的 Notes demo：在 Notes 已装配、本人有笔记菜单/权限点及 `notesOverview` operation 授权时，展示本人笔记总量、进行中、期间新增与期间编辑，主区为最近更新的最多 4 篇进行中笔记卡片，不展示个人大趋势图；辅区为快捷入口及最近更新的 5 篇笔记（每篇仅最新更新时间，不是编辑历史）。近期更新、明细及卡片跳转另需 `listNotes`，缺少时卡片只读。即使角色有部门或全站数据范围，概览仍仅本人所有。新建继续遵守独立 action/operation 授权。
- Standalone：Web 与桌面使用同一套本地业务概览；默认 Notes demo 以 scope=local 分别经 HTTP 与 Wails 桥请求，随模块一并裁剪；不显示账号治理或平台审计。CLI 无 UI。
- Notes 被裁剪或未授权时，不显示虚构的零指标或业务占位卡，保留当前工作台的可用功能入口及应用注册的扩展。Demo 页面位于 `modules/notes/overview.tsx`，`FEATURE_NOTES=false` 时不生成该 chunk，不调用笔记概览或列表；框架通用首页仍可独立使用。普通用户不请求管理 API；Standalone 不提示联系平台管理员。
- 时间范围为最近 7/30/90 个 UTC 自然日，含今天尚未结束的部分；对照上一个完整同天数区间。快照指标标记“当前”，不伪造历史环比；上期为 0 时显示新增数，不计算无穷涨幅。编辑数为版本大于 1 的未删除笔记，按最近编辑日去重，含创建同秒发生的编辑，不是编辑次数或历史事件序列。删除及后续编辑会影响历史分布。
- 管理端明细筛选不改变 KPI、趋势和排行；用户端明细及“继续工作”跨全部日期，不随统计范围收窄。安全关注仅分类 `.failed/.denied/.invalid/.rejected` 审计事件，不等于实例健康或监控告警。
- 概览使用冷灰画布、纯色卡片、1px 细边框、12px 圆角与极轻阴影；图表/排行/交互继承当前品牌及设备配色，管理端主趋势为单色平滑面积图（12%→0% 透明填充），对照线为中性虚线，Top 5 使用行背景条。KPI 配轻图标与趋势胶囊，活动量涨跌默认中性，关注事件增加用警示色、减少用正向状态色；大于零时显示左侧指示条。数字等宽，明暗主题及中英文共享。初始骨架、无活动/无匹配结果和可重试失败均显式呈现；生产数据失败不回退样例数据。样例仅在测试夹具构造。
- `DashboardWidgetRegistry.register({id, render(metadata)})` 仍用于应用扩展；可见性由 widget 自身结合形态/工作台/能力/授权判断，服务端独立鉴权。默认不再注册旧 `activity-7d`，避免重复趋势；既有导出保留兼容。无个人拖拽或自定义布局持久化。
- 个人快捷状态筛选同步下方明细、清空关键词并回到第 1 页，不改变近期更新和统计范围；明细未完整位于可视区时滚动至该区域并聚焦，减少动态效果偏好下即时滚动。初次加载提供分工作台骨架，刷新保留内容，个人统计范围切换时只替换统计栏骨架，不卸载继续工作。空状态区分无笔记、全部完成与筛选无匹配，并按授权提供真实入口。
- 顶栏和正文仍共用连续背景，WorkspaceLayout 为概览提供独立画布变体并统一控制几何；运行监控仍在独立页面，概览不额外轮询运行监控。

### 共享设计系统的呈现边界

Platform 用户域、管理员域与 Standalone 两载体共享 `@unicore/ui` 原语及 controls/charts/calendar/composites/data-grid 子入口；CLI 无 UI，不适用。它们是页面内部可组合能力，不新增业务菜单、页面权限、实例设置或 widget。实际操作继续受既有主体、形态、能力及服务端授权约束：认证卡片不向 Standalone 引入账号，通知中心不装配投递服务，Agent/Composer/检索与会议时段组件不代表模型、搜索或预约后端可用。列表行选择后的批量操作使用共享浮动选择条（DataTable 的 selection / SelectionActionBar），固定层不改变列表几何；权限过滤、确认与 mutation 仍由页面提供，未装配真实批量操作的列表不显示复选框。

业务页继续只由 WorkspaceLayout 提供导航与内容占位，固定 LTR 并忽略旧方向偏好；Sidebar 组合件不得创建第二套工作区壳层。顶栏面包屑/标题表示导航上下文，正文仍以 PageHeader 开始（默认 h1，分节 h2/h3），标题与操作按双语和权限规则提供。开发 `/ui-preview` 的 family 登记用于组件浏览，不作为业务入口或权限豁免；登记范围不等于视觉验收。组件数据协议与已知限制见 [UI 组件参考](../product/ui-components.md)。

## 5. CLI 呈现

- 命令树即信息架构：`unicore version`、`unicore execute`（`internal/adapter/cli/command.go`）。新增命令遵循 [add-cli-command](../../.agents/skills/add-cli-command/SKILL.md)：stdin/文件输入、结构化输出、退出码表达失败，不引入 UI/HTTP server/自身持久化依赖；出站 HTTP 客户端只在适配器与组合根注入。
- CLI 不适用菜单、页面、仪表盘、设置页规则；其「呈现」规范仅为：命令名与帮助文本中英文一致、输出机器可读（结构化优先于散文）。

## 6. 直接访问与越权行为

服务端行为矩阵（前端隐藏不构成权限控制）：

| 场景 | 行为 | 证据 |
| --- | --- | --- |
| 未安装访问任意路径 | 303 → `/install`；API 返回 409 INSTALL_REQUIRED | `internal/adapter/http/router.go`、`policy.go` |
| 已注册路由未声明契约策略 | 500 ROUTE_POLICY_UNDECLARED（fail-closed） | `internal/adapter/http/policy.go` |
| Platform 匿名访问受保护 API | 401；已登录无权限 403 | `internal/platform/security.go`、`policy.go` |
| 非 Platform 形态访问平台/管理 API（含全部 /admin/*、/auth/*） | 404「此运行形态不提供平台接口」 | `policy.go` resolveSession、`router.go` admin 前缀 |
| Standalone 访问业务文件/存储管理 API | `/notes/files*` 本地业务可用；`/files` 通用管理与 `/admin/storage*` 404 | `internal/adapter/http/storage.go` |
| Standalone 本地设置/更新 | settings 与 updates 均仅 loopback（Host 与对端本机回环，见 [决策 D3](pending-decisions.md)） | `internal/adapter/http/web.go`、`updates.go` |
| 维护模式（非管理员域） | 503 维护页/维护响应 | `internal/adapter/http/router.go`、前端 App.tsx |
| 前端页面无权/不适用 | 独立 403 页（带返回落点与退出登录出口）或 404，不泄露存在性 | `packages/web-ui/src/App.tsx`、`routes.ts` |
| 零授权账号登录落点 | 终态页「暂无可访问的工作台」：退出登录、重新检查、按 `site.home_enabled` 提供产品首页；工作台根与 OIDC 登录成功回调重定向到复核页面授权的 `workspace_home` 落点，绑定与 2FA 回调先打开个人中心再解析落点；强制 2FA 弹窗始终可达，企业回调与恢复码不因页面门控或策略刷新而丢失 | `internal/platform/navigation.go`、`packages/web-ui/src/pages/forbidden.tsx`、[ADR-0056](../adr/ADR-0056-workspace-landing-no-access-terminal.md) |

令牌管理创建表单仅在输入用户名或邮箱后查询候选用户；空搜索在前后端均为空，选择用户后再读取其角色，切换用户清空角色选择。

## 7. 形态间一致性原则

1. Standalone 两载体：同一功能的页面集合、菜单规则、设置语义、更新与备份语义必须一致；差异仅允许来自 [形态规范第 5 节](product-forms.md#5-载体层允许的差异) 清单。
2. 新增页面/菜单/仪表盘组件时，先在 [功能分类模板](feature-proposal-template.md) 声明各上下文的呈现，再实现；完成后同步本文第 3、4 节表格。
3. 任何「前端不显示但后端可达」的状态都必须能映射到第 6 节行为矩阵中的一行；映射不到的视为越权缺陷。

核心实验室与旧文件管理测试页面不注册普通用户路由或首页快捷入口。Platform 正式文件治理 `/admin/files` 仅超级管理员可见，一级菜单位于运行监控和 MCP 管理之间；页面分为“文件列表”与“存储迁移”两个胶囊 Tab：列表提供搜索、位置/用途/类型筛选、表格与网格视图、内联预览（仅安全 MIME 白名单）、详情抽屉与批量删除；迁移 Tab 展示待迁移概览并以服务端异步任务执行本地↔云端迁移，支持暂停、恢复、取消与失败重试，服务重启后任务自动暂停；迁移任务卡片下方提供最近 20 条「迁移记录」（方向、状态、成功/失败/总数、起止时间，活跃任务期间的失败明细可展开追溯），任务完成或失败时向创建管理员的通知中心推送结果并附跳转入口。Standalone 不呈现。业务文件服务与统一上传组件作为基础设施保留，使用已启用的全局默认存储。

Standalone 只呈现本形态已装配的功能：不显示平台管理占位、权限提示、跨形态技术图示或“不适用”卡片；直接访问未提供的页面显示 404，不引导联系管理员。监控事件说明仅介绍本机实际事件源。所有工作区页签复用共享 Tabs，采用边框分段栏、强调色选中态、单行溢出滚动和 Radix 键盘操作。

Standalone 的本地业务附件与平台存储治理分离：文件服务可用不代表提供存储位置管理。两载体的监控快照均将平台存储管理标为不适用，不渲染对象存储位置或探活卡片；笔记附件上传、下载和清理保持可用。

Platform 的“角色权限”编辑器把访问授权组织为单个工作区，以“页面与操作”“高级授权”两个胶囊 Tab 切换：页面 Tab 使用共享树，默认页面授权只补浏览 API，写按钮显式选择；高级 Tab 提供完整可委派 API 列表及分组权限点，API 行展示方法、端点、权限点、作用工作台与可否授予条件，支持无菜单的 API 角色和精细补授，不再以长矩阵横向滚动或折叠区掩盖。菜单行显示显式分配角色与“分配角色”，仅超管可见；标签不代表最终可达，super_admin 的默认访问同样受 surface、区域/节点及祖先隐藏禁用约束。弹窗固定勾选且禁用 super_admin 行，加载中、加载失败与未分配分别呈现，失败不允许当空集合覆盖。普通菜单运营者只能布局，服务端独立拒绝角色分配。API 操作目录没有独立页面/菜单，旧持久化入口在启动时移除，后台目录接口保留。Standalone 两载体及 CLI 均不呈现/装配上述治理能力。见 [角色需求](feature-roles.md) 与 [ADR-0040](../adr/ADR-0040-explicit-role-grants.md)。

角色列表把名称与编码、内置/自定义、状态、权限数、数据范围、成员数和创建时间合成可搜索、可按状态筛选的目录；自定义角色提供行内启停，停用前使用危险确认，内置角色的状态只读。用户列表把原「身份」列更名为「角色」，并展示由本地密码/企业身份关联推导的「登录方式」徽标（本地密码 / 企业登录），不展示账号创建或导入来源；工具栏提供部门、状态和登录方式筛选，筛选只收窄用户可见范围。岗位列表展示编码、名称、在岗人数、排序、状态、创建时间和说明，支持名称/编码/说明搜索、状态筛选和行内启停。角色状态开关复用完整字段与版本化角色更新，岗位状态开关复用完整岗位字段更新；两者都不引入独立状态端点。三处页面都沿用共享 `ListPageShell`、工具栏、表格和 `Switch`。Standalone 与 CLI 不呈现上述治理页。见 [ADR-0059](../adr/ADR-0059-role-catalog-status-and-login-methods.md)。

角色编辑读取并提交 Role.version，缺失版本不得更新，409 后呈现冲突并要求显式重读、复核，不自动重试覆盖；编辑器首屏以角色信息与数据范围双栏概览组织名称、编码、说明、排序、状态和范围选择，新建角色明确提示默认仅本人并可保存前放宽；内置角色锁定编码与停用，`super_admin` 不可编辑且内置 `user` 的名称、编码与数据范围只读。菜单节点补丁保留导航 version + expected_role_ids，实际改变角色时递增角色版本。内置 user 的数据范围固定 self 且只读，提示复制为自定义角色后可调整。用户管理的改密与登录邮箱编辑按 users:credentials:write 及完整目标资格呈现，实际邮箱修改另需 users:update；规范化未变邮箱不触发新增凭据门槛。管理目标凭据资格采用后端 credentials_protected 分类，停用管理角色仍受保护，缺失分类时按受保护处理；仅超管可改这类账号的凭据。超管可在用户编辑器直接移除已有停用角色，保存前可撤回该选择；未分配的停用角色不可新勾选，普通编辑者的角色选择全部只读。管理端凭据写禁止 PAT，旧角色不自动获得新权限。前端资格判断只是体验，事务重查与范围仍由服务端执行。见 [ADR-0046](../adr/ADR-0046-credential-delegation-role-concurrency.md)。

上述治理 UI 仍仅 Platform 管理端提供。Standalone 两载体虽按 Catalog 同步执行 platform 迁移，不新增身份、管理 API、治理占位或入口；CLI 无数据库和 UI。

## Web JSON 请求体预算

按 operation 声明的 JSON 请求体预算属于 Web 传输层能力，不新增菜单、页面、权限点、设置或仪表盘。Platform 与 Standalone Web 的通用 decoder 默认 64 KiB，具名业务 operation 可显式声明 1 KiB–4 MiB；主体、权限、CSRF 和 profile 访问规则保持原契约。Standalone desktop 经原生桥复用业务字段约束，不经过 HTTP 请求体限制；CLI 不装配 HTTP server。请求体超限使用统一 413 / BODY_TOO_LARGE，页面继续通过 SDK 处理错误，不回显提交内容。

## 客户端与个人 API 凭证

Platform 两工作台在“账号菜单 → 个人中心 → 访问令牌”提供单角色 PAT 的创建、固定期限/永久、备注、一次性秘密、元数据、续期和作废；“超级管理员 → 访问令牌管理”仅超级管理员可见，可搜索全部用户的令牌并代用户签发、续期和作废。原生客户端使用客户端 Token API，不在浏览器保存 JWT。Standalone 两载体与 CLI 不装配令牌 UI 或接口。详见 [API 认证](../product/api-authentication.md)。

## 笔记附件与安装连接

框架源码中的笔记是默认开启的可裁剪业务样板（`FEATURE_NOTES=false`）；应用模板由 clean `framework-template` 导出，默认不含 Notes。关闭时不提供笔记菜单、页面路由、动作和附件入口；服务端 capabilities.features.notes 同时控制已持久化菜单的呈现。系统设置及其他现有基础功能不因笔记开关被裁剪。

Platform 和 Standalone 的笔记编辑弹窗复用 FileUploadDialog；上传先加入草稿，保存后关联，最多五个。Platform 上传复用 notes:create/update 及 notes* helper API 显式授权，不要求 files:*；头像使用本人会话的 avatar* API。Standalone Web 使用本地业务 API，桌面经原生桥传片及系统保存对话框下载；均校验本地 ready 归属，无云管理页面。

安装连接属于 Web 实例安装面，Platform/Standalone Web 都提供 TLS 关闭、仅加密、证书及主机名校验三种模式；桌面自动 SQLite，CLI 不装配。tls_verify 只改变连接校验，不新增实例设置、业务权限或数据库表。

共享表单遵循[表单交互规范](../product/form-interaction.md)。Platform 用户/管理员与 Standalone Web/Desktop 使用同一套原语；新建/编辑实体默认使用固定头部、独立滚动正文与固定操作区的 FormDrawer，实体字段默认单列、固定上置标签、surface 底色与细边框，列表不重复套卡片；短确认/查看/临时任务使用 Modal；候选搜索为锚定浮层，打开后不改变后续字段位置；新密码提供可见性切换与强度提示，邮箱/短信/动态口令使用六格输入，图形验证码使用普通输入框配刷新图片。认证页沿用共享输入框底色，保证明暗主题下的静止输入区域可辨认。地区、出生日期等示例控件不自动注册产品字段、菜单或持久化。

部门资源范围与业务产物受控下载为 Platform 模块扩展端口，无新增框架菜单、页面或仪表盘。模块呈现按当前权限和资源部门过滤，历史批次外壳不意味着保留原部门产物访问；列表、计数、明细和归档保持同一范围。Standalone 两载体不增加部门治理，CLI 不装配。显式 API 根注册仅属 Web 传输装配，不增加产品能力或界面；已登记根的 `/admin/` 工作台选择及访问策略与 v1 一致，完整路径和客户端调用来自契约。

账号与组织治理完善（Platform）：账号、部门、岗位通过 version 拒绝过期草稿；部门停用与账号变更保护实际可登录的恢复超管。角色/部门/岗位成员入口联通带筛选 URL 的账号编辑，列表与导出共享全部筛选，受限目录只读并保留归属，密码重置提供持续可复制结果，375px 组织选择区限制高度。“实际权限”只读说明要求用户和角色查看权限及 userAccess API，展示有效角色、API、菜单及各权限点范围。Standalone Web/desktop 只同步 platform@6 结构，不装配治理；CLI 无 UI/自身持久化。具体边界见 [角色权限](feature-roles.md) 与 [ADR-0060](../adr/ADR-0060-identity-governance-recovery-and-revisions.md)。
