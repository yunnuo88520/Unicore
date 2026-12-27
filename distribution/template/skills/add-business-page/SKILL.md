---
name: add-business-page
description: 新增或修改业务页面、菜单、路由、国际化、表单、表格或工作台。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# add-business-page

先读[页面装配](../../../docs/product/frontend-foundations.md)和[导航规划](../../../docs/product/development.md#业务导航规划)。复用 WorkspaceLayout，固定 LTR，不手工设置侧栏偏移。

1. 在 packages/web-ui/src/modules 下的模块入口用 defineMessages 声明 UiRoute，registerUiModule 登记 order、icons 和元数据。页面键、权限、surfaces 必须与后端一致。单机可用性需显式核对 local、database 和后端能力。
2. 在 packages/web-ui/src/modules/index.ts 导入模块，在 packages/web-ui/src/routes.ts 汇入路由，再在 packages/web-ui/src/router.tsx 的 createWorkspaceRouter 加 pageRoute 和懒加载器。仅注册不会挂载页面。管理页另核对 admin-app.tsx 和 adminEligible。
3. 通过 PageProps.client 和 TanStack Query 访问数据，隔离用户缓存，写后失效。列表用 ListPageShell 和 DataTable，表单用 FormPageShell、契约 AppForm。处理中英文、加载、空、错、重试、提交中和无权限。用 useI18n 取 t，静态键在渲染时翻译，词条进 packages/web-ui/src/locales/en.json。
4. 跑 pnpm check:i18n、pnpm typecheck、pnpm test。测试需同时验证路由事实、真实懒加载和越权拒绝。用真实后端验证菜单进入、刷新直达、语言切换和 375px 带数据状态；桌面另测原生窗口。
