<!-- Author: yunnuo <ymz@ebox.vip> -->
# 前端基础封装与新增功能

共享层按包拆分：组件原语 `@unicore/ui`（packages/ui）、表单层 `@unicore/form`（packages/form）、令牌与偏好 `@unicore/theme`（packages/theme），业务 Workspace 仍在 packages/web-ui，Web 用户/管理员和 Wails 只负责装配 transport、允许的页面与全局样式。新增业务先组合下面的公共入口，不复制布局、请求、主题、翻译或表单实现。WorkspaceLayout 为 main 正文提供 PageTitleTarget，PageHeader 将唯一 h1 渲染在 main 外顶栏的全局工具左侧，不显示默认面包屑、标题装饰图标或描述行；跳至主要内容直接聚焦 main。标准列表的主操作与搜索筛选合并到同一工具栏，窄屏自动换行，分节 h2/h3 和工作区外的 PageHeader 原位显示。页面已有 PageHeader 时由页面拥有，否则 Workspace 根据路由 label 提供共享标题，归属在 routes.ts 显式登记，不以 DOM 查询或滚动状态决定语义层级。E2E 页面标题断言在 `.main-shell` 中按 `role=heading`、`level=1` 定位，并核对唯一性、可见性和页面标题。

| 职责 | 入口 | 新功能约定 |
| --- | --- | --- |
| 页面骨架 | `@unicore/web-ui/layout` / WorkspaceLayout | navigation/header/children/overlays 插槽；布局宽度、固定侧栏、滚动与移动断点由 shell 管理（几何属性变体在 shell.css），页面不设主区域偏移 |
| 身份与请求 | Workspace / SessionBoundary / AppClient / queries.ts | 会话代际隔离、统一错误与失效；Query 管服务端状态，不绕过 SDK |
| 路由与权限 | routes.ts / router.tsx / admin-app.tsx | routes.ts 是页面事实的唯一登记源（标题/说明/权限/图标）；导航由服务端真实区域配置（区域 + directory/page/link/action 节点树）与 navigation.ts 派生合成，区域编辑器、侧栏、图标栏与移动抽屉消费同一模型；createWorkspaceRouter 挂载 page 模块（history 导航，桌面 hash，管理端动态 basepath）；管理员入口独立，API 再授权 |
| 界面语言 | `@unicore/web-ui/i18n` | 组件 `useI18n()`，正文/属性/提示 `t()`；静态配置 `defineMessages()` 登记后在渲染处翻译；共享组件经 `@unicore/ui/i18n` 翻译桩渲染 key，宿主在 i18n.ts 注入 setTranslator |
| 本地偏好 | `@unicore/theme/preferences` / ClientControls | 唯一设备状态入口；不得用业务设置 API 或独立 localStorage |
| 主题与布局控件 | AppearanceDrawer / AppearanceControls | 选项来自 preferenceOptions，标签满足完整类型映射；控件固定 LTR，工作区统一 LTR |
| 表单与校验 | `@unicore/form` / useAppForm、AppForm、AppField | 契约约束经 constraintsToZod 生成 Zod schema 驱动 RHF；label/hint 收已翻译 ReactNode；服务端 AppError.fields 用 applyServerError 合并（聚焦限本表单）、pending 防重；新建/编辑实体默认 FormDrawer + AppForm `layout="panel"`，AppFormBody 独立滚动，AppFormFooter 固定操作 |
| 反馈与控件 | `@unicore/ui`（useMessage / FormDrawer / Modal / ConfirmDialog / Tabs / Switch / Tooltip / Table 等） | 使用统一消息队列、默认 3 条上限和可暂停倒计时；Modal/FormDrawer/ConfirmDialog 内的错误留在当前模态范围，避免自写重复弹层；Modal 用于确认、查看与短临时任务 |
| 列表与页面骨架 | `@unicore/web-ui/shells`（`ListPageShell` / `FormPageShell`）与 `@unicore/web-ui/data-table` | 列表页优先组合 `ListPageShell`（统一工具栏对齐、按列骨架加载、后台重取细进度条、保留旧数据的错误重试、空态、分页），配置/页面表单优先组合 `FormPageShell` + `FormSection` + `FormGrid`（限制宽度 `max-w-5xl`、上置标签、首次加载失败替换内容区，编辑/刷新失败用带重试的浮层），禁止逐页手写 TanStack Table 装配循环或超宽屏裸拉表单；页面仍负责取数、权限与列定义。行选择统一用 `useDataTableSelection` + `DataTable` 的 `selection`，批量操作进入固定浮动条，不在列表流中插入已选块 |
| 路由加载占位 | `packages/web-ui/src/components/page-loader.tsx` | 按 page key 登记 dashboard/list/cards/feed/form/monitor/editor/catalog/directory/content 与容器宽度（default/form/wide）；工作区内通过 `PageTitleTarget` 将标题骨架投射至顶栏，不占用正文顶部高度；管理端与用户端共用对应页面的真实 chunk loader，跨路径导航驱动顶部进度条（同页 search 变更不触发），并在跨页提交时同步复位文档与桌面 `.main-content` 滚动位置 |
| 站点页脚 | `SiteFooter` + `WorkspaceLayout` | 版权独立一行居中，备案与自定义内容可换行；短页由 flex + mt-auto 推到底部，末行距底部 12px（compact 为 16px），main 不叠加底部留白；长页随内容延伸，不使用覆盖正文的 fixed 定位 |
| 富文本 | `@unicore/ui/editor` / RichTextEditor | Tiptap 受限标签、选择范围、变量插入、源码净化、纯文本粘贴；服务端再次校验，场景页复用组件 |
| 图表与列设置 | widgets/activity.tsx / column-visibility.ts | Recharts 读取真实管理员统计；useColumnVisibility 按表 key 保存设备偏好，列隐藏不影响授权或导出 |
| 视觉基础 | `@unicore/theme/styles.css` / tokens.json | Tailwind v4 经 `@theme inline` 映射生成令牌；颜色/尺度使用语义令牌类，不写页面专属主题常量 |

模块通过 `registerUiModule` 贡献路由事实、`mounts`、默认顺序与图标；在创建 Workspace 路由树之前注册，构建时执行挂载函数，模块无需修改核心 router.tsx。路由事实和导航默认值在使用时读取当前注册表。挂载函数的第三个参数可声明搜索参数、管理端 loader 选择与骨架。独立使用 `createWorkspaceRouter` 的宿主须在卸载时调用返回路由的 `dispose()`；Workspace 已自动管理此生命周期。

移动导航打开后以模态对话框呈现，焦点进入抽屉并限制在其内，正文及顶栏设置 inert；Escape、遮罩或关闭按钮关闭后回焦触发控件。内部 nav 单独提供主导航 landmark，外层 aside 不重复命名。共享 `TooltipProvider` 放在 Workspace 层，同组 Tooltip 共用悬停跳过延时；独立 Tooltip 仍自带兜底 Provider。AppField 会组合子组件与注册器的 ref，调用方可用 callback 或 object ref 取得同一 DOM 控件。

## 新页面的最小双语写法

```tsx
const {t}=useI18n();
return <button aria-label={t('保存')}>{t('保存')}</button>;
```

同时在 `packages/web-ui/src/locales/en.json` 增加 `"保存": "Save"`。动态数据使用 `t('下载 {{v0}}',{v0:file.original_name})`，不要构造动态 key。路由/选项等模块级常量可 `defineMessages({save:'保存'})`，实际渲染仍调用 `t(labels.save)`；不能在模块加载时调用 t 固化语言。license/updater 专用词条放对应资源，保持编译裁剪。

框架英文目录按需加载：默认中文入口不请求英文 JSON，切换或恢复英文偏好后异步加载，并通知已挂载的 Web 与共享 UI 组件重新渲染。恢复英文偏好的冷启动等待目录加载成功或失败后才淡出 HTML 启动遮罩；失败时保留源语言回退并正常进入界面，中文启动无需等待。使用 `useI18n()` / `useLocale()` 订阅；缓存翻译文案的 memo/effect 须依赖翻译后的值或 `useTranslationVersion()`，避免 locale 未变时保留旧词条。语言和目录变化不重建表单或会话。需要等待语言资源的测试或宿主可调用 `await loadMessages('en')`。

下游模块可从 `@unicore/web-ui` 或 `@unicore/web-ui/i18n` 导入 `registerMessages`，在模块装配时注册独立词典：

```ts
registerMessages('en', { '订单已保存': 'Order saved' });
```

后注册的同名词条优先，且不受框架词典异步到达影响；源语言可直接使用中文 key，也可注册 `zh-CN` 覆盖。模块必须同步维护中英文；`pnpm check:i18n` 同时读取静态注册对象、顶层本地常量（可包装 `defineMessages`）及相对 JSON 导入，校验模块词条、空值和插值，无需写入框架单体词典。已注册词典按目录校验，中文覆盖值无需再作为英文 key 登记。为保持构建时可校验，注册调用使用字面量 locale 与上述静态词典；业务模块仍应补充语言切换测试。共享日历同样经 `setTranslator`，显式 locale 作为翻译器第三个参数，独立使用保留双语默认标签。

默认导航只引入常用图标；完整选择器目录随菜单编辑器加载，持久化的不常用图标在渲染时按需加载。Recharts 与图表依赖独立分包。桌面构建在装配时排除 Web 安装、认证和平台管理页面；Standalone Web 保留同一套本地业务语义。Vite feature 插件构建前清理 `static/assets`，保留根目录的品牌资源，`emptyOutDir: false` 与该清理规则配套。生产构建不生成 Vite manifest，构建前同时清理历史 `.vite/manifest.json`；分包测试在临时输出目录显式启用 manifest，核对入口静态依赖和懒加载边界。

界面默认中文、英文同步交付。用户输入、实例名称、文件名、第三方日志保留作者原文；不把业务内容传给 t。业务样本文本放 data，仅用于示例，禁止将界面文案搬过去绕过检查。

## 数据字典消费

枚举类字段先按语义选型，不默认接字典：

| 枚举语义 | 做法 |
| --- | --- |
| 界面语义枚举（状态、优先级等，双语、随版本固定） | 常量 + `t()` 词条 |
| Platform 业务字段的管理员运行时枚举（运营分类、自定义标签） | 数据字典（管理端见 [管理工具](admin-tools.md)） |
| 跨形态业务的用户自定义枚举（Standalone 也要用） | 业务模块自带表（模块命名空间迁移 + 本地作用域，参考 Notes 模块） |
| 实例级配置开关 | SettingDefinition |

字典属于平台治理能力，读 operation 仅声明 `web-platform`。Platform 页面经 `packages/web-ui/src/dictionaries.tsx` 消费：`useDictionaryOptions(metadata, web, code)` 返回 `{ options, loading, error }`，`DictionarySelect` 提供受控单选（加载中与空选项禁用）；`supportsDictionaries` 供列表筛选等场景条件渲染。非平台 profile 不发请求（服务端策略本就 404），组件以空选项禁用兜底；跨形态页面不得挂载，也不为它们准备字典回退常量。2026-12 维护者裁决：字典保持 Platform 专属，跨形态动态枚举由业务模块自带数据承担，Standalone 不开放字典读端点。

字典项的 label/value 是管理员维护的业务内容，不属于界面文案：不进 en.json、不参与语言巡检，`t()` 对未登记文本恒等。已保存值不再出现在启用项时如何提示由页面决定，组件不做隐式回退。

## 构建与验收

`pnpm check:i18n` 递归扫描共享 UI 和 Web/GUI 入口的 TS/TSX（排除测试/生成代码），拒绝未包装的中文文本、属性和元数据；检查英文缺失/空值、功能资源重复 key、插值、设置/权限标签及契约错误。Web 与 GUI 的 build、make test 和 CI 均执行；新增嵌套目录同样受检。检查有反向用例证明中文直写、缺词条、动态 key 与插值丢失确实失败。

静态检查不能证明动态数据与任意新流程的全部状态。新增界面仍必须实际切换中英文，验证 loading/empty/error/success、表单错误、消息、弹窗与英文长标签；在 preferences.spec.ts 的英文巡检加入新的管理页/标签。布局改动运行 layout.spec.ts，覆盖 375/767/768/850/900/1280px、三种布局/侧栏、两种内容宽度，含旧 RTL 数据恢复 LTR，并断言正文未被导航覆盖，而非只检查 scrollWidth。桌面共享改动还需真实 Wails 窗口，不能用 HTTP 替代。

列表页优先使用 `ListPageShell`（或组合 `PageHeader` + `DataTableToolbar` + `DataTable` + `DataTablePagination`），不再外包多层 `Card`/`CardContent`；独立业务分区使用 `PageSection`、`DescriptionList` 或 `FormSection`，不重复页面标题；加载/空态/错误态不移除页面标题。边框与语义表面构成默认层次，不按页面硬编码颜色、主题或阴影。表格的直接操作按钮与操作列表头默认左对齐；只有三个点菜单使用 `DataTable actionLayout="menu"` 将按钮与表头一起右对齐。页面不得再单独右对齐直接操作组。字段较多的宽表格由 `DataTable` 自带横向滚动并把操作列固定在行尾，溢出时才出现分隔线与投影（见 [ADR-0065](../adr/ADR-0065-wide-tables-pinned-action-column.md)）；页面为长内容列保留不换行或给出表级 `min-w` 即可，不得自拼 sticky 操作列。分页列表默认用 `table-fixed` 配合表级 `sm:min-w-[...]` 与 `columnClassNames` 的每列宽度锁定列宽——日期、状态、操作等窄列给 `w-*`，留一两个文本列吸收剩余宽度——避免每页内容不同导致列边界跳动；`table-fixed` 下列宽严格按设定值，内置 `w-px` 的操作列和所有 nowrap 内容列都必须显式给宽。行选择后的批量操作使用共享浮动选择条（`DataTable` 的 `selection` / `SelectionActionBar`），不插入已选块、不改变表格顶部位置；页面继续持有权限、确认、mutation 与选择载荷。功能性加载、进度和展开动效沿用共享原语并尊重减少动态偏好；具体限制见 [UI 组件约定](../product/ui-conventions.md)。

管理端操作日志与邮件模板复用这些入口，详见 [管理工具](admin-tools.md)。模板正文/主题属于业务内容，语言巡检仅排除输入及 `.rich-content`/`.tiptap` 排版层，不跳过整个页面。

可配置公告与邮件正文不调用 t()；共用安全富内容展示 rich-content.tsx，编辑与服务端预览分离。顶部铃铛通过 SDK 的 `InboxClient` 读取收件箱；平台用户显示公告与通知，管理员仅通知，Standalone 两载体仅本地通知。Web 经 SSE、桌面经 Wails `inbox.new` 事件失效重取，管理页独立入口。 通知弹层只保留一层外框与阴影，分页/加载更多通过 NotificationCenter 的 footer 插槽呈现，列表区域独立滚动并受可用窗口高度约束。见 [公告手册](announcements.md)。

已登记但身份无权访问的页面使用独立 ForbiddenPage（403），未知地址使用 NotFoundPage（404）；不要把无权访问静默重定向到另一个业务页面。Swagger API 参考页采用延迟加载，并遵循实例 API 文档开关；头像复用文件上传和本人 profile API。行为及扩展方式见 [UI 组件参考](../product/ui-components.md) 与 [个人中心](personal-center.md)。 生成任何界面之前先读 [UI 组件约定](../product/ui-conventions.md)：场景对应组件、间距刻度、动效与文案规则是 review 硬性条件。

移动端（375px）验收必须覆盖**带数据的状态**：所有宽表格（输入行、多列矩阵）必须收在 `overflow-x-auto` 容器内滚动，双列栅格窄屏需显式 `grid-cols-1` 约束轨道，防止 min-content 撑开文档；E2E 对整页断言无横向溢出时必须让页面处于含数据的真实状态，仅验空态视为未覆盖。侧栏默认区域、成员与顺序由代码显式定义（业务区固定序列，系统设置组仅放全局设置类页面），不存在字母序兜底；调整默认结构必须随实现显式变更，操作员经菜单管理编辑区域树并持久化（[ADR-0036](../adr/ADR-0036-navigation-regions-granular-authorization.md)）。

持久分片上传统一使用 `@unicore/web-ui/upload`（`FileUploadDialog`）/ `AppClient.files.uploadFile`；支持按模块传入 `allowedExtensions`、`accept`（支持 `.ext`、`type/*` 与 MIME）、`maxSize`、`uploadPath`、`hideUploadPath`、`description` 与 `typeErrorMessage`，并支持 `multiple` / `maxFiles` / `onBatchUploaded` 多文件顺序队列与单文件暂停/刷新续传、指纹核对和确认字节进度。平台专用安全投影 uploadPolicy，配置页不得向用户端暴露。详见 [存储手册](storage.md)。

工作区页签使用共享 Tabs（受控 items API）或带同一默认样式的 TabsPrimitive；边框分段栏与强调色选中态统一，长标签在栏内单行滚动，不撑宽页面。className 只作用于容器，不复制到每个 Trigger。面板由调用方提供稳定 id、aria-labelledby，并保留 Radix 的方向键/Home/End 与焦点行为。Standalone 只渲染实际适用能力，不以“不适用”卡片或管理员权限说明暴露平台功能。

表单实现按[表单交互规范](../product/form-interaction.md)：所有表单默认使用不透明 surface（浅色纯白），控件以可见细边框区分；全站默认固定上置标签与红色必填星号，字段间隔 16px，字段顺序为 Label → Hint → Control → Error；帮助位于标签下方、控件上方，错误固定单行占位。首次失焦或提交校验，报错后修改正确立即清除（reValidateMode: onChange）；候选搜索使用浮层，不改变后续字段位置。新建/编辑实体以 FormDrawer 为默认入口，组合 `AppForm layout="panel"`、`AppFormBody` 与 `AppFormFooter`，不得逐页设置滚动正文、sticky footer 或抽屉宽度。字段默认单列；只在没有长帮助文字且语义相关时成对排列，显式 `grid-cols-1 items-start sm:grid-cols-2`，375px 单列。必要时使用 `size="lg"`。列表不要再套 Card/CardContent；工具栏、单层表格与分页直接排列。确认、查看和短临时任务仍用 Modal，危险操作用 ConfirmDialog；认证、安装、设置按自身流程。新建页面前阅读该规范。

岗位编码重复使用固定的字段提示行，其他保存错误只显示一次浮层。版本冲突时保留输入并提供重新读取，禁止再次提交旧版本。用 `captureFormLayout` 对比首次校验前后和修正后的字段与按钮位置。按[页面验收](../product/frontend-foundations.md#验收清单)在成功、校验与冲突状态核对实际界面，使用 `tests/e2e/fixtures.ts` 中的 `expectEditorLayout` 和 `expectEditorTitleClear` 检查操作区与标题遮挡。

共享路由不持久化滚动位置到 `sessionStorage`。跨路径提交时统一复位文档与 `.main-content`，同页筛选和页签的 search 更新保留当前位置。`createWorkspaceRouter` 先以布尔 `false` 禁用 TanStack 的持久化初始化，再设置返回 `false` 的回调关闭内置渲染后复位；只在构造参数中传函数仍会注册存储写入，不应替换这一顺序。

### 桌面长页面与页脚

认证页保留字段的固定错误占位，并收紧桌面卡片上方与外层的纵向留白，使默认登录流程连同版权及备案信息在 720px 高视口中完整呈现；注册等较长流程继续文档滚动，不压缩字段或隐藏页脚。回归覆盖中英文、明暗主题与 375px 窄屏。

`WorkspaceLayout` 的 `footer` 插槽独立于 `main-content`，由组合入口传入 `SiteFooter`。macOS Wails 的共享 shell 扣除 28px 标题条与 inset/floating 外框后固定窗口高度，正文在 `main-content` 内纵向滚动，顶栏与页脚不随长页面移出窗口；Web 继续使用文档滚动。业务页面不设置窗口高度、页脚定位或侧栏偏移。批量选择浮条是选择期间的瞬态 fixed 浮层，上移避开页脚版权行，不改变表格、分页或页脚几何，选择清空即移除；不得把它做成常驻底部 dock。布局验收同时覆盖长概览、720px 窗口、三种侧栏与原生标题条几何。
