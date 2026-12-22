<!-- Author: yunnuo <ymz@ebox.vip> -->
# 创建自己的应用

本页介绍如何创建独立产品、运行应用，以及定位业务扩展入口。创建后按 [应用模板与功能开关](features.md) 配置可选集成，再接入自己的业务模块；框架源码中的 Notes demo 仅供阅读和对照，不随应用模板导出。

## 创建项目

先按 [快速开始](index.md#准备环境) 准备工具链，并确认框架源码仓库没有未提交修改。目标目录必须尚不存在，且位于框架仓库之外：

```sh
pnpm create:project --directory ../my-app --name 'My App' --slug my-app --module github.com/team/my-app --bundle com.team.myapp --repository https://github.com/team/my-app --author 'My Team <team@example.com>'
cd ../my-app
make install
make docs
make dev
```

打开命令打印的地址，按 [首次安装](index.md) 完成初始化。MIT 许可允许商用、修改和再分发，需保留版权与许可声明。

### 创建器会生成什么

| 内容 | 结果 |
| --- | --- |
| 产品身份 | 替换名称、Go module、CLI/运维命令、桌面标识、服务与发行名称 |
| 应用作者 | `--author "Team <email>"` 写入 `product.identity.json` 与 `project.provenance.json`；应用自有代码（业务 Go/SQL/md）用该作者头即可通过作者检查，无需框架作者头；缺省保留框架作者 |
| Git 仓库 | 初始化本地 `main`，可选的 `--repository` 配置为 `origin` |
| 框架来源 | 只读 `framework` 远端与 `project.provenance.json` 保存上游来源 |
| 应用更新 | 清空上游 OTA 仓库和公钥，由你配置自己的更新渠道 |

创建器不会创建托管仓库或推送代码。首次推送前先建立自己的远程仓库。需要后续三方合并升级时，请使用带有 `framework-template` 历史的 Git clone，详见 [框架源码升级](framework-upgrade.md)。

Git 来源中选中的文件有未提交修改时，创建器默认拒绝导出。明确需要使用这些改动时，可加 `--allow-dirty`，来源记录会包含修改状态。源码 ZIP 可以创建项目，但缺少模板历史，不能自动同步框架。

## 设置名称、品牌和域名

- `product.identity.json`：产品名称、Go module、命令、桌面与服务标识。修改后执行 `pnpm product:generate`、`pnpm product:check` 和 `pnpm check:residuals`。
- `assets/brand/identity.json`：Logo 和图标来源。
- `assets/theme/tokens.json`：主题令牌。品牌或主题修改后执行 `pnpm design:generate`。

产品身份的投影规则见 [产品身份参考](https://unicore.ebox.vip/02-standards/product-identity)，界面定制见 [设计系统](https://unicore.ebox.vip/02-standards/design-system)。域名在部署时配置 DNS、反向代理和 TLS；安装向导默认使用浏览器实际访问地址。生产配置和实例数据保存在仓库之外。

## 定位业务代码

| 位置 | 用途 |
| --- | --- |
| `internal/domain`、`internal/usecase` | 共享领域规则、用例与 ports |
| `internal/modules/<slug>/` | 自包含业务模块，包含领域、用例、存储和模块描述符 |
| `internal/adapter/http` | HTTP 传输、输入校验和接口装配 |
| `internal/modules/notes/desktop` | 笔记模块的 Wails 桥贡献 |
| `packages/contracts/openapi.json` | API 与 DTO 的源契约 |
| `packages/web-ui/src/modules/` | 共享 React 业务页面 |
| `migrations/catalog.json` | 数据库命名空间、版本与依赖 |

领域层不依赖 HTTP、Wails、SQL 或认证；用例通过 ports 访问外部能力。CLI 直接调用共享 Core，不引入平台身份或数据库。完整示例见 [笔记模块源码导读](https://unicore.ebox.vip/03-runbooks/business-example)，分层规则见 [后端参考](https://unicore.ebox.vip/02-standards/backend)。

## 添加接口、权限和页面

1. 修改 OpenAPI 的 schema、operation、输入输出和 `x-unicore` 访问策略，执行 `pnpm generate` 生成 DTO 与 SDK。
2. 在领域和用例实现业务规则，通过 Repository port 读写数据，再连接 HTTP 或桌面入口。
3. Platform 的服务端检查权限和资源归属；菜单、按钮、API 授权相互独立。账号可持多个角色，用户与管理工作台共用会话。
4. 前端通过 AppClient 调用接口，复用 WorkspaceLayout、表单和消息组件。界面同时提供中英文，运行 `pnpm check:i18n`。

Web 在线接口参考可通过 `APP_API_DOCS=true` 开启独立 `/api-docs` 和原始 `/openapi.json`，默认关闭；启用后公开只读，无需管理员或用户登录。完整契约不等于当前形态启用或当前账号可调用，见 [中英文开发者文档](api-reference.md)。开发细节见 [前端页面装配基础](frontend-foundations.md)、[UI 组件](ui-components.md)、[API 契约](https://unicore.ebox.vip/02-standards/api-contract) 与 [权限参考](https://unicore.ebox.vip/api/permissions)。

### 业务导航规划

先根据页面管理的对象归类，再决定由谁操作。订单、工单、客户、产品许可证的使用和管理都属于应用业务。个人使用默认进入用户工作区；跨用户管理、审批、吊销或更改业务规则应按产品需求明确放在管理后台或独立业务工作台，并配置对应业务权限。管理员工作台还承担框架和实例治理。「系统管理」承载系统设置、平台账号与权限、审计、运行监控和框架更新。比如许可应用可以将「许可证管理」和「签发记录」放在独立运营工作台，框架自身的「系统更新」留在系统管理。

内置菜单是框架的默认布局，业务一级目录数量由实际工作流决定。相关业务操作可复用自己的目录，独立业务可以新增一级目录，单页业务也可以直接作为一级入口。规划时分别写明适用 Profile、工作台（用户或管理员）、区域、父级、顺序和权限。

- **Platform**：在模块和前端登记业务页面。新增业务页默认将模块的 `NavigationPage.Surfaces` 设为 `user`。只有需求明确指定某页要在管理员工作台呈现时，才为该页声明 `administrator`，区域仍为业务区。`system`、`administration`、`monitor` 和 `ai` 是框架的治理分组。在「菜单管理」可先建业务区的一级目录，再把已登记的页面放到下面。若应用需要交付默认树，按现有的前后端导航模型维护种子，并验证已有实例的菜单配置可保留。
- **Standalone**：Web 与桌面共享本地业务导航，可在本地默认树组织适用的业务入口。两载体均不装配 Platform 的管理员工作台和菜单编辑器。
- **CLI**：用命令树组织业务，不适用图形菜单规则。

菜单父级和排序只决定入口的组织方式。页面登记的 surfaces 同时约束菜单投影和直接访问，包括超管；旧菜单不能扩大代码登记的范围。启动时修正已持久化页面的失效工作台绑定，保留节点 ID、标签、隐藏/禁用意图及角色/API 授权，不恢复已删除页面。进入页面和调用 API 仍须遵循应用的页面权限、服务端契约和数据归属规则。

### 注册独立业务控制台

超管、运营、代理和客户可以使用不同的工作台：超管沿用管理后台，其余按权限注册多个业务工作台，同一账号可进入多个已授权工作台。角色用于分配权限，不以角色名称硬编码工作台。需要独立首页、导航或外壳的 Platform 应用，可以在用户 Web 入口从 `@unicore/web-ui` 导入 `defineConsoles`，将 `defineConsoles({ id, title, permission, shell, pages })` 的返回值传入 `<Workspace consoles={consoles} />`。例如以 `partner` 注册 `/workspaces/partner`，页面 `orders` 和 `reconciliation` 分别声明自己的权限点。根入口打开当前账号可达的第一个页面；有权限的账号也能从账号菜单进入。外壳通过 `navigation` 与 `children` 渲染独立导航和页面；需要侧栏几何时复用 `WorkspaceLayout`，不自行算偏移。控制台和页面标题和其他 UI 一样提供双语消息。

子路由与详情页由页面自行渲染：`/workspaces/<id>/<page>/<rest…>` 的剩余段经页面 props 的 `path` 传入（如 `/workspaces/partner/orders/42` 使 `path` 为 `['42']`），深链接与刷新天然可用；跳转用 `consolePageHref(consoleId, pageId, …rest)` 构造地址。切换工作台只改变呈现，不改身份与权限并集；每个工作台的查询缓存与页面状态由独立缓存作用域持有，切换后上一工作台的缓存与状态被清空，不跨工作台复用。入口权限（`console.permission`）决定账号能否进入该工作台，页面权限（`page.permission`）决定渲染哪个页面；两者都只是呈现门禁，服务端授权独立生效。

在后端模块登记进入与页面使用的权限点，在角色管理给代理业务员、财务等角色分别授予所需权限；实际请求仍走独立契约 operation 和资源校验。控制台定义不是授权策略，也不改变账号的多角色并集。系统治理仍放内置管理后台；自定义控制台没有新的登录 Cookie、API realm 或产品 profile，导航由代码注册，内置菜单编辑器不会改它。`/workspaces` 是业务控制台保留前缀；已在该地址部署管理后台的实例需要先将后台迁到另一前缀。

### 业务资源的服务端授权

业务主体关系（如代理与订单的归属）属于业务模块，框架只提供身份、授权与数据范围基础。模块按既有三层完成服务端校验，前端传入的角色名、主体 ID 或工作台 ID 一律不可信：

1. **权限点与 operation**：每个读写 operation 在契约中声明 `x-unicore.permissions`/`permissionMode`；handler 用 `require(...)` 复核权限点，运行时策略中间件按访问类与授权集 fail-closed。
2. **数据范围**：需要按组织或本人收敛时，用 `identity.Store.DataScope(ctx, user, "<资源权限点>")` 解析 `ScopeFilter`，用户拥有的资源逐行用 `scope.Contains(subjectID)` 校验；部门拥有的资源用 `DepartmentScope(ctx, user, "<资源权限点>")` 与 `ContainsDepartment`，保留空部门且不枚举成员。写操作在存储事务内持有安装锁，用户资源用 `AuthorizeScopedMutation`，部门资源用 `AuthorizeDepartmentMutation`，转移用 `AuthorizeDepartmentTransfer` 同时校验持久化源与目标，并交集校验浏览及写权限范围。笔记管理（`internal/adapter/http/notes.go`）是完整参考实现。
3. **主体关系**：超出现有数据范围表达的业务归属（如"代理只能看被授权的订单"）由模块自建关系表并在查询与写入两侧校验；同一账号持有多角色时按显式权限并集生效，业务上下文不得放大授权。

## 应用发版与框架版本

应用拥有独立的产品版本：根目录 `VERSION` 是唯一手工来源，`package.json`、OpenAPI、桌面信息与 Go buildinfo 都由 `pnpm version:sync` 从它生成。创建时默认 `0.1.0`，可用 `--version` 指定；`pnpm framework:sync` 只更新框架代码，不会提高或覆盖应用版本。发版流程：在 `## Unreleased` 写好中英文条目，执行 `pnpm release --release X.Y.Z`（`version.mjs --release` 校验递增并归档条目），再走自己的发布渠道。`project.provenance.json` 同时记录创建时的框架来源与当前已成功集成的框架版本、源码提交和模板提交。

## 数据库迁移与文件

数据库变更在自己的业务命名空间内追加迁移，由 Catalog 声明版本和依赖。当前三个图形 profile 均包含 `core`、`platform` 和默认开启的 `module.notes` 命名空间；Standalone 创建相应表不表示装配平台账号或管理能力。CLI 不装配数据库。具体集合以 `migrations/catalog.json` 为准。

框架表保留 `unicore_` 前缀，业务表可自行命名。已交付的迁移 SQL 保持原字节和 checksum；新增版本需提供各适用方言的 SQL、兼容说明及恢复步骤。见 [数据库迁移](https://unicore.ebox.vip/02-standards/database-migrations)。

文件通过 `file_id` 与存储 port 使用，业务不拼磁盘路径或持久保存签名 URL。笔记附件同时支持 Platform 与 Standalone，见 [文件存储](storage.md)。

## 扩展设置、通知与后台任务

模块描述符的 `Settings` 登记实例级业务分组，后台基础设置自动显示双语标签与字段；敏感值、校验、权限和审计复用框架。定义与示例见 [业务设置扩展](configuration.md#开发者扩展业务设置)。Standalone 不提供实例设置页。

Platform 可复用邮件、企业微信群机器人、Webhook 和站内信；Standalone 两载体可复用本地收件箱。模块描述符用 `NotificationTypes` 登记站内类型、`NotificationEvents` 登记站外事件；站外投递由后台 worker 执行，桌面站内消息经 Wails 刷新。业务事务与四类接入示例见 [通知接入](notifications.md)。

后台任务通过 `internal/scheduler` 的代码注册表登记，管理页面只查看、启停和手动触发已注册函数，不执行任意脚本。默认任务包括邮件队列、文件清理和公告时间检查，见 [任务管理](https://unicore.ebox.vip/03-runbooks/admin-tools#定时任务)。

## 验证与跟进框架更新

```sh
make docs
make test
make build-web build-cli
```

模板导出时不携带框架回归测试套件，因为共享夹具依赖 Notes 示例；初始 `make test` 仍执行生成、文档、类型和构建检查。接入业务后应为模块补充 Go、Vitest 与 E2E 用例，而不是批量回拷框架测试，避免重新引入示例依赖并在同步时制造冲突。页面变更还需检查权限状态、双语和窄屏；桌面变更在目标系统构建并验证原生窗口。数据库变更应使用隔离实例验证适用方言。运行时升级前按 [备份恢复](backup.md) 演练恢复。

新建业务源码可使用 `product.identity.json` 的团队作者配置，框架已有文件保留原作者与许可证。通过 `pnpm framework:check` 检查上游模板，使用 `pnpm framework:sync` 合并更新，流程见 [框架源码升级](framework-upgrade.md)。

开发途中若遇到可复现的框架通用问题，按 [上游反馈流程](framework-upgrade.md#应用反馈与框架通用问题) 查找或提交 Issue。即使已经在应用内临时修复，也要保留对应的上游记录，方便模板更新后核对。

## 替换示例业务

框架源码中的笔记与 CLI 文本分析均为参考业务，应用模板已移除 Notes。业务模块从 `internal/modules/<slug>` 接入；构建开关、旧模板应用的迁移与数据边界见 [应用模板与功能开关](features.md)。

### 部门业务产物的受控下载

部门资产的审计创建者不是当前归属。业务模块持久化资源 department_id/version/deleted_at 及 file_id 引用，在列表、计数、明细、删除与归档使用相同范围。`files.ControlledStore` 提供可插拔私有字节访问：实现 `ResourceAuthorizer.WithResourceFiles`，从当前主体重新解析操作权限及部门 scope，在读事务/锁内校验每个文件的当前资源归属，返回绑定主体、Revision 与有序文件清单。对象键必须不可变，模块负责引用保护和清理账本。

由 `Sign` 签发短期 token，模块自己声明的已认证下载 API 每次用当前请求调用 `Open`，再流式输出并在取消时关闭 reader；多文件自动重新生成 ZIP。不要将部门产物注册成个人文件、伪造 Admin、扩大 CreatorIDs，或把 ZIP/云直链交给静态缓存绕过当前授权。转移/删除/产物替换递增 Revision，旧 token 在打开对象前失效；已发出字节无法撤回。框架没有具体设备或订单业务，模块仍负责其资源查询、分页/计数及批次历史外壳。既有个人文件继续使用原有所有权规则。

### 额外 API 根版本

优先在 `/api/v1/<module>/<business-version>/...` 组织业务版本。确需独立根时，在唯一 OpenAPI 声明完整 `/api/vN/...` 路径与 x-unicore 策略，生成 SDK operation，然后通过 `httpadapter.Config.APIVersions` 登记 `APIVersion{Root: "/api/v2", Register: registerBusiness}`。Register 接收受控 Chi router；嵌套注册仍逐叶子匹配完整契约。不要自行 Mount 原始 handler、重写成 v1 或手拼客户端路径。

所有显式根共享维护模式（bootstrap/admin/health 例外）、profile、会话/权限、PAT、CSRF/Origin、登录限流、审计与 JSON 错误。模块用 `httpadapter.RequestSession(r)` 读取已鉴权主体，不能通过重新读 Cookie 扩大 Bearer 主体。v1 的认证/OIDC/文件接口保持原路径，不自动复制；未知根 404，未声明叶子 fail-closed。新增模块的真实路由↔契约遍历须覆盖完整注册表。

## 扩展概览

需要优先展示的业务组件在注册时指定 `placement: 'primary'`，放在概览标题下、公告或管理统计前。省略该字段或指定 `placement: 'footer'` 则显示在末尾。无可用内容时让 `render` 返回 `null`，不保留空卡片。

框架提供按管理、个人及本地上下文区分的概览外壳和共享可视化，不要求派生产品保留笔记。管理页在 `pages/admin/overview.tsx` 单独装配，通用个人/本地入口在 `pages/overview.tsx`，共享 KPI、趋势、面板和表面规范位于 `components/overview/`。默认笔记业务模板独立放在 `modules/notes/overview.tsx`，用于演示真实数据、继续工作、筛选与近期更新；`FEATURE_NOTES=false` 时该 chunk 与笔记请求一并移除，框架入口仍可使用。

接入自己的业务时，先关闭或替换 Notes demo，再通过 `DashboardWidgetRegistry` 注册唯一 id 的 widget，并将 registry 传入对应的 `Workspace` 或 `AdminWorkspace`。widget 在组件内经 AppClient/Query 读取真实数据，自行依据形态、工作台和授权判断呈现；服务端独立鉴权。完整业务工作台也可使用前述独立控制台扩展。不要用运行正常常量、样例指标或重复活动图填补生产空态；新增指标先确定主体、时间口径和数据源，按各工作台职责组织内容。

Standalone 概览放置主业务组件（`placement: 'primary'`）、可用业务入口或示例及补充业务组件（默认 `footer`）。有业务内容时框架默认提供资源趋势、程序状态、主机资源三张定制卡，资源行和业务明细行共用左宽右窄的列宽。窄屏堆叠，无业务内容时聚合双卡居中。系统更新只留在侧栏。状态区默认展示主机资源和程序状态，无需注册。Web 和桌面入口向 `Workspace` 传入 `new DashboardWidgetRegistry({ standaloneStatus: false })` 即可省略默认组合及其请求，不影响底层采样和本地告警。

在工作台自己的页面中从 `@unicore/web-ui/widgets/standalone` 引入 `StandaloneStatus`。`<StandaloneStatus />` 默认显示 `resources`（主机资源）和 `app`（程序状态）。只需要部分指标时，按希望的顺序传入 `cards`，例如 `<StandaloneStatus cards={['cpu', 'memory', 'network']} />`。重复项只展示一次，空数组不展示也不请求。

| `cards` 键 | 独立组件 | 显示内容 |
| --- | --- | --- |
| `cpu` | `CpuUsageCard` | 主机平均使用率和逐核柱图，柱序代表逻辑核心编号，不是时间 |
| `memory` | `MemoryUsageCard` | 刻度仪表、总量、已用量和可用量 |
| `disk` | `DiskUsageCard` | 数据目录所在卷的可用空间、占用比例、已用量与总量，不展示路径 |
| `network` | `NetworkCard` | 接收和发送速率；先比较累计量，有两份速率样本后显示上收下发的镜像曲线 |
| `machine` | `MachineInfoCard` | 操作系统、架构、CPU 型号、物理和逻辑核心数 |
| `resources` | `HostResourcesCard` | 三枚并排的 CPU、内存和数据盘圆环，下方显示网络收发与磁盘读写的速率和累计值 |
| `app` | `AppStatusCard` | 健康、运行时长、机器架构、进程与数据库指标，使用紧凑卡宽 |
| `trend` | `ResourceOverviewCard` | CPU、内存、数据盘使用率与网络速率的会话内趋势 |
| `runtime` | `RuntimeOverviewCard` | 与程序状态卡共享内容，按概览栏宽伸展 |
| `usage` | `ResourceUsageCard` | 与聚合主机资源卡共享内容，按概览栏宽伸展 |

组合默认每 30 秒刷新一次。选用 `network`、`trend`、`resources` 或 `usage` 时整组每 5 秒共享一次快照，页面隐藏时暂停。快照不可用时按选定的布局保留卡位，缺失数值显示「—」。网络图只在组件内保留最近 60 个点，不写入存储。要与业务组件穿插排版，用子函数接收快照，传给任意独立组件，通过 `className` 调整布局。子函数模式仍按 30 秒刷新，单卡不自行请求。下面的注册示例只保留程序卡，`framed: false` 让已有卡片免于重复包框：

```tsx
import { DashboardWidgetRegistry } from '@unicore/web-ui';
import { AppStatusCard, StandaloneStatus } from '@unicore/web-ui/widgets/standalone';

const registry = new DashboardWidgetRegistry({ standaloneStatus: false }).register({
  id: 'app-status', placement: 'primary', framed: false,
  render: () => <StandaloneStatus>
    {snapshot => <AppStatusCard snapshot={snapshot} className="max-w-xs" />}
  </StandaloneStatus>,
});
```

在工作台路由之外，需在 `QueryClientProvider` 下显式传 `source={{ client, metadata }}`。组合组件负责形态和本机检查、加载、重试和刷新；同一布局建议共用一个组合组件。Platform、缺少快照能力或非本机 Web 访问时不读取本机数据。

## 框架内置能力与扩展点速查

派生业务开发前先对照下表，优先接入框架已有插槽，避免重复造轮子（各能力均受产品形态边界约束，CLI 不装配数据库与平台身份）：

| 业务需求 | 框架内置能力 | 扩展点 / 入口 | 适用形态 | 禁止重复造轮子 |
| --- | --- | --- | --- | --- |
| 业务模块注册与元数据 | 统一模块清单与装配 | `internal/modules/<slug>` + `module.Module` + `internal/module/manifest.json` | 全部（按适配器装配） | 勿在核心文件硬编码分散注册 |
| 模块启动配置（`config.yaml`） | 分组 v1 schema、自动发现、相对路径按配置文件目录解析 | `module.Module.ConfigSection` + `config.DecodeModule` | Web / Desktop | 勿绕过校验私读自定义配置文件或散落环境变量 |
| 运行期可改设置（后台表单） | 设置注册表与校验 | `module.Module.Settings`（`settings.GroupDefinition`） | Platform / Standalone | 勿自建杂项配置表 |
| 模块预设角色与数据范围 | 首次初始化写入、不覆盖运维修改 | `module.Module.Roles`（`module.RoleDefinition`，支持 `all`/`dept`/`dept_and_below`/`self`） | Platform | 勿用角色名硬编码业务逻辑或强覆盖线上角色 |
| 后台定时任务 | 内置调度器、管理端启停/手动触发/执行日志 | `module.Module.Executors`（`module.Executor`） | Platform | 勿在业务代码裸起不可控 `time.Ticker` |
| 站内信、邮件与外部通知 | 原子通知门面、模板与收件历史 | `module.Module.NotificationTypes` / `NotificationEvents` + `notify.Notifier`（含 `NotifyAdmin`）+ 前端 `UiModule.inboxLinks` | Platform / Standalone（按渠道能力） | 勿自建站内信表或业务层直连 SMTP |
| 文件上传与对象存储 | 统一 `file_id`、分片上传、签名下载与引用清理 | `files.Service` / `filelocal` + `ReferenceChecker` | Platform / Standalone | 勿保存本地磁盘路径或临时签名 URL |
| 枚举选项与下拉字典 | 后台可维护字典 + 用户端只读接口与表单组件 | `GET /api/v1/dictionaries/{code}` 与共享字典表单组件 | Platform（Standalone 不装配） | 勿在业务表重造通用枚举管理 |
| 前端模块路由、图标与骨架屏 | 自动注册路由、5 类标准骨架屏、图标选择器扩展 | `registerUiModule` / `UiModule`（`routes` 声明 `skeleton`/`width`、`iconComponents`、`registerNavigationIcons`） | Web / Desktop | 勿手改框架核心路由/图标表 |
| 列表、表单、概览与独立工作台 | 共享壳层、表格分页遮罩、概览卡片、多工作台 | `WorkspaceLayout`、`ListPageShell`、`FormPageShell`、`DataTable` 套件、`AppForm`、`DashboardWidgetRegistry`、`defineConsoles` | Web / Desktop | 勿手写表格分页、自定义侧栏偏移或重复包框 |
| 对外 AI / MCP 业务工具 | 内置 MCP Server、PAT/OAuth 授权与调用审计 | 向 MCP 工具注册表注册代码声明的业务工具 | Platform | 勿另起无鉴权 AI 接口 |
| 数据库迁移与离线备份 | 分方言迁移目录 + 主程序内置停服备份恢复 | `migrations/modules/<slug>` + `migrations/catalog.json`；`backup\|verify\|restore` | Web / Desktop | 勿自动 `DROP`/修改已发布 SQL 字节 |

### 最小接线配方（复制参考）

后端业务模块在 `internal/modules/<slug>/module.go` 中按需声明启用的扩展点（未用到的字段留空即可）：

```go
var Module = module.Module{
	Slug:        "orders",
	Title:       "订单",
	Enabled:     true,
	Migrations:  "module.orders",
	Permissions: []contracts.PermissionDefinition{{Code: "orders:read", Group: "orders", Label: "查看订单"}},
	Navigation:  []contracts.NavigationPage{{ID: "orders", RouteID: "orders", Permission: "orders:read", Surfaces: []string{"user"}}},
	Roles:       []module.RoleDefinition{{ID: "orders_operator", Name: "订单专员", Realm: "user", DataScope: "dept_and_below", Permissions: []string{"orders:read"}}},
	Executors:   []module.Executor{{Key: "orders.reconcile", Description: "定时对账", Fn: reconcileOrders}},
	ConfigSection: &config.SectionSpec{
		Namespace:   "orders",
		Description: "订单模块启动参数",
		Example:     map[string]any{"sync_interval": "5m"},
		Comments:    map[string]string{"sync_interval": "同步间隔"},
	},
	NotificationTypes: []notify.Definition{{Type: "orders.alert", TitleZh: "订单提醒", TitleEn: "Order alert"}},
}
```

前端业务模块在 `packages/web-ui/src/modules/<slug>/index.ts` 中一次性声明路由、骨架屏原型、自定义图标与站内信跳转：

```ts
import { Package } from 'lucide-react';
import { registerUiModule, defineMessages } from '@unicore/web-ui';

const routes = defineMessages({
  orders: { label: '订单管理', title: '订单管理', description: '查看与处理业务订单。', permission: 'orders:read', icon: Package, skeleton: 'list' as const },
});

registerUiModule({
  slug: 'orders',
  routes,
  icons: { orders: 'Package' },
  iconComponents: { Package: { component: Package, category: 'business', keywords: ['订单', 'order'] } },
  inboxLinks: { 'orders.alert': entry => (entry.target_id ? `/orders?id=${entry.target_id}` : '/orders') },
});
```
