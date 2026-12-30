---
name: db-migration
description: 新增业务表、索引或字段，处理历史数据兼容、升级、恢复和迁移验收。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# db-migration

检查 migrations/catalog.json、migrations/runner 和当前应用的历史 SQL，先确定已有部署版本、数据规模、可停机窗口与恢复目标。CLI 无自身持久化。

1. 为业务在 migrations/modules 下按模块键和 sqlite、postgres、mysql 分目录追加编号 SQL。catalog 登记 module.<slug>、depends_on、版本和文件，加入适用 profile。Standalone 两载体等效。不要删改框架命名空间或任何已交付 SQL 字节。
2. 明确存量记录的默认值、回填、唯一性、索引及跨版本读写边界。运行 pnpm generate:migrations、pnpm check:migrations，再 make docs。不要手填校验和或改账本。
3. 只在获准的隔离实例验证空库、带数据前一版升级、重启再读、失败拒绝和备份恢复。MySQL DDL 可能单独提交；异常后检查真实结构和账本，不能猜测成功或自动重置。
4. 按[备份恢复](../../../docs/product/backup.md)准备匹配的数据库、文件、配置和密钥快照。指纹变化走人工升级，不能假定旧二进制可回退。逐方言报告实测和缺口，缺外部库不能用 SQLite 替代。
