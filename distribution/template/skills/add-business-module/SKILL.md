---
name: add-business-module
description: 在应用中新建或扩展跨层业务模块，连接注册清单、组合根、HTTP 或 Wails 和前端。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# add-business-module

先搜 internal/module/manifest.json、internal/module/module.go 和现有业务目录，用模块键核对所有注册位置。

- 新建 Platform 用户工作台的只读起点时，按[第一个功能](../../../docs/product/first-feature.md)预览脚手架。它只返回当前账号，业务数据、写入、持久化与授权测试须按需求实现。已有模块、单机与 CLI 不套用该示例。需求不涉及身份卡时，不把示例页面和账号接口留在产品中。
- 业务放 `internal` 下的 `modules/<slug>` 独立目录。domain 只表达规则，usecase 通过接口编排，storage 实现仓储，依赖向内。描述符与 manifest 的 slug、edition 对齐，启用时在 cmd/server/main.go 加载配置和打开实例之前注册。注册不会自动生成业务表或挂载 HTTP。
- 按需读取 add-api-operation、db-migration、add-business-page。后端登记的页面 ID、Surfaces、Permission 与前端一致；只做 API 时不要顺带增加菜单。手动接入须检验真实组合根，测试里注册成功不能证明启动已注册。
- Standalone 在 cmd/desktop/main.go 打开本地实例前注册，原生经 internal/adapter/desktop/bridge.go 和 WailsTransport 调用同一用例。Web 使用相应 HTTP 适配器。桌面不引入平台身份或 HTTP 服务。

运行 make docs、make test 和目标构建。启动目标实例核对权限目录、用户入口和不可达形态；对每个新业务规则补成功与失败测试。
