// Author: yunnuo <ymz@ebox.vip>
// Description: Department console: hierarchy tree, selected department profile, direct-child table and guarded profile/status editing.
import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Folder, Network, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { AppError } from '@unicore/sdk';
import type { Bootstrap, Department, DepartmentSaveInput, WebClient } from '@unicore/sdk';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Alert, Badge, Button, ConfirmDialog, EmptyState, FormDrawer, FormGrid, Input, PageHeader, SimpleSelect, Switch, Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow, Textarea, useMessage } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { currentLocale, t, useLocale } from '../../i18n';
import { buildDepartmentTree, departmentEffectiveEnabled, findDepartmentNode, flattenDepartmentTree, invalidateAfter, useDepartmentsQuery, type DepartmentNode } from '../../queries';
import { usePermissions } from '../../permissions';
import { canAccess } from '../../routes';
import type { PageProps } from '../../router';
import { DepartmentLeaderIdentity, DepartmentLeaderPicker, legacyLeaderValue } from './department-leader';

export function AdminDepartmentsPage({ client, metadata }: PageProps) {
  if (!client.web) return null;
  return <DepartmentConsole web={client.web} metadata={metadata} />;
}

type DepartmentFormValues = {
  code: string;
  name: string;
  parent_id: string;
  leader_user_id: string;
  description: string;
  sort: number;
  enabled: boolean;
};

const profilePattern = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

const memberText = (count: number) => t('{{count}} 人', { count: count.toLocaleString(currentLocale()) });
const timeText = (value: number) => new Date(value * 1000).toLocaleString(currentLocale(), {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

function descendantIds(node: DepartmentNode | undefined): Set<string> {
  const blocked = new Set<string>();
  if (!node) return blocked;
  const walk = (current: DepartmentNode) => {
    blocked.add(current.id);
    for (const child of current.children) walk(child);
  };
  walk(node);
  return blocked;
}

function nextSort(items: readonly Department[], parentId: string) {
  return items
    .filter(item => (item.parent_id ?? '') === parentId)
    .reduce((maximum, item) => Math.max(maximum, item.sort), -1) + 1;
}

// The search keeps matching departments and their ancestors so the path stays
// readable, while branch collapses are ignored until the query is cleared.
function filterDepartmentTree(nodes: readonly DepartmentNode[], query: string): DepartmentNode[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...nodes];
  return nodes.flatMap(node => {
    const children = filterDepartmentTree(node.children, needle);
    const matches = node.name.toLowerCase().includes(needle) || node.code.toLowerCase().includes(needle);
    return matches || children.length ? [{ ...node, children }] : [];
  });
}

function visibleRows(nodes: readonly DepartmentNode[], forceOpen: boolean, collapsed: ReadonlySet<string>) {
  const rows: { node: DepartmentNode; depth: number }[] = [];
  const walk = (list: readonly DepartmentNode[], depth: number) => {
    for (const node of list) {
      rows.push({ node, depth });
      if (forceOpen || !collapsed.has(node.id)) walk(node.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return rows;
}

function DepartmentConsole({ web, metadata }: { web: WebClient; metadata: Bootstrap }) {
  useLocale();
  const message = useMessage();
  const cache = useQueryClient();
  const { can } = usePermissions(metadata);
  const canCreate = can('createDepartment');
  const canUpdate = can('updateDepartment');
  const canDelete = can('deleteDepartment');
  const canSelectLeader = metadata.current_user?.roles.includes('super_admin') || (metadata.current_user?.permissions.includes('departments:write') && metadata.current_user?.operation_ids?.includes('departmentLeaderOptions')) || false;
  const list = useDepartmentsQuery(web);
  const items = list.data?.items ?? [];
  const tree = useMemo(() => buildDepartmentTree(items), [items]);
  const effective = useMemo(() => departmentEffectiveEnabled(tree), [tree]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [treeQuery, setTreeQuery] = useState('');
  const [childQuery, setChildQuery] = useState('');
  const [creating, setCreating] = useState<{ parent: Department | null } | null>(null);
  const [editing, setEditing] = useState<Department | null>(null);
  const [removing, setRemoving] = useState<Department | null>(null);
  const [disabling, setDisabling] = useState<Department | null>(null);
  const selected = useMemo(() => (selectedId ? findDepartmentNode(tree, selectedId) : undefined) ?? tree[0], [selectedId, tree]);
  const selectedEffective = selected ? effective.get(selected.id) ?? selected.enabled : false;
  const visibleTree = useMemo(() => filterDepartmentTree(tree, treeQuery), [tree, treeQuery]);
  const searching = !!treeQuery.trim();
  const rows = useMemo(() => visibleRows(visibleTree, searching, collapsed), [visibleTree, searching, collapsed]);
  const visibleChildren = useMemo(() => {
    if (!selected) return [];
    const needle = childQuery.trim().toLowerCase();
    return selected.children.filter(child => !needle || child.name.toLowerCase().includes(needle) || child.code.toLowerCase().includes(needle));
  }, [selected, childQuery]);

  const refresh = () => void invalidateAfter(cache, 'departments');
  const create = useMutation({
    mutationFn: (input: DepartmentSaveInput) => web.createDepartment(input),
    onSuccess: created => {
      message.success(t('部门已创建'));
      setSelectedId(creating?.parent?.id ?? created.id);
      setCreating(null);
      refresh();
    },
  });
  const save = useMutation({
    mutationFn: ({ id, input }: { id: string; input: DepartmentSaveInput }) => web.updateDepartment(id, input),
    onSuccess: (_department, variables) => {
      message.success(t('部门已保存'));
      setEditing(null);
      setSelectedId(variables.id);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (department: Department) => web.deleteDepartment(department.id),
    onSuccess: (_department, department) => {
      message.success(t('部门已删除'));
      setRemoving(null);
      setSelectedId(current => (current === department.id ? null : current));
      refresh();
    },
    onError: error => {
      if (error instanceof AppError && error.code === 'DEPARTMENT_IN_USE') message.error(t('部门下仍有子部门或挂靠用户'));
      else message.error(t(error instanceof Error ? error.message : String(error)));
    },
  });
  const toggle = useMutation({
    // The switch writes the persisted profile back with only the status changed:
    // an omitted parent would be read as a root move, and omitted text fields
    // would keep the stored values.
    mutationFn: ({ department, enabled }: { department: Department; enabled: boolean }) => web.updateDepartment(department.id, {
      version: department.version,
      code: department.code,
      name: department.name,
      parent_id: department.parent_id,
      sort: department.sort,
      enabled,
      description: department.description,
    }),
    onSuccess: () => {
      message.success(t('部门状态已更新'));
      setDisabling(null);
      refresh();
    },
    onError: error => {
      setDisabling(null);
      message.error(t(error instanceof Error ? error.message : String(error)));
    },
  });

  const collapseAll = () => setCollapsed(new Set(flattenDepartmentTree(tree).map(({ department }) => department.id)));
  const editNode = (node: DepartmentNode) => setEditing(node);
  const removeNode = (node: DepartmentNode) => {
    if (node.children.length || node.member_count > 0) return;
    setRemoving(node);
  };
  const blockedFromDelete = (node: DepartmentNode) => node.children.length > 0 || node.member_count > 0;
  const selectedPath = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    let current: DepartmentNode | undefined = selected;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name);
      current = current.parent_id ? findDepartmentNode(tree, current.parent_id) : undefined;
    }
    return names;
  }, [selected, tree]);
  const parentName = selected?.parent_id ? findDepartmentNode(tree, selected.parent_id)?.name : undefined;

  return <div className="flex min-w-0 flex-col gap-6">
    <PageHeader title={t('部门管理')} description={t('维护部门层级、编码与成员归属，为角色的数据范围提供组织依据。')} />
    {list.isError && <Alert action={<Button variant="secondary" size="sm" onClick={() => void list.refetch()}>{t('重试')}</Button>}>{t(list.error.message)}</Alert>}
    {list.isPending
      ? <div className="rounded-lg border border-line bg-surface px-6 py-16 text-center text-sm text-muted" role="status">{t('正在加载部门…')}</div>
      : !tree.length
        ? <div className="rounded-lg border border-line bg-surface"><EmptyState icon={Network} title={t('还没有部门')}
            description={t('创建第一个部门，开始维护组织层级与成员归属。')}
            action={canCreate && <Button onClick={() => setCreating({ parent: null })}><Plus size={15} />{t('新增根部门')}</Button>} /></div>
        : <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] lg:items-start">
            <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface" aria-busy={list.isFetching}>
              <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
                <h2 className="text-sm font-semibold text-ink">{t('组织部门')}</h2>
                <div className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon" className="size-7" title={t('全部展开')} aria-label={t('全部展开')} onClick={() => setCollapsed(new Set())}><ChevronsUpDown size={14} /></Button>
                  <Button variant="ghost" size="icon" className="size-7" title={t('全部折叠')} aria-label={t('全部折叠')} onClick={collapseAll}><ChevronsDownUp size={14} /></Button>
                  {canCreate && <Button variant="ghost" size="icon" className="size-7" title={t('新增根部门')} aria-label={t('新增根部门')} onClick={() => setCreating({ parent: null })}><Plus size={15} /></Button>}
                </div>
              </div>
              <div className="px-3 pb-2 pt-3">
                <Input appearance="search" leadingIcon={<Search size={14} />} aria-label={t('搜索部门名称 / 编码')} placeholder={t('搜索部门名称 / 编码')}
                  value={treeQuery} onChange={event => setTreeQuery(event.target.value)} />
              </div>
              <div className="min-h-0 max-h-[32vh] overflow-y-auto px-2 pb-2 lg:max-h-[60vh]" aria-live="polite">
                {!rows.length
                  ? <EmptyState icon={Search} title={t('未找到匹配的部门')} description={t('尝试其他部门名称或编码。')} className="py-10" />
                  : <ul className="flex min-w-0 flex-col">
                      {rows.map(({ node, depth }) => {
                        const nodeEffective = effective.get(node.id) ?? node.enabled;
                        const isSelected = selected?.id === node.id;
                        const expanded = searching || !collapsed.has(node.id);
                        const hasChildren = node.children.length > 0;
                        const blockedDelete = hasChildren || node.member_count > 0;
                        return <li key={node.id} className="min-w-0">
                          <div className={cn('group flex items-center gap-1.5 rounded-md py-1 pe-1.5', isSelected ? 'bg-primary-soft' : 'hover:bg-surface-hover')}
                            style={{ paddingInlineStart: `${8 + depth * 16}px` }}>
                            {hasChildren
                              ? <Button variant="ghost" size="icon" className="size-5 shrink-0" aria-expanded={expanded}
                                  aria-label={expanded ? t('收起 {{name}}', { name: node.name }) : t('展开 {{name}}', { name: node.name })}
                                  onClick={() => setCollapsed(current => {
                                    const next = new Set(current);
                                    if (expanded) next.add(node.id); else next.delete(node.id);
                                    return next;
                                  })}>{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</Button>
                              : <span aria-hidden="true" className="size-5 shrink-0" />}
                            <Folder size={14} className={nodeEffective ? 'shrink-0 text-muted' : 'shrink-0 text-subtle'} aria-hidden="true" />
                            <button type="button" aria-current={isSelected || undefined}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
                              onClick={() => setSelectedId(node.id)}>
                              <span className={cn('truncate text-sm', nodeEffective ? 'text-ink' : 'text-muted')}>{node.name}</span>
                              {!nodeEffective && <Badge variant="subtle" className="shrink-0">{node.enabled ? t('上级已停用') : t('已停用')}</Badge>}
                            </button>
                            <span className={cn('shrink-0 text-2xs tabular-nums', isSelected ? 'text-accent' : 'text-muted')}>{memberText(node.member_count)}</span>
                            <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                              {canCreate && <Button variant="ghost" size="icon" className="size-6" title={nodeEffective ? t('新增下级部门') : t('部门已停用')}
                                aria-label={t('在 {{name}} 下新增下级部门', { name: node.name })} disabled={!nodeEffective || create.isPending}
                                onClick={event => { event.stopPropagation(); setCreating({ parent: node }); }}><Plus size={12} /></Button>}
                              {canUpdate && <Button variant="ghost" size="icon" className="size-6" title={t('编辑部门')}
                                aria-label={t('编辑 {{name}}', { name: node.name })} disabled={save.isPending}
                                onClick={event => { event.stopPropagation(); editNode(node); }}><Pencil size={12} /></Button>}
                              {canDelete && <Button variant="ghost" size="icon" className="size-6 text-danger" title={blockedDelete ? t('存在下级部门或成员，不可删除') : t('删除部门')}
                                aria-label={t('删除 {{name}}', { name: node.name })} disabled={blockedDelete || remove.isPending}
                                onClick={event => { event.stopPropagation(); removeNode(node); }}><Trash2 size={12} /></Button>}
                            </span>
                          </div>
                        </li>;
                      })}
                    </ul>}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-xs text-muted">
                <span>{t('部门总数')}</span><strong className="text-ink">{t('{{count}} 个', { count: (list.data?.total ?? items.length).toLocaleString(currentLocale()) })}</strong>
              </div>
            </section>
            <div className="flex min-w-0 flex-col gap-4">
              {selected && <>
                <section className="overflow-hidden rounded-lg border border-line bg-surface">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-lg font-medium leading-7 text-ink">{selected.name}</h2>
                        <Badge dot variant={selectedEffective ? 'success' : 'danger'}>{selectedEffective ? t('启用中') : t('已停用')}</Badge>
                      </div>
                      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                        <Building size={12} aria-hidden="true" /><span className="truncate">{selectedPath.join(' / ')}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canUpdate && <Button variant="secondary" size="sm" onClick={() => editNode(selected)}><Pencil size={13} />{t('编辑部门')}</Button>}
                      {canCreate && <Button size="sm" disabled={!selectedEffective || create.isPending}
                        title={selectedEffective ? undefined : t('部门已停用')} onClick={() => setCreating({ parent: selected })}>
                        <Plus size={14} />{t('新增下级')}</Button>}
                    </div>
                  </div>
                  <dl className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-4 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4">
                    <ProfileItem label={t('部门编码')}><span className="font-mono">{selected.code || '—'}</span></ProfileItem>
                    <ProfileItem label={t('负责人')}><DepartmentLeaderIdentity department={selected} /></ProfileItem>
                    <ProfileItem label={t('成员人数')}>
                      {can('listUsers') && canAccess('users', metadata) ? <a className="inline-flex items-center gap-1 text-accent hover:underline" href={`${metadata.admin_path || '/admin'}/users?department_id=${encodeURIComponent(selected.id)}&include_descendants=true`}><Users size={13} />{memberText(selected.member_count)}</a> : memberText(selected.member_count)}
                      <p className="mt-1 text-xs text-muted">{t('包含下级部门成员；名单按你的查看范围显示。')}</p>
                    </ProfileItem>
                    <ProfileItem label={t('显示排序')}>{selected.sort.toLocaleString(currentLocale())}</ProfileItem>
                    <ProfileItem label={t('上级部门')}>{parentName ?? t('顶级部门')}</ProfileItem>
                    <ProfileItem label={t('创建时间')}><time dateTime={new Date(selected.created_at * 1000).toISOString()} className="whitespace-nowrap">{timeText(selected.created_at)}</time></ProfileItem>
                    <ProfileItem label={t('部门备注')} className="sm:col-span-2 xl:col-span-4">{selected.description || '—'}</ProfileItem>
                  </dl>
                </section>
                <section className="overflow-hidden rounded-lg border border-line bg-surface">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                      <h2 className="text-sm font-semibold text-ink">{t('下级部门')}</h2>
                      <span className="text-xs text-muted">{t('{{count}} 个直属下级', { count: selected.children.length.toLocaleString(currentLocale()) })}</span>
                    </div>
                    <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                      <Input appearance="search" leadingIcon={<Search size={14} />} aria-label={t('筛选部门名称 / 编码')} placeholder={t('筛选部门名称 / 编码')}
                        value={childQuery} onChange={event => setChildQuery(event.target.value)} className="min-w-0 flex-1 sm:w-52 sm:flex-none" />
                      {canCreate && <Button size="sm" className="shrink-0" disabled={!selectedEffective || create.isPending}
                        title={selectedEffective ? undefined : t('部门已停用')} onClick={() => setCreating({ parent: selected })}><Plus size={14} />{t('新增下级部门')}</Button>}
                    </div>
                  </div>
                  <Table className="min-w-[36rem] [&_td]:px-2 [&_th]:px-2">
                    <TableHeader><TableRow>
                      <TableHead>{t('部门名称')}</TableHead><TableHead>{t('部门编码')}</TableHead><TableHead>{t('负责人')}</TableHead>
                      <TableHead>{t('成员数')}</TableHead><TableHead>{t('排序')}</TableHead><TableHead>{t('状态')}</TableHead>
                      <TableHead>{t('创建时间')}</TableHead><TableHead>{t('操作')}</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>
                      {visibleChildren.map(child => {
                        const childEffective = effective.get(child.id) ?? child.enabled;
                        const blocked = blockedFromDelete(child);
                        return <TableRow key={child.id}>
                          <TableCell><button type="button" className="flex min-w-0 items-center gap-1.5 text-start hover:text-accent" onClick={() => setSelectedId(child.id)}>
                            <Folder size={13} className="shrink-0 text-muted" aria-hidden="true" /><span className="truncate font-medium">{child.name}</span>
                          </button></TableCell>
                          <TableCell><span className="font-mono text-xs">{child.code}</span></TableCell>
                          <TableCell className="text-muted"><DepartmentLeaderIdentity department={child} /></TableCell>
                          <TableCell><span className="inline-flex items-center gap-1 whitespace-nowrap"><Users size={12} className="text-muted" aria-hidden="true" />{memberText(child.member_count)}</span></TableCell>
                          <TableCell className="tabular-nums">{child.sort}</TableCell>
                          <TableCell><div className="flex min-w-0 flex-col gap-1">
                            <Switch checked={child.enabled} disabled={!canUpdate || toggle.isPending}
                              aria-label={child.enabled ? t('点击停用 {{name}}', { name: child.name }) : t('点击启用 {{name}}', { name: child.name })}
                              onChange={next => {
                                if (!canUpdate) return;
                                if (next) toggle.mutate({ department: child, enabled: true });
                                else setDisabling(child);
                              }} />
                            {!childEffective && <span className="text-2xs text-muted">{child.enabled ? t('上级已停用') : t('已停用')}</span>}
                          </div></TableCell>
                          <TableCell><time dateTime={new Date(child.created_at * 1000).toISOString()} className="whitespace-nowrap text-muted">{timeText(child.created_at)}</time></TableCell>
                          <TableCell><div className="flex items-center gap-0.5">
                            <Button variant="ghost" size="icon" className="size-7" aria-label={t('查看 {{name}} 的下级部门', { name: child.name })}
                              title={t('查看下级部门')} onClick={() => setSelectedId(child.id)}><ChevronRight size={13} /></Button>
                            {canUpdate && <Button variant="ghost" size="icon" className="size-7" aria-label={t('编辑 {{name}}', { name: child.name })}
                              title={t('编辑部门')} onClick={() => editNode(child)}><Pencil size={13} /></Button>}
                            {canDelete && <Button variant="ghost" size="icon" className="size-7 text-danger" aria-label={t('删除 {{name}}', { name: child.name })}
                              title={blocked ? t('存在下级部门或成员，不可删除') : t('删除部门')} disabled={blocked || remove.isPending}
                              onClick={() => removeNode(child)}><Trash2 size={13} /></Button>}
                          </div></TableCell>
                        </TableRow>;
                      })}
                      {!visibleChildren.length && <TableEmpty colSpan={8}>
                        {childQuery.trim()
                          ? <span>{t('未找到匹配的下级部门')}</span>
                          : <div className="flex flex-col items-center gap-2 py-4">
                              <span>{t('暂无下级部门')}</span>
                              {canCreate && <Button variant="secondary" size="sm" disabled={!selectedEffective} onClick={() => setCreating({ parent: selected })}><Plus size={13} />{t('新增部门')}</Button>}
                            </div>}
                      </TableEmpty>}
                    </TableBody>
                  </Table>
                </section>
              </>}
            </div>
          </div>}
    {creating && <DepartmentEditor web={web} canSelectLeader={canSelectLeader} items={items} tree={tree} parent={creating.parent}
      onClose={() => setCreating(null)} onSubmit={async input => { await create.mutateAsync(input); }} />}
    {editing && <DepartmentEditor web={web} canSelectLeader={canSelectLeader} key={`${editing.id}:${editing.version}`} onReload={async () => {
      const fresh = (await list.refetch({ throwOnError: true })).data?.items.find(item => item.id === editing.id);
      if (!fresh) throw new Error(t('记录已不存在或不在可见范围内'));
      setEditing(fresh);
    }} items={items} tree={tree} department={editing}
      onClose={() => setEditing(null)} onSubmit={async input => { await save.mutateAsync({ id: editing.id, input }); }} />}
    {removing && <ConfirmDialog danger title={t('删除部门')}
      description={t('确定删除部门「{{name}}」？部门必须没有子部门和成员。删除不可恢复，并会使全站登录会话失效。', { name: removing.name })}
      confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={remove.isPending}
      onConfirm={() => remove.mutate(removing)} onCancel={() => setRemoving(null)} />}
    {disabling && <ConfirmDialog danger title={t('停用部门')}
      description={t('停用「{{name}}」及其下级将影响 {{count}} 位成员：无法登录，现有会话和令牌失效。涉及超管仅超管可操作，且必须保留可登录的本地密码超管。', { name: disabling.name, count: disabling.member_count })}
      confirmLabel={t('确认停用')} cancelLabel={t('取消')} pending={toggle.isPending}
      onConfirm={() => toggle.mutate({ department: disabling, enabled: false })} onCancel={() => setDisabling(null)} />}
  </div>;
}

function ProfileItem({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={cn('min-w-0', className)}>
    <dt className="text-xs font-medium text-muted">{label}</dt>
    <dd className="mt-1 min-w-0 break-words text-sm text-ink">{children}</dd>
  </div>;
}

function DepartmentEditor({ web, canSelectLeader, items, tree, parent, department, onClose, onSubmit, onReload }: {
  web: WebClient;
  canSelectLeader: boolean;
  items: readonly Department[];
  tree: readonly DepartmentNode[];
  parent?: Department | null;
  department?: Department;
  onClose: () => void;
  onSubmit: (input: DepartmentSaveInput) => Promise<void>;
  onReload?: () => Promise<void>;
}) {
  const locale = useLocale();
  const editing = !!department;
  const [conflicted, setConflicted] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [reloadError, setReloadError] = useState<Error | null>(null);
  const [reloading, setReloading] = useState(false);
  const [impact, setImpact] = useState<DepartmentSaveInput | null>(null);
  const [impactSaving, setImpactSaving] = useState(false);
  const saveInput = async (input: DepartmentSaveInput) => {
    if (impactSaving) return;
    setImpactSaving(true);
    try { await onSubmit(input); }
    catch (error) {
      if (error instanceof AppError && error.code === 'ENTITY_CONFLICT') setConflicted(true);
      if (error instanceof AppError && error.code === 'DEPARTMENT_LEADER_INVALID') {
        form.setError('leader_user_id', { type: 'server', message: t('负责人账号不存在或已停用，请重新选择。') });
        form.setFocus('leader_user_id');
      } else form.applyServerError(error);
      setImpact(null);
    } finally { setImpactSaving(false); }
  };
  const parentId = department?.parent_id ?? parent?.id ?? '';
  const nextSortValue = nextSort(items, parentId);
  const blockedParents = useMemo(() => descendantIds(department ? findDepartmentNode(tree, department.id) : undefined), [department, tree]);
  const currentParent = department?.parent_id ?? '';
  const effective = useMemo(() => departmentEffectiveEnabled(tree), [tree]);
  const parentOptions = useMemo(() => flattenDepartmentTree(tree)
    .filter(({ department: item }) => !blockedParents.has(item.id))
    .map(({ department: item, depth }) => {
      const disabled = !(effective.get(item.id) ?? item.enabled) && item.id !== currentParent;
      return { value: item.id, label: `${'\u3000'.repeat(depth)}${item.name}${disabled ? `（${t('已停用')}）` : ''}`, disabled };
    }), [tree, blockedParents, currentParent, effective, locale]);
  const form = useAppForm<DepartmentFormValues>({
    schema: 'DepartmentSaveInput',
    defaultValues: {
      code: department?.code ?? '',
      name: department?.name ?? '',
      parent_id: parentId,
      leader_user_id: department?.leader_user_id ?? (department?.leader_name ? legacyLeaderValue : ''),
      description: department?.description ?? '',
      sort: department?.sort ?? nextSortValue,
      enabled: department?.enabled ?? true,
    },
    onSubmit: async values => {
      const name = values.name.trim();
      const code = values.code.trim().toUpperCase();
      const destination = values.parent_id || '';
      if (!name) {
        form.setError('name', { type: 'manual', message: t('请输入部门名称') });
        form.setFocus('name');
        return;
      }
      if (!code) {
        form.setError('code', { type: 'manual', message: t('请输入部门编码') });
        form.setFocus('code');
        return;
      }
      if (!profilePattern.test(code)) {
        form.setError('code', { type: 'manual', message: t('部门编码仅支持字母、数字、中划线与下划线。') });
        form.setFocus('code');
        return;
      }
      const siblings = items.filter(item => (item.parent_id ?? '') === destination && item.id !== department?.id);
      if (siblings.some(item => item.name.trim() === name)) {
        form.setError('name', { type: 'manual', message: t('同级部门名称已存在') });
        form.setFocus('name');
        return;
      }
      if (siblings.some(item => item.code.toUpperCase() === code)) {
        form.setError('code', { type: 'manual', message: t('同级部门编码已存在，请更换后重试') });
        form.setFocus('code');
        return;
      }
      try {
        const input: DepartmentSaveInput = {
          ...(department ? { version: department.version } : {}),
          code,
          name,
          parent_id: destination || undefined,
          sort: Number(values.sort),
          enabled: values.enabled,
          ...(canSelectLeader && values.leader_user_id !== legacyLeaderValue ? { leader_user_id: values.leader_user_id } : {}),
          description: values.description.trim(),
        };
        if (department && ((department.enabled && !values.enabled) || (department.parent_id ?? '') !== destination)) setImpact(input);
        else await saveInput(input);
      } catch (error) {
        if (error instanceof AppError && error.code === 'DEPARTMENT_CODE_CONFLICT') {
          form.setError('code', { type: 'server', message: t('同级部门编码已存在，请更换后重试') });
          form.setFocus('code');
          return;
        }
        form.applyServerError(error);
      }
    },
  });
  const title = editing ? t('编辑部门') : parent ? t('新增下级部门') : t('新增根部门');
  const description = editing
    ? t('调整部门的编码、负责人、备注与状态；上级部门变更会同步校验层级循环。')
    : parent ? t('在「{{name}}」下创建下级部门。', { name: parent.name }) : t('创建一个顶级部门。');
  return <FormDrawer title={title} description={description} pending={form.formState.isSubmitting || impactSaving} onClose={onClose}>
    <AppForm form={form} layout="panel">
      <AppFormBody>
        {conflicted && <Alert variant="danger" action={<Button variant="secondary" onClick={() => setConfirmReload(true)}>{t('重新读取')}</Button>}>{t('记录已被其他人修改，草稿仍保留。请重新读取最新内容后再确认，不能直接覆盖。')}</Alert>}
        {reloadError && <Alert variant="danger">{t(reloadError.message)}</Alert>}
        {confirmReload && <ConfirmDialog title={t('重新读取')} description={t('重新读取会丢弃当前草稿，是否继续？')} confirmLabel={t('重新读取')} cancelLabel={t('取消')} pending={reloading} onCancel={() => setConfirmReload(false)} onConfirm={async () => {
          setReloading(true); setReloadError(null);
          try { await onReload?.(); }
          catch (error) { setReloadError(error as Error); }
          finally { setReloading(false); setConfirmReload(false); }
        }} />}
        {impact && <ConfirmDialog danger title={t('确认部门变更')} description={impact.enabled === false && department?.enabled
          ? t('停用「{{name}}」及其下级将影响 {{count}} 位成员：无法登录，现有会话和令牌失效。涉及超管仅超管可操作，且必须保留可登录的本地密码超管。', { name: department.name, count: department.member_count })
          : t('调整部门层级会改变相关角色的数据范围，并使全站登录会话失效。请确认成员与超管的归属。')}
          confirmLabel={t('确认保存')} cancelLabel={t('返回编辑')} pending={impactSaving} onCancel={() => setImpact(null)} onConfirm={() => void saveInput(impact)} />}
        {editing
          ? <AppControllerField name="parent_id" label={t('上级部门')} hint={t('不能选择本部门或其下级部门作为上级；停用部门不可作为上级。移动部门会使全站登录会话失效。')}>{field =>
              <SimpleSelect {...field} aria-label={t('上级部门')} value={String(field.value ?? '')} onChange={field.onChange}
                options={[{ value: '', label: t('作为根部门') }, ...parentOptions]} />}
            </AppControllerField>
          : <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">{t('上级部门')}</span>
              <Input readOnly disabled value={parent?.name ?? t('（顶级部门）')} aria-label={t('上级部门')} />
            </div>}
        <FormGrid columns={2}>
          <AppField name="name" label={t('部门名称')}><Input maxLength={64} autoComplete="off" placeholder={t('例如：BMC 开发部')} /></AppField>
          <AppField name="code" label={t('部门编码')} hint={t('仅支持字母、数字、中划线与下划线，且不可与同级部门重复。')}
            onFieldChange={event => form.setValue('code', event.target.value.toUpperCase(), { shouldDirty: true })}>
            <Input maxLength={64} autoComplete="off" className="font-mono" placeholder={t('例如：RD-BMC')} />
          </AppField>
          <AppControllerField name="leader_user_id" label={t('负责人')} hint={t('可选本部门或其他部门的启用账号；选择负责人不会授予权限。')}>
            {field => <DepartmentLeaderPicker web={web} field={field} department={department} enabled={canSelectLeader} />}
          </AppControllerField>
          <AppField name="sort" label={t('显示排序')} hint={t('数值越小越靠前。')} rules={{ valueAsNumber: true }}>
            <Input type="number" min={0} max={2147483647} step={1} />
          </AppField>
        </FormGrid>
        <AppField name="description" label={t('备注描述')}><Textarea maxLength={500} rows={3} placeholder={t('部门职责、分工范围等补充说明（可选）')} /></AppField>
        <AppControllerField name="enabled" label={t('部门状态')} hint={t('停用后该部门及其下级部门的成员将无法登录系统，部门不在选择器中展示。')}>
          {field => <Switch aria-label={t('部门状态')} checked={!!field.value} onChange={field.onChange} />}
        </AppControllerField>
      </AppFormBody>
      <AppFormFooter>
        <Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button>
        <Button type="submit" disabled={conflicted} pending={form.formState.isSubmitting}>{editing ? t('保存') : t('创建')}</Button>
      </AppFormFooter>
    </AppForm>
  </FormDrawer>;
}
