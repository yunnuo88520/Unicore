---
name: verify-feature
description: 交付前验证新功能、修复失败或审查 AI 改动，检查越权、生成物和真实行为。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# verify-feature

先对照原始需求写可观察的成功与拒绝条件，检查 git diff 和未跟踪文件，标出超出任务的共享文件修改。发现故障先用最小失败用例定位，修复后重跑原失败命令。

1. make docs 后审查生成差异，再跑 make test 和适用的 make build-web、make build-desktop、make build-cli。用 go test -v 或 pnpm test 核实新增业务用例确实被收集；基础冒烟和编译通过不能代替业务验证。
2. Platform 受保护的会话接口用真实请求验证匿名 401、缺权限 403、普通账号授权成功、跨人或跨部门拒绝、撤权后拒绝。公开、安装和本地接口按各自访问策略验证。涉及写入再测 CSRF、版本冲突与失败后数据状态。非目标形态验证不可达。
3. 页面用真实后端检查菜单、直达、刷新、返回、空态、带数据、失败重试和 375px 双语。单机 Web 和 Wails 分开实测；不能用 HTTP 模拟原生。数据库改动按 db-migration 检查旧数据与恢复。
4. 报告执行命令、可观察结果、失败、未执行项和剩余风险。不能把跳过、零用例或历史通过计作本次验证。截图和日志放 build/，脱敏并避免写入源码文档。疑似通用缺陷按 framework-upstream 处理。
