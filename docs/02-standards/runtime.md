<!-- Author: yunnuo <ymz@ebox.vip> -->
# 配置、生命周期、日志与监控

Web 配置由 internal/config.LoadWeb 统一解析与验证：flag > APP_* 环境 > 显式 YAML/JSON 文件 > 默认值。默认生成带双语注释的分组 v1 config.yaml（默认 `app.data_dir: data`），保留旧平铺字段与 JSON 兼容；Web 文件仅在 --config / APP_CONFIG 指定时读取，桌面端（Standalone GUI）由 `internal/config.LoadDesktop` 在 `<data_dir>/config.yaml` 存在时可选读取 `logging`/`standalone`/`updates`/`modules` 段。未知字段、重复键、锚点别名与跨形态非法段拒绝，`config generate`（别名 `generate-config`，支持 `--profile`）使用 0600、拒绝覆盖；派生项目可通过 `config.RegisterSection` + `config.DecodeModule` 注册 `modules.<namespace>` 启动配置段（见 [ADR-0063](../adr/ADR-0063-grouped-startup-configuration.md) 与 [配置指南](../product/configuration.md)）。已安装的 profile/数据库/设置以私有持久配置为准，启动 profile 只是安装初始选择。SecretKey、BootstrapToken、AdminPath 继续由组合根注入，不打印完整有效配置。

| Flag | 环境变量 | 分组配置路径 | 默认/限制 |
| --- | --- | --- | --- |
| --config | APP_CONFIG | 不适用 | 可选启动 YAML/JSON 文件 |
| --listen | APP_LISTEN | server.listen | 127.0.0.1:3000 |
| --profile | APP_PROFILE | app.profile | 空，由安装选择 web-platform/web-standalone |
| --data-dir | APP_DATA_DIR | app.data_dir | data（当前工作目录下） |
| --deployment | APP_DEPLOYMENT_KIND | app.deployment | development；另支持 tar/docker |
| --log-level | APP_LOG_LEVEL | logging.level | info；debug/info/warn/error |
| --log-format | APP_LOG_FORMAT | logging.format | json；json/text |
| --log-file | APP_LOG_FILE | logging.file | false；true 时同时写 APP_DATA_DIR/logs |
| --log-max-age-days | APP_LOG_MAX_AGE_DAYS | logging.max_age_days | 0=轮转文件永久保留；上限 36500 |
| --log-max-size-mb | APP_LOG_MAX_SIZE_MB | logging.max_size_mb | 10；1–512，单文件轮转阈值 |
| --log-max-total-mb | APP_LOG_MAX_TOTAL_MB | logging.max_total_mb | 500；0=不限，轮转文件总量上限 |
| --upload-max-size-mb | APP_UPLOAD_MAX_SIZE_MB | standalone.upload.max_size_mb | 100；1–65536 MiB（仅 Standalone） |
| --upload-part-size-mb | APP_UPLOAD_PART_SIZE_MB | standalone.upload.part_size_mb | 8；5–64 MiB（仅 Standalone） |
| --upload-allowed-extensions | APP_UPLOAD_ALLOWED_EXTENSIONS | standalone.upload.allowed_extensions | 空=不限（仅 Standalone） |
| --shutdown-timeout | APP_SHUTDOWN_TIMEOUT | server.shutdown_timeout | 5s；100ms–2m |
| --readiness-timeout | APP_READINESS_TIMEOUT | server.readiness_timeout | 2s；100ms–10s |
| --api-docs | APP_API_DOCS | server.api_docs | false |
| --monitor-listen | APP_MONITOR_LISTEN | monitoring.listen | 关闭；只允许字面量回环 IP:端口 |
| 不适用 | APP_UPDATE_* | updates.* | 可选更新渠道与重启模式（self/supervisor） |

`build/bin/server --help` 查看参数。CLI/桌面共享日志的环境选项，日志发 stderr，CLI stdout 保持业务 JSON。Web 日志发 stdout，包含 event/service/profile、请求 ID、method、路由模板、状态码和耗时；不记录原始 URL/query、请求内容、凭据或 panic 值。安全审计仍通过既有持久审计记录处理，不以请求日志代替。

桌面默认在数据目录 logs/ 落盘（同时保留 stderr 输出）；Web 默认仅 stdout，设置 APP_LOG_FILE=true 后双写 APP_DATA_DIR/logs。单文件达到 APP_LOG_MAX_SIZE_MB 轮转为 unicore-时间戳.log，清理任务只删除本程序轮转文件：超过保留天数（桌面/单机/CLI 按 APP_LOG_MAX_AGE_DAYS，默认 0 永久）或超出总量上限的最早文件先删；目录/文件权限 0700/0600，创建失败降级回控制台日志不阻塞启动。平台 profile 的保留天数可由管理员在「系统设置 → 基础设置 → 日志」运行时调整（logging.retention_days，注册默认 30 天，取值 0–36500，0=永久，保存立即触发清理），覆盖 APP_LOG_MAX_AGE_DAYS 的启动值；单机与桌面不装配该设置，只能用环境变量并在重启后生效。日志不进入 unicore-ops 备份范围。

组合根先校验配置、打开存储、绑定全部 listener，再启动 worker 和 HTTP。启动失败会逆序关闭已创建组件，清理失败合并返回。退出先排空 HTTP，再停监控/worker，最后关闭存储；到达截止时间关闭连接并取消请求 context，handler 和外部调用必须遵守取消。内部 Stack 不进入 CLI，避免装配应用 HTTP server。CLI 的出站 HTTP 客户端只在适配器与组合根注入，领域/用例仍不依赖 net/http。桌面 Wails 返回后执行存储清理，main 最后决定退出码。

Windows 桌面是无控制台 GUI；普通启动失败除 stderr 外还显示原生「启动失败」弹窗与错误详情，关闭后退出码为 1。更新 helper 仍使用自己的任务诊断，不弹出交互框阻塞回滚。排查时可在终端设置 APP_DATA_DIR 为独立临时目录再运行 exe，不删除真实 AppData 或安装标记。SQLite 接收绝对本地路径，构造空 authority 的 file URI（Windows 为 file:///C:/...），并转义中文、空格、#、% 等路径字符；不能将盘符作为 host。

`/api/v1/health/live` 表示进程能响应；`/api/v1/health/ready` 在完成安装且 DB Ping 在独立超时内成功时返回 200，否则 503。示例：`APP_MONITOR_LISTEN=127.0.0.1:9090 build/bin/server` 开启独立 `/metrics`。指标使用官方 `github.com/prometheus/client_golang` 的私有 Registry 与 promhttp 暴露，注册标准 Go/runtime 与 process collectors，同时保留 `unicore_http_*` 请求计数、活动数、耗时直方图及 `unicore_db_*` 连接池/等待计数。Go 指标覆盖 goroutine、GC 和内存，process 指标是否可用取决于目标 OS 的采集能力，不声称所有系统指标一致。

HTTP 标签仅使用路由模板、标准方法、状态码，未知路径统一 unmatched，不加入用户、文件 ID、原始 URL 或查询字符串。DB 未装配时相关指标为零，不能据此判断数据库已就绪；SSE 等长请求会保持在活动请求中，完成后计入耗时。监控端口不开放业务 API、不默认映射容器公网；通过受控同机采集使用。默认不启用 tracing，OpenTelemetry 与外部日志/告警平台后续按实际部署接入。

数据库沿用 [ADR-0003](../adr/ADR-0003-m2-install-storage-identity.md) 的 database/sql + Repository + 嵌入式分方言 SQL；连接池/Ping/迁移与 checksum 已有，不叠加 GORM AutoMigrate。数据库变更使用 [db-migration](../../.agents/skills/db-migration/SKILL.md)，部署、密钥和恢复边界见 [运行手册](../03-runbooks/deployment.md)。


## Web 统一管理入口

`cmd/server` 将 manage/service/账号恢复等命令交给 `internal/webmanage`；它可以装配平台 SQL，但不得进入独立 `cmd/cli`、local bootstrap 或桌面依赖图。直接运行及 serve 均保留前台生命周期。Linux 服务管理只执行明确参数的 systemctl/journalctl/useradd/runuser，不拼 shell；unit 与配置只在明确 service install 时创建，拒绝覆盖已有文件，卸载保留数据并只删受管服务。

离线写操作先确认已有 installation.json/install.lock/原密钥和实例锁，绝不调用安装向导或自动迁移；数据库连接替换只验证同类型目标与原 instance/profile。密码恢复的 SQL 事务保持身份域、撤销凭据与审计，不改变角色/状态/TOTP。服务绑定解析复用 config.LoadWeb；备份恢复保留现有显式目标参数。实际命令与默认/覆盖关系见 [配置指南](../product/configuration.md#web-管理命令)，信任边界见 [ADR-0032](../adr/ADR-0032-web-management.md)。
