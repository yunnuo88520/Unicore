<!-- Author: yunnuo <ymz@ebox.vip> -->
# 文件存储配置与开发

只在 web-platform 装配。系统管理 → 系统设置 → 对象存储，首次默认“本地存储”，云配置不会自动启用。顶部只显示一次当前全局默认方式；下方分为“存储配置”和“上传规则”。

1. 在服务商创建私有 Bucket；使用限定 Bucket/前缀的读、写、复制、删除凭据。
2. 在“存储配置”横向选择本地、MinIO、Amazon S3、阿里云 OSS 或腾讯云 COS。每种方式只有一份当前配置表单，不提供位置名称、额外位置选择器或新增位置入口。未配置的云方式直接填写 API Endpoint、Bucket、Region、独立前缀与密钥，点击“保存配置”。OSS 使用地域如 cn-hangzhou；COS Endpoint 填完整 Bucket 域名；S3 支持路径式寻址；MinIO Endpoint 填 API 端口，不能填控制台地址。
3. 保存后“测试连接”，通过后“配置本站跨域”。S3/OSS/COS 合并新规则，保留原规则；部分 MinIO 使用服务级 CORS，当前已允许本站时直接检查通过，否则需运维配置服务允许站点 Origin。不要开启公共桶策略。
4. 对尚未使用的配置点击表单底部“设为全局默认”，未通过测试时按钮不可用；有未保存修改时先保存。单纯切换方式只查看配置，不更改全局默认。启用成功后刷新文档，以加载允许目标 Origin 的 CSP。当前默认表单不重复显示启用按钮或状态卡片。历史文件仍走原位置；不删除旧位置/密钥/本地目录。
5. 在“上传规则”添加或移除多条上传路径、填写允许扩展名，设置大小、签名时效与保留期。“分片上传与自动清理”折叠项包含分片、并发、上传凭证、未完成会话保留及立即清理。完成后点击“保存上传规则”。默认单文件 100 MiB，最高 64 GiB；签名下载 300 秒，上传凭证 900 秒，未完成上传保留 24 小时；新文件永久保留（0）。分片默认 8 MiB（5–64），并发默认 3（1–6）；可暂停、继续或放弃，未完成记录按保留期清理。策略只作用于新建会话。桌面原生桥支持同样的 5–64 MiB 原始分片大小，base64 传输预算按 64 MiB 上限计算。

HTTPS 站点必须使用浏览器可达的 HTTPS Endpoint；不要在公网页面使用仅服务器能访问的内网域名。Nginx 本地上传需要 client_max_body_size 与 proxy_read_timeout 对应上限；云直传不经过 Nginx/应用服务器。本地 multipart parts 路径每次最多 64 MiB、10 分钟；完成合并最多两小时。参考 deploy/tar/nginx.conf.example 的专用上传 location；不用将所有 JSON 请求上限一起放大。

浏览器访问局域网 MinIO 还可能受站点的本地网络访问权限限制；连接测试成功只代表应用服务器可达，不能替代浏览器直传验证。出现 `local address space` 权限错误时，在浏览器为当前站点允许本地网络访问，再验证上传；不要关闭浏览器整体安全检查。隔离浏览器测试仅向自己的临时站点授予该权限。

配置密钥使用原实例 AES-GCM 密钥加密。API 不回传 Access Key/Secret Key，编辑留空保留。Endpoint/Bucket/Region/前缀是历史引用的一部分，已保存表单只读，不支持在页面直接更换目标。有文件/使用中位置的凭据轮换先验证新值。凭据失败不会提交替换。桶权限测试失败只显示安全错误码，不回显服务商响应。

## 业务接入

业务保存 file_id，调用 files.Service，不拼路径或保存下载 URL。React 通过 AppClient.businessFiles('notes'|'avatar') 获得 FileClient，复用 uploadFile/fileAccess；服务端按笔记或本人账号授权，不依赖 files:*。Platform 管理 API 仍需独立管理授权。Standalone 的本地服务由 filelocal 装配，桌面通过原生桥传输分片及系统保存对话框下载，不启动 HTTP。云请求 credentials=omit，不携带平台 Cookie/CSRF。

文件元数据包含 file_id、original_name、storage_type、location_id、file_key、mime_type、size、creator_id、creator_realm、创建/到期时间和状态。单请求接收与完成使用单文件锁串行化状态迁移，流式写入、Stat、摘要与复制在全局元数据锁外执行；重新取得元数据锁后复核当前状态，已删除或取消的文件不能因晚到的完成请求恢复。业务上传只操作本人归属域文件；头像使用 avatar 域，笔记使用 user 域（Standalone 为 local）。平台管理权限与业务权限分开，受限管理员不自动获得全局文件权限。云 URL 是短期 bearer，过期前持有者可下载；不能当作可撤回的永久权限。文件强制附件下载，上传 HTML/SVG 不在应用源执行。品牌为管理员公开发布的规范化 PNG，由既有 /brand-assets 路由提供当前引用，是私有文件机制的明确例外。

## 迁移、清理与恢复

Platform 超级管理员可在文件管理页面批量迁移，也可通过 AppClient.fileCatalog.migrateFile 逐项调用；迁移须有明确授权和已测试目标。传输和 SHA-256 校验成功才切换元数据，文件 ID 不变。全局始终仅一个生效位置，新文件跟随当前默认；可在迁移抽屉显式选择全部成功后切换默认，失败保留当前默认。仅支持本地与云端的双向迁移，云位置之间直接互迁会被服务端拒绝；转换流经服务器，日常云上传/同桶确认直接发生在浏览器/对象存储。旧对象至少延迟 3660 秒清理，为已经签发的下载预留窗口。失败时保留原文件，目标孤儿由事先登记的任务清理。任务失败数以当前逐文件失败记录为准，同一文件重复失败不累加，重试成功后移除对应失败记录。

后台使用独立分钟定时器处理有限批次的到期元数据/清理任务，可在对象存储设置的上传规则中立即执行。到期文件仍有业务引用时保留元数据与对象，解除引用后再清理；保留期仍限制下载有效期，不因引用自动延长。引用查询失败时停止本轮到期删除；分批扫描会轮转经过受保护记录，避免阻塞其他到期文件。删除失败会保留任务并延迟重试。应用只清理 DB 登记的键，不扫描整桶；桶内其他业务数据不接管。未完成直传对象等凭证到期/保留期后清理，防止晚到请求再次产生孤儿。建议为独立 pending / multipart 前缀增加桶生命周期后备规则，并启用桶版本/备份；规则由桶运维维护，不替换无关规则。

升级前备份 DB、完整私有目录、实例密钥与对象桶。当前 Catalog 的 core@1 包含文件元数据、存储位置、清理任务与上传会话四表，core@2 追加存储迁移作业及逐文件失败记录；Platform/Standalone 共用本地基座，云配置仅平台。SQLite/PostgreSQL 事务 DDL，MySQL 可重试但不承诺事务 DDL；失败恢复完整匹配快照。legacy-brand 仅平台，保留旧目录至完成迁移/备份。

## 验证

`make docs && make test && make build-web`；页面运行 `pnpm exec playwright test tests/e2e/storage.spec.ts --workers 1`。真实云验收通过 UNICORE_TEST_MINIO_ENDPOINT / ACCESS_KEY / SECRET_KEY / BUCKET 注入（后面三个完整名称带 UNICORE_TEST_MINIO_ 前缀），不要写进 .env、文档或仓库。页面云测试前先 `go build -o build/bin/storagefixture ./tests/storagefixture`；Go 集成 `go test ./internal/files -run TestMinIO -count=1`。测试只创建专属前缀并清理；不更改公共读或删除桶。未提供服务商环境时不声明 OSS/COS/AWS 云端实测。

## 分片与断点续传

Platform 用户、管理员及 Standalone 本地使用者共用 FileUploadDialog 和业务 FileClient。小文件也用一片，支持按确认字节显示进度、暂停和放弃；重启续传需传 resumeId 并重选同一文件核对指纹。Standalone 固定本地，默认大小 100 MiB、分片 8 MiB、不限后缀；无在线策略配置页面，但可通过启动配置文件（`upload_max_size_mb`、`upload_part_size_mb`、`upload_allowed_extensions`）或环境变量 `APP_UPLOAD_*` / 启动参数调整。

业务弹窗复用 `@unicore/web-ui/upload` 的 `FileUploadDialog` 时，可通过 `allowedExtensions`、`accept`（支持 `.ext`、`type/*` 与 MIME）、`maxSize`（与全局上限取最小值）、`uploadPath`、`hideUploadPath`、`description` 与 `typeErrorMessage` 按模块定制约束，并可传入 `multiple`、`maxFiles` 与 `onBatchUploaded` 开启多文件顺序队列（独立逐项进度/失败重试/暂停保留 `resumeId`；仅在非 `resume` 模式生效，单个完成仍回调 `onUploaded`，全队列完成后回调 `onBatchUploaded` 并关闭）；Go 业务模块可在后端调用 `files.ValidateUploadConstraint` 与 `files.ParseExtensions` 对模块自有配置（如镜像/固件格式与体积上限）做服务端二次校验。

调用 `uploadFile(file,{resumeId,onSession,onProgress,onStage,signal})` 可在业务组件复用；onStage 为 hashing/uploading/confirming，onProgress 仅统计已被存储确认的字节，按片推进。AbortSignal 表示暂停，不删除服务端会话；放弃用 deleteFile。不要自行拼对象键、缓存上传凭证或在 UI 保存身份令牌。普通用户 policy 只含大小/分片/并发/续传期及允许的上传路径/扩展名，不泄露全局设置、位置或密钥。

云账号新增所需权限：原生 multipart initiate、upload part、list parts、complete、abort，以及对专用前缀列举未完成 multipart（清理崩溃时丢失的 upload ID）、条件复制/分片复制、读写删除。S3/MinIO 对应 ListBucketMultipartUploads、ListMultipartUploadParts、AbortMultipartUpload、PutObject/GetObject/DeleteObject；OSS/COS 配置等效权限。测试连接同时探测 initiate/list/abort，真实上传与厂商测试仍需环境验收。云跨域必须允许 PUT 和 Content-Type；不要设置公共读。

当前 core@1 已包含 file_upload_sessions，完整 DB 备份必须包含。本地 multipart 分片跟随完整 data 备份，不能只备份已完成文件。云未完成分片不能由普通对象备份恢复；原 upload ID 不可用时放弃重传。清理按已登记精确键 abort/delete 并持久重试，不清空 Bucket。

设计见 [ADR-0022](../adr/ADR-0022-resumable-uploads.md)，提供商范围和未验证事项见 [支持范围](../support.md)。旧单请求上传 API 保留且最高 1 GiB，不提供断点续传。

OSS 实测已覆盖官方 SDK 和 PC/375px 浏览器，当前适配将服务端操作与绑定 Content-Length 的签名客户端隔离；下载只覆盖 Content-Disposition 为附件，避免 OSS 拒绝 response-content-type 覆盖。COS 遇到 AccessDenied 时须先检查目标桶、地域与上述对象和分片权限，不能将保存配置成功视作读写验收；AWS S3 仍须以真实账号验证，不能因为 MinIO 同协议而声明 AWS 通过。

额外云环境使用 UNICORE_TEST_OSS_* / UNICORE_TEST_COS_* 的 ENDPOINT、BUCKET、REGION、ACCESS_KEY、SECRET_KEY 注入；Go `go test ./internal/adapter/blobcloud -run TestVendorMultipart -count=1`。测试只使用 unicore-acceptance-* / unicore-browser-* 随机前缀，密钥不落源码、报告或 trace。浏览器测试对同一桶的 CORS 采用串行（--workers 1），避免不同隔离实例同时 read-modify-write 覆盖临时 Origin；结束只移除本次临时 Origin，保留其他规则。不要并发运行多套修改同一桶 CORS 的验收。

## 上传路径与扩展名

对象存储页默认选中全局正在使用的方式，横向切换直接显示对应配置。保存后测试连接、配置本站跨域，再“设为全局默认”。每种方式只显示一个配置：优先使用该方式的全局默认记录，否则使用既有首条记录；旧版额外记录继续为历史文件、清理任务和上传会话提供引用，不自动删除或合并。位置管理 API 保持兼容，页面不再创建同方式的额外记录。已保存的 endpoint/bucket/region/prefix 固定，轮换密钥留空保持。上传路径在独立“上传规则”页签中增删，首项默认；折叠的高级项不影响通用路径与扩展名的保存。

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `storage.upload_paths` | 空 | 每行一个相对路径，最多 200 条/16000 字符，如 images、archives/2026。禁止绝对路径、..、反斜杠和空白字符；留空使用托管根目录。第一项为默认，上传弹窗可选择其他项 |
| `storage.allowed_extensions` | 空 | 每行一个扩展名，可带前导点，如 txt、.png、tar.gz；不区分大小写，空列表允许全部；最多 200 条/16000 字符 |

策略适用于本地及所有云提供商，普通用户通过安全投影读取这两项，不接触位置凭据。SDK `uploadFile(file,{uploadPath})` 可传列表中的路径；不传选首项；单请求与 multipart 创建均由后端拒绝未配置路径和扩展名。对象键位于原位置 prefix 下的 objects/路径/随机 ID；不会使用用户原名作为磁盘路径。复用现有 blob port 和 file_key 元数据，无 schema 迁移；历史文件和已开始的续传会话保持原目标。品牌图片使用独立解码/格式策略，不受业务扩展名限制。扩展名是文件名策略，不替代业务 MIME/内容校验。

## 平台文件治理

管理入口 `/admin/files` 使用独立 `AppClient.fileCatalog`，仅超级管理员可达。目录与分页来自 `/api/v1/admin/file-catalog`，覆盖所有身份域及 branding 用途；业务 `businessFiles(scope)` 的归属与数据范围保持独立。参见 [ADR-0051](../adr/ADR-0051-platform-file-governance.md)。

目录聚合只读取已登记元数据，不访问 Bucket 列表；当前一次读取全部非删除记录并在内存聚合，文件量很大时应先评估目录接口的耗时与内存。存储迁移保留 file_id、purpose 和相对目录，先复制/摘要验证再改引用；不能删除仍有引用或清理任务的历史位置。批量迁移是页面内逐文件操作，单次筛选最多 100000 个就绪文件，超过时按存储位置、目录或搜索条件缩小范围；失败项可重试，不提供持久后台队列。

文件删除经通用引用检查端口聚合业务检查。新增保存 file_id 的业务模块须注册引用检查，检查错误应关闭删除通道；业务解除引用不自动删除原文件。品牌上传保存前会回读核对字节，缺失/损坏的同名资源允许重复上传修复。

## 部门拥有的业务产物

个人文件 CreatorIDs 范围不等于部门资产归属；创建者捷径与同 realm 规则保持。模块可使用 `files.ControlledStore`，在独立私有对象命名空间持久化资源/file_id 引用，并实现 `ResourceAuthorizer` 在签发和每次下载时重新校验主体、操作权限、当前部门及删除状态。云对象也由应用读取并流式转发，不能改成外部签名 URL；批量 ZIP 每次按完整授权选择生成，禁止缓存成公开对象绕过消费校验。转移、删除或替换需更新资源 Revision；模块自行维护引用保护、孤儿清理、分页/计数及历史批次语义。使用方式见 [开发说明](../product/development.md#部门业务产物的受控下载)。

platform@6 追加账号、部门和岗位 version，存量记录从 1 开始，保留状态、凭据、成员与组织关系。三个 UI profile 的目标指纹随之变化，不能通过自动 OTA 或只换旧 binary 回退。tar 部署先停服并备份数据目录与数据库；Docker 更换镜像前按同一边界备份，不在容器内覆盖运行二进制。仅在授权的隔离副本验证合法 platform@5 前缀升级，失败用匹配旧程序的完整快照恢复到新的空目标。MySQL ALTER 可能已提交但账本尚未登记，不按列存在补造账本，也不盲目重试。
