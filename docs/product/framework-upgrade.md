<!-- Author: yunnuo <ymz@ebox.vip> -->
# 创建自己的应用、同步框架与贡献修复

这里的升级是把框架源码修复合并到自己的业务仓库。已部署应用的二进制 OTA 属于[应用更新](updates.md)：发布者使用自己的仓库、应用 ID 和签名公钥。创建器会清空上游 OTA 信任配置，避免业务应用安装框架自身的发行包。

## 创建可持续升级的项目

从正常的 Git clone 创建项目，保留 `origin/framework-template`；不要使用 `--single-branch` 或源码 ZIP 代替完整模板历史。已有单分支 clone 先执行：

```sh
git fetch origin refs/heads/framework-template:refs/remotes/origin/framework-template
```

然后在干净、已审阅的框架源码中创建自己的应用：

```sh
pnpm create:project --directory ../my-app --name 'My App' --slug my-app --module github.com/team/my-app --bundle com.team.myapp --repository https://github.com/team/my-app
cd ../my-app
make install
make docs
make doctor
make test
make build-web build-cli build-ops
```

创建器完成本地初始提交并配置自己的 `origin`，不会创建托管仓库或推送。只读 `framework` 远端用于获取上游模板，其 push URL 禁用。`project.provenance.json` 记录来源提交、初始模板提交和输入摘要；`template_revision` 非空才有可验证的共同祖先。源码 ZIP 可以导出项目，但没有模板历史，README 会标明不可自动同步；不要用 `--allow-unrelated-histories` 强行拼接历史。需要持续升级时，应重新从带模板历史的 Git clone 创建，随后迁入自己的业务提交。

名称、Go module、命令、桌面标识、服务目录和发行名由 `product.identity.json` 管理，修改后执行 `pnpm product:generate`、`pnpm product:check` 和 `pnpm check:residuals`。图形与主题仍分别由品牌、主题设计源配置；已有安装的数据目录不应随意更名，必要时显式设置 `APP_DATA_DIR`。内部包名和框架 SQL 的稳定命名空间保留，不做全仓字符串替换。

业务进入 `internal/modules/<slug>` 等自己的目录，尽量减少对框架公共文件的修改。API、页面、权限、迁移和跨 Profile 约束见[应用开发](development.md)。当前源码集成使用 Git 三方合并，没有可以隔离所有定制改动的稳定插件 ABI。

## 应用模板的 clean 基线

`framework-template` 发布 clean 业务基线：不包含 Notes 参考业务源码、接口、页面、权限、迁移或测试，也不携带依赖 Notes 夹具的框架回归测试套件。`pnpm create:project` 从该模板导出的应用，初始提交即不含 Notes，`project.provenance.json` 记录 `template_flavor`；模板保留路由契约、鉴权、响应格式及 SDK 并发测试，应用按业务补充自己的 Go、Vitest 与 E2E 用例。同步后复核应用自有的 `docs/application/` 和业务用例。框架仓库的 `main` 仍保留 Notes demo 与完整回归套件，用于源码开发和参考，不会随应用模板导出。决策与数据边界记录在框架维护资料 ADR-0055；应用模板不携带维护者 ADR。

投影将需要编辑的源码统一为 LF，兼容 Windows CRLF 工作副本；不转换已发布的迁移 SQL 字节，迁移校验和继续保持冻结。

从旧版 full 模板创建的应用在 `framework:check` 会显示 `template_flavor` 从 `full` 变为 `clean`。工具拒绝静默删除：审阅移除范围、已部署数据和业务迁移后，在升级分支执行：

```sh
pnpm framework:check
pnpm framework:sync --accept-template-flavor
```

接受后 `project.provenance.json` 与 `template.flavor.json` 更新为 `clean`，后续同步只合并 clean 模板。已使用 Notes 作为业务或保留笔记数据的应用不要切换模板：保留自己的业务模块、历史 SQL 与账本，或继续维护自己的 fork。`--continue` 沿用本次已接受的 flavor；`--abort` 不改变应用分支。

## 应用链接与自动化检查

创建时指定 `--repository`（标准 HTTPS Git 地址，含 GitLab、Gitea 与自建服务），首页和「关于」会使用应用仓库的文档地址。没有仓库时可以省略该参数，未配置的帮助和部署链接会隐藏。要使用自有站点，请在 `packages/web-ui/src/shell-tools.tsx` 的 `workspaceLinks` 中分别填写 `documentation` 和 `quickStart`。GitHub 自动使用文档目录地址，其他托管默认链接仓库首页以避免假定 tree URL 规则。镜像可用创建器 `--image` 独立配置并记录在 provenance；同步保留该地址，不从非 GitHub 主机推导 GHCR。同步时如这两行发生冲突，保留应用自己的地址，或留空未配置项，再继续同步。用 `pnpm check:residuals` 检查产品标识。

clean 应用工作流执行生成、测试、构建和打包检查。应用自行维护业务测试、浏览器场景和构建组合。创建器已将应用品牌、契约参考和版本历史写入初始提交。首次开发执行 `make install` 和 `make docs`，确认重新生成后工作区干净。可用 `go mod tidy -diff` 核对依赖分类。

首次正式发布没有历史版本时，发布候选工作流的 `upgrade_from_ref` 填 `none`。后续发布必须指定已发布的最高稳定版本标签（如 `v0.1.0`）或其完整提交 SHA，目标版本须更高，并在应用内提供 `scripts/application-upgrade.mjs`。工作流按 SQLite、PostgreSQL、MySQL 分别运行该脚本，传入解析为完整 SHA 的 `UPGRADE_FROM_REF`、`UPGRADE_DRIVER`，外部数据库另提供 `UPGRADE_DSN` 和 `UPGRADE_RESTORE_DSN`。脚本应在隔离数据上验证升级、重启和备份恢复，失败时返回非零状态，将结果写入 `build/acceptance/developer-kit/upgrade-<driver>.json`。必填字段包括 `driver`、`from_revision`（来源 SHA）、`to_revision`（GITHUB_SHA）、`from_version` 和 `to_version`（对应 VERSION 字符串），以及值均为布尔 true 的 `upgrade`、`restart`、`restore_old_binary`。缺少脚本或验证结果会阻止候选包组装。

## 检查与同步

先提交业务改动和身份配置。全新检出先用 `pnpm install --frozen-lockfile` 安装依赖，避免 pnpm 首次执行脚本时改写锁文件。确认工作区干净后在单独的升级分支操作。

```sh
git switch -c upgrade/framework
pnpm framework:check
pnpm framework:sync
```

`check` 获取上游模板并显示版本、提交、文件及冲突预览；预览是 Git 对当前树的估计，最终以隔离合并结果为准。模板更新可发生在同一版本号内，应查看提交和文件差异。

`sync` 先创建 `backup/pre-sync-*` 备份分支，在隔离的 Git worktree 中归一化名称与 Go module、三方合并，再恢复应用自己的身份与来源记录。身份和残留校验通过，且原分支/工作区没有并发变化时，才以 fast-forward 推进应用分支。普通准备、合并命令或校验异常不推进原分支，也不留下半套产品名称。工具不自动执行上游脚本、生产迁移、测试或推送。

同步成功后，按新锁文件安装依赖并验证应用。

```sh
pnpm install --frozen-lockfile
make docs
git status --short
make test
make build-web build-cli build-ops
# 有页面改动时执行真实后端浏览器测试；原生变化在对应系统验证。
```

旧应用第一次接入生成一致性检查时，`make docs` 可能更新 `assets/brand/wordmark.svg`、`assets/updates/history.gen.json`、`packages/contracts/reference.gen.html` 和 `packages/theme/src/resolved.gen.json`。核对应用名称、版本与变更记录后，将生成结果一起提交。CI 会在干净检出重新生成，任何差异或新增文件都会阻断。

检查真实数据库与迁移兼容后，再审阅和推送。同步报告在 `build/sync-report-*.md`。备份分支只保存源码，不能撤销已经运行的数据库迁移；运行部署前按[备份与恢复](backup.md)准备独立恢复副本。

## 解决冲突、继续或中止

真实内容冲突时，原分支保持不变，工具打印隔离 worktree 的绝对路径和文件清单。保留业务意图，人工合并两边内容；不要直接删除所有冲突文件或对整个树选择一侧。示例中的路径替换为工具打印的实际值：

```sh
git -C /path/printed/by/sync status
# 在该 worktree 内编辑冲突文件，确认内容后逐个暂存。
git -C /path/printed/by/sync add path/to/resolved-file
# 回到自己的应用仓库：
pnpm framework:sync --continue
```

继续操作会重新检查未解决冲突、产品身份和残留；失败时仍不推进原分支，隔离现场保留以便修正。不要在隔离树中运行应用或连接生产数据库。同步期间若原分支、HEAD 或工作区改变，继续操作会拒绝；可以保留自己的新工作并中止本次同步：

```sh
pnpm framework:sync --abort
```

`--abort` 仅丢弃本次隔离合并及其人工解决结果，不重置业务分支、不删除业务工作区的新改动。完成或中止前不要再次发起新的同步。

## 首发前的实验版本不是升级来源

0.1.x 实验版本（v0.1.1–v0.1.7）的模板与数据库基线属于内部验证，不作为 0.2.0 首发的升级来源；旧创建器的同步工具链迁移与缺失祖先 graft 补偿流程已随它们退役。以这些版本创建的项目与数据：

- 不自动迁移、不自动擦除：旧数据目录保持原样，框架不会改写或删除它们，新版本代码遇到旧账本会安全拒绝并明确报错。
- 需要保留数据时，用与该实验版本匹配的旧二进制执行 `ops backup`，把恢复目标指向一个全新的隔离数据目录，恢复本身也用同一旧版本二进制完成；不要用新版本二进制读写旧数据目录。
- 仅需继续开发时，从当前模板重新创建项目，把业务源码与迁移按[应用开发](development.md)的模块边界迁入，迁移命名空间在新基线上重建；不要复用实验库的账本。
- 隔离重建的操作边界见[数据库迁移规范](https://unicore.ebox.vip/02-standards/database-migrations)。

正式首发（0.2.0）之后，已发行的迁移 SQL 字节即冻结：后续变更一律追加版本并保持账本校验连续，跨版本升级演练以最近一个正式版本标签为锚。

## 应用反馈与框架通用问题

应用用户首先联系应用维护者，应用的反馈入口由自己的仓库和支持政策配置。派生项目开发者遇到疑似通用框架问题时，从 `project.provenance.json` 的 `upstream` 找框架仓库。该地址为 GitHub 仓库时，打开它的 Issues 页面，先搜索现有 Issue 和 PR，再按以下流程复现与反馈。应用和框架各自维护自己的反馈记录。

### 先判断归属并复现

| 判断 | 处理方式 |
| --- | --- |
| 配置、依赖或部署问题 | 修正应用配置或使用方式；文档有误时再反馈上游 |
| 仅业务定制触发 | 在应用内修复；提取通用缺陷需另做最小复现 |
| 干净框架或最小派生项目同样复现 | 作为框架通用缺陷准备 Issue/PR 和回归测试 |
| 尚未隔离根因 | 标明待确认，保留证据，不能只因文件位于框架目录就归责上游 |

先检查工作区，保护已有改动。在独立测试目录/实例复现，不连接生产数据。记录应用提交与框架来源：project.provenance.json 的 revision、template_revision 是创建时的来源；多轮同步后的当前框架基线用实际 framework-template 共同祖先确认。应用 VERSION 可能有独立发版节奏，不能单靠它判断框架是否已修复。

在派生项目执行以下只读检查（check 会获取上游模板）。紧接 check 使用 FETCH_HEAD，期间不要执行其他 fetch；命令失败时记录失败原因，不伪造模板提交：

```sh
git rev-parse HEAD
pnpm framework:check
git merge-base HEAD FETCH_HEAD
```

查询已有上游 Issue/PR；如果修复已发布到模板，先审阅修复与本地差异，按任务范围选择同步。纯排查任务不顺带合入其他框架更新。

### 本地修复与反馈准备

确认是通用缺陷后，优先在已有 Issue 或 PR 中补充复现。如果没有对应记录，在上游选择「问题反馈」表单。一般一条 Issue 就够，填写框架来源、最小复现、预期与实际结果。已有补丁时可附相关测试或另提 PR。编程助手有公开反馈授权时可直接提交并返回链接，否则应在本次交付中提供可直接发布的草稿，并注明上游仓库。

需要恢复业务开发时，可以先在应用中修复，并为通用补丁建立独立提交和回归测试。记录对应的上游 Issue/PR，便于后续同步时核对修复是否已被包含。

复现目录、补丁、反馈草稿和临时补丁跟踪放 build/ 或仓库外，不加入源码 docs。每个临时补丁记录触发条件、本地提交、关联上游问题及移除条件；后续同步时核对，不能看到上游声称修复就直接删除本地逻辑。

可将以下内容填入本地反馈草稿；字段不适用时说明原因：

```markdown
标题：具体触发条件及错误行为
问题归属：配置 / 业务定制 / 框架通用 / 待确认，附判断依据
框架来源：upstream、初始 revision/template_revision、当前已合入模板提交
应用状态：本地提交、相关定制与临时补丁（不提供私有仓库或业务代码全文）
环境：Profile、OS/架构、数据库/版本、部署方式及相关依赖
最小复现：从干净框架或最小派生项目开始的步骤和合成数据
预期 / 实际：行为、错误、复现频率
根因与最小补丁：已确认的调用链、改动范围；未确认处单独标记
回归验证：修复前如何失败、修复后实际执行的命令与结果、未测项
兼容影响：API、权限、配置、数据库迁移及恢复边界
上游状态：草稿 / 已提交 Issue或PR / 已合并 / 已发布模板，附实际链接或提交
```

提交公开 Issue/PR 前，移除凭据、备份、私有地址和业务数据，只提供可独立运行的最小复现。疑似安全漏洞通过上游仓库的私密渠道报告；应用自身的漏洞联系应用维护者。

### 上游修复与下游收敛

通用修复在干净的上游 Fork/独立分支提交 PR，只包含框架补丁、回归测试及必要文档。将本地修复转到框架时，核对名称、Go module、数据库命名空间和权限边界，去掉业务定制。

维护者合并到 main、通过同一提交的质量与安全检查，并由模板工作流发布 `framework-template` 后，下游即可用 `pnpm framework:check` 确认更新。各应用在自己的升级分支决定何时运行 `pnpm framework:sync`，审阅这批模板变更并验证后，再合入自己的分支。社区没有固定响应时限，反馈不表示已排期。

应用维护者执行本页的检查、隔离同步、冲突处理和验证流程。核对临时补丁是否被正式修复覆盖：已覆盖的补丁通过明确的后续改动收敛，仍需要的业务差异保留，不批量回退整个文件或强制选择上游一侧。合并成功后运行自己的测试和受影响构建；源码同步不执行生产迁移，也不代替应用发版。同步不会提高或覆盖应用自己的产品版本：VERSION 与应用发行历史（CHANGELOG）、OTA 与签名信任配置始终保留在应用一侧，同步完成后 `project.provenance.json` 的 `framework_integration` 记录本次成功集成的框架版本、源码提交与模板提交，创建时的来源字段保持不变。

跟进修复时，记录上游 PR、模板版本及应用同步结果，便于后续移除临时补丁。
