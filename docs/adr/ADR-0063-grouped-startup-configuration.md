<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0063: 分组启动配置 Schema（v1）、模块启动配置扩展与桌面端可选配置文件

- 状态：已采纳
- 日期：2026-12-15

## 背景

原有 `config.yaml` 将 17 个 Web 启动参数全部平铺在根节点，存在四个产品化与框架级短板：

1. **形态混淆**：Standalone 专属的本地上传限制（`upload_max_size_mb` 等）被无条件生成到所有发行包（含 `web-platform`）的默认配置中，容易误导平台运维；桌面端（Standalone GUI 载体）则完全无法读取 `config.yaml`，与 Standalone(Web) 载体体验割裂。
2. **缺乏业务扩展口**：`decodeYAML` 将允许字段写死为固定白名单，派生项目或业务模块无法在 `config.yaml` 中声明启动期参数；对于无管理后台设置页的 Standalone 形态尤为受限。
3. **非敏感基础设施项分裂**：`APP_UPDATE_*` 等非敏感更新参数游离在配置文件之外。
4. **模板与管理同步缺陷**：`config generate` 仅输出无注释裸 YAML；`webmanage` 序列化与 `--env-file` 校验列表曾遗漏新增的日志与上传字段。

## 决策

1. **分组 v1 Schema（向后兼容旧平铺格式）**：
   - `config.yaml` 采用 `version: 1` 与语义分组：`app`、`server`、`logging`、`monitoring`、`updates`、`standalone.upload`、`modules`。
   - **默认数据目录固定为 `data`（当前工作目录下的相对路径）**，不默认指向系统目录（如 `/var/lib/unicore`）。
   - 保持 fail-closed 严格校验：拒绝未知键、重复键、`null`、错误标量类型、YAML 锚点/别名、多文档以及在同一文件中混用分组键与旧平铺键。旧平铺 17 键格式继续兼容解析。
   - `server.api_docs` 统一为指针字段，避免缺省时覆盖环境变量。
2. **按产品形态生成带双语注释的模板**：
   - `unicore config generate [--output PATH] [--profile web-platform|web-standalone|desktop]` 默认按发行包注入的 `runtime.DefaultWebProfile` 生成带中英双语注释的分组 YAML；`--profile desktop` 生成仅含桌面适用段的模板。
   - `web-platform` 模板注释掉 `standalone:` 段；运行期若在 `web-platform` 中检测到显式配置的 Standalone 上传参数，记录结构化 `WARN` 日志提示由后台存储策略管理。
3. **框架级 `modules:` 启动配置扩展机制**：
   - 提供 `config.RegisterSection(SectionSpec)` 与泛型解码函数 `config.DecodeModule[T]`，并在 `module.Module.ConfigSection` 接入自动注册（随 `module.Register` 生效，命名空间与模块 `Slug` 对齐）。
   - `modules.<namespace>` 仅接受已注册命名空间（未注册直接 fail-closed 拒绝），并执行注册的校验钩子，兼顾严格校验与派生项目/单机业务扩展能力。
4. **Standalone(GUI) 桌面端可选配置文件**：
   - 新增 `config.LoadDesktop(dataDir, lookup)`，在 `<dataDir>/config.yaml` 存在时自动加载（不存在则回退环境变量与默认值），优先级仍为 `APP_*` 环境变量 > 文件 > 默认值。
   - 桌面端仅允许 `version`、`logging`、`standalone`、`updates`、`modules`，明确拒绝 `app`、`server`、`monitoring` 等 Web 专属段。CLI 形态保持无配置文件边界不变。
5. **单一事实来源修复管理面漂移**：
   - `config.FromWeb` 与 `config.ManagedStartupEnvKeys` 作为唯一投影与受管环境变量清单，供 `internal/webmanage` 复用。

## 后果

- 存量平铺 `config.yaml` 与 `.json` 无需手工迁移即可继续运行；新生成配置具备清晰的分组语义、形态提示与中英双语注释。
- 派生项目与业务模块可通过 `config.RegisterSection` 在 Web（Platform/Standalone）与 Desktop 两端安全使用 `modules:` 配置，不破坏 fail-closed 原则或 CLI 边界。
- 数据库凭据、`APP_SECRET_KEY`、`APP_BOOTSTRAP_TOKEN` 与平台全局设置仍严格留在数据目录与数据库中，不进入 `config.yaml`。
