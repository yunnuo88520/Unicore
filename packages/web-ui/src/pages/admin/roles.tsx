// Author: yunnuo <ymz@ebox.vip>
// Description: Editable role console: catalog metadata/status, member counts, data-scope column, guarded deletion and separate profile/authorization drawers.
import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { Copy, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { Bootstrap, PermissionDefinition, Role, RoleList, RoleSaveInput, WebClient } from '@unicore/sdk';
import { currentLocale, t, useLocale } from '../../i18n';
import { invalidateAfter } from '../../queries';
import { usePermissions } from '../../permissions';
import { canAccess } from '../../routes';
import { roleDisplayLabel } from '../../role-display';
import { Badge, Button, ConfirmDialog, SimpleSelect, Switch, useMessage } from '@unicore/ui';
import { ListPageShell } from '../../components/page-shells';
import { useDataTableSelection } from '../../components/data-table';
import { BulkActionDialog } from '../../components/bulk-action-dialog';
import { RoleEditor, dataScopeText } from './role-editor';
import type { PageProps } from '../../router';

const features = tableFeatures({ rowPaginationFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, Role>();
const EMPTY_ROLES: Role[] = [];
const EMPTY_PERMISSIONS: PermissionDefinition[] = [];
const timeText = (seconds: number) => new Date(seconds * 1000).toLocaleString(currentLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

type EditorTarget = { mode: 'new' | 'edit' | 'copy' | 'authorize'; role?: Role };
type StatusFilter = 'all' | 'enabled' | 'disabled';

type RolesTableMeta = {
  usersPath: string;
  canMembers: boolean;
  canWrite: boolean;
  pending: boolean;
  onEdit: (role: Role) => void;
  onAuthorize: (role: Role) => void;
  onCopy: (role: Role) => void;
  onRemove: (role: Role) => void;
  onToggleStatus: (role: Role) => void;
};

// Status toggles use the same version-CAS update as the editor. The complete
// stored payload keeps grants untouched; a stale list version returns a
// conflict instead of silently overwriting another administrator's edit.
function roleSaveInput(role: Role, enabled: boolean): RoleSaveInput {
  return {
    name: role.name,
    code: role.code,
    description: role.description,
    sort: role.sort,
    enabled,
    version: role.version,
    permissions: role.permissions,
    data_scope: role.data_scope,
    department_ids: role.data_scope === 'custom' ? role.department_ids : [],
    menu_ids: role.menu_ids,
    action_ids: role.action_ids,
    operation_ids: role.operation_ids,
  };
}

const columns = helper.columns([
  helper.display({
    id: 'role',
    header: () => t('角色'),
    cell: info => {
      const role = info.row.original;
      return <span className="flex min-w-0 flex-col">
        <strong className="truncate font-medium text-ink">{roleDisplayLabel(role)}</strong>
        <code className="truncate font-mono text-sm text-muted">{role.code || role.id}</code>
      </span>;
    },
  }),
  helper.accessor('builtin', {
    header: () => t('类型'),
    cell: info => info.getValue() ? <Badge size="md" variant="primary">{t('内置')}</Badge> : <Badge size="md" variant="subtle">{t('自定义')}</Badge>,
  }),
  helper.accessor('enabled', {
    header: () => t('状态'),
    cell: info => {
      const role = info.row.original;
      const meta = info.table.options.meta as RolesTableMeta;
      return <Switch aria-label={t(role.enabled ? '点击停用角色 {{name}}' : '点击启用角色 {{name}}', { name: roleDisplayLabel(role) })}
        checked={role.enabled} disabled={meta.pending || role.builtin || !meta.canWrite} showStateText={false} onChange={() => meta.onToggleStatus(role)} />;
    },
  }),
  helper.accessor('permissions', {
    header: () => t('权限数'),
    cell: info => <span className="tabular-nums">{info.getValue().length}</span>,
  }),
  helper.accessor('data_scope', {
    header: () => t('数据范围'),
    cell: info => <Badge size="md" variant="subtle">{dataScopeText(info.row.original)}</Badge>,
  }),
  helper.accessor('user_count', {
    header: () => t('成员数'),
    cell: info => (info.table.options.meta as RolesTableMeta).canMembers
      ? <a className="text-accent underline-offset-4 hover:underline" href={`${(info.table.options.meta as RolesTableMeta).usersPath}?role_id=${encodeURIComponent(info.row.original.id)}`}>{info.getValue()}</a>
      : <span className="tabular-nums">{info.getValue()}</span>,
  }),
  helper.accessor('created_at', {
    header: () => t('创建时间'),
    cell: info => <time className="whitespace-nowrap text-muted">{info.getValue() ? timeText(info.getValue()) : '—'}</time>,
  }),
  helper.display({
    id: 'actions',
    header: () => t('操作'),
    cell: info => {
      const role = info.row.original;
      const meta = info.table.options.meta as RolesTableMeta;
      // super_admin is immutable server-side; the builtin user role cannot be deleted but can be duplicated.
      if (role.id === 'super_admin' || !meta.canWrite) return null;
      return <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label={t('编辑角色 {{name}}', { name: roleDisplayLabel(role) })} onClick={() => meta.onEdit(role)}><Pencil size={14} /></Button>
        <Button variant="ghost" size="icon" aria-label={t('分配权限 {{name}}', { name: roleDisplayLabel(role) })} title={t('分配权限')} onClick={() => meta.onAuthorize(role)}><ShieldCheck size={14} /></Button>
        <Button variant="ghost" size="icon" aria-label={t('复制角色 {{name}}', { name: roleDisplayLabel(role) })} onClick={() => meta.onCopy(role)}><Copy size={14} /></Button>
        {!role.builtin && <Button variant="ghost" size="icon" disabled={role.user_count > 0} title={role.user_count > 0 ? t('请先在成员名单中移除或替换该角色，再删除角色。') : undefined} aria-label={t('删除角色 {{name}}', { name: roleDisplayLabel(role) })} onClick={() => meta.onRemove(role)}><Trash2 size={14} /></Button>}
      </div>;
    },
  }),
]);

export function AdminRolesPage({ client, metadata }: PageProps) {
  if (!client.web) return null;
  return <RolePanel web={client.web} metadata={metadata} />;
}

function RolePanel({ web, metadata }: { web: WebClient; metadata: Bootstrap }) {
  useLocale();
  const message = useMessage();
  const cache = useQueryClient();
  const { has, can } = usePermissions(metadata);
  const canWrite = has('roles:write');
  const realm: Role['realm'] = 'user';
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [removing, setRemoving] = useState<Role | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ role: Role; enabled: boolean } | null>(null);
  const [bulk, setBulk] = useState<{ action: 'enable' | 'disable' | 'delete'; roles: Role[] } | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [pageState, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
  const firstPage = () => setPagination(current => ({ ...current, pageIndex: 0 }));
  const list = useQuery<RoleList>({ queryKey: ['roles'], queryFn: () => web.roles() });
  const remove = useMutation({
    mutationFn: (role: Role) => web.deleteRole(role.id),
    onSuccess: (_data, role) => {
      message.success(t('角色已删除'));
      setRemoving(null);
      if (editor?.mode !== 'new' && editor?.role?.id === role.id) setEditor(null);
      void invalidateAfter(cache, 'roles');
    },
    onError: error => message.error(t(error.message)),
  });
  const status = useMutation({
    mutationFn: ({ role, enabled }: { role: Role; enabled: boolean }) => web.updateRole(role.id, roleSaveInput(role, enabled)),
    onSuccess: (_data, target) => {
      message.success(t(target.enabled ? '角色已启用' : '角色已停用'));
      setStatusTarget(null);
      void invalidateAfter(cache, 'roles');
    },
    onError: error => message.error(t(error.message)),
  });
  const roles = useMemo(() => list.data?.items ?? EMPTY_ROLES, [list.data]);
  const needle = search.trim().toLowerCase();
  const filteredRoles = useMemo(() => roles.filter(role => {
    if (statusFilter === 'enabled' && !role.enabled) return false;
    if (statusFilter === 'disabled' && role.enabled) return false;
    if (!needle) return true;
    return `${roleDisplayLabel(role)} ${role.name} ${role.code} ${role.description}`.toLowerCase().includes(needle);
  }), [roles, statusFilter, needle]);
  const pagination = { ...pageState, pageIndex: Math.min(pageState.pageIndex, Math.max(0, Math.ceil(filteredRoles.length / pageState.pageSize) - 1)) };
  const selection = useDataTableSelection(features, {
    rows: filteredRoles.slice(pagination.pageIndex * pagination.pageSize, (pagination.pageIndex + 1) * pagination.pageSize),
    getKey: role => role.id,
    isSelectable: role => canWrite && !list.isFetching && !bulk && !status.isPending && role.id !== 'super_admin',
    labels: { selectAll: t('选择本页角色'), selectRow: role => t('选择角色 {{name}}', { name: roleDisplayLabel(role) }) },
  });
  const selectionKey = JSON.stringify([search, statusFilter, pagination]);
  const previousSelectionKey = useRef(selectionKey);
  if (selectionKey !== previousSelectionKey.current) { previousSelectionKey.current = selectionKey; selection.clear(); }
  const table = useTable({
    features,
    columns: canWrite ? [selection.column, ...columns] : columns,
    data: filteredRoles,
    state: { pagination },
    onPaginationChange: setPagination,
    autoResetPageIndex: false,
    meta: {
      usersPath: `${metadata.admin_path || '/admin'}/users`,
      canMembers: can('listUsers') && canAccess('users', metadata),
      canWrite,
      pending: status.isPending || !!bulk,
      onEdit: role => setEditor({ mode: 'edit', role }),
      onAuthorize: role => setEditor({ mode: 'authorize', role }),
      // Copies open the create editor prefilled with the source's grants; the
      // strict create-time validation stays the single write path.
      onCopy: role => setEditor({ mode: 'copy', role }),
      onRemove: role => setRemoving(role),
      onToggleStatus: role => {
        if (role.enabled) setStatusTarget({ role, enabled: false });
        else status.mutate({ role, enabled: true });
      },
    } satisfies RolesTableMeta,
    getRowId: role => role.id,
  });
  return <ListPageShell
    title={t('角色权限')}
    description={t('维护角色目录、状态与业务/管理权限；super_admin 由系统维护。')}
    actions={canWrite && <Button disabled={!list.data} onClick={() => setEditor({ mode: 'new' })}><Plus size={15} />{t('新建角色')}</Button>}
    toolbar={{
      search: {
        label: t('搜索角色名称 / 编码'),
        placeholder: t('搜索角色名称 / 编码'),
        value: search,
        onChange: value => { setSearch(value); firstPage(); },
      },
      filters: <SimpleSelect aria-label={t('筛选角色状态')} className="w-36" value={statusFilter}
        onChange={event => { setStatusFilter(event as StatusFilter); firstPage(); }}
        options={[
          { value: 'all', label: t('全部状态') },
          { value: 'enabled', label: t('已启用') },
          { value: 'disabled', label: t('已停用') },
        ]} />,
    }}
    table={{
      table,
      selection: canWrite ? { ...selection.selection, busy: !!bulk || list.isFetching, actions: [
        { id: 'enable', label: t('批量启用'), disabled: !selection.selected.some(role => !role.builtin && !role.enabled), onSelect: () => setBulk({ action: 'enable', roles: [...selection.selected] }) },
        { id: 'disable', label: t('批量停用'), disabled: !selection.selected.some(role => !role.builtin && role.enabled), onSelect: () => setBulk({ action: 'disable', roles: [...selection.selected] }) },
        { id: 'delete', label: t('删除选中项'), variant: 'danger' as const, disabled: !selection.selected.some(role => !role.builtin && role.user_count === 0), onSelect: () => setBulk({ action: 'delete', roles: [...selection.selected] }) },
      ] } : undefined,
      pending: list.isPending,
      busy: list.isFetching,
      error: list.error,
      onRetry: () => void list.refetch(),
      className: 'table-fixed sm:min-w-[900px]',
      columnClassNames: { builtin: 'w-20', enabled: 'w-20', permissions: 'w-20', data_scope: 'w-28', user_count: 'w-20', created_at: 'w-40', actions: 'w-16' },
      empty: {
        icon: ShieldCheck,
        title: search || statusFilter !== 'all' ? t('没有匹配的角色') : t('还没有自定义角色'),
        hint: search || statusFilter !== 'all' ? t('调整搜索或状态筛选后重试。') : t('新建角色，为不同用户组合业务权限。'),
      },
    }}
    pagination={{ table, total: filteredRoles.length, disabled: list.isFetching, onPageSizeChange: pageSize => setPagination({ pageIndex: 0, pageSize }) }}
    overlays={<>
      {bulk && <BulkActionDialog title={t(bulk.action === 'delete' ? '批量删除角色' : bulk.action === 'enable' ? '批量启用角色' : '批量停用角色')}
        description={t('操作逐个执行；启停会撤销成员会话，内置角色和有成员的删除项会跳过，失败项保留供核对。')}
        actionLabel={t(bulk.action === 'delete' ? '确认删除' : bulk.action === 'enable' ? '确认启用' : '确认停用')} danger={bulk.action !== 'enable'}
        items={bulk.roles.map(role => ({ id: role.id, label: roleDisplayLabel(role), value: role,
          skipReason: role.builtin ? t('内置角色不可停用或删除') : bulk.action === 'delete' && role.user_count > 0 ? t('请先移除角色成员')
            : bulk.action !== 'delete' && role.enabled === (bulk.action === 'enable') ? t('状态无需变更') : undefined }))}
        run={role => bulk.action === 'delete' ? web.deleteRole(role.id) : web.updateRole(role.id, roleSaveInput(role, bulk.action === 'enable'))}
        onApplied={ids => { selection.removeMany(ids); void invalidateAfter(cache, 'roles'); }} onClose={() => setBulk(null)} />}
      {editor && <RoleEditor key={`${editor.mode}:${editor.role?.id ?? 'new'}`} web={web} realm={realm}
        mode={editor.mode === 'authorize' ? 'authorization' : 'profile'} role={editor.mode === 'edit' || editor.mode === 'authorize' ? editor.role : undefined} source={editor.mode === 'copy' ? editor.role : undefined}
        permissions={list.data?.permissions ?? EMPTY_PERMISSIONS} onClose={() => setEditor(null)}
        onSaved={() => { setEditor(null); void invalidateAfter(cache, 'roles'); }} />}
      {removing && <ConfirmDialog danger title={t('删除角色')} description={t('确定删除角色「{{name}}」？仅无成员的角色可删除，请先移除或替换成员角色。', { name: roleDisplayLabel(removing) })}
        confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={remove.isPending}
        onConfirm={() => remove.mutate(removing)} onCancel={() => setRemoving(null)} />}
      {statusTarget && <ConfirmDialog danger title={t('停用角色')}
        description={t('停用角色「{{name}}」后，该角色不再提供权限，{{count}} 位成员的登录会话将失效；角色配置与成员关系会保留。', { name: roleDisplayLabel(statusTarget.role), count: statusTarget.role.user_count })}
        confirmLabel={t('确认停用')} cancelLabel={t('取消')} pending={status.isPending}
        onConfirm={() => status.mutate(statusTarget)} onCancel={() => setStatusTarget(null)} />}
    </>}
  />;
}
