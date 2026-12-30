---
name: add-business-page
description: 新增或修改业务页面、菜单、路由、国际化、表单、表格或工作台。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# add-business-page

先读[页面装配](../../../docs/product/frontend-foundations.md)和[导航规划](../../../docs/product/development.md#业务导航规划)。复用 WorkspaceLayout，固定 LTR，不手工设置侧栏偏移。

先写下谁进入页面、首先需要判断什么、主操作是什么、失败如何恢复。按任务选列表、详情、配置或工作台。找一个项目内同类页面核对间距、层级、窄屏与加载方式，不照搬无关统计、标签和操作。

1. 在 packages/web-ui/src/modules 下的模块入口用 defineMessages 声明 UiRoute，registerUiModule 登记 order、icons 和元数据。页面键、权限、surfaces 必须与后端一致。单机可用性需显式核对 local、database 和后端能力。
2. 在 packages/web-ui/src/modules/index.ts 导入模块，在 packages/web-ui/src/routes.ts 汇入路由，再在 packages/web-ui/src/router.tsx 的 createWorkspaceRouter 加 pageRoute 和懒加载器。仅注册不会挂载页面。管理页另核对 admin-app.tsx 和 adminEligible。
3. 页面自带 PageHeader（含 ListPageShell）时在 routes.ts 的 pageHeadingOwners 登记页面键。检查加载完成后只有一个一级标题。列表用 ListPageShell 和 DataTable，区分首次加载、空库、筛选无结果、失败重试、无权限。操作按权限显示，图标按钮有包含目标的可访问名称，危险操作用 ConfirmDialog。
4. 通过 PageProps.client 和 TanStack Query 访问数据。类型从 SDK 导出，禁止 UI 直连契约包。按用户和筛选隔离缓存，写后失效。用 useI18n 取 t，静态键在渲染时翻译，英文补入 packages/web-ui/src/locales/en.json，用户内容保持原文。
5. 按[表单交互](../../../docs/product/form-interaction.md)选择控件。配置页用 FormPageShell，实体新建与编辑用 FormDrawer + AppForm layout="panel" + AppFormBody/AppFormFooter。useAppForm 绑定输入 schema，applyServerError 关联字段，首错可聚焦。从首屏起为字段校验预留固定高度，长文可聚焦阅读。操作失败只显示一个浮层，Message 与 FloatingError 共用去重队列和模态上下文，页面不自设位置。applyServerError 已接管反馈时不再调用 message.error。禁止插入错误块或重复全局提示。等待保存时锁住重复提交和关闭。失败保留输入，版本冲突禁止静默覆盖，丢弃草稿前确认重新读取。
6. 跑 pnpm check:i18n、pnpm typecheck、pnpm test，验证路由事实、真实懒加载和越权拒绝。按[页面验收](../../../docs/product/frontend-foundations.md#验收清单)补真实浏览器用例并查看桌面与 375px 带数据截图。交付前执行 verify-feature。
