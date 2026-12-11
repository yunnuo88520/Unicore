// Author: yunnuo <ymz@ebox.vip>
// Description: Separate administrator/member lists on TanStack Table with contract-validated creation and status toggling.
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { columnVisibilityFeature, createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { UserPlus } from 'lucide-react';
import { AppError, type UserListFilters, type Bootstrap, type User, type UserCreate, type WebClient } from '@unicore/sdk';
import { defineMessages, t, useLocale } from '../../i18n';
import { buildDepartmentTree, departmentEffectiveEnabled, flattenDepartmentTree, invalidateAfter, useDepartmentsQuery, usePostsQuery } from '../../queries';
import { usePermissions } from '../../permissions';
import { roleDisplayLabels, roleDisplayLabel } from '../../role-display';
import { UserAvatar, displayLabel } from '../../user-avatar';
import { useColumnVisibility } from '../../column-visibility';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, FormDrawer, Input, Modal, RadioGroup, RadioGroupItem, SimpleSelect, useMessage } from '@unicore/ui';
import { DataTableRowActions } from '../../components/data-table';
import { ListPageShell } from '../../components/page-shells';
import type { PageProps } from '../../router';

const features = tableFeatures({ rowPaginationFeature, columnVisibilityFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, User>();
const EMPTY_USERS: User[] = [];
const columnLabels = defineMessages({ username: '账号', email: '邮箱', phone: '手机号', login_methods: '登录方式', role: '角色', department: '部门', post: '岗位', totp_enabled: '双因素认证', status: '状态' });
const COLUMN_KEYS = Object.keys(columnLabels) as (keyof typeof columnLabels)[];
const loginMethodLabels = defineMessages({ local_password: '本地密码', enterprise_sso: '企业登录' });

type UsersTableMeta = { kind: string; pending: boolean; administrators?: boolean; currentUserId?: string; departmentNames: Map<string, string>; postNames: Map<string, string>; onAccess?: (user: User) => void; canToggle: boolean; canCredentials: (user: User) => boolean; onToggle?: (user: User) => void; onRole?: (user: User) => void; onResetPassword?: (user: User) => void };

type RoleOption = { id: string; name: string; assignable: boolean };

// RoleChipGroup renders the role selection as wrap-friendly bordered chips
// instead of a bare checkbox row: without spacing the checkboxes glued into
// one unreadable line inside the dialog. Each chip is a label wrapping the
// checkbox (the same pattern as the posts list below), the selection
// highlights with the shared badge tokens, and flex-wrap gap-2 keeps the
// group legible at any dialog width.
function RoleChipGroup({ options, selected, retained = [], editable = true, onToggle }: {
  options: RoleOption[]; selected: string[]; retained?: string[]; editable?: boolean; onToggle: (id: string, checked: boolean) => void;
}) {
  useLocale();
  return <div role="group" aria-label={t('角色')} className="flex flex-wrap gap-2">
    {options.map(option => {
      const active = selected.includes(option.id);
      // Existing disabled memberships may be removed or restored before saving;
      // only the super administrator can edit an existing account's roles.
      const allowed = editable && (option.assignable || retained.includes(option.id));
      return <label key={option.id} data-role-chip={option.id}
        className={`flex w-max min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${active ? 'border-button bg-primary-soft' : 'border-line bg-surface hover:bg-surface-hover'} ${allowed ? '' : 'cursor-not-allowed opacity-55'}`}>
        <Checkbox className="shrink-0" aria-label={roleDisplayLabel(option)} checked={active} disabled={!allowed} onChange={checked => onToggle(option.id, checked)} />
        <span className={`min-w-0 break-words ${active ? 'font-medium text-accent' : 'text-ink'}`}>{roleDisplayLabel(option)}</span>
      </label>;
    })}
    {!options.length && <p className="py-1 text-center text-xs text-muted">{t('正在加载…')}</p>}
  </div>;
}

const columns = helper.columns([
  helper.accessor('username', {
    header: () => t('账号'),
    cell: info => {
      const meta = info.table.options.meta as UsersTableMeta;
      const user = info.row.original;
      // Nickname first with the raw account beneath it; the shared avatar
      // keeps an initial-letter circle for accounts without a profile image.
      const label = displayLabel(user.display_name, user.username) || user.username;
      return <span className="flex min-w-0 items-center gap-2">
        <UserAvatar name={label} className="size-7 text-2xs" />
        <span className="flex min-w-0 flex-col">
          <strong className="truncate font-medium text-ink">{label}</strong>
          {label !== user.username && <small className="truncate text-2xs text-subtle">{user.username}</small>}
        </span>
        {user.id === meta.currentUserId && <Badge>{t('当前账号')}</Badge>}
      </span>;
    },
  }),
  helper.accessor('email', { header: () => t('邮箱'), cell: info => <span className="text-muted">{info.getValue()}</span> }),
  helper.accessor('phone', { header: () => t('手机号'), cell: info => <span className="text-muted">{info.getValue() || '—'}</span> }),
  helper.display({
    id: 'login_methods',
    header: () => t('登录方式'),
    cell: info => {
      const methods = info.row.original.login_methods ?? [];
      if (!methods.length) return <span className="text-muted">—</span>;
      return <span className="flex flex-wrap gap-1">{methods.map(method => <Badge key={method} variant="subtle">{t(loginMethodLabels[method as keyof typeof loginMethodLabels] ?? method)}</Badge>)}</span>;
    },
  }),
  helper.display({
    id: 'role',
    header: () => t('角色'),
    // Catalogue names ride parallel to the role ids (role_names); the helper
    // localizes builtin ids and preserves custom catalogue labels.
    cell: info => <span className="text-muted">{roleDisplayLabels(info.row.original.roles, info.row.original.role_names).join(', ')}</span>,
  }),
  helper.display({
    id: 'department',
    header: () => t('部门'),
    cell: info => {
      const departmentId = info.row.original.department_id;
      const name = info.row.original.department_name || (departmentId ? (info.table.options.meta as UsersTableMeta).departmentNames.get(departmentId) : undefined);
      return <span className="text-muted">{name ?? '—'}</span>;
    },
  }),
  helper.display({
    id: 'post',
    header: () => t('岗位'),
    cell: info => {
      const ids = info.row.original.post_ids ?? [];
      const names = info.row.original.post_names ?? ids.map(id => (info.table.options.meta as UsersTableMeta).postNames.get(id)).filter(Boolean);
      return <span className="text-muted">{names.length ? names.join('、') : '—'}</span>;
    },
  }),
  helper.accessor('totp_enabled', { header: () => t('双因素认证'), cell: info => <Badge dot={info.getValue()} variant={info.getValue() ? 'success' : 'subtle'}>{info.getValue() ? t('已开启') : t('未开启')}</Badge> }),
  helper.accessor('status', {
    header: () => t('状态'),
    cell: info => {
      const status = info.row.original.status;
      const published = status === 'active' || status === 'pending';
      return <Badge dot={published} variant={status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'subtle'}>
        {status === 'active' ? t('已启用') : status === 'pending' ? t('待验证') : t('已禁用')}
      </Badge>;
    },
  }),
  helper.display({
    id: 'actions',
    header: () => t('操作'),
    cell: info => {
      const user = info.row.original;
      const meta = info.table.options.meta as UsersTableMeta;
      const actions = [
        ...(meta.onAccess ? [{ label: t('实际权限'), onSelect: () => meta.onAccess?.(user) }] : []),
        ...(meta.canToggle && meta.onToggle ? [{ label: t(user.status === 'active' ? '禁用' : '启用'), onSelect: () => meta.onToggle?.(user), disabled: meta.pending }] : []),
        ...(meta.onRole ? [{ label: t('编辑'), onSelect: () => meta.onRole?.(user), disabled: meta.pending }] : []),
        ...(meta.onResetPassword && meta.canCredentials(user) ? [{ label: t('重置密码'), onSelect: () => meta.onResetPassword?.(user), disabled: meta.pending }] : []),
      ];
      return <div className="flex justify-end">
        <DataTableRowActions label={t('操作')} items={actions} />
      </div>;
    },
  }),
]);

export function AdminUsersPage({ client, metadata, routeSearch, setRouteSearch }: PageProps) {
  if (!client.web) return null;
  return <UserListPanel web={client.web} metadata={metadata} routeSearch={routeSearch} setRouteSearch={setRouteSearch} administrators={false} />;
}

export function AdminAdministratorsPage({ client, metadata }: PageProps) {
  if (!client.web) return null;
  return <UserListPanel web={client.web} metadata={metadata} administrators />;
}

function UserListPanel({ web, metadata, administrators, routeSearch, setRouteSearch }: { web: WebClient; metadata: Bootstrap; administrators: boolean; routeSearch?: Record<string,string>; setRouteSearch?: PageProps['setRouteSearch'] }) {
  const locale = useLocale();
  const message = useMessage();
  const cache = useQueryClient();
  const { has, can } = usePermissions(metadata);
  const kind = administrators ? t('管理员') : t('用户');
  const role = administrators ? 'super_admin' : 'user';
  // Every mutating button gates on its own point; readers without them keep a
  // fully usable list. Post assignment additionally needs the post catalogue.
  const canCreate = can(administrators ? 'createAdministrator' : 'createUser');
  const canUpdate = can(administrators ? 'updateAdministrator' : 'updateUser');
  const canRead = (point: string, operation: string) => !!metadata.current_user?.permissions.includes(point) && (!!metadata.current_user?.roles.includes('super_admin') || !!metadata.current_user?.operation_ids?.includes(operation));
  const canPosts = !administrators && canRead('posts:read', 'listPosts');
  const canDepartments = !administrators && canRead('departments:read', 'listDepartments');
  // Bootstrap does not expose the credential kind; PAT requests are still
  // rejected by the backend. Do not infer a PAT from a missing CSRF token.
  // Email changes use updateUser plus this additional point; they must not
  // accidentally require the independent resetUserPassword operation grant.
  const credentialGrant = !!metadata.current_user?.permissions.includes('users:credentials:write');
  const isSuper = !!metadata.current_user?.roles.includes('super_admin');
  const canCredentials = (user: User) => credentialGrant && (isSuper || user.credentials_protected === false);
  const [localFilters, setLocalFilters] = useState<Record<string,string>>({});
  const filterState = routeSearch ?? localFilters;
  const search = filterState.search ?? '';
  const departmentFilter = filterState.department_id ?? '';
  const roleFilter = filterState.role_id ?? '';
  const postFilter = filterState.post_id ?? '';
  const statusFilter = filterState.status ?? '';
  const loginMethodFilter = filterState.login_method ?? '';
  const includeDescendants = filterState.include_descendants === 'true';
  const setFilter = (name: string, value: string) => {
    const next = { ...filterState, [name]: value, page: '1' };
    setLocalFilters(next); setRouteSearch?.(next);
    setPagination(current => ({ ...current, pageIndex: 0 }));
  };
  const filters: UserListFilters = {
    ...(departmentFilter ? { departmentId: departmentFilter } : {}),
    ...(roleFilter ? { roleId: roleFilter } : {}),
    ...(postFilter ? { postId: postFilter } : {}),
    ...(includeDescendants ? { includeDescendants: true } : {}),
    ...(statusFilter ? { status: statusFilter as UserListFilters['status'] } : {}),
    ...(loginMethodFilter ? { loginMethod: loginMethodFilter as UserListFilters['loginMethod'] } : {}),
  };
  const routePage = Number(filterState.page || 1);
  const routePageIndex = Number.isInteger(routePage) && routePage > 0 ? Math.min(routePage, 100000) - 1 : 0;
  const [localPagination, setPagination] = useState<PaginationState>({ pageIndex: routePageIndex, pageSize: 20 });
  const pagination = setRouteSearch ? { pageIndex: routePageIndex, pageSize: 20 } : localPagination;
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [roleTarget, setRoleTarget] = useState<User | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [accessTarget, setAccessTarget] = useState<User | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const roleOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators && canRead('users:read', 'roleOptions') });
  const list = useQuery({
    queryKey: [administrators ? 'administrators' : 'users', search, pagination, filters],
    queryFn: () => administrators
      ? web.administrators(search, pagination.pageIndex + 1)
      : web.users(search, pagination.pageIndex + 1, filters),
    placeholderData: keepPreviousData,
  });
  // Department names resolve from the shared tree query; administrators have no
  // membership so the lookup stays empty and the column renders placeholders.
  const departments = useDepartmentsQuery(web, { enabled: canDepartments });
  const departmentNames = useMemo(
    () => new Map((departments.data?.items ?? []).map(department => [department.id, department.name])),
    [departments.data],
  );
  const departmentFilterOptions = useMemo(() => {
    const tree = buildDepartmentTree(departments.data?.items ?? []);
    const effective = departmentEffectiveEnabled(tree);
    return [
      { value: '', label: t('全部部门') },
      ...flattenDepartmentTree(tree).map(({ department, depth }) => ({
        value: department.id,
        label: `${'\u3000'.repeat(depth)}${department.name}${(effective.get(department.id) ?? department.enabled) ? '' : `（${t('已停用')}）`}`,
      })),
    ];
  }, [departments.data, locale]);
  const posts = usePostsQuery(web, { enabled: canPosts });
  const postNames = useMemo(() => new Map((posts.data?.items ?? []).map(post => [post.id, post.name])), [posts.data]);
  // Keep the opened target until explicit close. Background list refreshes can
  // remove it from the current filter without discarding its draft or password.
  const { columnVisibility, menu, toggle } = useColumnVisibility(administrators ? 'administrators' : 'users',
    COLUMN_KEYS.map(id => ({ id, label: t(columnLabels[id]) })));
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: [administrators ? 'administrators' : 'users'] });
    void invalidateAfter(cache, 'users');
  };
  const update = useMutation({
    // Status toggles omit role: the core keeps the current assignment when the field is absent.
    mutationFn: ({ id, version, status }: { id: string; version: number; status: string }) => (administrators ? web.updateAdministrator(id, { version, status }) : web.updateUser(id, { version, status })),
    onSuccess: () => { message.success(t('{{v0}}状态已更新', { v0: kind })); setStatusTarget(null); refresh(); },
  });
  const table = useTable({
    features,
    columns,
    data: list.data?.items ?? EMPTY_USERS,
    meta: {
      kind,
      pending: update.isPending,
      administrators,
      currentUserId: metadata.current_user?.id,
      departmentNames,
      postNames,
      canToggle: canUpdate,
      canCredentials,
      onToggle: canUpdate ? (user: User) => setStatusTarget(user) : undefined,
      onAccess: !administrators && can('userAccess') ? (user: User) => setAccessTarget(user) : undefined,
      onRole: canUpdate ? (user: User) => setRoleTarget(user) : undefined,
      // The reset endpoint is contract-bound to /admin/users; the administrator
      // list keeps its existing actions.
      onResetPassword: !administrators && credentialGrant && can('resetUserPassword') ? (user: User) => setResetTarget(user) : undefined,
    } satisfies UsersTableMeta,
    state: { pagination, columnVisibility },
    onPaginationChange: updater => {
      const next = typeof updater === 'function' ? updater(pagination) : updater;
      setPagination(next); setRouteSearch?.({ ...filterState, page: String(next.pageIndex + 1) });
    },
    manualPagination: true,
    pageCount: list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1,
  });
  return <ListPageShell
    title={t('{{kind}}列表', { kind })}
    description={administrators ? t('管理后台账号及其启用状态') : t('统一账号可分配多个角色，按权限使用业务与管理工作台。')}
    actions={<>
      {!administrators && <>
        {can('exportUsers') && <SpreadsheetDownload label={t('导出用户')} filename="users.xlsx" load={() => web.exportUsers(search, filters)} />}
        {can('userImportTemplate') && <SpreadsheetDownload label={t('下载导入模板')} filename="users-import-template.xlsx" load={() => web.usersImportTemplate()} />}
        {can('importUsers') && <Button variant="secondary" onClick={() => setImporting(true)}>{t('导入用户')}</Button>}
      </>}
      {canCreate && <Button onClick={() => setCreating(true)}><UserPlus size={15} />{t('新增{{kind}}', { kind })}</Button>}
    </>}
    toolbar={{
      summary: { label: t('{{kind}}总数', { kind }), value: t('{{count}} 位{{kind}}', { count: list.data?.total ?? 0, kind }) },
      search: {
        label: t('搜索{{v0}}', { v0: kind }),
        placeholder: t('搜索'),
        value: search,
        maxLength: 128,
        onChange: value => setFilter('search', value),
      },
      filters: !administrators && <>
        {canDepartments && <SimpleSelect aria-label={t('筛选部门')} className="w-40" value={departmentFilter}
          onChange={event => setFilter('department_id', event)} options={departmentFilterOptions} />}
        {canDepartments && departmentFilter && <label className="flex items-center gap-2 text-sm"><Checkbox checked={includeDescendants} onChange={checked => setFilter('include_descendants', String(checked))} />{t('包含下级部门')}</label>}
        {roleOptions.data && <SimpleSelect aria-label={t('筛选角色')} className="w-40" value={roleFilter} onChange={value => setFilter('role_id', value)} options={[{ value: '', label: t('全部角色') }, ...(roleOptions.data?.items ?? []).map(role => ({ value: role.id, label: roleDisplayLabel(role) }))]} />}
        {canPosts && <SimpleSelect aria-label={t('筛选岗位')} className="w-40" value={postFilter} onChange={value => setFilter('post_id', value)} options={[{ value: '', label: t('全部岗位') }, ...(posts.data?.items ?? []).map(post => ({ value: post.id, label: post.name }))]} />}
        <SimpleSelect aria-label={t('筛选状态')} className="w-32" value={statusFilter}
          onChange={event => setFilter('status', event)}
          options={[
            { value: '', label: t('全部状态') },
            { value: 'active', label: t('已启用') },
            { value: 'pending', label: t('待验证') },
            { value: 'disabled', label: t('已禁用') },
          ]} />
        <SimpleSelect aria-label={t('筛选登录方式')} className="w-36" value={loginMethodFilter}
          onChange={event => setFilter('login_method', event)}
          options={[
            { value: '', label: t('全部登录方式') },
            { value: 'local_password', label: t('本地密码') },
            { value: 'enterprise_sso', label: t('企业登录') },
          ]} />
      </>,
      columnMenu: { entries: menu, onToggle: toggle },
    }}
    table={{
      table,
      pending: list.isPending,
      busy: list.isFetching,
      error: list.error,
      onRetry: () => void list.refetch(),
      empty: { title: t('没有匹配的{{kind}}', { kind }) },
    }}
    pagination={{ table, disabled: list.isFetching }}
    footer={!administrators && <div className="space-y-2">{(roleFilter || postFilter || departmentFilter) && <Button variant="secondary" size="sm" onClick={() => { setLocalFilters({}); setRouteSearch?.({}); setPagination(current => ({ ...current, pageIndex: 0 })); }}>{t('清除筛选')}</Button>}<p className="text-xs text-muted">{t('成员名单仅包含你有权查看的账号；导出包含当前筛选下的全部可见记录，最多 10000 条。')}</p><p className="text-xs leading-relaxed text-muted">{t('登录方式按当前可用的本地密码与企业身份绑定计算；同时具备两种方式的账号会命中任一对应筛选。')}</p></div>}
    overlays={<>
      {accessTarget && <UserAccessDialog web={web} user={accessTarget} onClose={() => setAccessTarget(null)} />}
      {statusTarget && <ConfirmDialog danger={statusTarget.status === 'active'} title={t(statusTarget.status === 'active' ? '禁用账号' : '启用账号')}
        description={t('将修改账号「{{name}}」的登录状态，并撤销其现有会话和令牌。最后一个可登录的本地密码超管不能被停用。', { name: statusTarget.username })}
        confirmLabel={t('确认')} cancelLabel={t('取消')} pending={update.isPending}
        onConfirm={() => update.mutate({ id: statusTarget.id, version: statusTarget.version, status: statusTarget.status === 'active' ? 'disabled' : 'active' })} onCancel={() => setStatusTarget(null)} />}
      {importing && <UserImportDialog web={web} onClose={() => setImporting(false)} onImported={refresh} />}
      {creating && <UserCreateDialog web={web} kind={kind} role={role} administrators={administrators} departmentsEnabled={canDepartments} postsEnabled={canPosts} onClose={() => setCreating(false)} onCreated={refresh} />}
      {roleTarget && <UserRoleDialog web={web} administrators={administrators} user={roleTarget} rolesEditable={isSuper} canCredentials={canCredentials} departmentsEnabled={canDepartments} postsEnabled={canPosts} onClose={() => setRoleTarget(null)} onSaved={refresh} />}
      {resetTarget && <PasswordResetDialog web={web} user={resetTarget} onClose={() => setResetTarget(null)} onSaved={refresh} />}
    </>}
  />;
}

function UserCreateDialog({ web, kind, role, administrators, departmentsEnabled, postsEnabled, onClose, onCreated }: {
  web: WebClient; kind: string; role: string; administrators: boolean; departmentsEnabled: boolean; postsEnabled: boolean; onClose: () => void; onCreated: () => void;
}) {
  useLocale();
  const message = useMessage();
  // Administrator creation draws from the admin-options catalogue (super_admin
  // plus self-built administrator roles, defaulting to super_admin); user
  // creation keeps the user-realm options. Two keyed queries keep the cached
  // shapes separate instead of one union-typed entry.
  const adminOptions = useQuery({ queryKey: ['admin-role-options'], queryFn: () => web.adminRoleOptions(), enabled: administrators });
  const userOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators });
  const options = administrators ? adminOptions : userOptions;
  const departmentOptions = useDepartmentOptions(web, departmentsEnabled);
  const posts = usePostsQuery(web, { enabled: postsEnabled });
  const [postIds, setPostIds] = useState<string[]>([]);
  const [roleIds, setRoleIds] = useState<string[]>([role]);
  const form = useAppForm<UserCreate>({
    // The relaxed contract lets the administrator realm carry a non-super role id.
    schema: 'UserCreate',
    defaultValues: { username: '', email: '', password: '', display_name: '', role, department_id: '' },
    onSubmit: async values => {
      try {
        if (administrators) await web.createAdministrator({ username: values.username, email: values.email, password: values.password, role: '', role_ids: roleIds });
        else await web.createUser({ ...values, role: '', role_ids: roleIds, department_id: values.department_id || undefined, ...(postIds.length ? { post_ids: postIds } : {}) });
        message.success(t('{{v0}}已创建', { v0: kind }));
        onClose();
        onCreated();
      } catch (error) {
        form.applyServerError(error);
      }
    },
  });
  const assignablePosts = (posts.data?.items ?? []).filter(post => post.enabled);
  return <FormDrawer title={t('新增{{v0}}', { v0: kind })} onClose={onClose} pending={form.formState.isSubmitting}>
    <AppForm form={form} layout="panel"><AppFormBody>
      <div className="flex min-w-0 flex-col gap-4">
      <AppField name="username" label={t('账号')}><Input required minLength={3} maxLength={64} autoComplete="off" /></AppField>
      <AppField name="display_name" label={t('昵称')} hint={t('选填，留空时使用账号。')}>
        <Input maxLength={80} autoComplete="nickname" />
      </AppField>
      <AppField name="email" label={t('邮箱')}><Input required type="email" maxLength={254} /></AppField>
      <AppField name="password" label={t('初始密码')} hint={t('密码至少 12 位。')}><Input required type="password" minLength={12} maxLength={128} autoComplete="new-password" /></AppField>
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-sm font-medium text-ink">{t('角色')}</span>
        {options.isError && <Alert>{t(options.error.message)}</Alert>}
      <RoleChipGroup options={options.data?.items ?? []} selected={roleIds}
          onToggle={(id, checked) => setRoleIds(ids => checked ? [...ids, id] : ids.filter(value => value !== id))} />
      </div>
      {!administrators && <AppControllerField name="department_id" label={t('部门')}>{field => <SimpleSelect {...field} aria-label={t('部门')} disabled={!departmentsEnabled || departmentOptions.isLoading || departmentOptions.isError} value={String(field.value ?? '')} onChange={field.onChange} options={[
          { value: '', label: t('未分配') },
          ...departmentOptions.items,
        ]} />}</AppControllerField>}
      {!administrators && (!departmentsEnabled || departmentOptions.isError) && <DirectoryNotice allowed={departmentsEnabled} error={departmentOptions.error} retry={() => void departmentOptions.refetch()} />}
      {postsEnabled && posts.isError && <DirectoryNotice allowed error={posts.error} retry={() => void posts.refetch()} />}
      {!administrators && postsEnabled && !posts.isError && (posts.isLoading || assignablePosts.length > 0) && <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="text-sm font-medium text-ink">{t('岗位')}</legend>
        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {assignablePosts.map(post => <label key={post.id} className="flex items-center gap-2 py-1 text-sm">
            <Checkbox aria-label={post.name} checked={postIds.includes(post.id)} onChange={checked => setPostIds(current => checked ? [...current, post.id] : current.filter(id => id !== post.id))} />
            <span className="text-ink">{post.name}</span>
          </label>)}
          {posts.isLoading && <p className="text-xs text-muted">{t('正在加载…')}</p>}
        </div>
      </fieldset>}
      </div>
    </AppFormBody><AppFormFooter>
        <Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button>
        <Button type="submit" disabled={!roleIds.length || options.isLoading || options.isError} pending={form.formState.isSubmitting}>{form.formState.isSubmitting ? t('正在创建…') : t('创建{{v0}}', { v0: kind })}</Button>
    </AppFormFooter></AppForm>
  </FormDrawer>;
}

function UserRoleDialog({ web, administrators, user: initialUser, rolesEditable, canCredentials, departmentsEnabled, postsEnabled, onClose, onSaved }: {
  web: WebClient; administrators: boolean; user: User; rolesEditable: boolean; canCredentials: (user: User) => boolean; departmentsEnabled: boolean; postsEnabled: boolean; onClose: () => void; onSaved: () => void;
}) {
  useLocale();
  const message = useMessage();
  const [user, setUser] = useState(initialUser);
  const credentialsEnabled = canCredentials(user);
  const [error, setError] = useState<Error | null>(null);
  const [confirmReload, setConfirmReload] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const current = user.roles[0] ?? '';
  const currentDepartment = user.department_id ?? '';
  // Administrators pick from the admin-options catalogue (super_admin plus
  // self-built administrator roles); the server still protects the last
  // enabled super admin on downgrade. Two keyed queries keep the cached
  // shapes separate instead of one union-typed entry.
  const adminOptions = useQuery({ queryKey: ['admin-role-options'], queryFn: () => web.adminRoleOptions(), enabled: administrators });
  const userOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators });
  const options = administrators ? adminOptions : userOptions;
  const departmentOptions = useDepartmentOptions(web, departmentsEnabled, currentDepartment);
  const posts = usePostsQuery(web, { enabled: postsEnabled });
  const currentPostIds = user.post_ids ?? [];
  const availablePosts = posts.data?.items ?? [];
  const [roleIds, setRoleIds] = useState<string[]>(user.roles);
  const [departmentId, setDepartmentId] = useState<string>(currentDepartment);
  const [postIds, setPostIds] = useState<string[]>(currentPostIds);
  const [displayName, setDisplayName] = useState<string>(user.display_name ?? '');
  const [email, setEmail] = useState<string>(user.email);
  // The username is the login identity: created accounts keep it fixed, so
  // the dialog shows it read-only instead of pretending it is editable.
  const [saving, setSaving] = useState(false);
  return <FormDrawer title={t('编辑{{v0}}', { v0: displayLabel(user.display_name, user.username) || user.username })} onClose={onClose} pending={saving}>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden"><AppFormBody>
      <div className="flex min-w-0 flex-col gap-4">
      {conflicted && <Alert variant="danger">{t('记录已被其他人修改，草稿仍保留。请重新读取最新内容后再确认，不能直接覆盖。')}</Alert>}
      {error && !(error instanceof AppError && error.code === 'ENTITY_CONFLICT') && <Alert variant="danger">{t(error.message)}{error instanceof AppError && error.fields && Object.keys(error.fields).length > 0 && <p className="mt-1">{Object.values(error.fields).map(value => t(value)).join('；')}</p>}</Alert>}
      {conflicted && <Button variant="secondary" onClick={() => setConfirmReload(true)}>{t('重新读取')}</Button>}
      {confirmReload && <ConfirmDialog title={t('重新读取')} description={t('重新读取会丢弃当前草稿，是否继续？')} confirmLabel={t('重新读取')} cancelLabel={t('取消')} pending={reloading} onCancel={() => setConfirmReload(false)} onConfirm={async () => {
        setReloading(true);
        try {
          const fresh = (await (administrators ? web.administrators(user.username, 1) : web.users(user.username, 1))).items.find(item => item.id === user.id);
          if (!fresh) throw new Error(t('账号已不存在或不在可见范围内'));
          setUser(fresh); setRoleIds(fresh.roles); setDepartmentId(fresh.department_id ?? ''); setPostIds(fresh.post_ids ?? []); setDisplayName(fresh.display_name ?? ''); setEmail(fresh.email); setError(null); setConflicted(false); setConfirmReload(false);
        } catch (cause) { setError(cause as Error); setConfirmReload(false); }
        finally { setReloading(false); }
      }} />}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-ink">{t('账号')}</span>
        <Input value={user.username} readOnly aria-readonly="true" aria-label={t('账号')} className="opacity-70" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-ink">{t('昵称')}</span>
        <Input value={displayName} maxLength={80} autoComplete="nickname" aria-label={t('昵称')} onChange={event => { setDisplayName(event.target.value); }} placeholder={user.username} />
        <small className="text-xs text-muted">{t('选填，留空时使用账号。')}</small>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-ink">{t('邮箱')}</span>
        <Input type="email" maxLength={254} value={email} readOnly={!credentialsEnabled} aria-readonly={!credentialsEnabled} aria-label={t('邮箱')} onChange={event => { setEmail(event.target.value); }} />
        {!credentialsEnabled && <small className="text-xs text-muted">{t('修改邮箱需要凭据管理权限；管理权限账号仅超级管理员可修改。')}</small>}
      </label>
      <div className="flex min-w-0 flex-col gap-2">
      <span className="text-sm font-medium text-ink">{t('角色')}</span>
      {options.isError && <Alert variant="danger">{t(options.error.message)}</Alert>}
      <RoleChipGroup options={options.data?.items ?? []} selected={roleIds} retained={user.roles} editable={rolesEditable}
        onToggle={(id, checked) => { setRoleIds(ids => checked ? [...ids, id] : ids.filter(value => value !== id)); }} />
      </div>
      {!administrators && <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-ink">{t('部门')}</span>
        <SimpleSelect aria-label={t('部门')} value={departmentId} onChange={event => { setDepartmentId(event); }} disabled={!departmentsEnabled || departmentOptions.isLoading || departmentOptions.isError} options={[
          { value: '', label: t('未分配') },
          ...departmentOptions.items,
          ...(currentDepartment && !departmentOptions.items.some(item => item.value === currentDepartment) ? [{ value: currentDepartment, label: user.department_name || currentDepartment }] : []),
        ]} />
        {(!departmentsEnabled || departmentOptions.isError) && <DirectoryNotice allowed={departmentsEnabled} error={departmentOptions.error} retry={() => void departmentOptions.refetch()} />}
      </label>}
      {!administrators && (!postsEnabled || posts.isError) && <div className="text-sm"><span>{t('岗位')}：{user.post_names?.join('、') || user.post_ids?.join('、') || t('未分配')}</span><DirectoryNotice allowed={postsEnabled} error={posts.error} retry={() => void posts.refetch()} /></div>}
      {!administrators && postsEnabled && !posts.isError && (posts.isLoading || availablePosts.length > 0) && <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink">{t('岗位')}</legend>
        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {availablePosts.map(post => {
            // Disabled posts cannot gain new members, but existing assignments
            // stay visible and removable; the server keeps omitted assignments.
            const assigned = postIds.includes(post.id);
            return <label key={post.id} className="flex items-center gap-2 py-1 text-sm">
              <Checkbox aria-label={post.name} checked={assigned} disabled={!post.enabled && !currentPostIds.includes(post.id)}
                onChange={checked => { setPostIds(current => checked ? [...current, post.id] : current.filter(id => id !== post.id)); }} />
              <span className={post.enabled ? 'text-ink' : 'text-muted'}>{post.name}{!post.enabled && <small className="ms-1 text-2xs text-subtle">{t('已停用')}</small>}</span>
            </label>;
          })}
          {posts.isLoading && <p className="text-xs text-muted">{t('正在加载…')}</p>}
        </div>
      </fieldset>}
      </div>
    </AppFormBody><AppFormFooter>
        <Button variant="secondary" disabled={saving} onClick={onClose}>{t('取消')}</Button>
        <Button disabled={conflicted || !roleIds.length || options.isLoading || options.isError || saving} onClick={() => {
          // Update semantics: omitted fields keep the stored value, an empty
          // string clears it, so the department select maps 未分配 to ''.
          const changedEmail = email.trim().toLowerCase() !== user.email.trim().toLowerCase();
          if (changedEmail && !credentialsEnabled) return;
          const input = {
            version: user.version, status: user.status,
            ...(displayName.trim() !== (user.display_name ?? '') ? { display_name: displayName.trim() } : {}),
            ...(changedEmail ? { email: email.trim().toLowerCase() } : {}),
            ...(rolesEditable && JSON.stringify([...roleIds].sort()) !== JSON.stringify([...user.roles].sort()) ? { role_ids: roleIds } : {}),
            ...(!administrators && departmentsEnabled && !departmentOptions.isError && departmentId !== (user.department_id ?? '') ? { department_id: departmentId } : {}),
            ...(!administrators && postsEnabled && !posts.isError && JSON.stringify([...postIds].sort()) !== JSON.stringify([...(user.post_ids ?? [])].sort()) ? { post_ids: postIds } : {}),
          };
          setError(null);
          const submit = administrators ? web.updateAdministrator(user.id, input) : web.updateUser(user.id, input);
          setSaving(true);
          void submit.then(() => {
            message.success(t('已保存'));
            onSaved();
            onClose();
          }).catch(error => { setError(error as Error); if (error instanceof AppError && error.code === 'ENTITY_CONFLICT') setConflicted(true); }).finally(() => setSaving(false));
        }}>{t('保存')}</Button>
    </AppFormFooter></div>
  </FormDrawer>;
}

// PasswordResetDialog offers the two reset shapes the contract supports: the
// operator types the replacement or asks the server for a random password.
// The result stays in the dialog until explicitly closed.
function PasswordResetDialog({ web, user, onClose, onSaved }: { web: WebClient; user: User; onClose: () => void; onSaved: () => void }) {
  useLocale();
  const message = useMessage();
  const [mode, setMode] = useState<'input' | 'generate'>('input');
  const [password, setPassword] = useState('');
  const [result, setResult] = useState('');
  const reset = useMutation({
    mutationFn: () => web.resetUserPassword(user.id, mode === 'generate' ? {} : { password }),
    onSuccess: data => {
      setResult(data.password);
      message.success(t('密码已重置'));
      onSaved();
    },
    onError: error => message.error(t(error.message)),
  });
  return <Modal title={t('重置密码')} onClose={onClose} pending={reset.isPending}>
    {result ? <div className="flex flex-col gap-3">
      <p role="status" className="text-sm">{t('密码已重置。新密码仅在此处展示，请复制后安全交给账号持有人，并提醒其修改密码。')}</p>
      <Input readOnly aria-label={t('新密码')} value={result} />
      <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(result).then(() => message.success(t('已复制'))).catch(() => message.error(t('复制失败，请手动选择并复制'))); }}>{t('复制新密码')}</Button>
      <Button onClick={onClose}>{t('关闭')}</Button>
    </div> : <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('为 {{name}} 设置新密码；保存后该账号的全部登录会话立即失效。', { name: displayLabel(user.display_name, user.username) || user.username })}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('密码方式')}</legend>
        <RadioGroup label={t('密码方式')} name="reset-mode" value={mode} disabled={reset.isPending} onValueChange={value => setMode(value as 'input' | 'generate')}>
          <RadioGroupItem value="input" itemLabel={t('手动输入新密码')}>{t('手动输入新密码')}</RadioGroupItem>
          <RadioGroupItem value="generate" itemLabel={t('生成随机新密码')}>{t('生成随机新密码')}</RadioGroupItem>
        </RadioGroup>
        {mode === 'input' && <Input type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password}
          aria-label={t('新密码')} placeholder={t('至少 12 位')} onChange={event => setPassword(event.target.value)} />}
        {mode === 'generate' && <small className="text-xs text-muted">{t('系统生成随机新密码，成功后请在结果面板中复制。')}</small>}
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={reset.isPending} onClick={onClose}>{t('取消')}</Button>
        <Button pending={reset.isPending} disabled={mode === 'input' && password.length < 12} onClick={() => reset.mutate()}>{t('重置密码')}</Button>
      </div>
    </div>}
  </Modal>;
}

// Indented department options for the user forms; roots keep their plain name
// and children indent one full-width step per level so the hierarchy reads.
// Effective disabled departments stay hidden from new assignments. The one
// already assigned to the edited account stays visible for clearing but cannot
// be picked again.
function useDepartmentOptions(web: WebClient, enabled: boolean, currentDepartment = '') {
  const locale = useLocale();
  const departments = useDepartmentsQuery(web, { enabled });
  const items = useMemo(() => {
    const tree = buildDepartmentTree(departments.data?.items ?? []);
    const effective = departmentEffectiveEnabled(tree);
    return flattenDepartmentTree(tree).flatMap(({ department, depth }) => {
      const departmentEnabled = effective.get(department.id) ?? department.enabled;
      if (!departmentEnabled && department.id !== currentDepartment) return [];
      return [{
        value: department.id,
        label: `${'\u3000'.repeat(depth)}${department.name}${departmentEnabled ? '' : `（${t('已停用')}）`}`,
        disabled: !departmentEnabled,
      }];
    });
  }, [departments.data, currentDepartment, locale]);
  return { items, isLoading: departments.isLoading, isError: departments.isError, error: departments.error, refetch: departments.refetch };
}

function SpreadsheetDownload({ label, filename, load }: { label: string; filename: string; load: () => Promise<Blob> }) {
  const download = useMutation({ mutationFn: load, onSuccess: blob => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  return <Button variant="secondary" pending={download.isPending} onClick={() => download.mutate()}>{label}</Button>;
}

function UserImportDialog({ web, onClose, onImported }: { web: WebClient; onClose: () => void; onImported: () => void }) {
  useLocale();
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const run = useMutation({ mutationFn: () => web.importUsers(file!), onSuccess: onImported });
  const invalid = !!file && (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 5 * 1024 * 1024);
  return <Modal title={run.isSuccess ? t('导入结果') : t('导入用户')} onClose={onClose} pending={run.isPending}>
    {run.isSuccess ? <div className="flex flex-col gap-3">
      <p role="status">{t('成功导入 {{count}} 位用户', { count: run.data.created })}</p>
      {!!run.data.errors.length && <div role="alert"><p>{t('{{count}} 行导入失败', { count: run.data.errors.length })}</p><ul className="max-h-60 overflow-auto text-sm text-danger">{run.data.errors.map((error, index) => <li key={index}>{error.replace(/^(\d+: )(.*)$/, (_, prefix: string, detail: string) => prefix + t(detail))}</li>)}</ul></div>}
      <Button onClick={onClose}>{t('关闭')}</Button>
    </div> : <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('请使用导入模板填写用户信息，支持 5 MiB 以内的 XLSX 文件。')}</p>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} accept=".xlsx" aria-label={t('选择 XLSX 文件')} disabled={run.isPending} onChange={event => { setFile(event.target.files?.[0] ?? null); run.reset(); }} />
      <Button variant="secondary" disabled={run.isPending} onClick={() => input.current?.click()}>{t('选择 XLSX 文件')}</Button>
      {file && <p className="break-all text-sm">{file.name}</p>}
      {invalid && <p role="alert" className="text-sm text-danger">{t('请选择 5 MiB 以内的 XLSX 文件')}</p>}
      {run.isError && <p role="alert" className="text-sm text-danger">{t(run.error.message)}</p>}
      <div className="flex justify-end gap-2"><Button variant="secondary" disabled={run.isPending} onClick={onClose}>{t('取消')}</Button><Button pending={run.isPending} disabled={!file || invalid} onClick={() => run.mutate()}>{t('开始导入')}</Button></div>
    </div>}
  </Modal>;
}

function DirectoryNotice({ allowed, error, retry }: { allowed: boolean; error: Error | null; retry: () => void }) {
  return <div className="text-xs text-muted" role={error ? 'alert' : undefined}>
    {!allowed ? t('未获目录读取权限，当前归属仅供查看。') : error ? <>{t('目录读取失败，已保留当前归属。')} <Button size="sm" variant="ghost" onClick={retry}>{t('重试')}</Button></> : null}
  </div>;
}

function UserAccessDialog({ web, user, onClose }: { web: WebClient; user: User; onClose: () => void }) {
  useLocale();
  const access = useQuery({ queryKey: ['user-access', user.id], queryFn: () => web.userAccess(user.id) });
  const data = access.data;
  return <FormDrawer title={t('实际权限：{{name}}', { name: user.username })} onClose={onClose}>
    <AppFormBody>
      {access.isError && <Alert action={<Button onClick={() => void access.refetch()}>{t('重试')}</Button>}>{t(access.error.message)}</Alert>}
      {access.isPending && <p role="status">{t('正在加载…')}</p>}
      {data && <div className="space-y-5 text-sm">
        <Alert>{data.login_allowed ? t('账号与所属部门允许登录；实际登录还须满足凭据和双因素策略。') : t('账号或所属部门已停用，当前无法登录。')}</Alert>
        <section><h3 className="font-medium">{t('权限来源')}</h3><ul className="mt-2 space-y-2">{data.roles.map(role => <li key={role.id}>{roleDisplayLabel(role)} · {role.enabled ? t('已启用') : t('已停用，不提供权限')}<p className="break-words text-xs text-muted">{role.permissions.join('、') || t('无权限')}</p></li>)}</ul></section>
        <section><h3 className="font-medium">{t('当前 API 授权')}</h3><p className="mt-2 break-words text-muted">{data.user.roles.includes('super_admin') ? t('超级管理员拥有全部 API 权限；接口仍会执行资源和安全校验。') : data.user.operation_ids?.join('、') || t('无权限')}</p><p className="mt-2 text-xs text-muted">{t('API 调用还须持有对应权限点；按钮还须获得动作授权。令牌只使用绑定的单个角色。')}</p></section>
        <section><h3 className="font-medium">{t('可见菜单')}</h3>{[data.user_navigation, data.administrator_navigation].map((navigation, index) => <p key={index} className="mt-2 break-words text-muted">{index ? t('管理工作台') : t('用户工作台')}：{navigation.nodes.filter(node => node.type === 'page' || node.type === 'link').map(node => t(node.label)).join('、') || t('无可见菜单')}</p>)}</section>
        <section><h3 className="font-medium">{t('各权限点的数据范围')}</h3><p className="mt-2 text-xs text-muted">{t('仅拥有该权限点的启用角色参与合并。资源按用户或部门归属应用范围，全局目录不按部门过滤。')}</p><ul className="mt-2 space-y-2">{data.scopes.map(scope => <li key={scope.permission} className="break-words"><code>{scope.permission}</code>：{scope.all ? t('全部数据') : scope.department_ids.length ? t('本人及部门：{{ids}}', { ids: scope.department_ids.join('、') }) : t('仅本人')}</li>)}</ul></section>
      </div>}
    </AppFormBody><AppFormFooter><Button onClick={onClose}>{t('关闭')}</Button></AppFormFooter>
  </FormDrawer>;
}
