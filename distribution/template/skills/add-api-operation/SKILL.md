---
name: add-api-operation
description: 新增或修改 OpenAPI、HTTP handler、权限点、数据范围、角色授权与 SDK 方法。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# add-api-operation

先确定 operation 的调用主体、允许的 profile、读写性质、对象归属。对照 packages/contracts/openapi.json 内同类 operation 与 internal/adapter/http/policy.go。

1. 声明唯一 operationId、输入、响应信封、错误及 x-unicore 的 profiles、access、identityRealm、权限、permissionMode、superAdmin 和 csrf。写请求核对 CSRF 与 Origin。运行 pnpm generate，审核生成差异。
2. 业务权限在模块 Permissions 登记 ID、Name、Group 和 Description，补英文。**Assignable 为 true 会在首次安装给内置 user 默认授权**，已有实例启动不会补给 user。默认保持 false，按需求显式分配自定义角色。菜单、动作、operation 授权分开核对，uiPage 不赋权。
3. 在 internal/adapter/http/web.go 的 mountWeb 接入受策略约束的路由。handler 核对 profile。Platform 会话接口用 require，单机本地能力沿用同类 local 策略，不要求平台登录。复用 decode、success、webError。沿用已认证主体及令牌范围，不能从请求参数或重新解析 Cookie 扩权。
4. 列表、总数、详情、导出、写入都按相同资源权限过滤。按本人、部门或业务关系选范围；写事务复核原对象、目标和当前权限，检查版本并审计。不得只靠按钮隐藏。
5. 在 packages/sdk/src/index.ts 用生成的 operation 调用。Platform 专属方法放 WebClient / HttpTransport，单机业务补 WailsTransport 并检查同一错误语义。

用 go test ./internal/adapter/http 验证路由双向匹配及真实请求。新增用例覆盖匿名、无授权、允许、跨主体、撤权及不适用形态；写入另测 CSRF 和冲突。再跑 pnpm typecheck 与 make test。
