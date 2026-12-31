<!-- Author: yunnuo <ymz@ebox.vip> -->
# UI 组件参考

`@unicore/ui` 提供共享界面原语：Radix UI 行为 + 设计令牌配色，不含业务接口与硬编码色值。本文面向在你的应用中组合这些组件的开发者；规范约束见 [应用开发](development.md)。

## 接入前置

```tsx
// 1. 样式入口：Tailwind v4 + 设计令牌（在应用最外层引入一次）
import '@unicore/theme/styles.css';
// 2. 运行时主题：写入 data-theme/data-accent 与缩放变量，并持久化偏好
import { useTheme } from '@unicore/theme';
// 3. 翻译注入：共享组件经翻译桩渲染文案 key，宿主注入目录后即生效
import { setTranslator } from '@unicore/ui/i18n';
import { t } from '../i18n'; // 你自己的目录实现
setTranslator(t);
```

未注入翻译时组件按 key 原样显示；未接入设计令牌时配色退化为浏览器默认。

## 组件速览

| 组件 | 导入 | 用途 |
| --- | --- | --- |
| Button | `@unicore/ui` | 六种语义变体 × 四种尺寸；primary 为 accent 渐变面，`pending` 自动禁用并显示 spinner |
| Alert | `@unicore/ui` | 语义横幅（danger/warning/info/success），带可选操作；danger 为 alert 角色 |
| Drawer | `@unicore/ui` | 侧滑面板（start/end），替代 Dialog 手改侧栏；`DrawerContent.title` 接受字符串或 ReactNode（如图标与文本），内容用于面板可访问名称，不透传为原生 HTML title |
| Popover | `@unicore/ui` | 锚定浮层，宽度 288px 起步可覆盖 |
| RadioGroup | `@unicore/ui` | 胶囊单选组（少量互斥项） |
| Breadcrumb | `@unicore/ui` | 可选层级导航（current 项强调），工作区不默认渲染 |
| Kbd | `@unicore/ui` | 快捷键键帽 |
| Badge | `@unicore/ui` | 状态/计数标签（badgeVariants 语义色） |
| Icon / IconBadge | `@unicore/ui` | 统一光学尺寸（`xs=14`..`xl=24`）与语义衬底图标容器，兼容 Lucide 与自定义 SVG 组件，默认装饰态 `aria-hidden`、传入 `label` 时切换为 `role="img"` |
| AlertDialog / Avatar / Separator / Skeleton / Progress / Label | `@unicore/ui` | 告警确认弹窗、头像、分隔线、骨架屏、进度条与控件关联标签（Label 与 Input 控制面同源导出） |
| Card | `@unicore/ui` | 面板表面与 Header/Title/Description/Content/Footer 组合；`asChild` 可渲染为链接瓦片；默认及 `variant="soft"` 提供无可见边框/阴影的柔和表面，`outlined` 提供边框表面 |
| Input | `@unicore/ui` | 全站默认静态上置标签、36px 输入与细边框；显式开启时支持浮动标签；`appearance="search"` 提供导航快速筛选，外部 label 必须关联 |
| PageHeader | `@unicore/ui` | 节标题 + 可选描述、装饰图标与操作槽；无外壳，放 CardContent 或裸用 |
| PageContainer / PageSection | `@unicore/ui` | 页面外层宽度/间距容器（`width="form"` 限制表单最大宽度 `max-w-5xl`，`width="wide"` 居中 `96rem`）与二级分节容器（`PageHeader as="h2"` + 正文） |
| FormSection / FormGrid / FormActionsBar | `@unicore/ui` | 配置/表单分段（左标题说明 + 右 `outlined` 卡片或带浅主色标题的卡片，自动注入上置标签；可选强调图标）、响应式字段网格（2xl 三列）与底部操作栏 |
| DescriptionList | `@unicore/ui` | 结构化只读键值展示卡片（支持 1–3 列与跨列） |
| ListPageShell / FormPageShell | `@unicore/web-ui/shells` | 列表页与配置/表单页标准骨架；内置加载骨架、错误重试、宽度约束（表单默认 `form`，设置页可传 `wide`）、页头图标与组件节奏 |
| DataTable 套件（含行选择） | `@unicore/web-ui/data-table` | 标准表、工具栏、分页、行操作、选择列与浮动选择条；页面持有数据、权限、确认与 mutation |
| SelectionActionBar | `@unicore/ui` | 行选择浮动操作条：计数、清空与功能操作描述符；固定层不进入文档流，不承载业务权限或提交 |
| StatCard | `@unicore/ui` | 仪表盘指标卡；支持 Card 的 `variant="soft"`；图标默认降噪，`tone="success"` 只用于承载语义的状态 |
| EmptyState | `@unicore/ui` | 空/加载/错误三态；`icon/title/description/action`，原生 role 透传，外壳由调用方决定 |
| Input / Textarea / NativeSelect | `@unicore/ui` | 共享控制面样式，`aria-invalid` 自动切换警示色 |
| Switch / Checkbox | `@unicore/ui` | 受控布尔 API，内建 label 关联 |
| SimpleSelect / Select* | `@unicore/ui` | 下拉选择；SimpleSelect 接字符串选项 |
| Tabs | `@unicore/ui` | 统一边框分段标签栏；长标签单行滚动，支持键盘；面板由页面持有 |
| Modal / ConfirmDialog | `@unicore/ui` | 模态与确认框；`pending` 抑制 Esc 与遮罩关闭 |
| DropdownMenu / Tooltip / Table | `@unicore/ui` | 弹出菜单、悬停提示、表格 |
| MessageProvider / useMessage | `@unicore/ui` | 全局消息（五态、不同消息纵向追加、同类型同文本去重、相同 id 更新、普通消息默认最多 3 条、可暂停自动关闭、模态上下文、树外静态代理） |
| FloatingError | `@unicore/ui` | 与 Message 共用队列和上下文，同一次失败只反馈一次。带 `action` 时持续保留恢复入口；当前容器存在恢复消息时只显示最新一条，较早消息仍在队列中，后续消息消失后恢复显示。字段校验遵循[表单交互](form-interaction.md) |
| NotificationViewport / Notification | `@unicore/ui/controls` | 浮动富通知（六向定位、堆叠、倒计时自动关闭、头像 presence、图标与操作数组）；队列和持久化由调用方持有 |
| AppField / AppForm | `@unicore/form` | 契约驱动表单层，见 [表单交互](form-interaction.md) |
| AppFormBody / AppFormFooter | `@unicore/form` | FormDrawer 表单的独立滚动正文与固定操作区 |
| FormDrawer | `@unicore/ui` | 新建/编辑实体的抽屉表单外壳；固定头部，`size="md"`（560）或 `size="lg"`（800） |
| RichTextEditor | `@unicore/ui/editor` | 受限富文本（独立入口，较重） |

## 最小示例

```tsx
import { Button, SimpleSelect, Modal, useMessage } from '@unicore/ui';

// 按钮：默认 type=button，表单内显式传 type="submit"
<Button variant="danger" size="sm" pending={saving} onClick={remove}>
  {t('删除')}
</Button>

// 下拉：选项 label 为目录 key，由组件翻译
<SimpleSelect label={t('存储类型')} value={kind} onChange={setKind}
  options={[{ value: 'local', label: '本地磁盘' }]} />

// 消息：在应用根部挂 <MessageProvider> 后
const message = useMessage();
message.success(t('已保存'));
```

## 行为约定

品牌布局区分图标与完整字标，遵循 [MUI Toolpad 的 logo/title 独立槽](https://mui.com/toolpad/core/react-dashboard-layout/#branding) 与 [Atlassian 的 logomark/wordmark 分类](https://atlassian.design/foundations/logos)；各项目仍需定义自己的槽位大小。共享 `BrandLockup` 默认图标加名称，图标优先使用站点图标、未配置时使用 Logo；侧栏图标固定 28×28 px、间隔 8 px，站名使用剩余宽度并在过长时省略，链接保留完整名称提示。完整字标模式占独立品牌区（侧栏最大 180×28 px），不重复显示名称；登录与首页按各自版位限制整体宽高。所有图片 `contain` 等比显示，不能扩大侧栏；折叠态使用站点图标，缺失时用名称首字。品牌设置的展示预览直接使用该组件，不能另画一个近似预览。

- 显示文案由调用方翻译后传入（或传目录 key 由翻译桩处理）；业务数据（文件名、用户内容）不经过翻译。
- 消息 `content` 渲染调用方传入的原文，组件不做目录查找。
- 组件不负责权限与数据获取；键盘与焦点行为（焦点圈、焦点返回、Esc 抑制）内建。
- 工作区固定 LTR，忽略旧阅读方向偏好；WorkspaceLayout 独占导航与内容占位。PageHeader 的唯一 h1 自动进入工作区顶栏，不再单列页面描述。操作和 h2/h3 分节留在正文。业务页不自行增加侧栏偏移。
- 独立图表从 `@unicore/ui/charts` 导入；已有业务 Recharts widget 仍由业务层装配，管理员近七天活动继续读取真实统计 API，不向单机/桌面注入平台请求。

### 自定义控制台工作台切换

`@unicore/web-ui` 导出 `WorkspaceSwitcher`，供 Platform 派生应用的自定义 Shell 自行放置。`ConsoleShellProps.workspaces` 是可选 prop 以兼容既有手动构造的 Shell props；框架渲染时会提供当前会话可达目标，`title` 已翻译，`kind` 为 `user`、`administrator` 或 `console`：

```tsx
import { WorkspaceSwitcher, type ConsoleShellProps } from '@unicore/web-ui';

function PartnerShell({ workspaces }: ConsoleShellProps) {
  return <header>
    <WorkspaceSwitcher workspaces={workspaces ?? []} aria-label={t('切换工作台')} />
  </header>;
}
```

列表始终包含用户工作空间，只有 bootstrap 提供 `admin_path` 时才包含管理工作台；业务控制台只列出通过当前 bootstrap 权限投影的已注册目标。组件对 custom 目标使用应用路由，对 user/admin 目标使用普通链接跨入口导航。管理员仍从现有账号菜单返回用户工作空间，再切换到业务控制台；自定义控制台不装配进管理员 SPA，也不改变统一账号、身份域或后端 API realm。Switcher 不会自动加入 Shell 布局，Shell 负责选择其位置与周边样式。

## 独立 family 与子入口

组件按用途提供独立导入入口，可以按需加载。预览页的组件目录位于 `packages/web-ui/src/pages/ui-preview/catalog.ts`；样式变体、辅助组件和演示状态归在对应组件下。

在 Standalone 开发环境直达 `/ui-preview`，按当前语言的名称、组件 ID 或实现名跨分类查找。输入“设置弹窗”、`settings-modal` 或 `SettingsDialog` 均可定位同一示例。回车聚焦首项，Esc 清空搜索。示例只使用本地数据，切换分类或刷新会重置编辑。

| 子入口 | 独立组件与用途 | API 与限制 |
| --- | --- | --- |
| `@unicore/ui/controls` | Accordion、Carousel、ContextMenu、CommandPalette | 各自持有展开/轮播/菜单交互；命令面板以 `open/onOpenChange/items` 接入，不自动注册全局快捷键或执行应用路由 |
| `@unicore/ui/controls` | Combobox、MultiSelect、SegmentedControl、TagGroup、TreeView | Combobox 为单值搜索选择；MultiSelect 为既有目录的可搜索多值选择，受控 value/onValueChange、options（label/description/disabled）、清空和加载/错误/重试，Portal 不挤动后续字段，业务名称保留原文；TreeView 分别以 `selectedIds/onSelectionChange`、`expandedIds/onExpandedChange` 控制选择与展开；标签移除只调用 `onRemove` |
| `@unicore/ui/controls` | SearchField、NumberField、TimeField、Slider、ColorPicker、InputOTP | 字符串/数值控件使用 `onValueChange`，不是原生 change event；NumberField 空值为 `''`，TimeField 为原生 `HH:mm[:ss]`，ColorPicker 为宿主受控六位不透明 hex；InputOTP 的 `onComplete` 不负责验证码校验 |
| `@unicore/ui/controls` | ButtonGroup、IconButton、CloseButton、LinkButton、SocialButton、Counter、Spinner、Meter、Announcement、Notification、NotificationViewport | 操作、布局及反馈表面；图标按钮必须提供可访问 label，SocialButton 不实现第三方登录；富通知不取数、不持久化，队列由宿主维护 |
| `@unicore/ui/controls` | Pagination、FileUploadDropzone | Pagination 的 `current` 从 1 起，`total` 是页数；Dropzone 通过 `onFiles/onReject` 返回本次选择结果，按 accept/maxSize/maxFiles 本地筛选，不含上传、累积附件限额或服务端安全校验 |
| `@unicore/ui/calendar` | DateCalendar、DatePicker、EventCalendar、MeetingScheduler | 日期选择、事务式日期弹层、事件月历与可用时段展示，见下文 |
| `@unicore/ui/charts` | 独立图表卡片与数据工具 | 受控业务数据 + 语义配色 + 数据表替代视图，见下文 |
| `@unicore/ui/composites` | Agent、Composer、认证/设置表面、通知、任务、问卷与检索活动 | 独立可组合 UI，无对应业务服务，见下文 |
| `@unicore/ui/data-grid` | DataGrid 与纯变换/历史工具 | 本地可编辑数据矩阵；不同于下文业务列表 DataTable |
| `@unicore/web-ui/data-table` | DataTable / DataTableToolbar / DataTablePagination / DataTableSelectionBar / useDataTableSelection | 业务列表套件；选择记录由页面持有，浮条只呈现计数与操作描述符 |

控件 API 按各自 Props 接线，不把所有控件统一当作 `value/onChange`。静态文案登记双语 key，渲染时翻译；业务标签与用户内容按组件的数据契约传入，不把样本当作真实业务。

### 图表卡片

- 时序：`AreaChartCard`（stacked/overlap/percent）、`LineChartCard`、`ComboChartCard`（`barKeys`），以及 `EarningsChartCard/OrdersComparisonChartCard/RevenueComparisonChartCard`。输入为 `points: ChartPoint[]` 与 `series: ChartSeries[]`；系列可声明 left/right 轴，金额、订单等名称仅表示呈现，不附带统计语义或 API。
- 条形与分数：`BarListChartCard/StageBarsChartCard/HorizontalFunnelChartCard/MostActiveDatesChartCard/StepsChartCard/SegmentedScoreChartCard` 使用 `ChartDatum[]`；日期排行可传 `limit`，漏斗可选 soft/sharp，分数可传 target。
- 径向与雷达：`ActivityRingsChartCard/RadialChartCard/RadarChartCard`；Radial 的 rings/labels/grid/gauge/solid/stacked 属于变体，Radar 的 filled/dots/lines/score 同样不是额外 family。不同单位的活动目标不应相加成业务总量。
- 矩阵与关系：`ContributionsCalendarChartCard` 接 date-only 数据及 start/end；`HeatmapChartCard` 接 rows/columns/cells；`ScatterChartCard` 接 x/y（bubble 还需 size）；`SankeyChartCard` 接 nodes/links，仅处理无环、有效节点与非负流量，拒绝循环、重复节点和未知节点。
- 公共 `ChartCardProps` 提供 title/description、height、locale、messages、formatValue、range、tiles、footer；`range` 仅发 `onChange`，查询/聚合由宿主执行。`visibleSeries/onVisibleSeriesChange` 为受控图例；hover/focus 经 `onHoverChange`，选取经 `onSelect`，不自动导航。
- 数值使用有限 number，缺失值可为 null/undefined；缺失/非有限值显示提示，不默认冒充零。百分比、进度、径向和流量另有非负值/有效 target 要求。图表提供键盘检查与可展开数据表，保留空态/无效值说明。
- SVG/HTML 图表支持入场与径向弧线动效；`animate={false}` 或系统的减少动态效果偏好可关闭。`headline/delta` 提供主值与变化量，数值插值和其他路径过渡需由业务实现。颜色使用图表语义令牌，自定义 color 传入主题变量。

### 日期与事件

`DateOnly` 为严格公历 `YYYY-MM-DD`（0001–9999），日期运算不依赖浏览器时区。DateCalendar 支持 single 或 range、min/max/disabledDate、受控 month、周起始日与单/双月；range 的第一次选择只返回 start，完整区间包含两端，并校验中间禁用日。

DatePicker 使用 `value/onChange`，单值或完整 range；手输、快捷区间和日历选择先保留为草稿，仅 Apply 提交，Cancel/Esc/外部关闭均丢弃未提交值。快捷区间由宿主提供，不自动计算业务报表时间范围。

EventCalendar 使用 `month/onMonthChange/events/timeZone`：全天事件的 end 为排他结束日期，省略代表一天；定时事件必须有 Z 或显式 offset，并在指定 timeZone 显示。溢出事件通过议程弹窗查看，详情操作由 `renderEventActions` 提供。当前为月视图，窄屏表格允许局部横向滚动；不提供拖动改期、重复规则或事件持久化。

MeetingScheduler 的 date、timeZone、hourCycle 和 selectedSlotId 均由宿主管理；slots 必须携带真实 offset-bearing start/end 与可用性，组件仅筛选当前显示日并回调 `onSlotSelect`。无可用性计算、预约提交、冲突检测或通知后端；不要把本地展示当成服务端预约成功。

### 组合件与业务边界

| 组件 | 宿主负责的数据/回调 | 不包含的服务 |
| --- | --- | --- |
| AgentCreator / AgentAvatarPreview / AgentLimitsCard / AgentProgress / AgentThinking | profile、头像参数、usage/limit、progress 与 pending；Creator 的 onChange/onSubmit | Agent 创建 API、配额计费、任务执行或推理；thinking 的 wave/spin/stars/infinity 仅为状态视觉 |
| Composer / ComposerPanel | value/onChange/onSubmit，宿主模型/effort/permission 目录与选择回调 | 模型发现、请求发送、权限校验；permission 下拉不构成授权 |
| ComposerAttachmentTile / ComposerAttachmentStrip / ComposerLoader | queued/uploading/success/error、真实 progress、remove/retry 与 busy | 文件上传/续传/删除、假定时进度；Enter 提交需避开 IME 组合，Shift+Enter 换行 |
| AuthCard / AuthMediaCarousel / SettingsDialog / Sidebar / StatCards | children/media、activeId、sections、items 与宿主选择操作 | 身份认证、设置保存、路由或权限投影；Sidebar 不替代 WorkspaceLayout |
| NotificationCenter / TaskList / SearchActivity | 多页签切换（0/1 项时隐藏切换条）、read/actions 与面板内 footer 插槽（分页/加载更多）、任务状态与 revealedIds、查询/源状态/结果数及回调 | 站内信投递、任务调度、Web 检索或抓取 |
| Questionnaire | 单选/多选/文本题，answers/step 或各自 default 值，onSubmit | 分支逻辑、调查服务或持久化；只做线性导航和必填检查 |

通知中心沿用 EboxUI Notification Center 的 430px 面板、24px 外圆角、18px 标题、14px 正文、32px 按钮与浅色列表底；时间使用本地化短格式，悬停可查看完整时间。分页和加载更多通过 footer 插槽与面板保持同一外框，列表独立滚动并适应可用窗口高度。已读、分页和按钮回调由调用方控制，不在组件中模拟持久化。

浮动富通知使用 `NotificationViewport` 承载一个或多个 `Notification`：支持 top-left、top-center、top-right、bottom-left、bottom-center、bottom-right 六个位置，标题/描述/status、自定义图标或头像 presence、时间戳、操作数组，以及 `autoDismissDuration` 倒计时和 `introDelay` 入场延迟。`message` 继续只负责短、轻、顶部居中的瞬时提示；需要标题、头像、操作或停留阅读的浮层使用富通知。标题、描述、时间戳和操作文案按调用方传入内容渲染，组件不二次翻译业务文本；关闭按钮和 presence 等内置文案仍走目录。自动关闭在悬停、键盘焦点进入、窗口失焦或页面隐藏时暂停，恢复后按剩余时间继续；通知栈超过视口可用高度时在视口内滚动。富通知层使用 z-[65]，低于消息提示的 z-[70]、高于 Radix 弹层，避免同时出现时互相遮挡。`tone` 只保留旧 `Notification` API 的迁移兼容，新代码使用 `status`。富通知不取数、不持久化、不自动注册全局队列：通知数组、`onDismiss` 移除和去重上限都由调用方维护；站内信与历史事件仍使用 `NotificationCenter`。错误和警告状态使用 alert 语义，其余使用 status，操作按钮位于 live region 之外；操作按钮的权限、确认和业务副作用仍由宿主负责。

AgentCreator 默认紧凑宽度并在字段上方显示资料预览；仅 `layout="split"` 显式选择较宽分栏。头像提供八种造型与六种表情，`localeSlot/voiceSlot/preferencesSlot` 只承载宿主控件，不提供对应服务。AgentProgress 可传真实 `steps/revealedIds/onRevealChange`，不会从步骤伪造百分比；非有限进度为未知态。TaskList 与 SearchActivity 支持受控详情展开，禁用状态不调用动作；来源链接拒绝可执行协议。AuthCard 无媒体时限制表单宽度，SettingsDialog 不呈现禁用分区的内容。

- `SettingsDialog` 在宽屏分为导航和内容两栏，窄屏将导航放到内容上方。用 `footer` 传入操作按钮。宿主在弹窗外持有各分区草稿，切换分区保留输入，取消或按 Esc 时丢弃未保存的修改。`pending` 锁定关闭和分区切换，页脚操作由宿主禁用。
- `StatCards` 根据父容器可用宽度和卡片数量分列，每列首选最小宽度为 11rem，空间不足时单列占满。业务自定义列数可通过 `className` 覆盖。
- `EventCalendar` 在不足 35rem 的容器中显示完整七天，用标记提示有日程的日期，点击日期打开当日列表。宽容器继续显示事件标题和更多日程入口。

缺少动作回调的组合件按自身契约禁用对应操作；呈现状态必须来自宿主的真实结果。问卷拒绝答案中的失效或禁用选项，实际步骤变化后才移动标题焦点；可选快捷键在编辑输入内不拦截数字选择。Platform 的认证、通知、设置仍复用原业务层；Standalone 不因可导入这些表面而获得平台身份或治理能力。

## 图表、列设置与访问状态

`packages/web-ui/src/widgets/activity.tsx` 组合 Recharts 的 ResponsiveContainer、BarChart 和 Tooltip，并通过管理员统计接口读取数据。新图表仍由 `DashboardWidgetRegistry` 在适用身份下注册，查询使用统一 SDK/Query；颜色使用主题令牌，标题、提示和空/错误状态同时提供中英文。不要以随机样本冒充业务统计，日期与统计口径以服务端为准。

列表复用 `packages/web-ui/src/column-visibility.ts` 的 `useColumnVisibility(tableKey, columns)`。每张表使用稳定且唯一的 key，列 ID 与表格定义一致；返回的可见性接入 TanStack Table，菜单标签在渲染时翻译。隐藏列存入 `@unicore/theme/preferences` 的设备偏好，当前用户与管理员列表已接入。列隐藏只是展示选择，不构成字段权限，也不改变 XLSX 导出内容。

路由守卫将已登记但当前身份无权访问的页面呈现为独立 403，未知路径仍为 404。业务页复用对应状态页与返回入口；管理员 API 始终再次授权。Swagger API 参考页独立加载较重组件，从开启文档开关的实例 `/openapi.json` 读取契约，见 [应用开发的 API 说明](https://unicore.ebox.vip/product/development#添加接口、权限和页面)。

## 数据表格套件

列表页统一使用 `packages/web-ui/src/components/data-table` 的共享套件（DataTable / DataTableToolbar / DataTablePagination / DataTableSortHeader / DataTableRowActions / DataTableEmpty），渲染面仍由 `@unicore/ui` 的 Table 原语承担；页面负责取数、权限与列定义，不再手写表头循环、加载、错误与分页脚手架。

```tsx
import { DataTable, DataTablePagination, DataTableToolbar } from '../../components/data-table';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';

const features = tableFeatures({ rowPaginationFeature, columnVisibilityFeature, paginatedRowModel: createPaginatedRowModel() });

const table = useTable({ features, columns, data: list.data?.items ?? [], meta, manualPagination: true, pageCount, state: { pagination, columnVisibility } });

<DataTableToolbar search={{ label: t('搜索'), placeholder: t('搜索名称或备注…'), value: search, onChange: setSearch }}
  columnMenu={{ entries: menu, onToggle: toggle }} />
<DataTable table={table} pending={list.isPending} busy={list.isFetching} error={list.error} onRetry={() => void list.refetch()}
  empty={{ icon: KeyRound, title: t('暂无数据'), hint: t('创建后开始使用。') }} />
<DataTablePagination table={table} />
```

约定：

- `Table` 正文使用 `type-body`（默认 14px），表头使用 13px/600 与主文字色；细线、悬停、选中及字号/密度偏好统一继承主题。名称、邮箱、角色和组织信息使用主文字，说明、时间与空值使用次要文字。表内状态徽标用 `Badge size="md"`（12px）；默认小徽标仍可用于紧凑辅助场景。
- `DataTable.columnClassNames` 以稳定列 ID 同时控制表头与单元格的宽度、对齐等布局；选择列默认 48px、窄屏 40px，操作列按内容收敛。直接操作按钮及表头默认左对齐；使用三个点菜单的页面显式传入 `actionLayout="menu"`，将按钮及表头一起右对齐。窄屏摘要与 `compactHiddenColumns` 配合，避免把全尺寸表格压成小字。
- 分页栏始终位于表格下方并靠右，依次展示真实总数、每页条数与数字页码；空列表和单页也保留，当前页用中性底色，前后箭头在边界禁用。工具栏只放搜索、筛选与操作，不放总数。服务端模式传 `page/pageSize/total/onPageChange`；TanStack 模式传 `table`，手动分页还须传服务端 `total`，不能用页数或当前页长度冒充总数。`onPageSizeChange` 接真实查询并回到第一页，默认 10/20/50/100 条，接口限制更小时显式传候选值；固定条数接口显示禁用的条数选择，不能提供无效果的切换。角色和岗位在完整目录上做客户端分页，筛选或改条数回到第一页。
- 列设置菜单接 `useColumnVisibility(tableKey, columns)`（见上文），列隐藏只影响呈现。
- 骨架加载、错误重试（role=alert）、图标空态由 `DataTable` 内建；`empty` 的图标/标题/提示由调用方提供中英文。
- 业务数据（名称、备注、时间）不过翻译；套件自带的按钮与提示文案已含中英文词条。
- 特殊表格（树形编辑、行内编辑矩阵、选择器）可继续直接组合 `@unicore/ui` Table 原语，不必强行套用套件。

行选择与批量操作：

```tsx
import { selectionDeleteAction, useDataTableSelection } from '@unicore/web-ui/data-table';

const rowSelection = useDataTableSelection(features, {
  rows: items,
  getKey: item => item.id,
  isSelectable: item => item.capabilities.delete,
  labels: { selectAll: t('选择本页可删除项'), selectRow: item => t('选择 {{name}}', { name: item.name }) },
});

<DataTable table={table} selection={{
  ...rowSelection.selection,
  actions: [selectionDeleteAction({ label: t('批量删除'), onSelect: () => setConfirm(rowSelection.selected) })],
}} />
```

- 选择列由套件生成：表头全选只覆盖当前页可选中行并支持半选，不可选行禁用；选中行复用 `data-state="selected"` 的 `primary-soft` 表面。是否跨页保留由页面决定，筛选/刷新/翻页可调用 `rowSelection.clear()`；选择记录保留完整行对象，因此版本号等并发字段不会丢。
- 选中后自动渲染 `DataTableSelectionBar`：固定底部但上移到页脚版权行之上、`z-20`、不占文档流，表格顶部和分页位置不因选中变化；桌面用宿主 `--shell-navigation-space` 对齐内容列，缺失时回退视口居中。它是选择期间的瞬态覆盖层，不应变成常驻底部 dock，也不替代 `SiteFooter`。
- `actions` 是功能操作描述符（label/icon/variant/onSelect/disabled/pending/showLabel），复杂控件放 `extra`；删除项可用 `selectionDeleteAction` 统一图标与危险样式。权限过滤、`ConfirmDialog`、SDK mutation、部分失败反馈和清空/保留选择仍由页面负责；共享套件不取数、不授权、不提交。
- 没有真实批量后端的列表不要仅用客户端循环伪装批量能力；接入选择前先确认服务端操作、权限点和失败语义。
- 非 DataTable 的特殊列表可直接用 `@unicore/ui` 的 `SelectionActionBar`，但同样不得在列表流中插入已选块。

### 可编辑 DataGrid

从 `@unicore/ui/data-grid` 导入 `DataGrid` 与 `DataGridColumn<T>`。必填 `label/data/columns/getRowId/onDataChange/pending/readOnly`；行 ID 必须稳定、非空且唯一，不能用当前数组下标；列 ID 同样非空且唯一。text/number/options 列提供 getValue，可编辑列还需 setValue，后者返回不可变行副本；validate/getValue 必须纯函数。format 负责 React 展示，toText 负责搜索/筛选/CSV 的纯文本表示，不替代业务校验。

- 本地支持搜索、列筛选、排序、列显示/宽度、行选择、矩形单元格选择、键盘导航和固定行高窗口化；`height/rowHeight/overscan` 控制视窗，不支持可变行高或服务端分页。传入 data 是当前客户端数据集，不会自动查询全部服务器记录。
- Enter/F2 开始编辑，提交按列类型转换并校验；矩阵 TSV 粘贴按当前可见行列定位，遇到无效值、只读目标或边界错误整批拒绝，不部分写入。pending/readOnly 阻止编辑、粘贴、撤销与删除请求。
- `onDataChange(next, { reason, cells })` 的 reason 为 edit/paste/undo/redo，宿主必须回传 next；本地历史只覆盖成功编辑/粘贴。宿主替换了行对象/数据后旧快照失效，不能撤销覆盖较新的服务器结果。
- `onDeleteRows(ids)` 仅请求删除选中行：宿主负责确认、权限检查、实际删除与失败反馈。删除不在当前撤销栈中，不能宣称可 Undo 恢复。
- `onRowSelectionChange/onCellSelectionChange/onValidationError` 是通知回调，不是外部受控选择 Props；查询、列宽、列隐藏与选择等视图状态保留于组件内存，不自动写设备偏好。
- Copy 输出所选单元格的 TSV 值；CSV 导出当前筛选/排序后的行与可见列，处理转义及公式前缀风险，不等同业务 XLSX 导出或字段授权。默认浏览器下载，可用 `onExport(csv)` 接原生保存；导出权限由宿主裁决。

该组件与 `packages/web-ui/src/components/data-table` 的业务列表套件并存，后者仍负责统一列表加载/错误/空态与分页脚手架；不要为了引入编辑矩阵而替换已有服务端列表或授权逻辑。

## 已知边界

- `RichTextEditor` 的链接契约默认仅接受绝对 URL；需要 `{{site_url}}` 模板变量的场景传 `siteTemplate`（与后端邮件校验镜像一致，仅支持裸变量）。
- 主题偏好（明暗、accent 预设、密度、圆角）由 `@unicore/theme` 持久化；实例级主色覆盖属于部署配置，不在组件层。

## 表单交互

共享表单按[表单交互规范](form-interaction.md)组合。新建/编辑实体默认使用 `FormDrawer` + `AppForm layout="panel"`；`AppFormBody` 独立滚动，`AppFormFooter` 固定取消/提交操作。业务页面不自行拼滚动区域、sticky footer 或抽屉宽度。默认单列；只将语义相关的短字段放入 `grid-cols-1 sm:grid-cols-2`，375px 单列；复杂表单可选 `size="lg"`。确认、查看和短临时任务使用 Modal，危险动作使用 ConfirmDialog。`Input` / `Textarea` 的标签上下文和 `AppField` / `AppControllerField` 全站默认 stacked；业务页不再额外包 `ControlLabelProvider layout="stacked"` 或逐字段传 `floating={false}`。显式开启时保留浮动标签兼容能力，同一表单内保持标签位置一致。普通单行输入、下拉与搜索选择器统一 `h-9`，认证/安装等独立大号流程统一 `h-11`，多行输入保留适当高度。输入采用 surface 底色与细边框、字段间距 16px。普通列表不重复套 Card/CardContent。密码 Input 提供显隐；new-password 场景从挂载起预留固定强度槽，仅有输入时显示强度条，清空后仍保留高度。秘密配置传 `strength={false}`。SimpleSelect 默认下拉，超过 20 项可搜索，`presentation` 可指定搜索或紧凑下拉；少量需直接比较的互斥选项由页面显式选 RadioGroup；ref 指向当前真实可聚焦控件。


字段按方案 B 固定排列：`Label → Hint → Control → Error`。说明位于标签下方、控件上方，`FieldFeedback` 使用固定单行 `ValidationLine` 在控件下方预留错误槽；只更新 message，不条件挂载槽，长错误在悬停或聚焦时覆盖展开。`AppControllerField status` 以中性 `role="status"` 复用该槽，校验错误优先，纠正后恢复状态信息，不叠加第二行。`aria-describedby` 保留说明与当前错误或状态的关联。必填标识统一为 label 后的 danger 色红色 `*`（`aria-hidden="true"`）；默认 `requiredMode="required"`，不按必填字段数量翻转。仅登录/改密等独立流程可显式 `requiredMode="optional"`。

`useAppForm` 使用 `mode: 'onBlur'` 和 `reValidateMode: 'onChange'`：首次失焦或提交才报错，报错后修改正确立即消红；包装器也覆盖首次提交前的失焦错误。未修改字段的服务端错误保持，修改时清除。必填选择项给 `AppControllerField` / `AppSelectField` 传 `requiredMessage`（已翻译的“请选择…”），保留服务端错误原文。异步候选的错误/重试放浮层，无候选等信息使用固定槽，不能在字段间条件插入提示挤动布局。

非字段失败也必须保持表单布局稳定：`FormSummary` 将根错误交给浮层；业务组件的附件、部门目录、身份服务等读取失败使用带 action 的 `FloatingError`，保留编辑内容和草稿。禁止用条件渲染的顶部 Alert 或错误段落替代这些入口。验证码等可明确定位的错误按结构化错误码关联字段，不能按错误文案猜测归属，也不另弹同一错误。

页面列表、概览、账号资料与详情也遵循相同规则：首次加载失败替换原内容区；后台刷新失败保留已挂载内容和草稿，使用带重试的浮层。风险说明与操作完成后的结果可内联展示。上传队列的进度和错误共用固定单行槽，版本确认中的并发变化提示从首次渲染预留高度，避免状态变化移动操作按钮。普通消息按调用顺序堆叠，超出 `MessageProvider max` 时移除最早的普通消息；带 action 的恢复入口不参与此淘汰。需要同时显示五种消息可显式设置 `max={5}`。

`@unicore/ui/controls` 新增 RangeSlider（双端+数值同步）、TagInput（回车/IME/删除）和 Cascader（相邻层级列）。Combobox 支持 `query/onQueryChange` 交由宿主异步检索，`loading/error/onRetry/footer` 保持在锚定浮层；`translateOptions={false}` 保留业务姓名，匹配内容高亮。`selectedOption` 保留不在当前远程结果页的选中身份；`clearOnSearch={false}` 让替换搜索在明确选中或清除前保留原值，`options[].icon` 提供候选及已选标识。FileUploadDropzone 的受控 `files/onRemove` 展示真实进度；未接上传服务时仅显示等待状态，不制造进度。

Combobox 的 Tab/Shift+Tab 顺序连接输入框、可聚焦的清除按钮与浮层操作；越过最后一个浮层操作时继续表单顺序，不困在浮层中。键盘执行重试或 footer 按钮后回到输入框，异步加载隐藏按钮时不会丢失焦点；Escape 关闭浮层并恢复输入框焦点。

`@unicore/ui/calendar` 的 BirthDatePicker 提供年/月/日三列滚动选择、闰日校正与日期范围限制，仍不附带业务资料存储。DatePicker 手输和快捷日期同步日历月份。以上组件可在开发目录的 slider、tag-group、tree-view、date-picker family 中交互检查。

表格排序复用 `useTableRowDrag` 与 `TableDragHandle`：主页面提供 `canDrop`、`onDrop` 与 `onKeyboardMove`，行接 `rowProps(target)`，手柄接 `handleProps(id)`。支持鼠标原生拖拽、触屏/笔指针和方向键，只有手柄可发起移动，普通输入/点击不触发拖动。`DataTable.rowProps` 可连接同一能力；层级、循环、持久化与权限由业务页验证，拖动本身不请求 API。
