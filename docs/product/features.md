<!-- Author: yunnuo <ymz@ebox.vip> -->
# 应用模板与功能开关

Unicore 框架源码包含一个可选的个人笔记参考业务；由 `framework-template` 发布的应用模板不再包含它。业务应用应直接接入自己的模块，不需要在每个派生项目中手工删除 Notes 源码。

## 应用模板默认不含示例业务

`pnpm create:project` 从 clean `framework-template` 导出业务应用：不包含 Notes 源码、接口、页面、权限、迁移和测试，`FEATURE_NOTES` 也不再是该模板的构建开关。模板同时不携带框架回归测试套件，因为共享夹具依赖 Notes 示例而无法作为纯业务基线；应用应按业务补充 Go、Vitest 与 E2E 用例。应用仓库从初始提交起就是干净的业务基线；框架源码中的参考实现仍可用于阅读与对照，不属于应用依赖。

升级时 `project.provenance.json` 记录 `template_flavor`。旧版 full 模板创建的应用在 `framework:check` 会看到模板 flavor 变化；`framework:sync` 拒绝静默删除，审阅后执行 `pnpm framework:sync --accept-template-flavor` 完成一次性迁移。已有 Notes 数据或自建在 Notes 上的应用不要切到 clean 模板，应保留自己的业务模块与历史迁移。决策与兼容边界记录在框架维护资料 ADR-0055；应用模板不携带维护者 ADR。

## 框架源码中的 Notes demo

直接运行框架源码时仍可体验或裁剪 Notes：

```sh
FEATURE_NOTES=false make build-web
FEATURE_NOTES=false make dev-server
FEATURE_NOTES=false make dev-web
```

开关在编译期生效；`pnpm test:notes` 验证前后端装配、API 404、页面产物与数据保留。应用模板已移除该业务，业务模块从 `internal/modules/<slug>` 接入。

## 其他构建开关

| 环境变量 | 默认值 | 作用 |
| --- | --- | --- |
| `FEATURE_UPDATER` | `true` | 应用内更新及后台定时检查；关闭后仅保留版本号，无系统更新入口 |
| `FEATURE_LICENSE` | `false` | 授权服务预留入口；尚无完整商业授权实现 |

值只接受 `true` 或 `false`，未知的 `FEATURE_*` 名称会使构建失败。Make、Vite 和发行工具读取同一组开关，建议统一使用 Make 构建，避免前后端配置不一致。OTA 会校验构建特性，不能跨裁剪状态自动更新。

## 验证

应用模板运行 `make test`、`make docs` 和目标 profile 构建；初始模板没有框架回归测试，`make test` 执行生成、文档、类型与构建检查，业务测试随模块补入。框架源码另用 `pnpm test:notes` 校验 Notes 启用/关闭两种装配。发布桌面产品时，还需在目标系统验证原生包。
