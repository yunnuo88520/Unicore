---
name: develop-application
description: 修改派生应用的 Go 用例、API、React 页面或数据库设计时，按任务读取规范和验证跨 Profile 边界。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# develop-application

先读 `docs/product/development.md` 的 [框架内置能力与扩展点速查](../../../docs/product/development.md#框架内置能力与扩展点速查) 和当次授权，检查工作区及已有功能；优先复用框架已提供的 `module.Module`（`ConfigSection`、`Settings`、`Roles`、`Executors`、`NotificationTypes`、`NotificationEvents`）、`files`（`file_id`）、数据字典、`UiModule`（`skeleton`/`width`/`iconComponents`/`inboxLinks`）、`DashboardWidgetRegistry`、`defineConsoles` 与 MCP 工具注册，不绕过框架自造定时循环、通知表、本地文件存储或手写表格分页。
开发中遇到疑似框架缺陷时转用 framework-upstream 的归属判断、复现、临时补丁与上游回流流程；无需等上游响应才完成已授权的本地修复。
只加载受影响代码、契约与必要测试；CLI 保持无数据库/传输依赖。
新建或修改页面前先读 [前端页面装配基础](../../../docs/product/frontend-foundations.md)：契约先行 → 模块 `UiRoute` 登记 → `ListPageShell`/`FormPageShell` + DataTable 套件/契约 `AppForm` 装配 → `t()` 双语登记 en.json → `pnpm check:i18n`；不手写表格、分页、卡片包裹、弹层或侧栏偏移，高频反模式清单见该文。UI 同时中英文，复用统一请求、会话、布局、表单和消息。
新增菜单前按 [业务导航规划](../../../docs/product/development.md#业务导航规划) 确定归属、工作台、区域、父级和权限。业务管理页默认在用户工作台的业务区，必要时新建一级目录。只有需求明确指定时才给该业务页增加管理员工作台入口，归属仍为业务区。
API 权限在后端执行；文件通过 file_id/存储接口访问。
迁移先确认当前运行体系，不在普通任务切换新世代执行器或改已发布 SQL。
按影响验证 make docs/make test、目标 Profile/DB/原生运行，如实说明未测。
源码作者头与英文 Git 消息遵循 AGENTS；不保存凭据或擅自发布/操作生产。
