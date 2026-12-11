<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0057：浮动表格选择操作条

状态：接受 · 日期：2026-12-09 · 作者：yunnuo / ymz@ebox.vip

决定：标准数据表格的行选择批量操作从工具栏按钮或工具栏与表格之间的已选条，改为共享的底部浮动选择条。`@unicore/ui` 提供纯呈现的 `SelectionActionBar`（计数、清空、动作描述符、`extra` 插槽），固定在底部、`z-20`、`pointer-events` 分层且不进入文档流；`@unicore/web-ui/data-table` 提供 `useDataTableSelection`、选择列和 `DataTableSelectionBar`，`DataTable` 的 `selection` 属性自动渲染浮条并标记选中行。

原因：流内已选条会在选中时插入正常文档流，使表格和分页整体下移；工具栏批量按钮又让操作与选中行分离。浮动条保持表格几何稳定，把计数、清空和批量操作集中在用户当前选择上下文附近，并符合现有浮层与语义令牌体系。现有文件管理页的内联已选条与公告管理页的工具栏批量删除就是这两种问题的代表。

选择语义：

- 选择列由共享套件生成：表头全选只覆盖当前页可选中行，支持 `indeterminate`，不可选行禁用；选中行沿用 `TableRow` 的 `data-state="selected"` 与 `bg-primary-soft`。
- 选择记录由页面持有并保留完整行对象，因此文件文件 ID、公告 `{id, version}` 等不同载荷都由同一套件承载；是否跨页保留、筛选/刷新/翻页时是否清空由页面决定。
- 动作通过描述符声明（label/icon/variant/onSelect/disabled/pending/showLabel），复杂控件走 `extra`。公共删除可用 `selectionDeleteAction` 统一图标与危险样式，但 `ConfirmDialog`、权限判断、SDK mutation、部分失败反馈与重试仍由页面负责；共享层不取数、不授权、不提交。
- 没有真实批量后端和权限的列表不自动获得复选框；接入选择前先确认服务端操作与失败语义，避免客户端循环伪装批量能力。

定位与边界：

- 浮条固定在底部并以足够的上移间距避开页脚版权行，桌面用宿主 `--shell-navigation-space` 将中心对齐内容列，变量缺失或独立表面回退视口居中；移动端 `max-w-full` 换行且不产生横向溢出。
- 浮条是选择期间的瞬态覆盖层，不修改 `SiteFooter` 的流内定位，也不引入常驻底部 dock；选择清空即移除。
- 浮条保持在 Radix Dialog/Drawer/Popover（`z-50`）、Tooltip（`z-[60]`）和消息（`z-[70]`）之下，移动侧栏抽屉打开时由遮罩覆盖。

后果：`docs/product/ui-conventions.md` 的“选择批量操作留在工具栏”规则被本 ADR 取代；禁止在列表流中插入已选块或页面自拼 fixed 底条。新列表接入选择时使用 `@unicore/web-ui/data-table`，特殊表格可直接使用 `SelectionActionBar`，但同样不得改变列表顶部几何。该决策不新增 operation、权限点、契约或持久化，服务端授权仍是权威边界。
