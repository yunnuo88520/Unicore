<!-- Author: yunnuo <ymz@ebox.vip> -->
# 更新渠道与安全升级

在线更新由构建前的 `FEATURE_UPDATER` 决定，默认开启，不是运行期设置。不需要在线更新时，使用 `FEATURE_UPDATER=false make build-web` 或 `FEATURE_UPDATER=false make build-desktop`：仅保留当前版本号，不提供系统更新菜单、版本记录页、检查按钮或后台检查。独立的授权预留功能仍由 `FEATURE_LICENSE` 控制。

启用并配置渠道后，程序启动约 1 分钟后首次后台检查，此后每 6 小时检查；近期手动检查或失败尝试也计入间隔，重启不会立即反复请求。未安装、未配置渠道或正在安装更新时不执行后台检查。没有自动下载安装或重启，安装仍需用户确认备份。页面读取内置/缓存记录和任务状态，不直接触发远端检查；手动检查可随时刷新。远端记录缓存于私有数据目录，断网时仍保留。CLI 不装配更新；在线平台仅管理员可查看/操作，前后端均校验权限；单机 Web 需要 loopback。

在「系统更新」中查看当前版本、更新来源和上次检查时间。看到「尚未联网检查」时，点击「检查更新」获取渠道状态。更新日志默认展开最新记录，长日志先显示前三条摘要。点击版本号可展开其他版本，点击「查看全部」可阅读完整内容。提供中英双语的日志可以单独切换语言，不改变工作台偏好。

「更新并重启」可用时，核对目标版本并完成备份，再勾选确认。若后台刷新时可安装版本发生变化，请关闭确认窗口并重新检查。安装期间可查看任务进度和最终结果。

默认渠道适配 GitHub Releases，也支持自有 HTTPS feed。派生项目必须使用自己的应用 ID、仓库/渠道和公钥，不能保留框架上游信任根。

| 配置 | 用途 |
| --- | --- |
| assets/updates/config.json | 构建时 repository、channel、keys、allow_unsigned_platform |
| APP_UPDATE_REPOSITORY | 运行时 GitHub owner/repository |
| APP_UPDATE_FEED_URL | 自有 HTTPS feed |
| APP_UPDATE_TRUST_FILE | 操作者配置的受控公钥/信任设置 |
| APP_UPDATE_CA_FILE | 私有 CA 根证书，仍校验 TLS |
| APP_UPDATE_INSTALL_DIR | tar 的完整安装根，数据必须在根外 |

不在渠道 URL 写凭据，不让远端响应修改信任根。自建渠道通过 Provider port 扩展，不能绕过验证。GitHub 公开仓库无需令牌。

## 必需签名与可选系统证书

应用自身的 Ed25519 发布者签名、SHA-256、目标 app/Profile/OS/arch/flags/迁移级别匹配、版本防降级、期限与安全安装校验始终必需。操作系统 Authenticode / Apple Developer ID / 公证是可选严格策略，不能用摘要代替发布者签名。

仓库和创建器默认 allow_unsigned_platform=true，支持无付费 OS 证书的直接分发；首次安装或打开时的系统拦截不作为发版阻断项。此设置仅影响系统签名要求，OTA 仍拒绝缺失或无效的发布者签名。派生项目可自行开启严格 OS 签名策略，官方商店上架由其维护者决定。

安装包可以通过 GitHub、自建站或内网 FTP/文件服务器人工下载。内置 OTA 支持 GitHub/HTTPS feed，FTP 分发不等于支持 FTP 自动更新；自建授权站的授权接口需要另行接入。

发布者私钥在仓库外安全生成和保管；代码/应用仅持有公钥。可使用 scripts/update-keygen.mjs 和 update-sign.mjs 准备自己的签名清单，先核对脚本参数和目标构建信息。缺 key/未知 key/签名无效时失败关闭，不能降级为 unsigned OTA。轮换公钥应先发布同时信任旧/新公钥的过渡版，再切换签名方；无法验证新 key 的旧版需人工可信安装。

## 安装和恢复

Tar 必须是带 VERSION/manifest 的完整包，安装与相邻 staging 同文件系统、受限服务用户可写，数据/密钥在安装根外。systemd 采用受控 supervisor 重启和适当目录权限，默认模板未开放安装根写入。

Desktop 采用完整 app/发行目录，检查实际系统权限。helper 等待实例锁释放、验证并原子切换，新程序需确认目标身份和版本；确认失败恢复旧程序。不要在更新中删锁或强杀 helper。自动安装要求相同 Catalog 世代和完整 SQL 指纹（所有适用 namespace、版本、方言 checksum 与依赖均相同）；有 schema 变化时人工停服/备份升级，程序回滚不代表数据回滚。

Docker 只提供检查与日志，更新由宿主机替换镜像，不挂 socket、不在容器改写 binary。没有自动后台安装。无法确认更新状态时先停服并保留数据/诊断，使用可信完整旧包和匹配快照恢复，不批量删除不明 staging。

使用自己的渠道/目标系统进行签名拒绝、失败恢复与 [备份](backup.md) 演练。构建见 [构建指南](build.md)，操作部署见 [部署指南](deployment.md)。

框架开发者合并上游源码修复请使用[框架源码升级指南](framework-upgrade.md)，不是此处的应用 OTA 渠道。
