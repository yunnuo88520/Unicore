<!-- Author: yunnuo <ymz@ebox.vip> -->
# GitHub 开源仓库维护

源码、社区文件与仓库设置分开管理。修改手册或workflow不等于已开启GitHub功能，也不授权创建Release、推送镜像或改变访问权限。用户支持范围见 [支持范围](../support.md)，产品约束见 [PRD](../00-product/PRD.md)，验证以当前提交CI和目标环境为准。

## 仓库内已有入口

| 文件 | 用途 |
| --- | --- |
| [中文 README](../../README.md) / [English README](../../README.en.md) / [文档入口](../README.md) | 形态选择、启动、派生、构建与能力边界 |
| [LICENSE](../../LICENSE) / [CHANGELOG](../../CHANGELOG.md) | MIT 条款与待发布变更 |
| [CONTRIBUTING](../../CONTRIBUTING.md) / [AGENTS](../../AGENTS.md) | 人与 AI 的开发边界、验证和贡献方式 |
| [SUPPORT](../../SUPPORT.md) / [SECURITY](../../SECURITY.md) / [行为准则](../../CODE_OF_CONDUCT.md) | 使用咨询、私密安全报告与社区规范 |
| [Issue 表单](../../.github/ISSUE_TEMPLATE) / [PR 模板](../../.github/PULL_REQUEST_TEMPLATE.md) | 最小复现、profile、验证和兼容影响 |
| [CI](../../.github/workflows/ci.yml) / [安全扫描](../../.github/workflows/security.yml) | 质量、数据库、页面、原生构建、部署与依赖检查 |
| [Dependabot](../../.github/dependabot.yml) | 每周检查 Go、pnpm 工作区和 Actions，版本更新 PR 指向 dev；每类最多 3 个，minor/patch 分组，不自动合并 |
| [发布候选](../../.github/workflows/release.yml) | 手动构建候选包、checksum 与 GitHub 来源证明，不自动公开发行 |
| [Wiki 生成与同步](../wiki/README.md) | 主题清单以 distribution/manifest.json 为准，页面及侧栏/页脚从仓库 Markdown 生成；本地生成不等于远端已同步 |

Dependabot 的版本更新配置不等于 GitHub 已开启安全更新。常规依赖升级先在 dev 验证，再随 dev → main 的发版 PR 进入主分支；target-branch 配置要合入默认分支后才生效。安全更新仍由 GitHub 面向默认分支处理，紧急修复按受影响范围单独验收。pnpm 使用 npm ecosystem，后续更新后核对锁文件与实际 CI；工具链、Wails、Go 和原生依赖升级需要对应目标验证。

Node 开发/CI 基线保留 22 系列，@types/node 随基线维护；TypeScript 5 的 AST API 和 Vite 7/React 插件 5 是当前验证过的开发基座。这四个包只忽略 major 更新，patch/minor 与安全扫描继续开放；升级基线时重新评估对应 ignore，并同步工具、脚本及验证。Dependabot 每类 PR 上限只限制并发数，关闭旧 PR 后会补开队列候选，需要核对实际依赖，而不能把暂时没有 PR 当作没有后续升级。依赖升级需记录实际检查结果，不把历史组合通过作为当前证明。

安全job检查Web/CLI/ops可达符号、业务导入包和桌面bindings导入包；pnpm audit包含开发依赖并在low级别阻断。模块级扫描与实际可达漏洞路径须区分，不能据此关闭全量检查。实时闭环以 [Dependabot告警](https://github.com/yunnuo88520/Unicore/security/dependabot) 和当前安全CI为准，不手动忽略告警或批量合并PR。

## 持续集成与重跑

普通开发分支 push 运行[快速检查](../../.github/workflows/quick.yml)，校验版本、契约与双语词条。main、dev 的 push、PR 和手动触发运行完整质量与安全检查。同一 PR 更新后取消旧运行。安全扫描另于每周一 04:17 UTC 执行。在线依赖审计用 `make audit`，`make test` 只测试审计逻辑。仅 high/critical 可以登记有缓解措施和截止日的例外，到期前 14 天提醒，截止日按 UTC 计算。

`quality` 汇总生成一致性、后端、前端和构建打包。框架仓库还要求浏览器、功能裁剪和派生应用验收全部成功。失败、跳过或取消都会阻断。生成检查从干净检出执行 `make docs`，跟踪文件和新增文件都不能有差异。原生构建、部署和安全仍分别检查。

若托管 runner 未分配，核实任务注释后仅重跑原 push 中受影响的 job。手动启动的新运行无法替代发布所需的 push。模板发布仅接受同仓 main push 的质量与安全检查。每日 05:43 UTC 或手动执行模板工作流时，只比较 main 导出树与已发布模板。若存在差异，先检查是否仍在构建，再排查原提交的两组检查与模板发布记录。树未改变时允许沿用旧的模板提交。

## GitHub 设置

2026-10-28 完成配置并核对以下项目。设置会变化，后续以仓库当前页面/API 为准。

| 项目 | 核对结果 | 建议与入口 |
| --- | --- | --- |
| 可见性与许可证 | Public，GitHub 已识别 MIT | 保留 LICENSE，派生项目也保留声明 |
| 仓库介绍 | 描述、Topics 与 Wiki Homepage | Topics：golang、react、typescript、wails、starter-kit、openapi、ai-development；Homepage 使用真实 Wiki，不配置空演示地址 |
| Issue / Discussions | Issue 开启，Discussions 关闭 | 目前使用 Issue 表单；咨询量增长后可在 Settings → General 开启 Discussions 并更新 SUPPORT |
| 私密漏洞报告 | 已开启 | 使用 Security 页的 Report a vulnerability，或 SECURITY.md 中的入口 |
| 密钥扫描/推送保护 | 两项开启 | 保持启用；收到告警先撤销并轮换真实密钥，不把删文件视为已经撤销凭据 |
| Dependabot 安全更新 | 告警及安全更新已开启 | 已有每周版本检查；安全 PR 仍需检查锁文件、变更影响与 CI，不自动合并 |
| main 保护 | Unicore main quality gate 规则 | 要求 PR、quality/docker-build/scan 与三系统原生检查，禁止强推和删除；不要求另一个维护者批准 |
| 合并与分支清理 | 允许 Squash，自动删除已合并分支开启 | 主分支受保护；功能分支合并后自动清理 |
| Wiki | 已初始化，支持源码同步 | 页面清单见 distribution/manifest.json；执行 make wiki-publish 前检查 main 已干净推送 |
| Releases / tags | 按下节验收，开发预览使用 prerelease | 实际可下载资产以 GitHub Releases 为准，不把 VERSION 或 workflow 配置当作已经发布 |

文档站已提供来源复用、搜索和域名配置，实际是否上线以 DNS、TLS 与部署结果为准；上线后再将 About Website 从 Wiki 切换到正式地址。不要创建不可访问的演示、FUNDING 或未经同意的 CODEOWNERS。Template repository 为可选项；派生应用优先使用创建器完成 module/品牌定制。

### main 规则建议

PR 合并前要求检查通过，并限制强制推送和删除。当前必需 job 名称为 quality、docker-build、scan，以及 native-desktop (ubuntu-22.04)、native-desktop (macos-14)、native-desktop (windows-latest)，绑定 GitHub Actions app（15368）。规则要求分支基于最新 main、对话解决、线性历史；无 bypass actor，管理员也走 PR。正常用 Squash 合并，不能再直接 push main。

macOS 原生 CI 固定使用 `macos-15-intel` runner（macOS 15 / amd64），避免默认 `macos-15` 的 arm64 托管容量不足导致任务无法领取；保留历史检查名称 `native-desktop (macos-14)`，以匹配现有分支保护要求。该检查继续执行真实 macOS 原生构建、打包、DMG 与派生应用验证，不因名称兼容而跳过。CI 的 amd64 结果不能作为 arm64 实测证据；arm64 交付另在对应原生环境验证。

单维护者阶段审批数为 0，不设置自己无法满足的“必须由他人批准”；代码仍需全部检查。多人协作后可要求 1 名其他维护者批准。仓库管理员保留编辑规则的能力用于修复规则错误，但不设置持续绕过权限。规则属于 GitHub 设置，不随源码自动生效。

Actions 保持最小权限，fork PR 不提供发布密钥，不使用 pull_request_target 执行贡献者代码。当前候选 workflow 的 id-token/attestations 写权限仅限候选 job；正式发布另使用受保护 environment 和受限 registry/GitHub 凭据。

模板导出的 Git 命令显式禁用自动维护与 GC，避免后台进程在临时 `.git` 清理期间继续写入。覆盖仅作用于该命令及其子进程，不修改维护者仓库或全局 Git 配置；清理失败仍按错误处理。

## 持续发布与双语维护

1. 确定发布点：按 [双语发行规范](release.md#双语文档与发布说明) 整理 Unreleased、兼容说明与未实现范围，版本仍只从 VERSION 生成。0.2.0 起已有正式发布。预览版本须标记为 prerelease。
2. 在可信提交运行质量/安全/原生构建与部署检查，再手动运行 Prepare release candidate；核对下载的归档、manifest、checksum 与构建来源。失败不使用旧 artifact 冒充新提交。
3. 另获发布授权后，创建匹配 VERSION 的 tag 和 GitHub Release，附各 profile 的 tar、checksums、manifest、系统/架构和安装/备份/升级说明。未签名与窗口未实测范围要写清；不附数据目录、实例配置、密钥或安装凭据。
4. 原生桌面支持免费分发策略，应用发布者签名与摘要等 OTA 校验必需，平台签名/公证为可选严格策略；当前派生默认差异见 [更新手册](updates.md)，不能先宣称已修复。需要镜像时对接 GHCR 等受控 registry、版本标签和 digest，先验收公开拉取再提供运行命令。发布 Release 后由镜像工作流推送 GHCR，精确版本和浮动标签须分别验收。
5. 建立后续小版本记录、迁移/恢复证据和已知问题。中文/英文 README 同步维护，版本变更在 Changelog 用配对语言分区；候选工作流生成 RELEASE_NOTES.md 并纳入来源证明。文档站主题、示例视频与 SBOM 按需持续补充；不把详细中文手册声称为已全量英译。

构建和发布操作见 [发版手册](release.md)，派生项目需替换仓库链接、Issue 联系方式、维护者和上游反馈入口，见 [框架更新约定](framework-upgrade.md)。
