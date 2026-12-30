<!-- Author: yunnuo <ymz@ebox.vip> -->
# 通知与邮件：配置及开发接入

仅 Web 平台提供邮件与外部通知能力。Web 单机、Desktop 和 CLI 不装配平台 SMTP、企业微信、Webhook 或账号通知服务。前端短暂的成功/错误提示使用共享 `useMessage`；站内通知通过顶部铃铛持久保存，Platform 和 Standalone 两载体均可使用；公告只在 Platform 用户端呈现。本页同时介绍业务站内通知、邮件和外部渠道通知。

## 选择能力

| 需求 | 应使用的能力 | 成功结果表示什么 |
| --- | --- | --- |
| 任务完成后通知当前单机使用者 | `Notifier.NotifyLocal` | 本地收件箱已提交，Wails / SSE 刷新铃铛 |
| 给平台指定账号发站内通知 | `Notifier.NotifyUsers` / 事务内 `Deliver` | 对应账号收件箱已提交，不代表外部渠道送达 |
| 同时发站内消息并按策略外发 | `Notifier.Emit` / 事务内 `EmitTx` | 同一账号、事件和来源只创建一次；单机仅落本地收件箱 |
| 给指定邮箱或管理员邮箱发一封业务邮件 | 服务端 `mailer.Service.Notify` / `NotifyAdmin` | 加密任务已持久入队，尚未保证送达 |
| 根据管理员配置，把事件发给用户、管理员或通知渠道 | `platformsql.Repository.QueueNotificationEvent` + 业务事务 | 业务和通知任务一起提交，worker 后续投递 |
| 验证 SMTP 配置 | 邮件设置的测试发送 / `Mail().Test` | SMTP 接受测试邮件，随后保存配置指纹 |
| 验证邮件模板草稿 | 邮件模板页的测试发送 | SMTP 接受当前草稿，不保存模板 |
| 验证通知渠道 / 通知模板草稿 | 通知渠道 / 通知模板页的测试发送 | Webhook HTTP 2xx；企业微信另需 `errcode=0` |

不要从浏览器或业务 usecase 自行拼接 SMTP/Webhook 请求；普通用户没有任意发信或读取渠道凭据的公共 API。管理员页面使用共享 SDK，服务器仍检查管理员身份、权限及 CSRF。

## 管理员从零配置

### 邮件

1. 在基础设置填写站点名称、站点地址和管理员邮箱。管理员邮箱是告警邮件接收地址，不会修改后台登录邮箱，也不代表全部管理员订阅。
2. 在邮件设置填写 SMTP 主机、端口、加密方式、发件邮箱、用户名和授权码。常见组合是 465 + `tls`，或 587 + `starttls`；具体以邮件服务商为准。发件邮箱必须被服务商允许。
3. 保存后发送测试邮件，填写你有权使用的测试收件邮箱。收到“测试成功”表示 SMTP 已接受邮件，仍需检查收件箱、垃圾箱和服务商退信；可按服务商要求配置 SPF、DKIM 和 DMARC。
4. 连接参数或密钥改变后重新测试。发件人别名变化不撤销连接测试；账号、密码、TLS 等连接参数改变会使原指纹失效。
5. 在邮件模板编辑服务测试、注册验证、登录验证码、密码重置或系统通知。验证码场景必须保留 `{{code}}`；不要在系统通知中生成账号验证码。

SMTP 设置的完整参数表见 [配置说明](configuration.md)。注册开关与邮箱验证互相独立：不要求验证时可以无需 SMTP 注册；邮箱验证、验证码登录和邮件找回密码需要已测试的 SMTP。

### 企业微信群机器人

1. 在企业微信群创建机器人并复制 Webhook 地址。
2. 进入 **系统设置 → 通知渠道**，选择“企业微信群机器人”。从地址 `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=YOUR_BOT_KEY` 中只取 `YOUR_BOT_KEY`，填入“机器人 Key”，不要填整条地址。
3. 开启通知渠道、保存，再点击“测试发送”。弹窗只显示当前保存的渠道，没有邮箱选项；邮件测试位于邮件设置 / 邮件模板。框架检查 HTTP 成功状态和企业微信 JSON 中的 `errcode=0`，不是只看请求有没有返回。
4. 在 **系统设置 → 系统通知 → 管理员通知** 勾选需要的事件渠道开关，并开启系统通知总开关、保存。测试发送独立于系统通知总开关；自动业务通知则需要两个总开关和对应事件开关同时满足。

机器人 Key 加密存储且不回显；空白保存表示保持不变，明确勾选清除才删除。不要在仓库、文档或截图中填写真实 Key。机器人仅接收发送给其所在群的管理员渠道消息，不会给普通用户私聊发送。

### 自定义 Webhook

选择“自定义 Webhook”，填写公网 HTTPS 回调地址，可选填写签名密钥，保存并测试。企业微信与 Webhook 一次只能选择一个，切换保留各自配置。

| 字段 / 协议 | 约定 |
| --- | --- |
| 请求 | POST，`Content-Type: application/json` |
| JSON | `title` 标题、`content` 纯文本正文、`event` 事件键；模板测试同样携带所选事件 |
| 签名 | 可选 `X-Unicore-Signature`，值为原始请求体 HMAC-SHA256 的小写十六进制摘要，不带前缀 |
| 接收成功 | HTTP 2xx；非 2xx 进入失败处理，不解析 Webhook 自定义业务状态 |
| 网络边界 | 公网 HTTPS；禁止私网、回环、链路本地、保留网络和重定向；不使用代理环境变量 |
| 超时 | 每次请求最多 10 秒 |

```json
{"title":"Unicore · 账号登录通知","content":"账户：example_user\n时间：2026-01-01T12:00:00Z","event":"login"}
```

接收端必须使用**未重新序列化的原始请求字节**验签，摘要采用恒定时间比较；不要先解析 JSON 再重新编码计算签名。通知至少投递一次，进程崩溃或网络确认丢失时可能重复，接收端应按业务设计去重。

## 两层模板与事件策略

| 位置 | 作用 | 典型变量 |
| --- | --- | --- |
| 邮件模板 → 系统通知 | 邮件主题和受限 HTML 正文，保留品牌外壳 | `site_name`、`site_url`、`title`、`detail` |
| 通知模板 | 每个业务事件的纯文本标题和正文 | `site_name`、`site_url`、`username`、`event_time`、`ip`、`message` |
| 系统通知 | 决定每个事件的用户邮件 / 管理员邮件 / 管理员渠道 | 无模板内容，仅路由开关 |

邮件事件先渲染通知模板，再将结果作为 `title` / `detail` 交给邮件系统通知模板；渠道消息直接使用纯文本。通知模板可切换企业微信文本、套用已保存外壳的邮件预览和 Webhook JSON，也可单独向指定邮箱发送测试邮件。恢复默认只更新当前场景草稿，保存后生效。业务输入经过一次变量替换和必要转义，不执行任意模板逻辑。邮件模板内容不因界面切换语言而自动翻译。

当前已有事件：`login`、`ip_banned`、`password_changed`、`totp_enabled`、`totp_disabled`、`account_disabled`、`account_enabled`、`registered`、`user_created`、`admin_created`、`sessions_revoked`、`email_changed`、`alert_triggered`、`alert_recovered`。2FA 登录在第二因素通过后通知；注册在账户激活后通知；状态重复保存不重复通知。IP 封禁无法确认目标账户，仅通知管理员。

系统通知总开关默认关闭，避免升级意外发信。用户邮件仅发送给事件所属普通用户；管理员邮件发送到基础设置的管理员邮箱；渠道发送到当前机器人或 Webhook。同一事件重复邮件地址合并。未就绪 SMTP 或缺少收件邮箱时跳过相应邮件，不阻塞渠道消息。

## 开发者：直接发送业务邮件

从 Web 平台组合根注入已有 `*mailer.Service`。不要在领域层引用安装管理器、SMTP 或数据库。下面是一个可由平台服务层调用的最小 helper：

```go
// Author: yunnuo <ymz@ebox.vip>
package reportnotification

import (
    "context"
    "errors"

    "github.com/yunnuo/unicore/internal/mailer"
)

func QueueReportReady(ctx context.Context, service *mailer.Service, recipient, actorID string) error {
    if service == nil {
        return errors.New("mail is unavailable in this profile")
    }
    return service.Notify(ctx, mailer.Notification{
        To: recipient,
        Title: "报表已生成",
        Detail: "你请求的报表已生成，请登录站点查看。",
    }, actorID)
}
```

在组合根以 `manager.Mail()` 注入 `service`，`actorID` 必须来自可信的服务端身份；定时任务应按自身审计约定提供固定服务身份。`recipient` 必须是合法邮箱。**升级时检查以前省略 `To` 的调用**：需要发给 `site.admin_email` 时改用 `service.NotifyAdmin(ctx, title, detail, actorID)`，缺失收件人不再回退。标题非空、最多 80 字符、禁止换行；详情非空、最多 2000 字符。内容不要包含密码、验证码、恢复码、私密下载 URL 或未经授权披露的个人信息。

返回 `nil` 只表示入队。`settings.ErrMailNotReady` 表示 SMTP 尚未配置并测试通过；`settings.ErrInvalid` 表示参数或收件地址无效；`mailer.ErrUnavailable` 表示缺少所需队列能力。持久化失败向调用方返回错误。不要把 SMTP 错误中的地址或密钥拼进对用户响应。

`Notify` 仅发送邮件，不走系统事件矩阵，也不受该矩阵总开关控制。它适用于业务明确要求的一封邮件。该调用自行开启队列事务，因此只能在**没有持有数据库事务时**调用。若业务提交成功后才调用，入队失败不会自动回滚业务；调用方需记录可重试状态。需要原子一致性时使用下一节的方法。

## 开发者：登记事件并复用策略

优先在模块描述符的 `NotificationEvents: []notifycontent.Definition{...}` 中登记，`module.Register` 会在安装默认值加载前统一注册。没有描述符时可在 **组合根启动阶段**调用一次 `notifycontent.Register`，集中登记事件键、中英文名称 / 说明、默认纯文本模板及专属变量。三个通知设置页从后端目录读取这些信息，新增事件自动出现，不需要修改前端事件数组。相同键重复登记、非法模板或超过 32 个事件会启动失败，避免带着错误定义运行。

```go
// Author: yunnuo <ymz@ebox.vip>
NotificationEvents: []notifycontent.Definition{{
    ID: "report_ready", Inbox: true,
    Label: "报表完成", LabelEN: "Report ready",
    Description: "报表生成完成。", DescriptionEN: "A report is ready.",
    UserEmailAllowed: true,
    Template: contracts.NotifyTemplate{
        Title: "{{site_name}} · 报表 {{report_id}} 已完成",
        Body: "{{username}}，请登录站点查看报表 {{report_id}}。\n{{site_url}}",
    },
    Variables: []notifycontent.Variable{
        {Key: "report_id", Label: "报表编号", LabelEN: "Report ID", Sample: "R-001"},
    },
}},
```

省略 `Rule` 时三个事件投递开关均默认关闭，由管理员选择是否开启。`UserEmailAllowed` 指普通用户邮件对象是否适用；管理员邮件与渠道单独选择。已有保存配置会补入新事件，保留原有事件模板和开关。事件正文是业务内容，不随界面语言自动翻译。

框架提供 `site_name`、`site_url`、`username`、`event_time`、`ip`、`message` 公共变量。`Event.Vars` 只能提供当前事件登记的专属变量，不能覆盖站点地址等公共变量。登记时的 `Sample` 用于预览和测试；运行时应提供真实业务值。事件变量不接收任意模板逻辑，也不递归替换。

## 开发者：业务事务中触发事件

平台数据库 adapter 注入带 `Store` 和 `NotificationSecrets` 的 `*platformsql.Repository`，在**已有业务事务**中调用：

```go
// Author: yunnuo <ymz@ebox.vip>
err := notifications.QueueNotificationEvent(ctx, tx, mailer.Event{
    Kind: "report_ready", Username: member.Username, Email: member.Email,
    Administrator: false, At: int(time.Now().Unix()),
    Vars: map[string]string{"report_id": report.ID},
})
if err != nil { return err } // 调用方回滚整个事务
```

helper 使用传入的 `*sql.Tx` 读取同一事务的设置快照、解密配置、套用事件开关、渲染邮件 / 渠道内容、加密入队；不打开新连接，不提交调用方事务。业务修改、审计与通知任务最后一起提交，任何失败都回滚。访问主体和事件目标必须由业务服务端确定，不能把 `mailer.Event` 直接暴露为公开用户请求。普通 usecase 依赖自己的事件 port，SQL 和平台适配器只在持久化边界装配。

没有业务事务的后台检测可调用 `mailer.Service.EnqueueEvent`：同一事件规划的全部投递在一个队列事务中提交，失败不保留部分任务。它的成功仅表示入队；审计来源为固定服务身份 `notification`。不要在持有 SQLite 事务时调用 `Settings.Raw`、`Notify` 或 `EnqueueEvent`，单连接策略下会死锁。必须保留业务 adapter 的授权、锁顺序与审计；登记事件不会自动检测业务成功，需要在成功边界调用一次触发接口。

`mailer.Plan` 仍是无数据库 / 网络操作的纯函数，适合已有自定义 outbox 的 adapter：输入内部解密设置快照与事件，输出独立消息。不要在业务请求内直接调用发送器或 worker。

## 开发者：任务完成后写入收件箱

只需要站内信时，在模块描述符单独登记类型，组合根自动加入 Web 和桌面各自的 `notify.Registry`。这是上面 `Inbox: true` 的替代写法，不能重复登记同一个类型。普通站内信方法不会自动外发：

```go
// Author: yunnuo <ymz@ebox.vip>
NotificationTypes: []notify.Definition{
    {Type: "report_ready", TitleZh: "报表完成", TitleEn: "Report ready"},
},
```

Web 业务 adapter 从 `httpadapter.Config.Notify` 注入门面，桌面模块贡献从 `desktop.BridgeDeps.Notify` 注入；Store 同样在适配器装配时注入，usecase 只依赖自己的通知 port。以下 helper 适用于没有持有业务事务的单机任务完成边界：

```go
// Author: yunnuo <ymz@ebox.vip>
func ReportReady(ctx context.Context, notifier *notify.Notifier, store *sqlstore.Store, reportID string) error {
    return notifier.NotifyLocal(ctx, store, "report_ready", reportID,
        "报表已完成", "可以在报表列表查看结果。", nil)
}
```

`NotifyLocal` 固定收件人为 `notify.LocalRecipient`（`local`），整批事务提交后才刷新；桌面为原生 Wails `inbox.new`，Web 单机为 SSE。消息、按钮与已读状态进入本地 SQLite，重启仍可查看。桌面不启动 HTTP 服务、不引入平台身份；两种单机载体均不呈现公告。平台任务使用 `NotifyUsers(ctx, store, recipients, ...)`，传入完整 `*sqlstore.Store` 以启用原子批次，收件人由服务端业务授权确定，不能使用 `local` 代替真实账号。

类型必须登记且全局唯一；`system` 为内置类型，`announcement` 保留给平台公告。非空 `sourceID` 按收件人、类型和来源幂等更新，保留已读；空来源每次新增。可附加至多 4 个 `contracts.InboxAction`；按钮链接仍由目标资源接口鉴权。不要在按钮或正文中放凭据。通知正文属于业务内容，不随界面语言自动翻译。

### 消息入口与场景操作

按钮是可选的。普通结果通知由消息本身进入业务详情，模块在 `UiModule.inboxLinks` 按站内通知类型声明只读目标：

```tsx
// Author: yunnuo <ymz@ebox.vip>
const reports: UiModule = {
    slug: 'reports', routes: {},
    inboxLinks: {
        report_ready: entry => entry.source_id
            ? `/reports?report=${encodeURIComponent(entry.source_id)}` : undefined,
    },
};
```

点击消息标题、正文或使用键盘激活标题，会标记已读、关闭通知面板并打开目标页面。目标页面和接口仍须校验当前权限；打开通知不会自动批准、拒绝、重试或执行其他变更。没有声明入口的消息继续展开正文，不会推断第一枚按钮是默认动作。

入口解析函数会在渲染和激活时调用，应只根据消息内容计算 URL，不发送请求或执行变更；资源缺少必要标识时返回 `undefined`。在各适用前端入口登记同一模块，Platform 用户域、管理员域与 Standalone 的 Web/桌面载体共用该行为；CLI 不适用。

审批、拒绝、下载等独立场景可继续使用 `InboxAction`，标签应说明具体动作；需要确认的变更由目标业务页面完成。独立按钮不会触发消息默认入口。已存消息中与默认入口 URL 完全相同的冗余导航按钮不再重复显示，其他按钮继续保留；两者不需要数据库迁移。通知类型的默认入口只能由一个 UI 模块登记。

### 通知中心呈现扩展

模块可在 `UiModule.inboxMeta` 按站内通知类型提供可选的 `InboxMeta`，自定义顶部通知中心的状态色、Lucide 图标、标题和描述：

```tsx
// Author: yunnuo <ymz@ebox.vip>
import { CheckCircle2 } from 'lucide-react';
import { registerUiModule, type UiModule } from '@unicore/web-ui';

const reports: UiModule = {
    slug: 'reports', routes: {},
    inboxMeta: {
        report_ready: entry => ({
            status: 'success',
            icon: CheckCircle2,
            title: entry.title,
            description: entry.body,
        }),
    },
};
registerUiModule(reports);
```

`status` 使用 `NotificationStatus`：`neutral`、`information`、`success`、`warning`、`error`。省略的字段或返回 `undefined` 会沿用原始消息与内置类型默认值；未知类型保持中性铃铛。格式化描述仍按既有规则截断，展开后显示完整内容。该扩展只改变顶部通知中心的显示，不改写持久化记录；消息历史、搜索与权限仍基于原始消息。

回调必须是纯函数，不发请求、执行变更或调用 React Hook；它在渲染时重新求值，应用界面文案应在回调中通过 `t()` 翻译，不能在模块加载时固定语言。消息自带的业务标题和正文保持原文。`inboxMeta` 和 `inboxLinks` 可独立登记，每种扩展的同一通知类型只允许一个模块拥有，重复登记会被拒绝。

Platform 用户域与管理员域、Standalone Web 与桌面共用扩展；只存在一个页签时直接显示通知列表，多页签时保留切换条。CLI 无界面，不适用。

## 开发者：同一业务事务触发站内与站外通知

使用上方模块描述符的 `Inbox: true`（事件键最长 32 字节）即可同时登记站内类型。业务服务端先校验访问权限，在 SQL adapter 中传入已写入业务结果与审计的 `*sql.Tx`，收件人取自业务数据，不接受客户端任意指定：

```go
// Author: yunnuo <ymz@ebox.vip>
defer tx.Rollback()
event := notify.Event{
    Kind: "report_ready", RecipientID: member.ID, SourceID: report.ID,
    Title: "报表已完成", Body: "请打开报表列表查看结果。",
    Detail: "报表已生成", Vars: map[string]string{"report_id": report.ID},
}
refresh, err := notifier.EmitTx(ctx, tx, event)
if err != nil { return err }
if err := tx.Commit(); err != nil { return err }
refresh()
```

没有业务事务时用 `notifier.Emit(ctx, event)`，由门面提交并刷新。平台在事务中查有效账号及其邮箱、管理身份，按事件矩阵生成外发任务；矩阵关闭时仍可产生站内消息。`Title/Body/Actions` 仅供本人查看，`Detail` 和 `Vars` 可能进入管理员邮箱及群消息，须脱敏。Standalone 两个载体传 `RecipientID: notify.LocalRecipient`，仅持久化本地消息。

`SourceID` 必填且不超过 64 字符。收件箱记录存在时，相同账号、类型、来源的重放不会覆盖内容、重复入队或重新广播。需要再次发送时使用新的业务发生编号；仅更新站内快照用 `Deliver`。不要对同一来源混用两者。幂等范围是每位收件人，群消息也按人规划；批量通知只需一份群摘要时请将摘要作为独立事件。

接入回归应覆盖：登记类型与外部事件目录、未授权收件人隔离、错误 actions 整批拒绝、业务失败不留消息/任务且不广播、重复来源保留已读、分页/全部已读、重启恢复。共享 UI 验证中英文与窄屏；原生桌面使用真实 Wails 桥接验证，不以 HTTP 服务代替。

## SDK 与测试边界

已有管理员 `WebClient` 方法如下，调用时复用已认证的 `client.web`，不要在页面硬编码 API 地址：

| 方法 | 用途 |
| --- | --- |
| `notificationSettings()` | 读取通知配置与中英文事件目录，凭据只返回 configured 状态 |
| `saveNotificationSettings(config)` | 原子保存；页面传 `section=channels/templates/system`，只修改所属部分，避免覆盖其他页面的新配置 |
| `previewNotification(template)` | 用示例数据渲染纯文本草稿与可选的邮件主题、HTML |
| `testNotification({template,destination,recipient})` | `channel` 测试已保存的渠道，`email` 需显式收件人和已验证 SMTP |
| `mailTemplates()` / `saveMailTemplate(input)` | 读取 / 保存邮件模板 |
| `previewMailTemplate(input)` / `testMailTemplate(input)` | 预览 / 实发邮件模板草稿 |
| `mailJobs({page,page_size,state,channel})` | 服务端筛选与分页，默认每页 30，最大 50 |
| `inbox(page,size,{messages_only:true,search,unread_only})` | 仅本人站内消息，按标题或正文搜索，关键词最多 128 字符 |

测试接口每个管理员限流 5 次/分钟。测试动作会真实外发，自动化使用本地 SMTP 或注入的渠道 fixture，不配置真实机器人 Key。编写端到端业务测试时还应验证匿名/普通用户拒绝访问、CSRF、密钥不回显、关闭开关不发送、业务失败不留任务、重启恢复及重复投递处理。不要在业务请求内自行调用 worker 的 `Tick`；它由进程生命周期统一驱动。

## 投递、排错与恢复

操作日志 → **通知投递** 可按状态和邮件 / 企业微信 / Webhook 渠道筛选、翻页，查看取消原因及下次重试时间，不返回载荷、收件人或凭据。每次队列调度最多认领 8 个任务，并发上限为 4，同一渠道串行发送；账号验证邮件优先。最大 5 次尝试，失败延迟 10/20/40/80 秒，租约 60 秒，事件任务有效期 24 小时；终态清除载荷，元信息最多保留 7 天。至少一次投递不等于严格一次。

| 状态 / 现象 | 排查方式 |
| --- | --- |
| `NOTIFICATION_CHANNEL_DELIVERY_FAILED` | 当前渠道发送失败，检查机器人 Key、机器人状态或 Webhook 网络；不会回退邮件 |
| `NOTIFICATION_CHANNEL_NOT_READY` | 先配置、启用并保存当前通知渠道 |
| `MAIL_DELIVERY_FAILED` | SMTP 发送失败，检查邮件配置、TLS 与凭据 |
| 测试成功但无自动消息 | 检查系统总开关、渠道总开关和对应事件路由；测试本身不启用自动事件 |
| 没有邮件任务 | 检查 SMTP 指纹是否有效、用户邮箱 / 管理员邮箱是否存在，以及邮件事件开关 |
| `pending` / `sending` | 等待下一次调度；`sending` 进程异常退出后等待租约恢复 |
| `sent` | 远端已接受；邮件仍需检查退信和垃圾箱，企业微信需确认机器人所在群 |
| `dead` / `DELIVERY_FAILED` | 检查 SMTP 参数、机器人 Key、Webhook 网络和响应；修复后用测试发送确认，再触发新的业务事件 |
| `EXPIRED` | 超过任务有效期，不再投递 |
| `cancelled` / `MASTER_DISABLED` / `CHANNEL_DISABLED` / `PROVIDER_CHANGED` | 系统/渠道关闭或渠道类型切换，旧任务跳过且不会自动补发 |
| `DESTINATION_CHANGED` | 回调地址或机器人 Key 已更换，或旧载荷缺少目的地指纹。任务取消；只轮换签名密钥不影响投递。升级前先排空需保留的旧渠道任务 |

事件内的单独路由开关影响新建任务；已经入队的内容和收件人保持快照，凭据使用投递时的当前配置。系统/渠道总开关在投递时复核。数据库和实例密钥必须成套备份；详见 [备份指南](backup.md)。通知队列和设置随数据库一并保存。降级前关闭事件并排空渠道任务，旧程序不理解新版渠道载荷。
