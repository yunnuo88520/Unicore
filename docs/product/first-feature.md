<!-- Author: yunnuo <ymz@ebox.vip> -->
# 第一个功能：给笔记增加标签

这是基于可选笔记 demo 的开发练习；若已裁剪笔记，可跳过本教程直接接入自己的业务。完成后，你可以在新建/编辑笔记的弹窗填写一个最多 32 字符的标签，保存、刷新或重启后仍能看到；已有笔记的标签为空。本文在自己的派生项目上完成一次契约、数据库、共享业务、Web/桌面界面和验证的修改。

## 准备一个自己的项目

准备 [使用指南](index.md) 要求的工具，在框架源码目录创建一个新的练习项目：

```sh
pnpm create:project --directory ../notes-lab --name 'Notes Lab' --slug notes-lab --module example.com/notes-lab --bundle com.example.noteslab
cd ../notes-lab
make install
make dev
```

用 Platform + SQLite 完成安装，创建一条“修改前”的笔记，记住内容。停止两个开发进程，再做下列修改；保留练习项目的数据目录。练习也适用于 Standalone 两载体，CLI 不装配笔记或数据库。不会增加账号、文件服务或新的权限点，继续复用 notes:create/update/delete 与服务端 owner 校验。

## 应用可运行示例

示例程序只修改新派生项目，拒绝直接修改上游 Unicore、重复应用或覆盖已有笔记追加迁移。先提交/保存自己的改动，然后在派生项目中运行：

```sh
node examples/notes-tag/apply.mjs .
pnpm generate
pnpm generate:migrations
gofmt -w internal/modules/notes
# 查看全部变更，包括新文件
git status --short
git diff
```

这是可阅读、可替换的教程辅助程序，不是框架运行时依赖。你也可以按以下步骤手工实现；完整修改在 examples/notes-tag/apply.mjs，程序会先检查所有源码定位点，再写文件。示例不改旧 version=1 SQL，不连接或修改数据库；下次正常启动才由迁移执行器应用 version=2。

## 1. 从契约开始

在 packages/contracts/openapi.json 的 NoteInput、NoteUpdate、NoteEntry.properties 增加同一个字段：

```json
"tag": {
  "type": "string",
  "maxLength": 32,
  "x-go-value": true,
  "description": "Optional single note tag; empty means no tag."
}
```

不把 tag 加入 required，允许旧调用者省略。x-go-value 使 Go 使用空字符串零值，TypeScript 保持可选字段。运行 pnpm generate，让 Go/TS DTO、校验规则和接口参考一起更新；SDK 已复用生成 DTO，不需要手工加另一份请求模型。原来的路径和 x-unicore 权限策略不变。

## 2. 追加自己的数据库迁移

为 module.notes 的 sqlite、postgres、mysql 各新增 0002_tag.sql，并在 migrations/catalog.json 的该命名空间追加 version=2 与三个文件路径：

```sql
-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: optional note tag; Web database profiles and SQLite desktop.
-- Compatibility: append-only module.notes@2; existing notes receive an empty tag.
-- Recovery: restore a matching pre-upgrade DB/data/key/binary snapshot; no down SQL.
ALTER TABLE unicore_example_notes ADD COLUMN tag VARCHAR(32) NOT NULL DEFAULT '';
```

运行 pnpm generate:migrations，检查 metadata.gen.json 中 module.notes 变成 2。旧 core/platform 版本与 checksum 不应改变。SQLite 的 VARCHAR 不限制实际字符数，后端校验仍然必须存在。MySQL 的 ALTER 可能隐式提交，失败恢复使用升级前完整快照，不删账本重试；[迁移规范](development.md#数据库迁移与文件) 说明各方言边界。

## 3. 连接领域、用例与仓储

在 internal/modules/notes/domain/note.go 给 Note 增加 Tag，并用 utf8.RuneCountInString 校验长度；空标签合法。在 usecase/notes.go 的 validate 中调用它，Update 转成 NoteInput 时也传 Tag，确保 HTTP 和 Wails 都不能绕过校验。

在 storage/notessql/repository.go 把 tag 加入 columns 的末尾，同时补齐 scan、领域到 DTO 映射、Create 的 INSERT 参数与 Update 的 SET 参数。占位符数量必须与参数一一匹配。标签变化只在审计详情记录字段名 tag，不记录用户内容。

保留 scope_key、deleted_at 和 version 条件：本人的可编辑笔记更新标签后版本递增；过期版本仍返回冲突，普通用户不能借新字段编辑他人资源。不要把 owner 加到请求 DTO，也不要在 usecase 引入 SQL 或身份模块。

## 4. 复用共享界面并同时提供双语

在 packages/web-ui/src/modules/notes/notes.tsx 的 NoteValues 增加 tag，defaultValues 使用 note?.tag ?? ''，提交继续走现有 AppClient。编辑器使用现成表单：

```tsx
<AppField name="tag" label={t('笔记标签')}>
  <Input maxLength={32} />
</AppField>
```

卡片中有标签时用 Badge 显示 note.tag。packages/web-ui/src/locales/en.json 同时登记“笔记标签”对应 Note tag；不翻译用户填写的标签。页面已有 useLocale，继续复用 WorkspaceLayout、表单验证和消息组件，无需增加侧栏或新路由。Web 与桌面共用此页面。

## 5. 检查结果并体验带数据升级

```sh
go test ./internal/modules/notes/... -run TestTutorialTag -count=1
pnpm typecheck
pnpm check:i18n
make docs
make test
make build-web build-cli build-ops
```

示例新增的 tag_example_test.go 验证保存/读取、更新、32 字符限制、过期版本和跨 owner 拒绝。全量测试继续覆盖原有功能；改动测试夹具时不能削弱原断言。真实三方言与原生桌面仍需按自己的发行目标验证，SQLite 单测不能代表其他系统。

重新启动前面的开发命令。先看“修改前”的笔记：正文保留、标签为空；编辑成 learning，保存、刷新、重启后应仍为 learning；切换英文确认显示 Note tag。用两窗口编辑同一条笔记确认旧版本写入被拒绝。授权角色、双视口与附件规则继续沿用 [笔记样板](development.md)。

真实产品升级前停服并 [备份](backup.md)，在隔离副本走一遍上述旧数据到新列流程。此例追加迁移会改变 Catalog 指纹，因此 OTA 自动安装拒绝这个版本是预期行为；人工部署后启动 runner 应用缺失尾部。回退必须恢复旧快照和旧程序，不能只删除 tag 字段或换旧二进制。

完成后为自己的产品更新功能清单、支持范围与变更记录。更大模块沿用 [应用开发指南](development.md)，框架合并与冲突处理见 [跟进上游](framework-upgrade.md)。

## 进阶：新建一个业务列表页

上面的练习修改了现有页面；当业务需要**独立的新页面**时，前端装配走固定路径（契约与后端步骤与上文第 1–3 步相同，先在 openapi.json 声明 list 操作并 `pnpm generate`）。假设已为标签生成 `listNoteTags`，按 [前端页面装配基础](frontend-foundations.md) 装配：

1. 在 `packages/web-ui/src/modules/notes/index.ts` 登记路由（notes 模块已在 `routes.ts` 汇入，新路由随模块自动生效；后端模块的 `NavigationPage` 用相同 ID 与 `Surfaces: ['user']`）：

```ts
const routes = defineMessages({
  // …既有 notes / note-management …
  'note-tags': { label: '笔记标签', title: '笔记标签', description: '查看各标签及笔记数量。', permission: 'notes:access', icon: NotebookPen, database: true, local: true },
});
```

2. 新建页面文件，列表页一律用 `ListPageShell`，不手写表格、工具栏或分页：

```tsx
// Author: yunnuo <ymz@ebox.vip>
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { Tags } from 'lucide-react';
import { DataTable, DataTablePagination } from '../../components/data-table';
import { ListPageShell } from '../../components/page-shells';
import { t } from '../../i18n';
import type { PageProps } from '../../router';

const features = tableFeatures({ rowPaginationFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, NoteTagEntry>();
const columns = helper.columns([
  helper.accessor('name', { header: () => t('标签名'), cell: info => <span className="font-medium">{info.getValue()}</span> }),
  helper.accessor('note_count', { header: () => t('笔记数') }),
]);

export default function NoteTagsPage({ client }: PageProps) {
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
  const list = useQuery({ queryKey: ['note-tags', search, pagination],
    queryFn: () => client.web!.listNoteTags({ search: search.trim(), page: pagination.pageIndex + 1, page_size: pagination.pageSize }),
    enabled: !!client.web, placeholderData: keepPreviousData });
  const table = useTable({ features, columns, data: list.data?.items ?? [], getRowId: row => row.id,
    state: { pagination }, onPaginationChange: setPagination, manualPagination: true,
    pageCount: list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1 });
  return <ListPageShell
    title={t('笔记标签')} description={t('查看各标签及笔记数量。')}
    toolbar={{ search: { label: t('搜索标签'), placeholder: t('搜索'), value: search, maxLength: 64,
      onChange: value => { setSearch(value); setPagination(current => ({ ...current, pageIndex: 0 })); } } }}
    table={{ table, pending: list.isPending, busy: list.isFetching, error: list.error,
      onRetry: () => void list.refetch(), empty: { icon: Tags, title: t('没有匹配的标签') } }}
    pagination={{ table, total: list.data?.total ?? 0, disabled: list.isFetching }} />;
}
```

3. 在 `packages/web-ui/src/locales/en.json` 登记 `"笔记标签": "Note tags"`、`"标签名": "Tag"`、`"笔记数": "Notes"`、`"搜索标签": "Search tags"`、`"没有匹配的标签": "No matching tags"`；组件行为细节见 [UI 组件](ui-components.md)。
4. 验证：`pnpm typecheck`、`pnpm check:i18n`、`make docs`、`make test`；带数据的 375px 视口检查无横向溢出。Web 与桌面无需任何额外适配——载体差异由共享层处理。
