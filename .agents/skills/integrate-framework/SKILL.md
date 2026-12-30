---
name: integrate-framework
description: 接入设置、配置、文件、通知、定时任务、字典或已有框架能力，避免重复实现。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# integrate-framework

从[扩展点表](../../../docs/product/development.md#框架内置能力与扩展点速查)按需查一种能力，核对描述符、装配位置和消费端三处。业务用例只依赖自己的 port。

- 启动参数用 ConfigSection，运行时实例设置用 Settings 登记 SettingDefinition，提供双语字段、校验和敏感值保护。见[配置](../../../docs/product/configuration.md)。Standalone 不提供平台实例设置页。
- 文件用 [文件服务](../../../docs/product/storage.md)。对象只存 file_id，新业务先定义自己的用途、引用检查与授权，不冒用头像用途。验证所有权、跨用户拒绝、删除保护及失败清理。
- 站内信与外部投递按[通知接入](../../../docs/product/notifications.md)注册 NotificationTypes 或 NotificationEvents，复用事务与提交后广播。仅在发布方明确约定时把 source_id 用作业务键，跳转后仍要鉴权。
- 定时任务注册 Executors，核对 Platform 调度器，验证幂等、重试和停止。字典只在 Platform 使用，跨载体自有枚举另行建模。

检查目标形态与不支持形态，验证成功、未配置、无权限、失败恢复。只用隔离数据和测试通道，不向真实收件人投递。
