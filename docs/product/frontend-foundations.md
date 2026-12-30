<!-- Author: yunnuo <ymz@ebox.vip> -->
# 前端页面装配基础

本文是派生应用新建或修改业务页面的标准装配指南。AI 与人共同遵守同一条路径：先契约、再登记、后装配，组件与交互细节见 [UI 组件](ui-components.md) 与 [表单交互](form-interaction.md)，导航与权限归属见 [应用开发](development.md)。不要从框架外的教程或组件库默认样式出发自由发挥——共享层已经提供了布局、表格、表单、反馈与加载的全部原语，页面只做组合。

## 新页面标准配方

1. **契约先行**：在 `packages/contracts/openapi.json` 声明 schema 与 operation（含 `x-unicore` 访问策略/权限点），执行 `pnpm generate` 生成 DTO 与 SDK，在 `packages/sdk/src/index.ts` 为所需类型增加类型导出，核对 WebClient 与 HttpTransport 调用。页面通过 SDK 获取类型与数据，不直接依赖契约包或拼接 URL。
2. **登记路由**：在业务前端模块（如 `packages/web-ui/src/modules/<module>/index.ts`）用 `defineMessages` 登记 `UiRoute`——`label/title/description/permission/icon`，本地能力页加 `database`/`local`，管理台呈现才声明 `surfaces`，并与后端模块 `NavigationPage.Surfaces` 保持一致；把模块加入 `order`，再在 `packages/web-ui/src/routes.ts` 汇入模块 `routes`。在 `packages/web-ui/src/modules/index.ts` 导入模块，另在 `packages/web-ui/src/router.tsx` 的 `createWorkspaceRouter` 添加 `pageRoute` 和懒加载器。管理页面还需核对 adminEligible 与 admin-app.tsx。仅调用 registerUiModule 或填写 mounts 不会创建路由。见[完整示例](first-feature.md)。
3. **装配页面**：页面组件接收 `PageProps`（`client`/`metadata`）。列表页用 `ListPageShell`（`title/description/actions/toolbar/table/pagination/overlays`，`packages/web-ui/src/components/page-shells.tsx`）；配置页用 `FormPageShell`，实体编辑按[表单交互](form-interaction.md)装配。页面含 `PageHeader`（含两类 shell）时将页面键加入 `routes.ts` 的 `pageHeadingOwners`，由工作台提供标题的页面则保留默认行为。数据用 TanStack Query：列表带 `keepPreviousData` 与含筛选的 `queryKey`，写操作 `useMutation` 后失效刷新。
4. **接权限**：按钮与操作列用 `usePermissions(metadata).can('operationId')` 控制呈现；服务端授权是唯一执行点，前端隐藏只是体验。
5. **双语**：正文与属性用 `t()`，模块级常量用 `defineMessages` 并在渲染时翻译，英文词条登记进 `packages/web-ui/src/locales/en.json`；用户输入与业务数据不进 `t()`，不在模块加载期调用 `t()` 固化语言。
6. **验证**：`pnpm check:i18n`、`make docs`、`make test`；移动端（375px）必须用带数据的真实状态验收，空态不算覆盖。

## 新页面的最小双语写法

组件通过 `useI18n()` 订阅语言变化并用 `t()` 渲染中文 key；静态路由与选项用 `defineMessages` 声明，渲染时再翻译。独立模块可从 `@unicore/web-ui` 或 `@unicore/web-ui/i18n` 注册自己的词典：

```ts
registerMessages('en', { '订单已保存': 'Order saved' });
```

`registerMessages('zh-CN', dict)` 可覆盖中文显示。词典支持静态对象、顶层本地常量（可包装 `defineMessages`）及相对 JSON 导入；使用字面量 locale，保持中英文 key 与插值参数同步，并运行 `pnpm check:i18n`。框架英文词典按需加载，注册词条到达时会通知已挂载组件；需要等待框架英文资源的宿主可调用 `await loadMessages('en')`。用户数据只作为插值参数，不作为翻译 key。

## 硬性规则

| 规则 | 说明 |
| --- | --- |
| 列表页只用 `ListPageShell` | 不外包 `Card`/`CardContent`，不手写 `<table>`、工具栏或分页；页头由 shell 的 `title/description/actions` 承担 |
| 表格用 DataTable 套件 | `useTable` + `columnHelper` 列定义；分页 `manualPagination` + 服务端 `pageCount`；筛选与改每页条数回到第一页；加载/错误/空态交给 `pending/error/onRetry/empty`，不自制 spinner |
| 表单走契约约束 | `useAppForm` 的 `schema` 直接填契约输入名（使用当前应用已生成的 schema），服务端 `AppError.fields` 用 `applyServerError` 合并；实体新建/编辑默认 `FormDrawer + AppForm layout="panel"` |
| 反馈用共享原语 | 成功用 `useMessage`，字段校验用 `AppField` 或 `FieldFeedback`，操作失败只显示一个浮层，Message 与 FloatingError 共用队列和模态上下文。复杂事件详情才用 Notification，固定风险说明才用 Alert。确认与危险操作 `ConfirmDialog`，短临时查看 `Modal`；不自制弹层与浮层 |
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

从真实使用任务出发。列表先让用户定位记录和执行高频操作，详情先展示对象、关键状态和下一步，配置页按决策分组。工作台只展示能解释来源、能继续处理的数据。不要为了填满首屏添加统计、徽章或无行为的按钮。

| 场景 | 通过条件 |
| --- | --- |
| 进入和定位 | 从菜单进入、直达、刷新、返回，核对选中导航和权限。等数据加载完成后检查唯一一级标题。主操作一眼可见，次要操作降低强调，图标操作读得出动作和目标。 |
| 列表与恢复 | 慢加载有反馈。空库有下一步，无匹配能清筛选，网络失败能重试。单页、多页、筛选回第一页和删除末行都有正确的总数与内容。只读用户不收到无法执行的操作提示。 |
| 填写与纠错 | 键盘打开后焦点落到首个可编辑项，Tab 顺序符合阅读顺序。必填、边界和可定位的服务端字段错误就近说明修正方式，首错可聚焦且有可访问描述。纠错时保留其他值。首次校验、再次提交和纠正后，后续字段与按钮不移位。取消后回焦，重新打开不串用草稿。 |
| 保存与冲突 | 延迟一次真实请求，连续点击或回车只发送一次，等待期间无法误关。成功后重读数据。另一会话先更新时，旧版本保存失败、草稿仍在、服务器新值不变。确认重新读取后再丢弃草稿。删除要验证取消、确认、已知不可执行与并发拒绝。失败提示与确认说明不能重复表达同一限制。 |
| 视觉复核 | 桌面和 375px 都看带数据界面，切换中英文、明暗色，用长标题、连续字符和多行错误检查换行、字段边框、焦点、行操作与底部按钮。缩短窗口后滚到最后一项，检查浮层和消息是否遮挡内容。实际读一遍文案，用户输入不随语言改变。 |

### 在应用中验证实体抽屉

在 `tests/e2e/<业务>.spec.ts` 中从 `./fixtures` 导入 `test`、`expect`、`captureFormLayout` 和 `expectEditorLayout`。使用隔离实例，按应用实际权限登录并打开抽屉。下面的片段放在用例内，将字段名换成实际可访问名称。

```ts
const dialog = page.getByRole('dialog', { name: '新建联系人', exact: true });
const name = dialog.getByRole('textbox', { name: '姓名', exact: true });
const note = dialog.getByRole('textbox', { name: '备注', exact: true });
const save = dialog.getByRole('button', { name: '保存', exact: true });
await expect(name).toBeFocused();
await expectEditorLayout(dialog, [name, note], save);
const unchanged = await captureFormLayout(name, note, save);
await name.press('Tab');
await expect(name).toHaveAttribute('aria-invalid', 'true');
await expect(name).toHaveAccessibleDescription(/\S/);
await unchanged();
await expect(page.locator('[data-floating-error], [data-message-type="error"]')).toHaveCount(0);
await name.fill('张三');
await name.press('Tab');
await expect(name).toHaveAttribute('aria-invalid', 'false');
await unchanged();
```

只传按阅读顺序上下排列的文本控件。辅助函数检查实际边界、控件表面与描边、操作区位置和正文滚动。另测有意并排的字段在窄屏回到单列。让 mutation 的 `onError: form.applyServerError` 统一分发提交失败。若在 `mutateAsync` 的 catch 或组件内处理，声明 `meta: { errorFeedback: 'local' }`。这两种情况均由调用方接管反馈，不能再调用全局错误消息。其余失败由会话层兜底。字段错误只占固定提示行，操作失败只显示一次浮层，不能在表单或页面中加错误块。无数据时加载失败替换内容区，已有数据时刷新失败保留内容和重试入口。错误出现时调用同一夹具中的 `await expectEditorTitleClear(dialog)` 检查消息与标题的实际位置。

安装依赖和 Playwright Chromium 后，运行 `make build-web` 和 `pnpm exec playwright test tests/e2e/<业务>.spec.ts`。确认桌面、移动两个项目都实际执行。将关键状态截图放入 `build/`，逐张按上表复核。自动检查通过仍需判断信息层级、文案和交互是否适合用户任务。
