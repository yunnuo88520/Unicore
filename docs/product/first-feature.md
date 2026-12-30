<!-- Author: yunnuo <ymz@ebox.vip> -->
# 第一个功能：受权限保护的身份卡

在一个新的 clean 应用里增加“我的身份”页。用户从工作台进入页面，看到服务端根据当前会话返回的用户名。未登录请求返回 401，只有内置普通角色的账号返回 403，获授权账号可读。示例只适用 Platform，不写业务表，不依赖 Notes。

## 1. 在应用根目录预览

按[创建自己的应用](development.md)创建独立练习项目，进入包含 `project.provenance.json` 的目录。已在新应用里就直接从这里开始。运行 `make install` 和 `make docs`，先审阅首次生成的文件，保存工作再开始练习。

```sh
git status --short
pnpm module:create accesscard 我的身份 "My identity"
```

默认只列出待创建和更新的源文件。第一个参数为 2–30 个小写英文字母，中文标题为 1–40 个汉字、英文字母、数字或空格，至少含一个汉字。英文标题以字母开头，最多 60 个字符，可含字母、数字、空格与短横线。两个标题均不留首尾空格。命令仅适用于新的、无同名模块的页面。遇到同名路由、契约、译文冲突或装配位置变化时，先阅读报错对应的文件，勿强行覆盖。

## 2. 写入并验证

```sh
pnpm module:create accesscard 我的身份 "My identity" --apply
make docs
make test
make build-web
git status --short
git diff
```

`git diff` 不包含未跟踪文件，按 status 列表另行审阅新文件。HTTP 测试用同一个普通账号验证初始拒绝、获得自定义角色后可读、移除该角色后重新登录再拒绝。若要单独重跑行为测试，在生成完成后执行以下命令。

```sh
go test ./internal/adapter/http -run 'TestAccesscardViewerAccess|TestAPIRoutesMatchContract' -count=1 -v
pnpm test packages/web-ui/src/modules/accesscard/registration.test.ts
```

## 3. 沿一次请求阅读改动

| 位置 | 应检查的事实 |
| --- | --- |
| `internal/modules/accesscard/module.go`、`internal/module/manifest.json`、`cmd/server/main.go` | 模块在实例打开前注册。页面 ID 为 accesscard，属于 user 工作台，权限点为 accesscard:read |
| `packages/contracts/openapi.json` | getAccesscardViewer 声明 GET /api/v1/accesscard/viewer、web-platform、会话与授权策略。DTO 和调用描述由生成器维护 |
| `internal/adapter/http/web.go`、`business_accesscard.go` | 受策略保护的真实路由，按会话确定主体。即使附加 username 参数也不能切换身份 |
| `packages/sdk/src/index.ts` | WebClient 暴露类型化方法，HttpTransport 调用已生成的 operation |
| `packages/web-ui/src/modules/accesscard/`、`modules/index.ts` | 模块登记标题、权限、顺序、图标。页面通过注入的客户端请求，文案从双语词典读取 |
| `packages/web-ui/src/routes.ts`、`router.tsx` | 前者汇入页面键，后者挂载懒加载组件。缺任一步都应由页面测试发现 |

## 4. 在真实实例确认

用 Playwright 的 Chromium 在隔离的 SQLite 实例上自动验证菜单、刷新、英文切换与桌面及 375px 视口。另启单机 Web，验证同一接口返回 404 和 NOT_FOUND。先完成上面的 Web 构建。

```sh
pnpm exec playwright install chromium
pnpm exec playwright test tests/e2e/accesscard.spec.ts
```

在练习项目运行 `make dev`，按[快速开始](index.md)选择 Platform 和隔离的 SQLite。首次安装的超管从**用户工作台**访问 `/accesscard`。检查用户名、刷新直达、语言切换及 375px 窄屏。已有实例若菜单经过定制，在菜单管理中确认页面节点、祖先可见性和工作台。

用仅有内置 user 角色的测试账号验证拒绝，再由超管为测试账号配置自定义角色，核对页面、祖先菜单、权限点和 API 授权，重新登录后应显示该账号自己的用户名。撤销权限后再验证拒绝。前端不可见不能代替 HTTP 拒绝测试。

权限定义的 `Assignable` 设为 false。设为 true 会将该权限纳入新安装的内置 user 默认授权范围，已有实例不会因此自动补授。额外的业务角色按产品需要配置。

## 5. 继续开发自己的模块

脚手架提供受控的只读接入示例。扩展为订单、工单等业务时，先定义数据所有者、读写权限、失败行为与存量数据兼容规则，再按[开发指南](development.md)增加领域、用例、仓储和业务测试。已有模块直接修改原实现。新增写操作单独定义权限并验证 CSRF、资源范围和事务。单机应用通过本地用例和 Wails 实现等效业务，不能把 Platform 身份接口直接开放给本地用户。
