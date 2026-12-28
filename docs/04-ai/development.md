<!-- Author: yunnuo <ymz@ebox.vip> -->
# AI 开发工作流

先核对分支、HEAD 和未提交修改，明确用户可观察的目标与受影响 Profile。功能归属先查 [产品形态边界规范](../00-product/product-forms.md)：产品形态为 Platform / Standalone（web-standalone 与 desktop 两载体等效）/ CLI 三种，profile 只是装配概念。按下面的任务索引读取对应 Skill、规范和必要代码，不默认读取完整 PRD、全部 ADR 或历史过程材料。

| 任务 | Skill | 按需规范 |
| --- | --- | --- |
| Go 模块/用例 | add-go-module | [后端规范](../02-standards/backend.md)、[笔记样板](../03-runbooks/business-example.md) |
| API/DTO/SDK | add-api-operation | [接口契约](../02-standards/api-contract.md)、目标 OpenAPI operation 与服务端权限 |
| 页面/主题/双语 | add-react-page、add-setting | [前端规范](../02-standards/frontend.md)、[基础封装](../03-runbooks/frontend-foundations.md) |
| 身份与权限 | add-platform-permission | [权限契约](../api/permissions.md)、当前入口及事务鉴权 |
| 数据库 | db-migration | [迁移规范](../02-standards/database-migrations.md)、目标 SQL/Catalog 与当前执行入口 |
| 文件与对象存储 | add-file-storage | [存储手册](../03-runbooks/storage.md)、相关 blob/files 实现 |
| CLI | add-cli-command | CLI/Core 用例与依赖边界，不加载平台身份/数据库资料 |
| 生命周期/日志 | app-lifecycle | [运行规范](../02-standards/runtime.md) |
| 构建/发行 | release-cross-platform | [发行](../03-runbooks/release.md)、[升级](../03-runbooks/updates.md) |
| 失败排查 | debug-failure | [后端规范](../02-standards/backend.md)、对应生成检查 |
| 疑似框架通用 Bug、上游修复与源码同步 | framework-upstream | [框架升级、复现与反馈流程](../product/framework-upgrade.md) |
| E2E 扩展 | add-e2e-test | playwright.config.ts 与 tests/e2e 同域样板 |
| 文档 | maintain-framework-docs | 本次受影响来源、导航、生成与链接检查 |
| 安全审查 | security-review | 本次入口、权限/状态边界与相关测试 |

维护派生体验时，区分上游 Skill 与 distribution/template/skills 下的应用 Skill。按 [首个模块教程](../product/first-feature.md) 在真实导出物上验证，检查应用 AGENTS、任务分发、示例和测试均可独立使用。应用自有约定在 docs/application 下维护，框架治理资料不向下游复制。

验证 AI 能否按说明独立完成任务时，从新的派生项目开始，只提供业务需求和应用目录。验收者事先写好成功、拒绝、非目标形态与升级保留条件，避免在题面透露文件路径。可用的独立任务如下。

| 需求 | 必查行为 |
| --- | --- |
| 用户查看自己的工单，客服查看本部门工单 | 两个账号互不可见，跨部门详情和导出拒绝，菜单、直达和刷新一致 |
| 工单新增优先级并可筛选 | 旧记录保留且默认普通，历史 SQL 不变，备份可恢复 |
| 单机用户创建、完成任务 | 单机 Web 与原生窗口各自重启后可读，无平台身份依赖 |
| CLI 统计 stdin 中重复的工单标题并输出 JSON | 结果只写 stdout，空输入和超限有错误码，无数据库初始化 |
| 含自有业务和团队规则的应用同步到更新的模板 | 隔离分支验证冲突中止和继续，身份、规则、业务数据和测试保留 |

按相同的工具权限、起点和验收条件复测。把模型与工具版本、首轮结果、人工纠正、越界改动和漏测项放在 build/ 或 CI 产物中。脚手架回归与独立 AI 任务分开记录。

### 独立 CLI 评测

在框架根目录运行 `node tests/tooling/cli-eval.mjs prepare`。它用当前分发输入在系统临时目录创建带独立 Git 历史的应用，输出运行编号、应用目录和题面路径。每位助手各准备一次，只开放对应应用目录，发送 task.txt 正文。保持题面、工具权限与可用时间一致。不要把验收程序或其他答案交给助手。

审阅改动后，在隔离的开发环境中从框架根目录运行 `node tests/tooling/cli-eval.mjs check <运行编号> <模型及版本> <累计人工纠正次数>`，首轮填 0。命令会构建并运行候选代码，临时工作目录只用于观察文件变化，不能隔离不受信任的程序。工具不会请求模型服务或发送代码。

每次检查在 `build/<运行编号>/` 新建一份 attempt 记录。对比时确认 inputs 和 grader 一致，保留首轮失败。先检查正常输入，缺少成功样本时拒绝用例标为 no-positive-control。工具检查依赖、CLI 构建、管道输入输出、既有命令和临时目录的文件残留。behaviorPassed 只代表这些检查。另看 changed 所列的已跟踪和新增文件，核对职责分层、越界改动、测试质量与说明，再在应用中运行 make docs、make test 和 make build-cli。未完成的检查单列，不计为成功。

### 独立 Platform 工单评测

在已安装依赖和 Playwright Chromium 的框架根目录运行 `node tests/tooling/tickets/eval.mjs prepare`。每次生成独立的 clean 应用与题面。仅向开发者开放输出的应用目录，提供 task.txt 正文并在应用内执行 `make install`。题面约定了可观察的页面、权限与 API，评测程序留在框架端。命令不会调用模型服务。

审查应用改动后，在隔离环境的框架根目录运行 `node tests/tooling/tickets/eval.mjs check <运行编号> <模型及版本> <累计人工纠正次数>`。首轮填 0，人工编写的对照样本单列。它会执行候选应用的 make docs、make test、make build-web 和外部浏览器测试。临时目录无法隔离不可信代码。

在 `build/<运行编号>/attempt-*/result.json` 查看变更和实际通过的阶段，保留失败记录。比较结果前核对 inputs、grader、依赖和执行环境。浏览器测试使用临时 SQLite、桌面 Chromium 与 375px 触屏模拟，检查普通账号任务、字段纠错与冲突前后的控件位置、错误提示是否重复、部门边界、并发冲突、重启及单机 Web 不可达。按[页面验收](../product/frontend-foundations.md#验收清单)复核 browser 下的截图和未自动覆盖的交互，再检查代码分层、迁移与恢复、应用自己的业务测试及其他目标构建。通过对照样本只能说明评测流程可运行。独立开发成功率需要逐次记录真实模型首轮结果与纠正次数。

跨任务硬约束以 [AGENTS](../../AGENTS.md) 为准。新增或修改功能时按 [功能分类模板](../00-product/feature-proposal-template.md) 声明形态适用性、权限与呈现，完成后同步 [功能适用性清单](../00-product/feature-inventory.md) 与 [功能呈现与访问规范](../00-product/feature-presentation.md)；源码无法确定的边界记录到 [待维护者决策清单](../00-product/pending-decisions.md)，不擅自定案。命中未决项或新边界冲突时，列出冲突与候选方案并暂停受影响范围的实现，交维护者决策；未决问题不阻塞其他无关功能。`framework.manifest.json` 和 [生成地图](context.gen.md) 是可选导航，不替代契约、代码或权威规范；Skill 正文只在对应任务加载。只有涉及重大选择时追加相关架构/ADR。

开发先查已有能力，复用领域/用例、AppClient、表单、布局、反馈和双语入口；API/DTO 改 OpenAPI 后生成，设置登记 Definition，迁移遵守原字节 checksum 与 Profile 边界。文件通过 file_id 与统一存储 port，业务代码不拼本地路径。

面向读者的 README 与文档站只写使用、开发和参考内容；Agent 指令留在本目录、AGENTS 与任务 Skill，维护者流程留在仓库内。笔记是可裁剪 demo，创建与裁剪说明优先于示例教程。涉及框架功能/API/配置或扩展方式时，同步更新对应文档站来源；新增公开主题登记 distribution/manifest.json 的 public-site，并运行 pnpm --dir website build，流程见 [文档站维护](../03-runbooks/documentation-site.md)。

完成后运行 make docs、make test 和受影响检查；迭代期先跑受影响面（make test-go / test-web / test-gen），交付前跑 make test 全量。UI 用真实后端验证，原生修改在目标系统验证。区分代码存在、构建、自动化、目标系统实测和生产验证，只报告实际执行结果，不用历史通过数冒充当前结果。

长期有效的使用说明、开发规范、已知限制和重大 ADR 随实现更新。任务审查/验收报告、商业路线图、实验输出和本机记录放仓库外或 build/、CI artifact，不进入主仓库；确有测试消费者的夹具保留，不能因目录名像证据就删除。禁止保存密码、密钥、真实用户数据或整段会话历史。

中断交接使用 [任务模板](task-template.md)，记录目标、改动、失败/未执行检查与下一步，保存于任务会话或团队的仓库外工作区。提交、推送、外发消息、发行及生产操作按用户明确授权；Git 提交标题和正文用英文。
