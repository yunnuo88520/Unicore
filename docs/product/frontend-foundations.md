<!-- Author: yunnuo <ymz@ebox.vip> -->
# 前端页面装配基础

本文是派生应用新建或修改业务页面的标准装配指南。AI 与人共同遵守同一条路径：先契约、再登记、后装配，组件与交互细节见 [UI 组件](ui-components.md) 与 [表单交互](form-interaction.md)，导航与权限归属见 [应用开发](development.md)。不要从框架外的教程或组件库默认样式出发自由发挥——共享层已经提供了布局、表格、表单、反馈与加载的全部原语，页面只做组合。

## 新页面标准配方

1. **契约先行**：在 `packages/contracts/openapi.json` 声明 schema 与 operation（含 `x-unicore` 访问策略/权限点），执行 `pnpm generate` 生成 DTO 与 SDK，不在页面里手写类型或直连 URL。
2. **登记路由**：在业务前端模块（如 `packages/web-ui/src/modules/<module>/index.ts`）用 `defineMessages` 登记 `UiRoute`——`label/title/description/permission/icon`，本地能力页加 `database`/`local`，管理台呈现才声明 `surfaces`，并与后端模块 `NavigationPage.Surfaces` 保持一致；把模块加入 `order`，再在 `packages/web-ui/src/routes.ts` 汇入模块 `routes`。在 `packages/web-ui/src/modules/index.ts` 导入模块，另在 `packages/web-ui/src/router.tsx` 的 `createWorkspaceRouter` 添加 `pageRoute` 和懒加载器。管理页面还需核对 adminEligible 与 admin-app.tsx。仅调用 registerUiModule 或填写 mounts 不会创建路由。见[完整示例](first-feature.md)。
3. **装配页面**：页面组件接收 `PageProps`（`client`/`metadata`）。列表页用 `ListPageShell`（`title/description/actions/toolbar/table/pagination/overlays`，`packages/web-ui/src/components/page-shells.tsx`）；配置与表单页用 `FormPageShell`。数据用 TanStack Query：列表带 `keepPreviousData` 与含筛选的 `queryKey`，写操作 `useMutation` 后失效刷新。
4. **接权限**：按钮与操作列用 `usePermissions(metadata).can('operationId')` 控制呈现；服务端授权是唯一执行点，前端隐藏只是体验。
5. **双语**：正文与属性用 `t()`，模块级常量用 `defineMessages` 并在渲染时翻译，英文词条登记进 `packages/web-ui/src/locales/en.json`；用户输入与业务数据不进 `t()`，不在模块加载期调用 `t()` 固化语言。
6. **验证**：`pnpm check:i18n`、`make docs`、`make test`；移动端（375px）必须用带数据的真实状态验收，空态不算覆盖。

## 硬性规则

| 规则 | 说明 |
| --- | --- |
| 列表页只用 `ListPageShell` | 不外包 `Card`/`CardContent`，不手写 `<table>`、工具栏或分页；页头由 shell 的 `title/description/actions` 承担 |
| 表格用 DataTable 套件 | `useTable` + `columnHelper` 列定义；分页 `manualPagination` + 服务端 `pageCount`；筛选与改每页条数回到第一页；加载/错误/空态交给 `pending/error/onRetry/empty`，不自制 spinner |
| 表单走契约约束 | `useAppForm` 的 `schema` 直接填契约输入名（使用当前应用已生成的 schema），服务端 `AppError.fields` 用 `applyServerError` 合并；实体新建/编辑默认 `FormDrawer + AppForm layout="panel"` |
| 反馈用共享原语 | 成功/失败 `useMessage`，确认与危险操作 `ConfirmDialog`，短临时查看 `Modal`；不自制弹层与浮层 |
| 布局归 shell | 页面不设侧栏偏移、窗口高度或页脚定位；工作区统一 LTR |
| 选项按语义选型 | 界面语义枚举用常量 + `defineMessages`；Platform 治理语境的运行时枚举可用数据字典（管理员在字典页维护，业务页消费启用项）；跨形态的用户自定义枚举建业务表 |

## 高频反模式

这些是 AI 生成页面最常见的偏差，出现即返工：

- **卡片汤**：多层 `Card` 包裹列表或表单——层次由边框与语义表面构成，shell 已给足。
- **手写表格与加载动画**：`<table>`、自制分页、旋转 spinner——一律换成 DataTable 套件。
- **中文直写**：模板字符串拼界面文案——`check:i18n` 会直接拒绝，先 `t()` 再说。
- **布局私改**：页面里算侧栏宽度、设 `position: fixed`、复刻页头——布局只归 `WorkspaceLayout` 与 shell。
- **绕过 SDK**：页面里 `fetch` 相对路径或自拼查询串——数据访问只经 `PageProps` 注入的 `AppClient`/`web`。
- **绕过登记**：直接往 `routes.ts` 塞页面常量或手写侧栏项——路由事实只在模块 `UiRoute` 登记。

## 验收清单

新页面交付前逐项确认：路由登记后导航/直达/404 行为正确；中英文切换完整（含标题、描述、操作、空态、错误）；列表空态、单页、多页、筛选回第一页；表单校验、提交 pending、服务端错误回显；375px 带数据无横向溢出；`pnpm check:i18n` 与 `make test` 通过。
