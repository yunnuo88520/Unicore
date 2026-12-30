<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0067：声明式应用形态配置

日期 2026-12-30。状态：采纳。延续 [D15](../00-product/pending-decisions.md#d15-发行包与形态的绑定强度验收评审-n1) 的部署期默认形态覆盖规则。

## 功能声明

- 功能领域与归属：运行载体实现及开发、构建、发行工具；维护者声明应用交付的装配 profile。
- Platform、Standalone、CLI：均适用配置与发行选择；Standalone Web 与 GUI 保持产品等效，选择载体不改变业务能力定义。
- 访问主体与权限：维护者编辑源码身份；Web 首装仍需安装凭据，不增加账号权限、菜单或仪表盘。Standalone Web 沿用既有本地访问边界，desktop 自动初始化，CLI 无界面、无自身持久化。
- 持久化：复用 product.identity.json 与已安装实例的 installation.json；无设置键、业务表或新迁移。
- 契约与呈现：InstallStatus 增加可选只读 enabled_profiles；安装向导只列已启用 Web profile，单选项显示固定形态，无切换控件。
- 依赖条件：重新生成身份投影并构建；复用现有分层、初始化与签名发布链。无新增待决策边界。

## 决策

`product.identity.json` 增加可选顶层 `profiles`：非空、无重复的字符串数组，仅允许 web-platform、web-standalone、desktop、cli。声明顺序作为 Web 默认回退顺序。省略字段保持全部四个 profile；schemaVersion 继续为 1，已有派生身份无需修改。框架自身显式声明全部四个。

创建器接受 `--profiles web-platform,cli` 等输入并写入身份。同步时整份产品身份仍归应用所有，上游只合并框架源码，再按产品身份生成 Go allowlist。`pnpm product:check` 与 `make docs` 对账投影。

保留所有源码目录、契约和迁移历史。配置选择运行允许范围、入口边界检查与构建发行矩阵，不是模块卸载或数据清理。物理删除会让上游新增、重命名与三方合并产生无关冲突，也难以恢复未交付的载体；源码存在不代表该入口已启用或获准部署。

运行时返回启用 profile 的副本；默认 web-platform 未启用时回退到声明中第一个 Web profile，无 Web 时 Web 启动失败。显式 Web profile、持久化安装 profile 与安装完成请求均须在 allowlist 内，服务端拒绝未启用值。仅缩小前端选项不构成边界。

CI 轻量 plan 从同一校验器输出启用标志和逗号分隔列表；未启用 desktop 时不分配三个原生 runner，无 Web 时不分配 Docker 验收 runner。quality 只允许配置明确关闭的可选作业跳过，其余失败、取消或异常跳过均阻断。候选下载原生包、归档装配、完整性检查与双语下载表按声明计算；全量仍为 4 个 Web、6 个 CLI、3 个桌面 tar，以及 DMG/EXE。

## D15、兼容与恢复

D15 的 Web 发行包携带默认值，部署时可在**项目已启用的 Web profiles**之间覆盖；它不再意味着每个派生应用都开放两种 Web profile。已安装实例仍不能切换形态。收窄配置前先核对所有实例的持久 profile；若关闭了正在使用的 profile，恢复旧声明及匹配构建，或新建隔离实例进行独立迁移，不能删除安装记录绕过检查。

`RELEASE_PROFILES` 仍可显式覆盖 tar 打包选择；完整候选必须符合产品声明，覆盖不会开放运行时 allowlist。纯 desktop 项目生成空 Web/CLI 清单后合并三个原生包；CLI 不因发布选择而增加数据库、HTTP server 或平台身份依赖。目录与迁移不删，数据库支持范围不变。

## 验证

身份非法输入、缺省全量、创建器与连续源码同步保留配置；两种单 Web profile 的服务端拒绝、成功安装及前端固定提交；全量、仅平台 Web、仅桌面、平台 Web 加 CLI 的计划、完整矩阵及缺包/多包拒绝均有回归测试。真实原生构建和 Docker 部署仍在各自目标运行环境验收。
