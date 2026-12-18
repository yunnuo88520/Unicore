<!-- Author: yunnuo <ymz@ebox.vip> -->
# 工作台与使用手册

Platform 提供用户与管理工作台；Standalone 的 Web 和桌面载体提供相同的本地工作台，无需平台账号。CLI 无界面。

## 工作台概览

工作台外壳、KPI、趋势、面板与筛选规范由共享组件提供。应用通过 `DashboardWidgetRegistry` 注册唯一 id 的 widget，并传入对应的 `Workspace` 或 `AdminWorkspace`；widget 按形态、工作台和授权读取真实数据，服务端独立鉴权。没有数据来源时不显示虚构的零指标或占位统计。
单机主业务组件使用 `placement: "primary"`。有业务内容时默认显示资源趋势、含机器架构的程序状态及业务区右侧的主机资源三张定制卡，窄屏堆叠，无业务时聚合双卡居中，系统更新只保留在侧栏。用 `new DashboardWidgetRegistry({ standaloneStatus: false })` 省略默认组合，再从 `@unicore/web-ui/widgets/standalone` 引入 `StandaloneStatus`。已有卡片注册时设 `framed: false`，避免重复包框。
用 `<StandaloneStatus cards={["cpu", "memory", "disk", "network", "machine"]} />` 按需选用和排列指标，也可在子函数中把共享快照传给 `CpuUsageCard`、`MemoryUsageCard`、`DiskUsageCard`、`NetworkCard`、`MachineInfoCard`、`HostResourcesCard` 或 `AppStatusCard`。

Platform 用户工作台只呈现本人可访问的入口；管理工作台只呈现已授权的治理页面。Standalone 工作台使用本地业务数据与同一套外观偏好。

## 账号安全与通知

账号安全包含密码、邮箱、双重验证、恢复码和登录设备管理。通知支持站内信、邮件、企业微信与 Webhook；投递与失败记录在系统日志中查看。

## 文件与监控

文件服务支持本地与对象存储、上传规则、授权下载、迁移和到期清理；业务保存 `file_id`，不保存磁盘路径或临时 URL。平台管理端运行监控提供进程、Go Runtime、数据库、存储、任务和主机资源视图。单机不设监控页或菜单。

文件存储见 [文件与对象存储](storage.md)，通知配置见 [通知与邮件](notifications.md)，安全边界见 [安全加固](security.md)。
