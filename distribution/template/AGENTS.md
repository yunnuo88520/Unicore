<!-- Author: yunnuo <ymz@ebox.vip> -->
# 应用协作约定

开始时确认分支、HEAD、未提交文件与任务范围。先读[应用约定](docs/application/README.md)，用 [develop-application](.agents/skills/develop-application/SKILL.md) 选择任务，手动打开对应 SKILL.md 也可以。新会话先核对现有实现与测试，不把练习模块当作需求。

如果根目录已有 `project.provenance.json`，直接在当前应用开发。开发指南中的创建命令只在上游框架仓库执行。使用 [任务模板](docs/developer/task-template.md) 交接时，把已验证行为和待确认的业务选择分开写。

- 明确主体、资源所有者、默认授权、目标形态和一个必须拒绝的场景。Platform 使用统一账号与角色；Standalone 是单机的 Web 和 Wails 两个载体，业务能力等效；CLI 无界面和自身持久化。
- 应用团队维护业务目录和 docs/application 下的术语、权限与规则。共享清单、组合根、契约、路由和语言目录按需追加。框架内核优先走扩展点，生成文件只从源更新。应用新增源码用 product.identity.json 的 author，原文件保留作者头。
- 首次练习见[第一个功能](docs/product/first-feature.md)。交付前按 [verify-feature](.agents/skills/verify-feature/SKILL.md) 验证真实结果。编译、基础测试与本次业务测试分开报告。

按任务阅读 [开发入口](docs/product/development.md) 与 [框架内置能力与扩展点速查](docs/product/development.md#框架内置能力与扩展点速查)，只加载相关代码与 Skill，不遍历历史资料。

## 先用框架能力，不重复造轮子

接到业务需求先对照 [框架内置能力与扩展点速查](docs/product/development.md#框架内置能力与扩展点速查)，优先接入已有扩展点：

- **模块装配**：后端放 `internal/modules/<slug>` 并声明 `module.Module`（`Permissions`、`Navigation`、`Roles`、`Settings`、`ConfigSection`、`Executors`、`NotificationTypes`、`NotificationEvents`、`Migrations`）；前端用 `registerUiModule`（`UiRoute.skeleton`/`width`、`iconComponents`、`inboxLinks`）。
- **配置与存储**：启动参数走 `ConfigSection` 接入 `config.yaml`（自动发现且 v1 相对路径以文件目录为基准），运行期设置走 `Settings`，文件上传只存 `file_id` 并接 `ReferenceChecker`，枚举选项在 Platform 复用数据字典接口/组件。
- **后台任务与通知**：定时任务注册到 `module.Module.Executors`（勿裸起 `time.Ticker`）；站内信/邮件/Webhook 走 `notify.Notifier`（含 `NotifyAdmin`），勿自建通知表。
- **界面与工作台**：复用 `WorkspaceLayout`、`ListPageShell`、`FormPageShell`、`DataTable` 套件、`AppForm`、`DashboardWidgetRegistry` 和 `defineConsoles`；自定义图标通过 `iconComponents` / `registerNavigationIcons` 扩展，不改框架核心表。

## 遇到疑似框架缺陷时

创建项目、构建、测试、部署或升级时遇到疑似框架通用问题，即使当前任务只是开发业务、已经找到绕行办法，也要执行以下流程。详细步骤见 [framework-upstream](.agents/skills/framework-upstream/SKILL.md) 和[框架升级与反馈](docs/product/framework-upgrade.md)。

1. 从 `project.provenance.json` 的 `upstream` 确认反馈仓库，用 `pnpm framework:check` 确认模板基线。先查该上游已有的 Issues 和 PR，再用干净框架或最小派生应用区分配置、业务定制和框架缺陷。
2. 确认为通用缺陷后，优先关联已有 Issue 或 PR。缺少记录时准备一条上游 Issue，包含框架源码与模板提交、最小复现、预期与实际结果。已获外发授权时提交并记录链接。否则在本次交付中给出可直接发布的草稿及目标仓库。疑似安全漏洞走上游私密反馈入口。
3. 业务开发受阻时，可先做独立的本地临时补丁，补上验证，并记录对应的上游反馈。可贡献的框架修复在独立上游分支或 fork 提 PR。
4. 确认上游修复已进入 `framework-template` 后，按任务范围在应用升级分支执行 `pnpm framework:sync`，验证业务改动和测试，再处理已被上游覆盖的临时补丁。

交付时注明已关联的上游链接或草稿，以及当前已验证到本地修复、上游合并、模板发布还是应用同步。只有草稿时，状态写「待提交」。

## 开发约定

业务模块的操作和管理页面默认只放在用户工作台的业务区，按实际业务建一级入口或目录。审批、吊销等操作所需的业务权限在业务区内控制。管理员工作台用于框架和实例治理，只有需求明确指定某个业务页面在此呈现时，才为该页增加管理员工作台入口。该入口仍放在业务区。「系统管理」只放系统设置、平台账号权限、运行监控和框架更新等治理功能。下手前先读 [业务导航规划](docs/product/development.md#业务导航规划)，明确工作台、区域、父级及权限。

1. domain/usecase 依赖向内，adapter 按 Profile 装配；CLI 不启动 HTTP 服务、不装配 SQL 驱动、Wails 或平台身份。出站 HTTP 客户端仅在适配器和组合根注入。
2. API/DTO 以 OpenAPI 为源，pnpm generate 后不手改生成物；运行时按契约访问策略 fail-closed，未声明的已注册路由直接拒绝；服务端执行权限与资源范围校验。Assignable 为 true 的点会进入新实例内置 user 的默认权限，新增权限默认保持 false，除非业务明确要求。
3. 共享 UI 同时中英文，页面装配先读 [前端页面装配基础](docs/product/frontend-foundations.md)，复用布局、会话、请求、表单与消息；工作区固定 LTR。
4. 数据库变更先审当前执行器和兼容策略，不改已发布 SQL 字节，不改账本、不自动 DROP/reset；在 migrations/catalog.json 登记追加版本，启动时由 migrations/runner 校验和应用。
5. 先检查工作区，保护已有工作；手写源码保留作者头；新 Git 消息全英文。
6. 按影响运行 make docs、make test、Profile 构建与真实目标测试；区分自动测试、原生实测、生产验证。
7. 私钥、凭据、业务数据不入仓库。外发消息、公开发布和生产操作须明确授权，Skill 不新增授权。
