<!-- Author: yunnuo <ymz@ebox.vip> -->
# 数据库迁移目录：Catalog 单轨

### 包含复合语句的迁移

默认迁移沿用分号拆分规则。触发器或函数体包含内部 `;` 时，在 SQL 文件开头的注释区加入 `-- unicore:statements explicit`，用独占一行的 `-- unicore:statement-break` 分隔完整 SQL 语句；每一块交给数据库驱动执行。不要在复合语句内部使用该分隔行，也不要使用客户端专用的 `DELIMITER` 命令。未声明的文件保持原有行为，已发布 SQL 原字节及校验和不能修改。MySQL DDL 失败仍可能部分提交，须按迁移恢复流程处理。

安装与启动统一调用 migrations/runner.Apply，唯一预期集合在 [catalog.json](catalog.json)。当前包含 core 的 @1–@2、platform 的 @1–@6 与 module.notes 的 @1，共二十七份三方言 SQL；core@2 为文件治理追加存储迁移作业与逐文件失败记录两张新表（仅 web-platform 运行迁移作业），不改既有行与语义。platform 基线按 ADR-0042 终态融合收件箱去重/actions、角色 version 与 MCP 治理/OAuth 存储。@2 统一 MySQL 个人安全表的关联键排序规则；@3 将 MySQL 收件箱去重改为按字段复合唯一键 `(recipient_id, type, dedup_source)`：`dedup_source` 为可空生成列，仅非空来源镜像 `source_id`，空来源以 NULL 退出唯一键取值空间。键按字段继承表默认 utf8mb4_0900_ai_ci，仅大小写或重音不同的等价来源仍刷新原行（与 @1/@2 语义一致）；不同三元组不再可能因拼接歧义互相覆盖，id 与编码重叠不再使 @2→@3 重建报 1062。@4 为部门增加编码/负责人/备注/状态档案列并回填；@5 为角色增加编码/说明/排序/状态/创建与更新时间列，回填内置与稳定回退编码、启用状态和时间戳，并建立编码唯一索引；@6 为账号、部门和岗位追加 version，存量记录从 1 开始。旧二进制的单条 INSERT 与新列定义兼容；旧 Catalog 启动校验账本即拒绝未来版本，回滚以匹配的旧版快照加旧二进制为准。SQLite/PostgreSQL 为精确比较，对应版本不改变表默认数据语义。正式版前整合与冻结政策见 [ADR-0042](../docs/adr/ADR-0042-release-baseline-update-compatibility.md)。

| Namespace | 当前 Catalog Profile 成员 | 当前版本 |
| --- | --- | --- |
| core | web-platform / web-standalone / desktop | 1–2 |
| platform | web-platform / web-standalone / desktop | 1–6 |
| module.notes | web-platform / web-standalone / desktop（Notes edition 开启时） | 1 |

Web 支持 SQLite/PostgreSQL/MySQL，desktop 仅 SQLite；CLI 不创建数据库或 import SQL。三个 UI profile 保留当前共享 namespace 成员，不能以“本地无身份体系”推断 platform 表不存在，也不能据此删除表、跳过 platform 迁移或变更 profile。Standalone Web/desktop 同步迁移不装配账号、认证服务、角色治理、管理 API 或后台页面；未来数据库隔离另行兼容决策，见 [ADR-0046](../docs/adr/ADR-0046-credential-delegation-role-concurrency.md)。表结构与数量按 Catalog SQL 检查，不固定旧表数。

SQL 直接定义 unicore_ 终态表，不执行旧开发轨 rename、账号分表或清理。平台账号、角色、权限与实例设置由 Go Seed 初始化，不因 Standalone 创建表就运行平台身份 Seed。匹配 Catalog 世代、原 SQL checksum 和合法前缀的已有库由 runner 追加缺失尾部；旧双身份或不匹配开发基线仍写前拒绝，不提供自动转换。

```sh
pnpm generate:migrations
pnpm check:migrations
pnpm test:migrations
go test ./migrations/...
python3 scripts/verify-baselines.py --output build/verification-migrations
```

生成器只读取 Catalog 和 SQL 原字节，不连接数据库；Go descriptor、JSON、账本 DDL 与 profile 指纹均为生成物，不手改。依赖图决定执行顺序，profile namespace 列表仅决定成员。账本 namespace/version/checksum/applied_at 只记录实际成功。

基线 CREATE TABLE/INDEX 幂等，MySQL 索引内联，必要静态记录用 WHERE NOT EXISTS 守护。SQLite 不声明外键（运行时连接开启 foreign_keys，但基线无 FK 子句，引用与级联由业务事务负责）；PG/MySQL 保留现有外键、排序规则与约束。正式版后 SQL 冻结，只追加下一个版本，遵循 [迁移规范](../docs/02-standards/database-migrations.md)。

platform 基线包含 `unicore_roles.version BIGINT NOT NULL DEFAULT 1`，已有及新建角色从 1 起。基线重放幂等不代表正式版后追加的 ADD COLUMN 可以盲重试；MySQL DDL 可能已提交但账本未登记。失败停止业务，不能只看列存在就补造账本、改 checksum 或删除版本行；使用匹配程序与升级前完整快照恢复到新目录/空专用库，再核验并处理。新角色权限不在 SQL 自动授给旧角色。

platform@2 将 `unicore_personal_accounts.user_id`、`unicore_session_details.token_hash/user_id`、`unicore_email_changes.id/user_id/session_hash/parent_id` 显式设为 `utf8mb4_0900_ai_ci`，与关联的账号、会话和邮件键一致。历史 @1 中这些表继承库默认排序规则；例如 `utf8mb4_unicode_ci` 会导致会话清理、设备列表或邮箱验证邮件关联返回 MySQL 1267。迁移保留字段值、主键及其他字段排序规则，不改变用户名/邮箱登录匹配。现有数据规模决定 ALTER 锁表时间，需预留停机窗口；失败后按匹配快照恢复，不直接用旧程序打开升级后的库。

platform@4 为 `unicore_departments` 增加编码、负责人、备注与存储状态列，并回填编码和 `enabled=1`；SQLite/PostgreSQL 使用部分唯一索引、MySQL 使用生成列键实现同父编码唯一。@5 为 `unicore_roles` 增加编码/说明/排序/状态/创建与更新时间列，回填内置 `SUPER_ADMIN`/`USER` 与自定义 `ROLE-<id 前缀>` 编码、当前时间戳和启用状态，并建立全局编码唯一索引（MySQL 为 `ascii_bin`，SQLite/PostgreSQL 为精确比较）。两版都保留既有授权、成员关系与角色 version，不提供 down SQL；升级前保存完整快照，失败停止业务并按匹配程序与快照恢复到新目录/空专用库，不手改账本或按列存在补账本。

验收脚本只使用新建的随机本地 Docker 容器/tmpfs、loopback 端口和临时凭据，需要缓存 postgres:15、mysql:8.0 及满足 go.mod 的本地 Go。它验证七组合空库/Seed/业务、基线重放、带数据追加和旧 Catalog 拒绝未来库，以及安装配置到原生备份恢复。不会接管已有库，不自动拉镜像；输出目录必须不存在，结束清理本次资源。追加迁移还须验证匹配旧 Catalog 到新版本的数据保留和快照回退，不能以空库检查代替真实升级演练；结果只放会话或 build/、CI artifact。

备份 schema=1 表示 unicore-1 世代，不表示各 namespace 当前版本。发行包另列 namespace_versions，签名 OTA 只接受相同 schema_generation/schema_fingerprint；追加迁移改变三个 UI profile 指纹，有迁移的更新走停服备份后人工部署：tar 替换完整包，Docker 外部换镜像，desktop 退出后换原生包。恢复保留匹配程序和完整快照，不修改账本或用旧 binary 直接打开新库；恢复工具不迁移，后续正常启动才向前执行。见 [更新手册](../docs/03-runbooks/updates.md) 与 [备份恢复](../docs/03-runbooks/backup.md)。

platform@6 追加账号、部门和岗位 version，存量记录从 1 开始，保留状态、凭据、成员与组织关系。三个 UI profile 的目标指纹随之变化，不能通过自动 OTA 或只换旧 binary 回退。tar 部署先停服并备份数据目录与数据库；Docker 更换镜像前按同一边界备份，不在容器内覆盖运行二进制。仅在授权的隔离副本验证合法 platform@5 前缀升级，失败用匹配旧程序的完整快照恢复到新的空目标。MySQL ALTER 可能已提交但账本尚未登记，不按列存在补造账本，也不盲目重试。
