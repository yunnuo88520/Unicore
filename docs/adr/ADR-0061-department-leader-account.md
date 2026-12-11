<!-- Author: yunnuo <ymz@ebox.vip> -->
# ADR-0061：部门负责人账号关联与最小候选目录

状态：接受 · 日期：2026-12-11 · 作者：yunnuo / ymz@ebox.vip

决定：按维护者确认，将 Platform 部门负责人从纯姓名录入改为可选的单账号关联，修订 ADR-0058 的负责人部分。岗位目录和部门归属规则不变。

## 功能声明：department-leader 部门负责人

- 功能领域与归属层：身份治理，产品功能；部门管理员维护组织职责。
- Platform：部门治理页已实现，沿用 departments:read/write；不属于 superAdmin 保留集。
- Standalone：两载体均不装配组织治理；仅同步共享 platform schema，没有载体差异。
- CLI：不装配身份、UI 或持久化。
- 持久化：platform@7 在 unicore_departments 追加可空 leader_user_id，引用统一账号；三方言迁移。保留原 leader_name 兼容旧姓名，不根据姓名自动匹配。
- 契约：Department/DepartmentSaveInput 增加 leader_user_id；Department.leader 提供最小身份；新增 departmentLeaderOptions（GET /admin/departments/leader-options），以及 DEPARTMENT_LEADER_INVALID。
- 呈现：沿用部门页、FormDrawer、共享 Combobox 与账号头像标识；无新菜单或仪表盘。中英双语、375px、键盘、加载/空/错误/重试/分页状态均由同一入口提供。
- 运行依赖：仅现有平台身份库，无新增外部服务；不开放 Standalone 访问。
- 与既有能力关联：沿用版本 CAS、事务内主体复核和组织审计；选择负责人不修改账号部门、角色、数据范围或会话。
- 待决策事项：无；账号关联按本轮维护者指令实施，不引入 HR 任职或岗位部门所有权。

## 引用和兼容语义

新选择保存稳定账号 ID，跨部门或无部门账号均可担任负责人。同一账号可负责多个部门；不强制作为本部门成员，不产生权限。仅 status=active 的账号可新分配，候选加载后保存前的停用在安装锁事务内重新检查。现有负责人被停用后保留关联、显示状态，允许无关编辑或清空，不自动转移组织职责。

省略 leader_user_id 保留当前关联/旧姓名；空字符串显式清空两者；非空值建立或替换关联，并清空存储的旧姓名。leader_name 请求仅用于旧客户端兼容，对已关联账号不生效；响应按当前账号昵称（回退用户名）实时投影。账号资料改名不改变部门版本。旧姓名明确标记“未关联账号”，不自动按重名绑定。账号物理删除的外键置空，不留下历史名字冒充当前负责人；当前平台仍无新增的账号删除入口。

创建/编辑继续使用 departments:write，列表使用 departments:read；部门 version CAS 防止旧草稿覆盖新的负责人。审计在同一事务记录 leader_user_id，不复制账号联系方式。名称与账号状态投影仅用于组织展示，不能视为登录资格或授权证明。

## 候选目录权限

候选接口是组织治理的全局最小目录，要求 departments:write + departmentLeaderOptions operation grant，支持用户名/昵称搜索与每页 20 个的有界分页。它只返回 id、username、display_name、status，不返回邮箱、电话、角色、凭据分类、MFA 或安全资料；不依赖 users:read，也不扩大完整账号列表的数据范围。候选仅按账号状态筛选，负责人职责不以本人部门的登录状态为前提。

不自动向旧角色补 operation 授权；没有候选接口授权时编辑器保留负责人只读，并省略提交该字段。授权目录可显式勾选；部门浏览不请求候选接口，只有打开可用选择器才加载。头像标识沿用账号列表的首字回退，不增加私有头像文件的下载授权。

## 迁移和恢复

三个 UI profile 按 Catalog 同步 platform@7，CLI 仍无迁移成员。@6 的每个旧行新增 NULL 引用，姓名、层级、成员、版本原样保留；旧 SQL 原字节不变。所有新选择与账号引用均按参数绑定，不以名称持久化身份。

追加 ALTER 不能盲目重试，尤其 MySQL DDL 可能在账本登记前已提交。失败停止业务，用升级前匹配版本的完整快照恢复到新目录/空专用库，再验证升级；不得补账本或只回退二进制。Catalog 指纹变化的部署和备份规则沿用数据库迁移规范，不在本任务执行生产升级。
