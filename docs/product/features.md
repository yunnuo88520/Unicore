<!-- Author: yunnuo <ymz@ebox.vip> -->
# 功能开关

本业务应用模板不包含个人笔记参考业务。业务模块由应用代码接入，框架基础功能（账号、设置、文件、通知、监控）不提供通用裁剪开关。

模板也不携带框架自身的回归测试套件：其中共享夹具依赖 Notes 示例，不能作为纯业务基线。应用应为自己的模块补充 Go、Vitest 与 E2E 测试；初始模板的 `make test` 仍执行生成、文档、类型和构建检查。

## 可选集成开关

| 环境变量 | 默认值 | 作用 |
| --- | --- | --- |
| `FEATURE_UPDATER` | `true` | 应用内签名更新及后台定时检查；关闭后保留版本号，无系统更新入口 |
| `FEATURE_LICENSE` | `false` | 授权服务预留入口；尚无完整商业授权实现 |

值只接受 `true` 或 `false`，未知的 `FEATURE_*` 名称会使构建失败。Make、Vite 和发行工具读取同一组开关；直接运行 `pnpm`/Vite 或 `go build` 时需传入对应环境变量或构建标签，建议统一使用 Make。

例如生成不含应用内更新的 Web 包：

```sh
FEATURE_UPDATER=false make package RELEASE_TARGETS=linux/amd64 RELEASE_PROFILES=web-platform
```

关闭开关只停止对应集成的装配，不删除已写入的业务数据；调整发行配置时按 [构建](build.md)、[部署](deployment.md) 与 [更新](updates.md) 的完整流程人工发布。

接入业务模块、API、页面和迁移见 [应用开发](development.md)。
