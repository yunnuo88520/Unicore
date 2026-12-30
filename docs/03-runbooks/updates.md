<!-- Author: yunnuo <ymz@ebox.vip> -->
# 系统更新与发行签名

当前实现见 [ADR-0018](../adr/ADR-0018-signed-updates.md)。在线更新必须有发行者 Ed25519 签名；文件摘要、GitHub 构建来源证明与操作系统签名分别承担不同的校验。早期 Release（如 v0.1.1）资产未包含签名更新清单，不能作为 OTA 安装目标；签名接入不覆盖历史 Release，某版本能否作为 OTA 安装目标以对应 Release 资产与验证结果为准。

| 形态 | 查看、检查 | 安装方式 |
| --- | --- | --- |
| web-platform | 管理员独立入口，后端 updates:read；普通用户/匿名拒绝 | Tar 管理员以 CSRF + updates:apply 确认备份后更新；Docker 外部替换镜像 |
| web-standalone | 无账号，本机 Host 与连接地址均须 loopback | 明确配置的 Tar 目录，helper 重启 |
| desktop | 原生桥接，共享更新页，无平台身份 | macOS app bundle / Windows exe / Linux 发行目录，helper 重启 |
| cli | 不装配 | 人工替换发行包 |

没有自动后台安装。在线更新只由 `FEATURE_UPDATER` 编译期开关控制，不新增运行期启停设置；关闭后仅保留版本号，隐藏系统更新入口、日志页和全部检查/安装操作，也不装配检查调度。若单独开启 license，预留页显示为「应用授权」，不显示为「系统更新」。启用并配置渠道后，后台按进程生命周期运行，启动约 1 分钟后首次检查，再按 6 小时间隔检查；成功与失败的尝试时间均缓存，近期手动检查也延后下一次后台检查。未安装、未配置渠道或安装任务进行中不执行自动检查，退出取消在途请求。页面每分钟读取缓存（更新进行中每秒读取任务进度），不因读取而访问远端；手动检查不受 6 小时间隔限制。CHANGELOG 数字版本生成 assets/updates/history.gen.json 并嵌入程序，远端成功记录缓存到私有数据目录 updates/catalog.json。断网、限流、签名不符均保留日志；在线日志只是文本，不能执行 HTML。FEATURE_UPDATER 默认为 true，FEATURE_LICENSE 默认为 false；关闭 updater 同时裁剪 Go 装配和前端功能，CLI 始终关闭。直接 go build 需要 -tags updater，建议使用 Make。

## 配置更新渠道

唯一构建入口为 assets/updates/config.json：repository、channel（stable/preview）、keys（key ID → Base64 原始 Ed25519 公钥）、allow_unsigned_platform。应用 ID 来自 assets/brand/identity.json。默认通过 GitHub Releases、自建站或内网文件服务器直接分发 Windows、macOS、Linux 发行物，不以 Apple/Microsoft 官方商店上架为目标，不要求 Authenticode、Apple Developer ID 或公证，也不将首次安装拦截消除作为验收条件；Ed25519、SHA-256、目标匹配、防降级和安全安装始终必需。OS 签名严格策略仅按需开启，不应自动随正式发行开启。

仓库及创建器默认 `allow_unsigned_platform=true`，允许没有 OS 证书的发行包通过应用层验签；派生项目仍清空上游仓库和公钥，必须登记自己的发布者公钥并签署更新清单。派生维护者可自行设为 false 并启用 OS 签名严格策略。

运行环境可用 APP_UPDATE_REPOSITORY 替换公开 GitHub 仓库，APP_UPDATE_FEED_URL 指向自己的 HTTPS feed，APP_UPDATE_TRUST_FILE 指向同结构的受控公共配置文件；后者是部署操作者的信任设置，不由远端响应修改。私有 CA 渠道可通过 APP_UPDATE_CA_FILE 提供受控 PEM 根证书，追加系统信任且保持 TLS 校验；不提供跳过验证的选项。不要在 URL 填凭据。公开 GitHub 不需要 token；私有渠道可实现 internal/updates.Provider 并在 bootstrap/updating 装配。首次派生应用的创建器清空上游仓库和公钥，未配置时仍能显示内置日志，避免安装 Unicore 上游程序。

人工下载安装包可以使用 GitHub、自建授权站或内网 FTP/文件服务器；这不表示更新器支持 FTP 协议。内置 OTA 使用 GitHub 或 HTTPS feed，自建授权服务仍需接入现有 Provider 边界，不能仅凭分发站点存在就宣称已实现。

HTTPS feed 示例（资产必须同一 HTTPS host；GitHub adapter 另允许其下载 CDN）：

```json
{"releases":[{"version":"1.2.0","notes":"修复与改进","published_at":"2026-10-28T00:00:00Z","prerelease":false,"url":"https://updates.example.com/releases/1.2.0","assets":[{"name":"update-manifest.json","url":"https://updates.example.com/1.2.0/update-manifest.json"},{"name":"update-manifest.sig","url":"https://updates.example.com/1.2.0/update-manifest.sig"},{"name":"product-web-platform-linux-amd64-v1.2.0.tar.gz","url":"https://updates.example.com/1.2.0/product-web-platform-linux-amd64-v1.2.0.tar.gz"}]}]}
```

只接受严格递增数字 SemVer、相同 app/profile/OS/arch、功能 flags 与框架/业务迁移级别。签名过期、未知 key、包大小/摘要不符、路径穿越/链接/解包超限会拒绝安装。数据库结构变化的发行走人工停服备份升级，不能用程序回滚承诺数据库回滚。

## Tar 与 systemd

数据、配置和实例密钥必须放在安装目录外；安装目录与相邻 staging 必须同一文件系统、由受限服务用户可写。

```sh
APP_DEPLOYMENT_KIND=tar \
APP_DATA_DIR=/var/lib/unicore \
APP_UPDATE_INSTALL_DIR=/opt/unicore/current \
/opt/unicore/current/unicore
```

旧 bin/server 布局首次迁移须手动停服，替换为新的完整目录，并将 systemd ExecStart 改为 current/unicore；旧程序的更新器不能跨越可执行路径变化，不使用 OTA 覆盖迁移。之后仅更新同布局的包。解压完整包到 current，保留 VERSION 和 manifest.json；单个开发 binary、数据放包内、不可写的 /Applications 或 Windows Program Files 只允许检查。macOS 从完整 .app 运行，可通过 DMG 拖入 Applications；Windows 单个 EXE 可直接运行，但缺少 VERSION 时只允许查看/检查更新，安装更新仍需解压完整 tar 发行目录。Windows/Linux 的自动安装从完整桌面发行目录运行。Linux 需支持 renameat2(RENAME_EXCHANGE)，macOS 需 renamex_np(RENAME_SWAP)；不支持时拒绝切换并保留旧程序。

systemd 使用 deploy/tar/unicore.service 的 Restart=always、KillMode=process、APP_UPDATE_RESTART=supervisor。先让 unicore 用户拥有 /opt/unicore，再在服务的 ReadWritePaths 中显式开放 /opt/unicore，并在受控环境文件配置 APP_UPDATE_INSTALL_DIR；默认模板未授予安装目录写权限。helper 等待旧实例释放 instance.lock，supervisor 拉起新程序；未通过确认时新进程配合退出，helper 回退旧程序，supervisor 再启动。停服维护请先等待更新任务完成；避免在更新进行中强杀整个 cgroup。

Docker 仅显示日志和更新信息，即便存在可信包也不启用安装。先备份，由宿主机拉取新镜像、替换容器并检查健康；不挂 Docker socket，不在容器内覆盖 binary。

## 恢复与清理

任务状态在 data/updates/state.json，受限 plan/helper/archive 位于 updates/jobs/<随机ID>。签名校验后才切换；新程序必须确认 nonce、确切版本与实际 profile/功能开关/迁移级别，60 秒未确认或子进程退出则恢复旧程序。只有相同迁移级别才执行自动安装，更新过程不迁移数据库。数据目录解析符号链接后必须仍在安装目录之外。中断后启动 Guard 在打开数据库前恢复事务；签名已过期或备份损坏时停止自动恢复，按以下步骤人工处理。

### 失败路径的验证范围

程序回滚与数据库恢复是两条边界：OTA 失败只回滚程序与安装目录，从不回写或回滚数据目录/数据库；数据库层面的恢复只能用升级前完整快照加匹配旧程序执行（见 [发行与恢复门禁](release.md#跨版本升级门禁)），不能用旧程序直接打开已不兼容的新库。

自动化覆盖：`internal/adapter/updateinstall` 的原生测试在真实 helper 与真实应用夹具上演练损坏包（摘要不符）、未知发行者签名、下载中断、新程序启动失败与中断交换五个失败路径，全部在三系统 CI 的原生 runner 上运行，并断言旧程序可再次启动、用户数据保留、state.json 留有可诊断终态；签名与兼容性拒绝另有 updates 服务级测试。人工覆盖：Windows/amd64 成功路径已按 [Windows 原生 OTA 验证](release.md#windows-原生-ota-验证) 实测；macOS/arm64 clean 模板成功路径已在隔离 app 实例实测，覆盖 HTTPS 测试渠道、Ed25519 签名、bundle 替换、重启与启动确认。更新页交互（按钮点击流程）中的失败表现、Windows 失败路径的 UI 会话、Linux 桌面 OTA 的真实机器运行及 Authenticode 严格策略仍属未测范围，发布说明按实际情况声明，不得以文档改写替代实测。

停服并确认没有 helper 持有 updates/apply.lock 或实例锁后，读取 plan.json 的 root/new_root，结合 VERSION、manifest 与 state 确认哪份是旧包。Unix 原子交换保留旧包在安装父目录 .unicore-update-<任务ID>-*/ 下；Windows 保留 previous.exe 和元数据备份。保留数据目录，恢复已核对的完整旧包后启动、检查 ready 与登录。不要直接删除锁文件来绕过活跃锁。

成功任务删除下载归档，保留上一程序及诊断记录供人工恢复；目前不自动淘汰程序备份。磁盘不足时先停服并确认任务已 completed/rolled_back/failed，另存需要的备份，再只清理该任务 plan 指定的 staging 与 jobs 目录；不要批量删除 data 或任意未核对路径。失败日志不回传 secret。

## 发行者密钥与候选包

在受控电脑生成 key，私钥路径必须在仓库之外，文件以 0600 创建且拒绝覆盖：

```sh
node scripts/update-keygen.mjs /secure/offline/product-ota.pem product-2026
# 仅提交 assets/updates/config.json 的公钥。
# 经仓库维护者授权后，将 PEM 内容设置为 GitHub 加密 Secret：
gh secret set UNICORE_UPDATE_SIGNING_KEY --repo owner/repository < /secure/offline/product-ota.pem
```

私钥不进入源码、归档、日志、产物或运行实例。GitHub Secret 仅供手动候选流水线生成 update-manifest.json 与 update-manifest.sig；本地候选可通过安全环境注入同名变量。Prepare release candidate 校验完整同提交的 13 包矩阵，生成并自验签名，上传两份新清单资产与构建来源证明。缺密钥、key 不匹配、摘要不符均停止；不降级成未签名 OTA。公开 Release 需相同版本 tag、13 个 tar 包、macOS DMG、Windows EXE、manifest/checksums、双语 RELEASE_NOTES.md 和这两份清单，仍需维护者明确发布授权。

公钥轮换先发布同时信任旧/新公钥的一版，再切换签名 Secret；最后在后续版本移除旧 key。已失效旧版如不能验证新 key，需要人工安装可信包，不能远端替换信任根。

## 可选：派生项目的 Apple 与 Windows 凭据

本项目不将付费 OS 证书、Apple 公证或官方商店上架列为发行前提；OS unsigned 不表示应用层 OTA 未签名，也不限制 stable 渠道。以下流程仅供自行选择系统签名的派生维护者使用。按需设置 GitHub repository variable UNICORE_PLATFORM_SIGNING=required 后，只有受保护 main 的 push 在 macOS 和 Windows 原生 CI 打包前执行 scripts/platform-sign.mjs。两套凭据按操作系统分开注入，签名失败或缺凭据会阻断。Linux、PR、手动运行和其他分支不注入平台签名凭据。默认不需要配置这些凭据。

| 平台 | GitHub Secrets |
| --- | --- |
| macOS | MACOS_CERTIFICATE_P12（Base64 Developer ID Application p12）、MACOS_CERTIFICATE_PASSWORD、MACOS_SIGNING_IDENTITY、APPLE_NOTARY_KEY_P8（Base64 App Store Connect p8）、APPLE_NOTARY_KEY_ID、APPLE_NOTARY_ISSUER |
| Windows | WINDOWS_CERTIFICATE_PFX（Base64 代码签名 pfx）、WINDOWS_CERTIFICATE_PASSWORD |

macOS 使用临时 keychain，codesign hardened runtime + timestamp，notarytool submit --wait，stapler staple/validate，Gatekeeper 与 app ID 复验，最后删除临时 keychain/证书。Windows 使用 SDK signtool SHA256/RFC3161 时间戳与 verify /pa，临时 PFX 完成后删除；HSM/云签名需替换此适配脚本。Linux 没有这两类平台签名，仍必须通过 OTA 发行签名。打包脚本独立检查实际系统签名后记录 platform_signature，运行时如包声明系统签名也再次校验；不把环境变量直接当成功证明。

按当前提交、目标 OS 与部署方式分别记录检查结果；自动化与原生构建不替代完整更新和失败恢复。Windows/amd64 与 macOS/arm64 的隔离成功路径分别使用 [Windows 原生 OTA 验证](release.md#windows-原生-ota-验证) 与 `scripts/test-native-update.mjs` 夹具复现；夹具重建下一版时必须保留 `desktop,production,...` Wails 标签，否则新程序会被 Wails 启动守卫拒绝并自动回滚。支持限制见 [支持范围](../support.md)。

## 数据库兼容与正式版边界

包内 manifest、发行索引与 Ed25519 签名清单携带 `schema_generation` / `schema_fingerprint`，来自唯一 Catalog 的生成投影；包内另列 `namespace_versions` 便于检查。运行时读取同一生成 descriptor。指纹绑定所有适用命名空间、依赖、各支持方言 SQL 原字节 checksum 与账本契约，不能手填或用最大迁移版本替代。

自动安装仅接受相同世代和指纹。追加迁移、重写开发基线或增减模块均会拒绝自动安装，即使应用版本更高、签名有效。此时停服、完整备份，在隔离副本验证后人工更换 tar 或 Docker 镜像；新程序启动时由 runner 执行缺失尾部。失败使用升级前快照与匹配旧程序恢复，不能仅回退 binary。详见 [迁移规范](../02-standards/database-migrations.md)。

当前 Catalog 为 core@1–@2、platform@1–@6、module.notes@1，共 27 份三方言 SQL：platform 基线终态融合收件箱 actions、角色 version 与 MCP 治理/OAuth 存储（ADR-0042 整合）；@2 统一 MySQL 个人安全关联键的排序规则，core@2 新增存储迁移作业及失败记录表。platform@3 将 MySQL 收件箱迁移到逐字段复合去重键，保留存量消息和已读状态，SQLite/PostgreSQL 只登记账本。platform@4 为部门增加档案/状态列并回填；platform@5 为角色增加编码/说明/排序/状态/时间列，回填稳定编码与启用状态并建立编码唯一索引。@4/@5 在 SQLite/PostgreSQL/MySQL 都实际改变结构，保留既有授权、成员关系、数据与角色 version。三个 UI profile 的指纹随追加迁移变化，均按上述人工流程部署。追加迁移不改写既有版本。三个 UI profile 均保留 platform 成员，因此 Standalone/desktop 同步迁移，但不装配身份治理；数据库隔离另行决策，见 [ADR-0046](../adr/ADR-0046-credential-delegation-role-concurrency.md)。只有匹配世代/checksum 和合法前缀的库可以追加缺失尾部；旧双身份或不匹配开发基线仍不原地转换。首个 stable 后只能追加下一版本。旧签名清单的两个整数迁移等级不被新验签格式接受；保留历史发行物，不重新签写旧 tag。

追加迁移失败时不要将基线幂等误当 ADD COLUMN 可盲重试：MySQL DDL 可能提交而账本未登记，单列存在也不能证明迁移成功。停止实例，保留诊断；不补造/删改账本、checksum，不用旧 binary 打开新库。将升级前完整快照与匹配旧程序恢复到新目录/空专用库，再核验和处理。恢复工具本身不执行迁移，后续正常启动才向前执行；desktop 须先退出，使用完整原生包，不能用 HTTP 服务模拟。

platform@6 追加账号、部门和岗位 version，存量记录从 1 开始，保留状态、凭据、成员与组织关系。三个 UI profile 的目标指纹随之变化，不能通过自动 OTA 或只换旧 binary 回退。tar 部署先停服并备份数据目录与数据库；Docker 更换镜像前按同一边界备份，不在容器内覆盖运行二进制。仅在授权的隔离副本验证合法 platform@5 前缀升级，失败用匹配旧程序的完整快照恢复到新的空目标。MySQL ALTER 可能已提交但账本尚未登记，不按列存在补造账本，也不盲目重试。
