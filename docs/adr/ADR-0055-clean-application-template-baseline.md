<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0055：clean 应用模板基线与 flavor 显式迁移

日期：2026-12-03。状态：接受。取代此前“应用模板包含可裁剪 Notes demo、下游自行删除”的隐含约定；不改变框架源码保留 Notes 参考业务的决定。

测试分发范围由 [ADR-0066](ADR-0066-derived-application-checks.md) 修订。当前模板保留不依赖 Notes 的基础行为测试和浏览器夹具。

## 功能分类

- 功能领域与归属：派生项目生成与框架源码分发，产品工具链能力；面向从 `framework-template` 创建和维护业务应用的开发者。
- Platform / Standalone / CLI：模板只提供共享基座，不新增三种形态的运行时功能、页面、权限或持久化；应用按自己的形态与 profile 接入业务。桌面与 CLI 不在派生模板中声称具备未验证的原生、安装或数据库能力。
- 持久化与契约：不新增业务表，不改变已发行 SQL、OpenAPI 或运行时权限契约。新增两份模板侧元数据：`template.flavor.json` 记录模板 flavor，`project.provenance.json` 记录创建时的 `template_flavor`。
- 呈现：模板内容不含 Notes 页面、导航、locale 演示入口或构建块；应用界面仍由自身业务与共享框架入口组成。
- 待决策：无。已使用 Notes 作为自身业务或需要保留其数据/账本的应用不属于本次自动迁移范围。

## 背景

框架源码的 `main` 保留 Notes 作为可裁剪参考业务，用于演示模块如何接入契约、用例、存储、权限、迁移与共享页面。此前 `framework-template` 也导出同一份 Notes 源码与接线，业务应用为保持仓库干净会手工删除目录、路由、接口、权限、迁移和测试。

Git 三方合并把这种手工删除解释为下游修改：上游继续修改被删除文件时形成 delete/modify 冲突；共享接线、生成契约、迁移元数据和文档的机械改动也会与下游裁剪互相冲突。仅用 `FEATURE_NOTES=false` 只能关闭编译产物，不能得到干净的源码树。每次框架同步都要求重复裁剪，违背可持续升级目标。

应用模板与框架源码的职责不同：前者是业务起点，后者是包含示例与完整回归的框架仓库。两者不应共用同一套默认内容。

## 决策

1. **框架源码保留完整 demo**：`main` 继续包含 Notes、`FEATURE_NOTES`、启用/关闭两种装配与完整回归测试；它是框架开发、审阅和上游修复的基线。
2. **模板发布 clean 投影**：`framework-template` 由同一提交经 `scripts/template-clean.mjs` 确定性投影生成，而不是在业务项目中逐次手工删除。投影删除 Notes 源码、共享接线、OpenAPI operation/schema/权限、前端路由/页面、迁移 namespace、构建开关、模板文档及依赖该 demo 的测试。
3. **模板不携带框架回归套件**：clean 模板也不导出框架自身的 Go、Vitest、E2E 与相关夹具。框架回归由 `main` 的 `make test` 承担；应用模板保留生成、文档、类型与构建检查，并应随业务补充自己的测试。这样共享夹具不会重新把 Notes 依赖带回应用，也不会制造测试文件的同步冲突。
4. **生成物随投影刷新**：投影后重新生成 OpenAPI 派生模型/SDK 契约产物、迁移 metadata/catalogdata、AI 上下文与文档索引；模板提交前验证 clean 树可直接通过 `make test` 与目标 profile 构建。
5. **flavor 是一等来源元数据**：模板提交记录 `Template-Flavor: clean`，树内 `template.flavor.json` 标记 flavor；`project.provenance.json` 的 `template_flavor` 是应用升级判断依据。缺少标记的历史模板按 `full` 兼容读取。
6. **旧模板应用不静默删除**：已有 full 模板应用的 `framework:check` 显示 flavor 差异，`framework:sync` 在未显式接受前拒绝同步并保持应用不变。维护者审阅移除范围、业务模块、已部署 SQL 与恢复边界后执行 `pnpm framework:sync --accept-template-flavor`；接受记录随 `--continue` 保留，`--abort` 不改变应用分支。应用创建的初始提交直接记录 `clean`。
7. **数据与迁移边界优先于模板切换**：模板投影只改变源码与预期 Catalog，不删除数据库数据，也不在同步中运行迁移。已使用 Notes 或保留其历史 SQL/账本的应用不得切到 clean 模板；应保留自己的模块、历史迁移与账本，或继续维护自己的 fork。无 Notes 数据的新应用切换后仍需按数据库迁移与备份手册处理已部署实例。
8. **一个模板分支而非双分支**：本轮不新增第二套 demo 模板。需要完整示例的开发者使用框架 `main`；需要业务起点的开发者使用 clean `framework-template`。若未来出现真实的可升级 full-demo 产品需求，再单独提出 ADR，不预造分支。

## 兼容与恢复

- 旧应用 provenance 无 `template_flavor` 时按 `full`；clean 模板首次切换必须显式接受，避免自动删除业务依赖。
- `template.flavor.json` 在冲突处理中属应用保留文件；同步完成后写回上游 flavor，应用自定义内容不应覆盖该标记。
- 投影不自动删除业务数据、部署产物或数据库账本；被模板移除的 migration namespace 不会自动从既有库中清除。已有 Notes 数据的应用不得依赖该路径回退。
- 回退代码使用升级前快照恢复数据库，不使用 clean 模板删除账本或表；失败时保留原分支与隔离同步现场。
- 模板是源码生成物，不是运行数据库迁移的授权入口；生产部署与迁移仍按实例操作规范执行。

## 验证要求

- 源码 `make test`、`pnpm test:tooling` 保持通过；覆盖模板生成、创建器、同步拒绝与接受 flavor、旧 provenance 兼容。
- clean 模板在无先前 `make docs` 的情况下通过 `make test`；Web/CLI/运维构建通过，Web 特征清单不包含 Notes。
- `pnpm verify:derived` 验证改名派生项目的文档、测试与构建；`pnpm verify:derived upgrade` 验证业务模块、主题、迁移数据、同步冲突与升级构建。
- 明确未测项：原生 Wails 桌面构建、Windows/macOS 原生更新夹具、真实数据库方言与生产迁移不在普通模板验证中自动执行，须在对应目标系统或隔离实例按手册补验。
- 验证结果只留任务会话、CI artifact 或 `build/`，不在本文记录单次结果。
