---
name: develop-application
description: 派生应用开发总入口。按需求选择业务模块、API 与授权、页面、迁移、CLI、框架集成和验收流程。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# develop-application

检查分支、HEAD、工作区与授权，先看[应用约定](../../../docs/application/README.md)和[能力速查](../../../docs/product/development.md#框架内置能力与扩展点速查)。只读受影响的源码与下表对应流程。已确定的决策直接沿用；发现需求与现有规则冲突时指出冲突并核实。

| 任务 | 按需读取 |
| --- | --- |
| 拆解派生应用的新需求、变更和跨端范围，确认数据所有权、非目标与验收条件。 | [design-feature](../design-feature/SKILL.md) |
| 在应用中新建或扩展跨层业务模块，连接注册清单、组合根、HTTP 或 Wails 和前端。 | [add-business-module](../add-business-module/SKILL.md) |
| 新增或修改 OpenAPI、HTTP handler、权限点、数据范围、角色授权与 SDK 方法。 | [add-api-operation](../add-api-operation/SKILL.md) |
| 新增或修改业务页面、菜单、路由、国际化、表单、表格或工作台。 | [add-business-page](../add-business-page/SKILL.md) |
| 新增业务表、索引或字段，处理历史数据兼容、升级、恢复和迁移验收。 | [db-migration](../db-migration/SKILL.md) |
| 接入设置、配置、文件、通知、定时任务、字典或已有框架能力，避免重复实现。 | [integrate-framework](../integrate-framework/SKILL.md) |
| 增加独立 Cobra CLI 命令、参数、管道输入、文件处理、出站请求或机器可读输出。 | [add-cli-command](../add-cli-command/SKILL.md) |
| 交付前验证新功能、修复失败或审查 AI 改动，检查越权、生成物和真实行为。 | [verify-feature](../verify-feature/SKILL.md) |
| 疑似通用缺陷或框架升级 | [framework-upstream](../framework-upstream/SKILL.md) |

跨层任务按“确认范围 → 契约与数据归属 → 实现与装配 → 行为验收”执行。小改动直接进入对应流程。只改样式不建新模块，纯排查不自动合并上游。给交接者留下可复用业务规则和测试，保持 [AGENTS](../../../AGENTS.md) 的权限及外发边界。
