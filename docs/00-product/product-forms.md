<!-- Author: yunnuo <ymz@ebox.vip> -->
# 产品形态与能力边界规范

本文是产品形态与功能边界的权威规范：定义三种产品形态、形态与运行载体的关系、各形态基础能力矩阵、状态语义和不可违反的产品边界。新增或修改任何功能前先读本文，按 [功能分类模板](feature-proposal-template.md) 声明适用形态，再按 [功能适用性清单](feature-inventory.md) 与 [功能呈现与访问规范](feature-presentation.md) 对齐实现。产品目标仍以 [PRD](PRD.md) 为准，验证状态以 [支持范围](../support.md) 为准；本文与 PRD 冲突时以 PRD 与后续 ADR 为准。

现有基础功能（包括系统设置）不提供通用裁剪开关；业务样板 Notes 可通过 `FEATURE_NOTES=false` 编译期裁剪，默认开启，Platform 与 Standalone 两载体一致。既有 license/updater 可选集成开关保持兼容，不扩展成基础模块卸载机制。裁剪只停止模块装配与新迁移执行，保留历史数据和账本；见 [业务样板](../03-runbooks/business-example.md)。

## 1. 三种产品形态

Unicore 的产品形态只有三种。`framework.manifest.json` 中的四个 profile 是**装配 profile**，不是产品形态：

| 产品形态 | 语义 | 装配 profile | 运行载体 | 入口 | 发行物 |
| --- | --- | --- | --- | --- | --- |
| Platform（平台版） | 多用户在线平台：账号、权限、平台治理、集中运维 | `web-platform` | Web（浏览器） | `cmd/server` | web-platform 发行包 / Docker 镜像 |
| Standalone（单机版） | 单用户本地产品：本地数据、本地配置、完整单机业务 | `web-standalone`、`desktop` | Web（本机/局域网 HTTP）与 GUI（Wails 桌面壳） | `cmd/server`、`cmd/desktop` | web-standalone 发行包 / 桌面安装包 |
| CLI（命令行形态） | 命令行调用共享 Core：无界面、无自身持久化 | `cli` | 终端 | `cmd/cli` | cli 发行包 |

`product.identity.json.profiles` 声明交付的装配 profile，缺省全量；不物理删除源码或历史数据，也不改变三种产品形态与 Standalone 两载体等效规则。创建、运行与发行边界见 [ADR-0067](../adr/ADR-0067-declared-application-profiles.md)。

关键结论（源码事实）：

- Platform 与 Standalone(Web) 共用同一 `cmd/server` 源码，源码构建默认 Platform，发行时以 ldflags 注入各发行包默认 profile（`scripts/release.mjs`），安装后 profile 持久化于 `installation.json` 且不可变（`internal/install/manager.go`）。
- Standalone 的两个载体必须保持产品等效：同一套页面（`packages/web-ui`）、同一套业务语义、同一份数据 schema（当前 `migrations/catalog.json` 中 web-standalone 与 desktop 均为 core + platform + module.notes；共享表不等于装配平台治理，见 ADR-0046）。允许的差异仅限 [第 5 节](#5-载体层允许的差异) 清单。
- CLI 直接调用 `internal/bootstrap.Core()`（纯内存，无 HTTP server/Wails/SQL）；出站 HTTP 客户端在适配器与组合根注入，领域/用例仍不依赖 `net/http`，见 `internal/adapter/cli/command.go`。
- Web 发行包内 `unicore` 可执行文件附带的服务运维子命令（backup/manage/service/admin 等，`cmd/server/commands.go` → `internal/webmanage`、`internal/maintenance`）属于 **Web 形态的实例运维面**，不是 CLI 产品形态的能力；独立维护工具 `unicore-ops`（`cmd/ops`）是源码构建用的等价离线备份工具，随 project-template 分发，不进用户发行包。CLI 形态与这些运维命令是两个概念。

### 1.1 术语

| 术语 | 定义 |
| --- | --- |
| 产品形态 | 面向使用者的产品种类，只有 Platform / Standalone / CLI 三种（第 1 节） |
| 运行载体 | 同一形态的具体交付方式：Standalone 的载体是 Web（HTTP 服务）与 GUI（Wails 桌面壳） |
| 装配 profile | `framework.manifest.json` 的四个装配档位（web-platform / web-standalone / desktop / cli），决定组件装配与存储；profile 是装配概念，不等于产品形态 |
| 发行包 | release 产物（web-platform / web-standalone / cli 归档、桌面安装包）；Web 包以 ldflags 注入默认 profile，部署期可在 product.identity.json 已启用的 Web profile 间覆盖（[D15 已裁决](pending-decisions.md)、[ADR-0067](../adr/ADR-0067-declared-application-profiles.md)） |
| 实例 | 一次安装形成的数据目录 + 数据库 + 配置整体；安装后 profile 固化（`installation.json`） |
| 实例运维面 | Web 发行包内 `unicore` 子命令与 `unicore-ops` 工具的总称；操作实例但不属于任何产品形态 |
| 工作台 | Platform 内置 `user`（工作区）和 `administrator`（管理后台），另允许应用在用户 Web 入口注册 `/workspaces/<id>` 业务控制台。控制台不新增 API realm 或身份域；共用统一账号、会话和权限，角色 realm 仍仅作分类。 |
| 本地作用域（local scope） | 非平台形态无账号主体时的数据归属方式（`scope="local"`、`actor="local"`） |

## 2. 能力状态语义

矩阵与清单统一使用以下标记：

| 标记 | 含义 |
| --- | --- |
| 已实现 | 源码证据完整，该形态默认可用 |
| 条件支持 | 需要构建标签、配置或环境条件（如 `updater` 构建标签、`api_docs` 配置） |
| 受限 | 可用，但作用域或入口受限（如仅 loopback、仅本机） |
| 不装配 | 该形态明确不装配此能力（装配点省略），属于设计现状而非缺陷 |
| 不适用 | 能力概念对该形态无意义（如 CLI 的图形界面） |
| 不呈现 | 页面、菜单或入口存在于该形态的代码路径中，但对当前访问主体被隐藏（前端体验层）；服务端授权与形态裁决独立生效，规则见 [功能呈现与访问规范](feature-presentation.md) |
| 待决策 | 目标归属未定，记录在 [待维护者决策清单](pending-decisions.md) |

「不装配」必须能指出装配省略点（如 `internal/install/manager.go` 的 `attach` 仅在 web-platform 创建 identity/branding/mailer；files 在 Standalone 只装配本地实现）；「不适用」不需要实现动作。改变形态归属须有维护者裁决及相应 ADR，不能只修改文档标记。

相邻标记的区别：**不装配** = 功能在该形态整体不存在，服务端同样拒绝（装配省略 + 404）；**不适用** = 概念对该形态无意义，无需实现动作；**不呈现** = 功能在该形态存在、服务端可用或已裁决，仅前端对某主体隐藏；**无权限** = 形态与功能都可用，当前主体缺少授权点（服务端 401/403）。呈现层标记只描述前端可见性，永远不构成权限边界。

## 3. 形态能力矩阵

| 能力维度 | Platform | Standalone | CLI |
| --- | --- | --- | --- |
| 身份认证与用户体系 | 已实现：统一账号、共享会话、MFA、OIDC、人机验证、客户端 JWT/刷新与个人 API 令牌 | 不装配：无账号主体，`capabilities.authentication=false` | 不装配 |
| 权限控制 | 已实现：权限点 + 菜单/动作 + operation 三层授权，super_admin 保留集，部门数据范围 | 不装配角色模型；服务端仍 fail-closed，本地可达即边界 | 不适用 |
| 数据持久化 | 已实现：SQLite/PostgreSQL/MySQL，core+platform+module.notes 命名空间 | 已实现：web 三方言、desktop 仅 SQLite；当前 core+platform+module.notes，共享 schema 不开放身份治理 | 不装配：无数据库 |
| 配置 | 已实现：全局设置（仅管理端）+ 设备偏好 | 设备偏好；无实例级设置页面或可写设置项 | 不适用（仅进程日志环境变量） |
| UI / 菜单 / 页面 | 用户工作区 + 管理后台双 SPA，服务端投影导航；业务控制台可用独立外壳和导航 | 已实现：单工作区，客户端默认导航，两载体同一套页面 | 不适用 |
| API 适配 | 已实现：HTTP `/api/v1` 全量 + admin 镜像 | 受限：HTTP 仅本地面（bootstrap/settings/updates/notes/core 与本地业务附件），admin API 一律 404；desktop 走 Wails 桥 | 已实现：进程内 Cobra 命令 |
| 生命周期 | 已实现：lifecycle.Stack + 优雅排水 + 可选 loopback 指标 | 已实现：web 同左；desktop 用 Wails 回调，无指标面 | 不适用：无组件栈 |
| 后台任务与调度 | 已实现：平台调度器 + 任务管理 API | 受限：两载体均有文件清理与本地告警；web 另有日志保留定时器，无平台任务管理 | 不装配 |
| 文件与对象存储 | 已实现：业务上传 + local/minio/s3/oss/cos、直传、续传、签名访问；存储设置与全局文件治理仅后台，文件治理保留给超级管理员 | 已实现：本地业务附件、续传、下载与清理；不装配云存储管理（[ADR-0043](../adr/ADR-0043-business-file-boundaries.md)） | 不装配 |
| 更新与分发 | 条件支持：编译期 updater；后台定时检查、管理端确认签名安装；tar 可更新，Docker 仅检查；关闭时仅版本号 | 条件支持：同一编译开关与后台检查；web 本机 loopback 更新、desktop 原生更新；关闭时仅版本号 | 不装配 |
| 审计 | 已实现：写入 + 元数据 + 查询/导出 | 受限：仅写入 core 审计表，无查询面 | 不装配 |
| 邮件 / 通知 / 公告 / 站内信 | 已实现 | 通知收件箱已装配（ADR-0045 第二期，无公告与外部渠道） | 不装配（无数据库；组合根 `internal/bootstrap/core.go` 仅装配共享 Core） |
| 备份恢复 | 已实现：离线加密备份（含云对象） | 已实现：web/桌面快照分支 | 不装配（无数据可备份） |
| 安装 | 已实现：安装向导 + 管理员种子 + profile 固化 | 已实现：web 向导（无账号步骤）；desktop 自动初始化 | 不装配 |
| 模块装配 | 已实现：模块全能力（权限点/导航/迁移/调度/桥贡献） | 已实现：本地作用域 + desktop 桥贡献 | 不装配：模块特性结构性关闭（`internal/runtime/profile.go` 按 `profile != CLI` 装配，与模块 edition 无关） |
| 运行监控 / 可观测性 | 已实现（P0/P1）：super_admin 专属「运行监控」目录四页（概览/服务/资源/运行事件）+ 宿主机硬件视图，管理员工作台含状态摘要；告警已实现（T4 方案二：完整告警——规则端点仅 super_admin、后台检测、notifycontent 通知）；外部 `/metrics` 保持 loopback 可选 | 已实现（P0/P1）：两载体等效，工作台资源行及业务区右侧程序状态和机器信息，窄屏堆叠；无业务内容时聚合双卡居中，不装配独立监控页或菜单（Web 仅回环只读、desktop 经桥）；告警已实现（T4 方案二：内置默认规则本地检测、写入运行事件、不发送外部通知，两载体等效） | 不装配（运行监控中心与告警为规划外；实例离线诊断属 Web 包运维面） |

证据锚点：装配省略点 `internal/install/manager.go`（attach）；策略与形态隔离 `internal/adapter/http/policy.go`、`internal/adapter/http/router.go`；能力声明 `internal/runtime/profile.go`；设置分组过滤 `internal/settings/service.go`（`applies`）；迁移目录 `migrations/catalog.json`；桌面装配 `internal/bootstrap/local/local.go`；CLI 组合根 `internal/bootstrap/core.go`；前端能力判定 `packages/web-ui/src/routes.ts`、`packages/web-ui/src/permissions.ts`。

## 4. 不可违反的产品边界

标注说明：**[源码强制]** 违反即编译失败或运行时拒绝（`scripts/check-boundaries`、策略中间件或装配缺失兜底）；**[产品约束]** 维护者确认的产品意图，当前实现与其一致，改变它属于产品决策，须先修订本文并获维护者确认；**[维护约定]** 文档与流程纪律，靠评审与检查维持。

1. CLI 不启动 HTTP server、不拥有持久化状态，也不装配应用 HTTP 适配器、Wails、SQL 驱动和平台身份模块；允许在适配器和组合根使用出站 HTTP 客户端。依赖检查强制装配边界，但不能区分标准库的客户端与服务端调用，禁止启动服务须通过代码评审和行为验证。Web 包运维子命令与 ops 工具不属于 CLI 形态（见第 1 节）。证据：`internal/adapter/cli/command.go`、`internal/bootstrap/core.go`、`scripts/check-boundaries`。
2. [产品约束] Standalone 是单用户产品，但**不等于 Platform 超级管理员**：不得因没有身份体系就默认继承平台管理能力。平台身份治理服务（internal/platform）、管理端 API 与管理后台 SPA 不得被 Standalone 装配或暴露；运行时边界仍为装配省略 + 非 platform 管理接口 404。**物理表存在是独立事实**：沿用现有 Catalog，三个 UI profile 都包含 platform（ADR-0042 整合的单一 @1 终态基线），Standalone 会创建 RBAC 等表但不开放对应治理能力。本次保留该成员归属，数据库隔离后续独立决策，见 [ADR-0046](../adr/ADR-0046-credential-delegation-role-concurrency.md)；不能以表存在推导功能已装配，也不能依据旧隔离表述擅自删除本地表或改 profile。
3. [产品约束] Standalone 两个载体的功能集、业务语义、菜单与页面呈现规则必须一致；差异只允许来自第 5 节清单，且新增差异必须先在本文明示。
4. [源码强制 + 维护约定] 契约与形态隔离分四层执行，新增接口时各层都要落实：
   - **契约声明**（维护约定）：operation 必须带 `x-unicore`（access/permissions/superAdmin 等）。
   - **策略中间件**（源码强制）：整体缺失 `x-unicore` 的已注册路由直接 500（ROUTE_POLICY_UNDECLARED）；`profiles`、access/permissions/superAdmin 均由中间件执行（非允许 profile 返回 404），且权限点/operation/superAdmin 校验仅在 web-platform 生效（`internal/adapter/http/policy.go`）。
   - **装配省略**（源码强制）：identity/branding/mailer 与云存储仅在 web-platform 装配；Standalone 的 files 仅为本地业务附件，不暴露平台存储管理接口。
   - **handler 自查**（纵深防御）：各非全形态 handler 仍保留 profile 自查（如 `notes.go`、`announcements.go`、`updates.go`），即使路由层配置或单元测试绕过中间件亦不暴露跨形态能力。
   前端隐藏菜单或按钮不构成权限控制。Standalone 页面只呈现已装配的本机能力；平台专属功能与载体不具备的能力不显示占位、标签或权限引导，直达地址按不存在处理。
5. [源码强制] 菜单授权不授予 API：menu_ids、action_ids、operation_ids 三个命名空间相互独立，服务端授权是唯一执行点（会话投影只读存储权限点，无运行时派生，`internal/adapter/storage/platformsql/repository.go`、[ADR-0050](../adr/ADR-0050-explicit-authorization-baseline.md)）。
6. [源码强制] profile 在安装后不可变（`internal/install/manager.go`）；不得提供运行期形态切换。发行包默认 profile 的部署期覆盖属有意设计（[D15 已裁决](pending-decisions.md)）。
7. [源码强制] 业务模块不得在 desktop/CLI 装配路径引入平台模块；依赖向内规则见 [后端规范](../02-standards/backend.md)。
8. [维护约定] 矩阵与清单的状态以源码为准：不得把未实现写成已实现，不得用文档表述替代装配证据。

## 5. 载体层允许的差异

以下差异源于载体本身（HTTP 服务 vs 桌面壳），**不构成产品功能差异**，无需逐功能再声明：

| 维度 | Standalone(Web) | Standalone(GUI) |
| --- | --- | --- |
| 传输通道 | HTTP `/api/v1`（本机/局域网）；附件使用授权短链接下载 | Wails 原生桥，无 HTTP 服务；附件使用系统保存对话框 |
| 前端路由历史 | Browser history | Hash history |
| 首次初始化 | 安装向导（无账号步骤），可选数据库方言 | 自动初始化 SQLite + flock 单实例锁 |
| 进程配置面 | `config.LoadWeb`（显式 `--config`/env/flags，分组 v1 Schema + `modules` 扩展） | `config.LoadDesktop`（环境变量 + 可选 `<data_dir>/config.yaml`，支持 `logging`/`standalone`/`updates`/`modules`） |
| 文件日志 | 环境变量 opt-in | 默认开启 |
| 更新部署 | `tar` 部署，`/updates` 仅 loopback | `native` 部署，桥接触发，平台签名要求见更新链 |
| 管理后台资产 | 包内含 admin 资产但对 standalone 请求 404 | 不含 admin 入口 |
| 独立 API 开发者文档 | 条件支持（`api_docs` 开启后公开只读，不属于工作台页面） | 不适用（无契约 HTTP 端点；见 [决策 D2](pending-decisions.md)） |
| 进程监控 | 可选 loopback `/metrics` | 无 |
| 本地面暴露强度 | 统一 loopback（2026-11 决策 D3，2026-11-20 修订）：`/updates*`、`/settings`、`/monitor*` 与 `platform-session` 本地面（`core/execute`、`inbox`、`events`）均要求 Host 与 TCP 对端为本机回环（`httpadapter.localLoopback`），远程直连一律 403，不再依赖外层访问控制 | 不适用（无 HTTP 面） |
| 窗口关闭行为 | 不适用（浏览器标签关闭只断开会话，服务进程不受影响） | 关闭即隐藏到后台运行：macOS 应用级隐藏（点 Dock 图标或菜单栏托盘「打开」恢复，Cmd+Q / 托盘「退出」真正退出；内容全尺寸自绘标题条）；Windows/Linux 隐藏窗口（托盘图标恢复，「退出」菜单真正退出）。见 [ADR-0048](../adr/ADR-0048-desktop-close-background-tray.md) |

除上述清单外，同一功能在两个载体上呈现或行为不一致的，按实现缺失处理：或修复对齐，或作为 [待决策](pending-decisions.md) 提交维护者裁决。

## 6. 维护要求

事实权威归属（同一事实在多篇文档出现时以权威处为准，其余只做引用摘要，不得各自演化）：

| 事实类型 | 权威位置 |
| --- | --- |
| 形态定义、能力存在性、载体差异、状态语义、术语 | 本文第 1–3 节、第 5 节 |
| 功能单元明细（API、持久化、门控、证据） | [功能适用性清单](feature-inventory.md) |
| 各访问主体的呈现与访问行为 | [功能呈现与访问规范](feature-presentation.md) |
| 未决边界与文档漂移记录 | [待维护者决策清单](pending-decisions.md) |

变更传播（改动后必须检查的下游文档）：

| 变更类型 | 必须同步 |
| --- | --- |
| 新增/修改功能单元 | 功能适用性清单；有页面/菜单/仪表盘变化时加功能呈现与访问规范 |
| 能力装配变化（某形态开始/停止装配某能力） | 本文第 3 节矩阵 + 功能适用性清单 |
| 载体差异变化 | 本文第 5 节清单 |
| 状态语义或术语变化 | 本文第 1.1、2 节，并复查两矩阵与模板的用词 |

- 功能新增/修改后同步更新 [功能适用性清单](feature-inventory.md) 与 [功能呈现与访问规范](feature-presentation.md)；重大形态归属选择新增 ADR。
- 本文登记于 `framework.manifest.json` sources（`productForms`），由 `make docs` 纳入 AI 上下文；修改文件路径时同步登记。
- 发现实现与本文矛盾时：以源码为审计依据记录到 [待维护者决策清单](pending-decisions.md)，不得擅自修改产品行为使文档一致。
