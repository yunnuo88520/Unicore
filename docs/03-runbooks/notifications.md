<!-- Author: yunnuo <ymz@ebox.vip> -->
# 事件通知

仅 `web-platform` 提供。管理员进入 **系统设置 → 通知渠道 / 通知模板 / 系统通知**。普通用户不能读取配置、测试发送或修改开关；单机、桌面、CLI 不装配这些接口。顶部铃铛是通用站内通知收件箱（公告与模块通知共用，ADR-0045），平台版用户与管理员会话及单机本地界面均可使用；单机经本地收件人 `local` 与 coreAccess 读取，无公告与外部渠道。本页的邮件与企业微信/Webhook 渠道投递独立于站内信，二者不互相替代。

## 模块站内通知（登记式投递）

同时需要站内消息和平台事件路由时，优先在 `NotificationEvents` 声明 `Inbox: true`，用 `Notifier.Emit` 或业务事务中的 `EmitTx`，无需重复登记 `NotificationTypes`。同一账号、类型、来源只首次入队，重放不更改原文。平台从账号解析目标；单机只接收 `local`，无外发。仅需更新站内快照时使用以下独立方法。

铃铛和历史查询都传 `messages_only=true`，在计数前排除公告副本；省略时保留旧 API 投影。`search` 匹配标题与正文（最长 128 字符），`unread_only=true` 只查未读，计数随筛选变化。桌面搜索由原生 `SearchInbox` 承载。

功能模块向用户投递站内通知走 `internal/notify` 门面（ADR-0045）：模块描述符用 `NotificationTypes` 贡献类型，Web / 桌面组合根自动向 `notify.Registry` 登记类型（type + 中英文名称，未登记类型拒绝投递），业务事务内调用 `Notifier.Deliver(ctx, tx, recipients, type, sourceID, title, body, actions)`，提交成功后由门面便捷方法或调用方 `hub.PublishMany(recipients, inbox.new)` 通知客户端。非空 `source_id` 按（收件人、类型、来源）幂等更新且不重置已读；并发投递在事务内使用各方言的原生 upsert。SQLite/PostgreSQL 以非空来源的部分唯一索引去重，MySQL 自 platform@3 起使用逐字段复合唯一键，空来源独立插入。`actions` 是至多 4 个 `{id,label,href?}` 按钮（platform@1 基线 JSON 列），门面在投递前集中校验——id 1..64、label 1..32 字符，href 可选且仅允许站内路径或 http(s) URL（≤512 字符），违规整批拒绝（`notify.ErrInvalidActions`），不写入半批结果；href 为站内路径时铃铛面板点击路由跳转（下载/日志/审批入口）。无业务事务的便捷投递 `Notifier.NotifyUsers` 在单个事务内原子完成整批（sqlstore.WithinTx），提交成功后才广播 `inbox.new`。收件箱读取支持分页（`GET /api/v1/inbox` 的 `page`/`page_size`，响应含 `total/page/page_size`），铃铛面板按“加载更多”累积页，已读与刷新以失效重取为准。公告投递复用同一门面（type=announcement，受众与可见性仍按公告手册过滤）。本页的邮件与企业微信/Webhook 外部渠道独立于此。

桌面模块贡献通过 `BridgeDeps.Notify` 获得门面，Web 使用 `Config.Notify`；无业务事务时传完整 `*sqlstore.Store` 给 `NotifyLocal`（单机）或 `NotifyUsers`（平台），已有事务使用 `Deliver` 并在成功提交后广播。共享持久层为 `inboxsql`，平台包装层保留公告实时可见性校验；单机不读取公告。桌面通过窄能力 `Inbox/ReadInbox/ReadAllInbox` 与原生 `inbox.new` 事件接入同一收件箱 UI，不装配 HTTP 或平台身份。具体注册和四类代码示例见 [开发接入](../product/notifications.md)。

## 从配置到启用

1. 在基础设置填写站点名称、站点地址和管理员邮箱。站点地址用于通知中的链接，管理员邮箱是管理邮件的唯一收件地址，不会向全部管理员群发。
2. 如需邮件，在邮件设置配置 SMTP，并完成真实投递测试。用户通知只发到事件所属普通用户的邮箱；管理员账户事件不会另发“普通用户通知”。同一事件中重复的邮件收件地址合并。
3. 在通知渠道选择企业微信群机器人或自定义 Webhook，填写凭据、开启渠道并保存，然后测试发送；弹窗只测试当前保存的渠道，邮件测试在邮件设置 / 邮件模板。两者只能选择一个，切换保留另一种已保存的配置。关闭渠道只暂停渠道投递，不关闭邮件。
4. 在通知模板选择场景，编辑纯文本标题、正文。支持恢复当前场景默认草稿、预览企业微信文本、套用邮件外壳的 HTML 和 Webhook JSON。可分别测试已保存的渠道或向明确指定的邮箱发测试邮件。预览与测试使用当前草稿和固定示例数据，不自动保存模板。HTML 与未知变量会被拒绝。
5. 在系统通知中分别配置普通用户邮件、管理员邮件、管理员渠道的事件开关，最后开启系统通知并保存。**系统通知默认关闭**，避免旧实例升级后意外发送；验证邮件、验证码登录与密码找回不受此总开关影响。
6. 系统通知显示 SMTP、管理员邮箱和外部渠道的配置状态，可搜索事件。操作日志的通知投递可按渠道、状态筛选及翻页，显示尝试次数、下次重试、取消或失败原因，不返回收件人、消息内容、回调地址或密钥。

邮件事件把通知标题/正文填入已有邮件模板的“系统通知”外壳，保留品牌页眉、页脚与 HTML 转义；通知渠道始终使用纯文本。事件邮件不在数据库事务中读取品牌图片文件。

缺少已测试 SMTP 或有效收件邮箱时跳过相应邮件；不会阻塞已配置的管理员渠道。IP 封禁无法可靠确定账户归属，只通知管理员。临时 IP 封禁计数由统一登录服务按进程保存，重启清空。

## 渠道参数

| 参数 | 适用渠道 | 说明 |
| --- | --- | --- |
| 通知渠道总开关 | 全部 | 关闭后停止自动和测试渠道发送；邮件独立控制 |
| 机器人 Key | 企业微信 | 群机器人 Webhook URL 中的 `key` 参数。当前实现是**群机器人通知**：不是企业微信应用消息，也不向指定用户私聊，收件对象是机器人所在的群 |
| 回调地址 | Webhook | 公网 HTTPS，允许带查询参数；禁止凭据、片段、私网、回环、链路本地地址与重定向 |
| 签名密钥 | Webhook | 可选，HMAC-SHA256 签名原始 UTF-8 JSON 请求体 |

三项凭据分别加密保存，GET 永不回显；空值保持不变，明确勾选清除才删除。启用渠道必须提供当前类型的必需凭据。不要把真实机器人 Key 或 URL token 放进仓库、截图或日志。

Webhook 使用 POST、`Content-Type: application/json`，字段如下：

```json
{"title":"Unicore · 账号登录通知","content":"账户：example_user\n…","event":"login"}
```

配置签名时，请求头 `X-Unicore-Signature` 是 `hex(HMAC-SHA256(secret, raw_request_body))`，不带前缀。接收方应在解析 JSON 前使用原始字节验证，并以恒定时间比较摘要。收到 HTTP 2xx 即视为成功；重试可能重复，接收方应按自己的业务规则去重。

企业微信发送 `msgtype=text`，`text.content` 为标题、空行、正文。既检查 HTTP 状态，也检查返回 JSON 的 `errcode=0`；响应体最多 64 KiB。请求超时 10 秒，不信任代理环境变量，不跟随重定向。DNS 解析结果须全部为公网地址，拨号使用已验证地址而 TLS 仍验证原域名，防止重绑定访问内网。

## 事件与模板变量

| 事件键 | 成功边界 |
| --- | --- |
| login | 密码、邮箱验证码、OIDC 登录完成；启用 TOTP 时在第二因素消费成功后 |
| ip_banned | 连续失败达到阈值，新产生一次临时 IP 封禁 |
| password_changed | 本人修改密码或邮件重置成功 |
| totp_enabled / totp_disabled | 验证器绑定 / 关闭事务提交 |
| account_disabled / account_enabled | 管理员修改账户状态，重复保存相同状态不通知 |
| registered | 无验证注册直接激活；需要验证时完成邮箱验证后 |
| user_created / admin_created | 后台创建对应身份，不包含安装引导账号 |
| sessions_revoked | 本人撤销设备会话 |
| email_changed | 完成换绑邮箱验证并更新邮箱 |
| alert_triggered / alert_recovered | 运行告警触发 / 真实恢复；默认仅管理员邮件，与其他事件一致受系统通知总开关统一控制；渠道投递仍需开启通知渠道并单独选择加入；通知设置页的用户对象不呈现这两个事件 |

账号停用对应框架已有 `disabled` 状态；不提供没有业务模型的“账号封禁/解封”、余额、订单和授权事件空开关。

所有当前场景可使用以下纯文本变量。用户输入只做一次替换，不递归展开为新变量，标题中的换行被清理。

| 变量 | 来源 |
| --- | --- |
| `{{site_name}}` | 事件入队时的站点名称 |
| `{{site_url}}` | 基础设置中的站点地址 |
| `{{username}}` | 事件目标账户，不一定是执行操作的管理员 |
| `{{event_time}}` | 事件发生的 UTC RFC3339 时间 |
| `{{ip}}` | 服务端连接上下文，不采信任意转发头 |
| `{{message}}` | 服务端事件详情，不包含密码、验证码或恢复码 |
| `{{rule_name}}` / `{{severity}}` / `{{metric}}` / `{{value}}` / `{{threshold}}` / `{{scope}}` / `{{instance}}` / `{{host}}` | 仅告警事件提供：规则名、级别、指标、当前值、阈值、资源视角、实例标识与主机名；新模板只显示对应事件变量；历史账号模板保留空值兼容 |
| `{{occurred_at}}` / `{{duration}}` / `{{transition}}` | 仅告警事件提供：触发发生时刻（恢复通知携带原始触发时刻）、故障持续时长（触发通知为空）与阶段（`triggered`/`recovered`） |

## 后续业务接入

完整 SMTP / 企业微信配置、直接邮件 helper、事务内入队 helper 与 SDK 方法表见 [通知与邮件接入](../product/notifications.md)。

`internal/notifycontent` 管理事件目录、默认策略、受限模板验证与纯文本渲染。`mailer.Plan(values, mailer.Event{...})` 是纯函数，接收内部已解密设置快照，返回独立邮件 / 渠道消息；不读取数据库、不调用网络，也不向前端暴露任意发送 API。

现有身份适配器 `platformsql.eventNotifications` 在原身份事务中识别明确的成功事件，读取同一事务内的设置、目标账户，调用 Plan，将每条消息 JSON 用 `NotificationSecrets.Seal` 加密后写入既有 `unicore_mail_jobs`。业务、审计、队列原子提交；入队失败则业务回滚。不要在持有事务时调用另开数据库连接的 `Settings.Raw` 或 `Notify`，SQLite 单连接会死锁。不要把事件发送放在前端或用后台 goroutine 代替持久队列。

增加业务事件时：

1. 在 Platform 启动装配时调用 `notifycontent.Register`，登记中英文名称 / 说明、受众、默认模板和专属变量；省略 Rule 时新事件默认不发送。页面消费后端事件目录，无需修改前端列表。旧配置自动补入新事件，保留原有定制。
2. 在业务数据库 adapter 已有事务中调用 `platformsql.Repository.QueueNotificationEvent`。它在同一连接读取配置、规划并加密入队，不另开事务；失败时调用方必须回滚业务与通知。无业务事务的后台事件用 `mailer.Service.EnqueueEvent`，其整个投递批次原子提交。
3. 添加真实事件入队、回滚、重复操作、两身份域与权限测试。业务 usecase 依赖自定义事件 port，不导入平台数据库 / HTTP 适配器；事件及变量仅由可信服务端构造，专属变量不能覆盖站点等公共变量。
4. 无新增表时无需 schema 迁移。完整登记与触发示例见 [通知与邮件接入](../product/notifications.md)。

直接邮件 `Mail().Notify` 必须显式传合法邮箱，空地址返回参数错误；指定站点管理员邮箱改用 `NotifyAdmin`。两者沿用邮件模板中的“系统通知”，独立于事件开关。要受本页策略控制的新功能应使用事件规划与事务入队方式。

渠道测试失败返回 `NOTIFICATION_CHANNEL_DELIVERY_FAILED`，未就绪返回 `NOTIFICATION_CHANNEL_NOT_READY`；SMTP 失败才使用 `MAIL_DELIVERY_FAILED`。测试只调用显式选择的发送器，不跨渠道回退；Webhook 测试同样包含事件键。

## 运行、恢复和兼容

升级前排空需要保留的旧渠道任务。新任务在加密载荷内记录渠道及目的地指纹，投递时核对。更换 Webhook 地址、机器人 Key 或旧任务缺少指纹时取消，记 `DESTINATION_CHANGED`；单独轮换签名密钥保持投递。已经发出的请求不能撤回。

通知配置保存在 `system_settings`，投递任务保存在 `mail_jobs`，站内信的结构与索引版本以迁移 Catalog 为准。`notifications.config` 登记为托管 SettingDefinition，保存事件规则和模板；三个 `notifications.*` 凭据登记为敏感项。普通 settings PATCH 禁止写这些键，专用接口原子校验保存并复核管理员身份。页面分别传入 channels / templates / system 写入范围，仅合并所属部分；不传范围的旧客户端保留整份替换语义。服务端事件目录不写入持久配置。

进程每秒认领最多 8 个任务（账号验证码/验证邮件始终先于事件通知被认领），并发投递上限 4，同一渠道同时只发一个请求，慢渠道不会占满全部 worker 或阻塞验证码邮件；60 秒租约，失败按 10/20/40/80 秒延迟，最多尝试 5 次；24 小时过期。队列深度由 `unicore_mail_queue_pending`、`unicore_mail_queue_oldest_pending_seconds` 与 `unicore_mail_queue_dead` 指标暴露（可选回环 `/metrics`）。关闭进程保留未完成租约，重启恢复，投递保证为至少一次。成功或终态清除载荷，终态元信息保留最多 7 天。发送使用入队时的内容和收件人快照，凭据在发送时读取当前设置。关闭系统 / 渠道总开关或切换渠道类型后，旧的相应任务被标记为 cancelled 并跳过，不继续发送；取消原因以稳定码记录（`MASTER_DISABLED` / `CHANNEL_DISABLED` / `PROVIDER_CHANGED`），不会写成"发送失败"；重新开启不会补发已跳过事件。事件内单独开关影响新任务，已入队内容不会被未保存草稿或后续模板修改替换。

投递失败在 `last_error` 记录稳定脱敏错误码；不可重试的错误直接进入 dead，不再机械重试。下表列出失败原因、是否重试及对应处理办法。

| 错误码 | 含义 | 是否重试 |
| --- | --- | --- |
| `TIMEOUT` | 外部请求超时（SMTP / 渠道共享） | 是 |
| `SMTP_AUTH_FAILED` | SMTP 认证被拒（530/534/535/538） | 否，检查 SMTP 用户名/授权码 |
| `SMTP_REJECTED` | SMTP 服务端永久拒绝（5xx，如收件地址不存在） | 否，检查收件邮箱 |
| `SMTP_UNAVAILABLE` | 连接失败、临时 4xx 等可重试 SMTP 错误 | 是 |
| `SMTP_CONFIG_INVALID` | 信封/TLS 模式/明文回环限制等配置问题 | 否，修正邮件设置 |
| `CHANNEL_RATE_LIMITED` | 企业微信 `errcode=45009` 或 HTTP 429 | 是 |
| `CHANNEL_REJECTED` | 渠道业务失败（非 0 errcode、非 2xx、响应不可解析、重定向被拒） | 否，检查机器人 Key / 接收端 |
| `CHANNEL_UNAVAILABLE` | 连接失败、5xx、DNS 暂不可解析 | 是 |
| `CHANNEL_INVALID` | 凭据缺失、目标 URL 不合法或指向非公网地址 | 否，修正渠道配置 |
| `CONFIG_NOT_READY` | 设置不可读或邮件未就绪 | 是（配置修复后自动恢复） |
| `PAYLOAD_INVALID` | 队列载荷无法解密或解析 | 否，任务终止 |
| `EXPIRED` | 任务超过 24 小时未完成 | 终态 |
| `MASTER_DISABLED` / `CHANNEL_DISABLED` / `PROVIDER_CHANGED` | 主动取消原因，非失败 | 终态 |

第三方投递成功边界：邮件为"SMTP 服务已接受"，企业微信为"接口返回成功"，Webhook 为"接收端返回约定的成功状态（HTTP 2xx）"；均不等于用户已读，页面可表述为"发送成功"，详情按本表说明成功边界。

备份需同时保留数据库及实例外置加密密钥，参考 [备份恢复](../product/backup.md)。密钥丢失时不能解密凭据或未完成任务，应恢复完整备份，不要修改旧迁移 checksum 或把密文当明文导入。降级前关闭事件通知并排空队列；旧版本不理解渠道消息字段，不应直接处理新版未完成渠道任务。
