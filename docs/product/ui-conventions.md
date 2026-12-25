<!-- Author: yunnuo <ymz@ebox.vip> -->
# UI 组件约定

> 目标：任何人（或 AI）在本框架里生成任何功能界面，产出都长一个样。**组件要先用，规矩要先读。**
> 本文是生成 UI 前的必读清单；组件 API 见 [UI 组件参考](ui-components.md)，令牌见 `@unicore/theme`。

## 铁律（违反即 review 不通过）

1. **先找组件，再写界面。** 下面场景一律用对应原语，禁止手搓：

| 场景 | 用 | 禁止 |
| --- | --- | --- |
| 错误/警告/结果横幅 | `Alert` | 手写 `border-danger-line bg-danger-soft` 组合 |
| 侧滑面板 | `Drawer` | 拿 Dialog 改侧栏、手写 translate 定位 |
| 锚定浮层 | `Popover` | absolute 定位 + 手动开关 |
| 少量互斥选择 | `RadioGroup` | 手搓 radiogroup / Checkbox 冒充单选 |
| 面包屑 | `Breadcrumb` | 手写 ChevronRight 串 |
| 快捷键展示 | `Kbd` | 裸文本 |
| 页面/节标题 | `PageHeader`（页面默认 h1，节标题显式 `as="h2"`） / `PageSection` | 重复页面标题、以卡片标题冒充页面标题、手拼二级分节间距 |
| 列表页（搜索+表格+分页） | `ListPageShell`（或 `DataTableToolbar / DataTable / DataTablePagination`） | 每页自拼外层 div/gap/表格壳，或把 DataTable 套进外层 Card |
| 行选择后的批量操作 | `DataTable` 的 `selection` / `useDataTableSelection` / `SelectionActionBar` | 在工具栏与表格之间插入已选条、页面自拼 fixed 底条、选中后改变列表顶部位置 |
| 宽表格浏览 | `DataTable` 自带横向滚动与固定操作列（见 [ADR-0065](../adr/ADR-0065-wide-tables-pinned-action-column.md)） | 让列压缩换行、页面自拼 sticky 操作列、或引入 TanStack ColumnPinning 重写渲染 |
| 配置/表单页 | `FormPageShell` + `FormSection` + `FormGrid` + `FormActionsBar` | 无宽度上限让表单在超宽屏拉满、逐页手拼加载/错误卡片 |
| 只读状态/属性块 | `DescriptionList` | 拿大块灰底 Card 硬塞两行状态文字 |
| 表单字段 | `AppField / AppControllerField / AppSelectField…` | 直接 `register()` + 手写错误展示 |
| 新建/编辑实体 | `FormDrawer` + `AppFormBody` / `AppFormFooter` | 逐页拼 Drawer、正文滚动区或 sticky 操作栏 |
| 空状态/加载/错误占位 | `EmptyState` | 手写居中图标文案 |
| 指标卡 | `StatCard` | 手搓 stat 卡片 |
| 面板 | `Card` 系 | 手写 `rounded-xl border border-line bg-surface` |
| 轻提示 | `useMessage` | `alert()`、自制 toast |

2. **颜色只用语义 token**（`bg-surface`、`text-ink`、`text-danger`…），禁止字面量（`bg-blue-500`、`#hex`）及页面内自建主题常量。正文层级使用 `text-ink` / `text-muted` / `text-subtle`；链接、选中态与状态反馈使用对应强调/状态 token，不以颜色单独传达含义。边框与低对比表面为默认层次，阴影仅用于真实浮层或需要区分的叠层。
3. **图标统一走语义线宽与原语**：Lucide 图标线宽由 `assets/theme/tokens.json` 的 `icons.strokeWidth`（`--icon-stroke`）全局统管；常规图标尺寸使用 16/18（或 `@unicore/ui` 的 `Icon` / `IconBadge` 刻度），颜色跟随文本角色或语义 `IconBadge` 衬底，不手搓杂乱尺寸与孤立边框圆角盒。派生模块需要新增菜单图标（额外 Lucide 图标或业务 SVG 组件）时，通过 `registerUiModule({ iconComponents })` 或 `@unicore/web-ui` 的 `registerNavigationIcons` 注册（支持分类与中英文搜索关键词），不修改框架内置图标目录文件。
4. **间距只用 4px 刻度**：组内 16（gap-4/p-4 起）、分组间 24（gap-6）、卡片内边距 20 起（p-5）、页面 gutter 由 WorkspaceLayout 负责。禁止 `mt-[13px]` 这类任意值。
5. **动效统一走令牌原语**：`@unicore/theme` 提供绑定 `--motion-fast`（150ms）/ `--motion-normal`（220ms）/ `--motion-slow`（320ms）与 `--motion-ease-*` 的合成动效工具类（`animate-in`/`animate-out`、`fade-in-0`、`zoom-in-95`、`slide-in-from-*`）及语义预设（`ui-motion-fade`、`ui-motion-modal`、`ui-motion-floating`、`ui-motion-drawer-end`/`start`、`ui-skeleton`、`ui-busy-bar`、`ui-collapsible`）。常规状态过渡只写 `transition-colors`（或显式列出属性），禁止 `transition-all`、`hover:scale` 大位移、装饰性脉冲和动画 top/left。所有动效均受 `prefers-reduced-motion` 统管，减少动态时自动退化为静态表面并保留文字状态与最终值。
   页面淡入使用仅改变透明度的 `ui-motion-fade`，避免在页面祖先上保留 transform，使批量操作等 fixed 后代继续相对视口定位。
6. **文案**：界面文字无感叹号、无句号结尾、按钮用动词、占位符用名词短词（"搜索"而非"搜索xxx…"）；所有文案必须经 `t()` 并同步 en.json。
7. **表单**：字段一律包 `AppField` 系（自带 label/aria-invalid/错误展示）；错误信息来自契约校验，不手写。新建/编辑实体默认用 FormDrawer，固定标题和 footer、正文独立滚动；Modal 留给确认、查看和短临时任务。字段默认单列，成对短字段才在 `sm` 起双列，375px 单列。业务页不得自行设置滚动区、sticky footer 或 Drawer 尺寸。

## 组合模式

- 列表页骨架：优先使用 `@unicore/web-ui/shells` 的 `ListPageShell`（内置 `PageContainer` + `PageHeader` + `DataTableToolbar` + `DataTable` + `DataTablePagination`）。标准工具栏合并页面主操作、搜索、筛选（`filters` 槽内的 `SimpleSelect` 自动紧凑排版，无需手写魔法宽度）与列菜单；行选择后的批量操作进入共享浮动选择条（`DataTable` 的 `selection` 或 `SelectionActionBar`，见 [ADR-0057](../adr/ADR-0057-floating-table-selection-actions.md)），不得在列表流中插入已选块或页面自拼 fixed 底条；行操作留在行内。普通数据列表不再外包 `Card`/`CardContent`；表格自身已带单层边框与 surface 表面。
- 配置与页面表单骨架：优先使用 `FormPageShell` + `FormSection` + `FormGrid` + `FormActionsBar`。`FormPageShell` 默认限制 `max-w-5xl`（`width="form"`）并注入 `ControlLabelProvider layout="stacked"`，防止超宽屏拉伸与标签高度不一致；`FormSection` 默认 `layout="split"`（左标题说明、右 `outlined` 卡片），`FormGrid` 在 `sm` 以上双列、375px 自动单列。
- 页面内子分节与状态详情：带标题/操作的页面子区域用 `PageSection`；基础设施、端口、节点等只读键值信息用 `DescriptionList`。
- 工作区顶栏并排展示唯一 h1 与全局工具，不显示默认面包屑或页面描述；业务操作留在正文。页面自带 PageHeader 时由页面拥有标题；其余注册页由 Workspace 依据路由 label 提供共享 PageHeader。标题归属采用显式路由元数据，不通过 DOM 查询或 CSS `:has` 猜测；独立认证/安装/状态页各自拥有唯一 h1。
- WorkspaceLayout 唯一管理正文 gutter、导航占位与断点，固定 LTR。页面只组合内容和响应式栅格，窄屏主操作可换行，宽表格在自身容器内滚动。
- 普通数据列表由工具栏、单层细边框表格和分页直接组成，不再套 Card/CardContent 形成多层底色与内边距；表头保持透明或同 surface，行分隔线承担阅读分组。
- 反馈分层：行内校验用 AppField 错误、操作结果用 `useMessage`、阻断性错误用 `Alert`、确认用 `ConfirmDialog`。不要混用。
- 实体表单：`FormDrawer` → `AppForm layout="panel"` → `AppFormBody` + `AppFormFooter`；抽屉头部、滚动正文和固定操作区由共享组件负责。短确认/查看/少量字段临时编辑仍可用 `Modal`。
- 实体字段：固定上置标签，白色或暗色主题 surface 底色、细边框；普通输入高 36px、字段间距 16px、标签与控件间距 6px。默认单列，不以额外卡片、分组横线或浮动标签预留区增加层次。
- 双主题不写分支：一切颜色来自 token，`[data-theme]` 自动切换；新增视觉先问"亮暗两个 token 各是什么"。

## 新增组件的流程

1. 放 `packages/ui`，无业务调用、无业务文案（i18n 桩只用于 aria 等内置文案）。
2. 带测试；加入 barrel；在 `/ui-preview` 登记常用状态（双主题自检）。
3. 更新 `ui-components.md` 组件表与本页（如有新约定）。
4. README 组件计数同步。
