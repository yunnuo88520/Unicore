<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0065：宽表格横向滚动并固定操作列

状态：接受 · 日期：2026-12-25 · 作者：yunnuo / ymz@ebox.vip

决定：标准数据表格（`@unicore/web-ui/data-table` 的 `DataTable`）在字段较多、内容超出容器宽度时横向滚动，操作列（列 id `actions`）用 CSS `position: sticky` 固定在行内结尾边缘，滚动中途始终可见、可直接点击。实现落在共享层：`@unicore/ui` 的 `Table` 滚动容器用 ResizeObserver 测量内容是否溢出并以 `data-x-scrollable` 属性标记（命令式写 DOM，不触发消费方重渲染），`@unicore/theme` 的组件层为 `.ui-data-table [data-column='actions']` 输出固定定位与底色规则。

原因：字段较多的列表此前只有两条路——列被压缩换行（表头 `whitespace-nowrap` 仍溢出，阅读破碎），或页面自带 `min-w-[...]` 滚动但操作列随内容滚出视口，用户必须滚到最右才能操作。固定操作列让"浏览宽字段"与"执行行操作"互不阻塞。不用 TanStack Table 的 ColumnPinning：它需要按 left/center/right 分组重写 DataTable 的单元格渲染循环，而纯 CSS sticky 对单列固定的收益相同、复杂度低得多。

行为细节：

- 固定单元格镜像行状态底色：默认 `--surface`、行悬停 `--surface-hover`、选中行（`data-state="selected"`）`--primary-soft`，保证每行读作一条完整色带；表头单元格层叠在主体之上。
- 分隔线与投影仅在表格真实溢出（`data-x-scrollable`）时出现：放得下的表格渲染与过去完全一致，避免给所有窄表引入无意义的竖线。
- 工作区固定 LTR，投影方向使用物理值；其余用逻辑属性（`inset-inline-end`、`border-inline-start`）。

边界：

- 仅 `DataTable` 接入（`.ui-data-table` 作用域）；直接使用 `Table` 原语的配置表、部门树等不受影响，`Table` 原语新增的溢出标记对它们是纯附加属性。
- 固定仅覆盖操作列；选择列不固定，页面可通过既有 `columnClassNames` 自行扩展，但没有共享行为。
- 页面继续负责操作列内容、权限与可用性；本决策不改变取数、授权或契约，不新增 operation、权限点或持久化。
