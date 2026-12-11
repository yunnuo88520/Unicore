// Author: yunnuo <ymz@ebox.vip>
// Description: Account directory with searchable assignments, compact details and permission-bound bulk management.
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { columnVisibilityFeature, createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { MoreHorizontal, UserPlus } from 'lucide-react';
import { AppError, type UserListFilters, type Bootstrap, type User, type UserCreate, type UserUpdate, type WebClient } from '@unicore/sdk';
import { currentLocale, defineMessages, t, useLocale } from '../../i18n';
import { buildDepartmentTree, departmentEffectiveEnabled, flattenDepartmentTree, invalidateAfter, useDepartmentsQuery, usePostsQuery } from '../../queries';
import { usePermissions } from '../../permissions';
import { roleDisplayLabels, roleDisplayLabel } from '../../role-display';
import { UserAvatar, displayLabel } from '../../user-avatar';
import { useColumnVisibility } from '../../column-visibility';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, FormDrawer, Input, Modal, RadioGroup, RadioGroupItem, SimpleSelect, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Popover, PopoverTrigger, PopoverContent, useMessage } from '@unicore/ui';
import { DataTableRowActions, useDataTableSelection } from '../../components/data-table';
import { UserRoleSelect, UserPostSelect, UserFormSection } from './user-selects';
import { UserDetailsDialog } from './user-details';
import { UserBulkDialog, type UserBulkAction } from './user-bulk';
import { ListPageShell } from '../../components/page-shells';
import type { PageProps } from '../../router';

const features = tableFeatures({ rowPaginationFeature, columnVisibilityFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, User>();
const EMPTY_USERS: User[] = [];
const columnLabels = defineMessages({ username: '账号', email: '邮箱', phone: '手机号', login_methods: '登录方式', role: '角色', department: '部门', post: '岗位', totp_enabled: '双因素认证', status: '状态', created_at: '创建时间', last_login_at: '上次登录' });
const COLUMN_KEYS = Object.keys(columnLabels) as (keyof typeof columnLabels)[];
const loginMethodLabels = defineMessages({ local_password: '本地密码', enterprise_sso: '企业登录' });

type UsersTableMeta = { kind: string; pending: boolean; administrators?: boolean; currentUserId?: string; departmentNames: Map<string, string>; postNames: Map<string, string>; onView?: (user: User) => void; canToggle: boolean; canCredentials: (user: User) => boolean; onToggle?: (user: User) => void; onRole?: (user: User) => void; onResetPassword?: (user: User) => void };

function UserStatus({ status }: { status: User['status'] }) {
  useLocale();
  return <Badge size="md" dot={status === 'active' || status === 'pending'} variant={status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'subtle'}>
    {status === 'active' ? t('已启用') : status === 'pending' ? t('待验证') : t('已禁用')}
  </Badge>;
}

function UserTime({ timestamp }: { timestamp?: number }) {
  if (!timestamp) return <span className="text-muted">—</span>;
  const date = new Date(timestamp * 1000);
  const locale = currentLocale();
  return <time dateTime={date.toISOString()} title={date.toLocaleString(locale)} className="whitespace-nowrap text-sm tabular-nums text-muted">
    {date.toLocaleString(locale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}
  </time>;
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
      return <span className="flex min-w-0 items-center gap-3 max-sm:gap-2 sm:max-w-48">
        <UserAvatar name={label} className="size-8 text-sm" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="truncate font-medium text-ink" title={label}>{label}</strong>
            {user.id === meta.currentUserId && <Badge size="md" className="shrink-0 max-sm:hidden">{t('当前账号')}</Badge>}
          </span>
          {label !== user.username && <small className="truncate text-sm text-muted">{user.username}</small>}
          <span className="line-clamp-2 break-words text-sm text-muted sm:hidden">{user.department_name || meta.departmentNames.get(user.department_id ?? '') || t('未分配')} · {roleDisplayLabels(user.roles, user.role_names).join(', ')}</span>
          <span className="flex flex-wrap items-center gap-1 sm:hidden"><UserStatus status={user.status} />{user.id === meta.currentUserId && <Badge size="md">{t('当前账号')}</Badge>}</span>
        </span>
      </span>;
    },
  }),
  helper.accessor('email', { header: () => t('邮箱'), cell: info => <span className="block max-w-40 truncate" title={info.getValue()}>{info.getValue()}</span> }),
  helper.accessor('phone', { header: () => t('手机号'), cell: info => <span className={info.getValue() ? 'whitespace-nowrap tabular-nums' : 'text-muted'}>{info.getValue() || '—'}</span> }),
  helper.display({
    id: 'login_methods',
    header: () => t('登录方式'),
    cell: info => {
      const methods = info.row.original.login_methods ?? [];
      if (!methods.length) return <span className="text-muted">—</span>;
      return <span className="flex flex-wrap gap-1">{methods.map(method => <Badge key={method} size="md" variant="subtle">{t(loginMethodLabels[method as keyof typeof loginMethodLabels] ?? method)}</Badge>)}</span>;
    },
  }),
  helper.display({
    id: 'role',
    header: () => t('角色'),
    // Catalogue names ride parallel to the role ids (role_names); the helper
    // localizes builtin ids and preserves custom catalogue labels.
    cell: info => <span className="block max-w-48 break-words">{roleDisplayLabels(info.row.original.roles, info.row.original.role_names).join(', ')}</span>,
  }),
  helper.display({
    id: 'department',
    header: () => t('部门'),
    cell: info => {
      const departmentId = info.row.original.department_id;
      const name = info.row.original.department_name || (departmentId ? (info.table.options.meta as UsersTableMeta).departmentNames.get(departmentId) : undefined);
      return <span className={name ? 'block max-w-40 break-words' : 'text-muted'}>{name ?? '—'}</span>;
    },
  }),
  helper.display({
    id: 'post',
    header: () => t('岗位'),
    cell: info => {
      const ids = info.row.original.post_ids ?? [];
      const names = info.row.original.post_names ?? ids.map(id => (info.table.options.meta as UsersTableMeta).postNames.get(id)).filter(Boolean);
      return <span className={names.length ? 'block max-w-40 break-words' : 'text-muted'}>{names.length ? names.join('、') : '—'}</span>;
    },
  }),
  helper.accessor('totp_enabled', { header: () => t('双因素认证'), cell: info => <Badge size="md" dot={info.getValue()} variant={info.getValue() ? 'success' : 'subtle'}>{info.getValue() ? t('已开启') : t('未开启')}</Badge> }),
  helper.accessor('status', {
    header: () => t('状态'),
    cell: info => <UserStatus status={info.row.original.status} />,
  }),
  helper.accessor('created_at', { header: () => t('创建时间'), cell: info => <UserTime timestamp={info.getValue()} /> }),
  helper.accessor('last_login_at', { header: () => t('上次登录'), cell: info => <UserTime timestamp={info.getValue()} /> }),
  helper.display({
    id: 'actions',
    header: () => t('操作'),
    cell: info => {
      const user = info.row.original;
      const meta = info.table.options.meta as UsersTableMeta;
      const actions = [
        ...(meta.onRole ? [{ label: t('编辑'), onSelect: () => meta.onRole?.(user), disabled: meta.pending }] : []),
        ...(meta.onView ? [{ label: t('查看详情'), onSelect: () => meta.onView?.(user) }] : []),
        ...(meta.onResetPassword && meta.canCredentials(user) ? [{ label: t('重置密码'), onSelect: () => meta.onResetPassword?.(user), disabled: meta.pending }] : []),
        ...(meta.canToggle && meta.onToggle ? [{ label: t(user.status === 'active' ? '禁用' : '启用'), onSelect: () => meta.onToggle?.(user), danger: user.status === 'active', disabled: meta.pending }] : []),
      ];
      return <DataTableRowActions label={t('操作')} items={actions} />;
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
  const { can } = usePermissions(metadata);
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
  const routeSize = Number(filterState.page_size || 20);
  const routePageSize = [10, 20, 50, 100].includes(routeSize) ? routeSize : 20;
  const [localPagination, setPagination] = useState<PaginationState>({ pageIndex: routePageIndex, pageSize: routePageSize });
  const pagination = setRouteSearch ? { pageIndex: routePageIndex, pageSize: routePageSize } : localPagination;
  const changePagination = (next: PaginationState) => {
    setPagination(next);
    setRouteSearch?.({ ...filterState, page: String(next.pageIndex + 1), page_size: String(next.pageSize) });
  };
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [roleTarget, setRoleTarget] = useState<User | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [detailTarget, setDetailTarget] = useState<User | null>(null);
  const [bulkTarget, setBulkTarget] = useState<{ action: UserBulkAction; users: User[] } | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const roleOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators && canRead('users:read', 'roleOptions') });
  const list = useQuery({
    queryKey: [administrators ? 'administrators' : 'users', search, pagination, filters],
    queryFn: () => administrators
      ? web.administrators(search, pagination.pageIndex + 1, pagination.pageSize)
      : web.users(search, pagination.pageIndex + 1, filters, pagination.pageSize),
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
    COLUMN_KEYS.map(id => ({ id, label: t(columnLabels[id]) })), ['phone', 'login_methods', 'totp_enabled']);
  // Optional columns add scrollable width rather than squeezing the assignment
  // columns. The default view auto-fits the shell so inline actions stay
  // visible without horizontal scrolling at any width.
  const optionalColumnCount = ['phone', 'login_methods', 'totp_enabled'].filter(id => columnVisibility[id]).length;
  const tableMinWidth = ['', 'sm:min-w-[1440px]', 'sm:min-w-[1600px]', 'sm:min-w-[1760px]'][optionalColumnCount];
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: [administrators ? 'administrators' : 'users'] });
    void invalidateAfter(cache, 'users');
  };
  const update = useMutation({
    // Status toggles omit role: the core keeps the current assignment when the field is absent.
    mutationFn: ({ id, version, status }: { id: string; version: number; status: string }) => (administrators ? web.updateAdministrator(id, { version, status }) : web.updateUser(id, { version, status })),
    onSuccess: () => { message.success(t('{{v0}}状态已更新', { v0: kind })); setStatusTarget(null); refresh(); },
  });
  const rowSelection = useDataTableSelection(features, {
    rows: list.data?.items ?? EMPTY_USERS,
    getKey: user => user.id,
    isSelectable: user => !list.isFetching && user.id !== metadata.current_user?.id && (isSuper || !user.roles.includes('super_admin')),
    labels: { selectAll: t('选择本页用户'), selectRow: user => t('选择用户 {{name}}', { name: user.username }) },
  });
  const selectionKey = JSON.stringify([search, filters, pagination]);
  const previousSelectionKey = useRef(selectionKey);
  if (previousSelectionKey.current !== selectionKey) { previousSelectionKey.current = selectionKey; rowSelection.clear(); }
  const tableSelection = canUpdate && !administrators ? {
    ...rowSelection.selection,
    busy: !!bulkTarget || list.isFetching,
    actions: [
      { id: 'enable', label: t('批量启用'), disabled: !rowSelection.selected.some(user => user.status !== 'active'), onSelect: () => setBulkTarget({ action: 'enable', users: [...rowSelection.selected] }) },
      { id: 'disable', label: t('批量禁用'), variant: 'dangerSoft' as const, disabled: !rowSelection.selected.some(user => user.status !== 'disabled'), onSelect: () => setBulkTarget({ action: 'disable', users: [...rowSelection.selected] }) },
      ...(canDepartments ? [{ id: 'department', label: t('调整部门'), onSelect: () => setBulkTarget({ action: 'department', users: [...rowSelection.selected] }) }] : []),
      ...(canPosts ? [{ id: 'posts', label: t('设置岗位'), onSelect: () => setBulkTarget({ action: 'posts', users: [...rowSelection.selected] }) }] : []),
    ],
  } : undefined;
  const table = useTable({
    features,
    columns: tableSelection ? [rowSelection.column, ...columns] : columns,
    getRowId: user => user.id,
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
      onView: !administrators ? (user: User) => setDetailTarget(user) : undefined,
      onRole: canUpdate ? (user: User) => setRoleTarget(user) : undefined,
      // The reset endpoint is contract-bound to /admin/users; the administrator
      // list keeps its existing actions.
      onResetPassword: !administrators && credentialGrant && can('resetUserPassword') ? (user: User) => setResetTarget(user) : undefined,
    } satisfies UsersTableMeta,
    state: { pagination, columnVisibility },
    onPaginationChange: updater => {
      const next = typeof updater === 'function' ? updater(pagination) : updater;
      changePagination(next);
    },
    manualPagination: true,
    pageCount: list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1,
  });
  return <ListPageShell
    title={t('{{kind}}列表', { kind })}
    description={administrators ? t('管理后台账号及其启用状态') : t('维护账号、组织归属与角色，选择用户后可批量操作。')}
    actions={<>
      {!administrators && <>
        {can('exportUsers') && <SpreadsheetDownload label={t('导出用户')} filename="users.xlsx" load={() => web.exportUsers(search, filters)} />}
        {(can('userImportTemplate') || can('importUsers')) && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="secondary" aria-label={t('更多操作')}><MoreHorizontal size={16} />{t('更多操作')}</Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          {can('importUsers') && <DropdownMenuItem onSelect={() => setImporting(true)}>{t('导入用户')}</DropdownMenuItem>}
          {can('userImportTemplate') && <SpreadsheetDownload menu label={t('下载导入模板')} filename="users-import-template.xlsx" load={() => web.usersImportTemplate()} />}
        </DropdownMenuContent></DropdownMenu>}
      </>}
      {canCreate && <Button onClick={() => setCreating(true)}><UserPlus size={15} />{t('新增{{kind}}', { kind })}</Button>}
    </>}
    toolbar={{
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
        <SimpleSelect aria-label={t('筛选状态')} className="w-32" value={statusFilter}
          onChange={event => setFilter('status', event)}
          options={[
            { value: '', label: t('全部状态') },
            { value: 'active', label: t('已启用') },
            { value: 'pending', label: t('待验证') },
            { value: 'disabled', label: t('已禁用') },
          ]} />
        <Popover><PopoverTrigger asChild><Button variant="secondary" size="sm">{t('更多筛选')}{(postFilter || loginMethodFilter) && <span className="size-1.5 rounded-full bg-button" />}</Button></PopoverTrigger><PopoverContent className="flex flex-col gap-4">
          {canPosts && <SimpleSelect aria-label={t('筛选岗位')} className="w-40" value={postFilter} onChange={value => setFilter('post_id', value)} options={[{ value: '', label: t('全部岗位') }, ...(posts.data?.items ?? []).map(post => ({ value: post.id, label: post.name }))]} />}
          <SimpleSelect aria-label={t('筛选登录方式')} className="w-36" value={loginMethodFilter}
          onChange={event => setFilter('login_method', event)}
          options={[
            { value: '', label: t('全部登录方式') },
            { value: 'local_password', label: t('本地密码') },
            { value: 'enterprise_sso', label: t('企业登录') },
          ]} />
        </PopoverContent></Popover>
        {(search || departmentFilter || roleFilter || postFilter || statusFilter || loginMethodFilter || includeDescendants) && <Button size="sm" variant="ghost" onClick={() => { setLocalFilters({}); setRouteSearch?.({ page_size: String(pagination.pageSize) }); setPagination(current => ({ ...current, pageIndex: 0 })); }}>{t('清除筛选')}</Button>}
      </>,
      columnMenu: { entries: menu, onToggle: toggle },
    }}
    table={{
      table,
      selection: tableSelection,
      actionLayout: 'menu',
      className: `table-fixed ${tableMinWidth} [&_th]:px-2 [&_td]:px-2`,
      columnClassNames: {
        username: 'sm:w-48 sm:min-w-40',
        email: 'sm:w-52',
        phone: 'sm:w-36',
        login_methods: 'sm:w-40',
        totp_enabled: 'sm:w-32',
        status: 'w-20',
        created_at: 'w-44 min-w-44 whitespace-nowrap',
        last_login_at: 'w-44 min-w-44 whitespace-nowrap',
        actions: 'w-20',
      },
      compactHiddenColumns: ['email', 'phone', 'role', 'department', 'post', 'login_methods', 'totp_enabled', 'status', 'created_at', 'last_login_at'],
      pending: list.isPending,
      busy: list.isFetching,
      error: list.error,
      onRetry: () => void list.refetch(),
      empty: { title: t('没有匹配的{{kind}}', { kind }) },
    }}
    pagination={{ table, total: list.data?.total ?? 0, disabled: list.isFetching, onPageSizeChange: pageSize => changePagination({ pageIndex: 0, pageSize }) }}
    overlays={<>
      {detailTarget && <UserDetailsDialog web={web} user={detailTarget} canAccess={can('userAccess')} departmentNames={departmentNames} postNames={postNames} onClose={() => setDetailTarget(null)} />}
      {bulkTarget && <UserBulkDialog web={web} action={bulkTarget.action} users={bulkTarget.users} onClose={() => setBulkTarget(null)} onCompleted={ids => { rowSelection.removeMany(ids); refresh(); }} />}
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
  const adminOptions = useQuery({ queryKey: ['admin-role-options'], queryFn: () => web.adminRoleOptions(), enabled: administrators });
  const userOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators });
  const options = administrators ? adminOptions : userOptions;
  const departmentOptions = useDepartmentOptions(web, departmentsEnabled);
  const posts = usePostsQuery(web, { enabled: postsEnabled });
  const form = useAppForm<UserCreate>({
    schema: 'UserCreate',
    defaultValues: { username: '', email: '', password: '', display_name: '', role: '', role_ids: [role], post_ids: [], department_id: '' },
    onSubmit: async values => {
      if (!values.role_ids?.length || options.isPending || options.isError) return;
      try {
        if (administrators) await web.createAdministrator({ username: values.username, email: values.email, password: values.password, display_name: values.display_name, role: '', role_ids: values.role_ids });
        else await web.createUser({ ...values, department_id: departmentsEnabled && !departmentOptions.isError ? values.department_id || undefined : undefined, post_ids: postsEnabled && !posts.isError ? values.post_ids : undefined });
        message.success(t('{{v0}}已创建', { v0: kind })); onClose(); onCreated();
      } catch (error) { form.applyServerError(error); }
    },
  });
  const roleIds = form.watch('role_ids') ?? [];
  return <FormDrawer title={t('新增{{v0}}', { v0: kind })} onClose={onClose} pending={form.formState.isSubmitting}>
    <AppForm form={form} layout="panel"><AppFormBody>
      <UserFormSection title={t('基本资料')}>
        <AppField name="username" label={t('账号')} hint={t('用作登录，创建后不可修改。')}><Input required minLength={3} maxLength={64} autoComplete="off" /></AppField>
        <AppField name="display_name" label={t('昵称')}><Input maxLength={80} autoComplete="nickname" placeholder={t('留空时显示账号')} /></AppField>
        <AppField name="email" label={t('邮箱')}><Input required type="email" maxLength={254} /></AppField>
        <AppField name="password" label={t('初始密码')} hint={t('密码至少 12 位。')}><Input required type="password" minLength={12} maxLength={128} autoComplete="new-password" /></AppField>
      </UserFormSection>
      {!administrators && <UserFormSection title={t('组织归属')}>
        <AppControllerField name="department_id" label={t('部门')}>{field => <SimpleSelect {...field} aria-label={t('部门')} disabled={!departmentsEnabled || departmentOptions.isLoading || departmentOptions.isError} value={String(field.value ?? '')} onChange={field.onChange} options={[{ value: '', label: t('未分配') }, ...departmentOptions.items]} />}</AppControllerField>
        {(!departmentsEnabled || departmentOptions.isError) && <DirectoryNotice allowed={departmentsEnabled} error={departmentOptions.error} retry={() => void departmentOptions.refetch()} />}
        <AppControllerField name="post_ids" label={t('岗位')}>{({ value, onChange, ...field }) => <UserPostSelect field={field} posts={(posts.data?.items ?? []).filter(post => post.enabled)} value={(value ?? []) as string[]} onChange={onChange} disabled={!postsEnabled} loading={postsEnabled && posts.isLoading} error={postsEnabled ? posts.error : undefined} retry={() => void posts.refetch()} />}</AppControllerField>
        {!postsEnabled && <DirectoryNotice allowed={false} error={null} retry={() => {}} />}
      </UserFormSection>}
      <UserFormSection title={t('角色分配')}>
        <AppControllerField name="role_ids" label={t('角色')} required>{({ value, onChange, ...field }) => <UserRoleSelect field={field} options={options.data?.items ?? []} value={(value ?? []) as string[]} onChange={onChange} loading={options.isLoading} error={options.error} retry={() => void options.refetch()} />}</AppControllerField>
      </UserFormSection>
    </AppFormBody><AppFormFooter>
      <Button variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{t('取消')}</Button>
      <Button type="submit" disabled={!roleIds.length || options.isLoading || options.isError} pending={form.formState.isSubmitting}>{t('创建{{v0}}', { v0: kind })}</Button>
    </AppFormFooter></AppForm>
  </FormDrawer>;
}

type UserEditProps = {
  web: WebClient; administrators: boolean; user: User; rolesEditable: boolean; canCredentials: (user: User) => boolean;
  departmentsEnabled: boolean; postsEnabled: boolean; onClose: () => void; onSaved: () => void;
};
function UserRoleDialog(props: UserEditProps) {
  const [user, setUser] = useState(props.user);
  return <UserEditForm key={`${user.id}:${user.version}`} {...props} user={user} onReloaded={setUser} />;
}
function UserEditForm({ web, administrators, user, rolesEditable, canCredentials, departmentsEnabled, postsEnabled, onClose, onSaved, onReloaded }: UserEditProps & { onReloaded: (user: User) => void }) {
  useLocale();
  const message = useMessage();
  const credentialsEnabled = canCredentials(user);
  const [conflicted, setConflicted] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState<Error | null>(null);
  const adminOptions = useQuery({ queryKey: ['admin-role-options'], queryFn: () => web.adminRoleOptions(), enabled: administrators && rolesEditable });
  const userOptions = useQuery({ queryKey: ['role-options'], queryFn: () => web.roleOptions(), enabled: !administrators && rolesEditable });
  const options = administrators ? adminOptions : userOptions;
  const departmentOptions = useDepartmentOptions(web, departmentsEnabled, user.department_id);
  const posts = usePostsQuery(web, { enabled: postsEnabled });
  const form = useAppForm<UserUpdate>({
    schema: 'UserUpdate',
    defaultValues: { version: user.version, status: user.status, display_name: user.display_name ?? '', email: user.email, role_ids: user.roles, department_id: user.department_id ?? '', post_ids: user.post_ids ?? [] },
    onSubmit: async values => {
      if (conflicted || !values.role_ids?.length || rolesEditable && (options.isLoading || options.isError)) return;
      const changedEmail = values.email?.trim().toLowerCase() !== user.email.trim().toLowerCase();
      if (changedEmail && !credentialsEnabled) return;
      const input: UserUpdate = {
        version: user.version, status: user.status,
        ...(values.display_name?.trim() !== (user.display_name ?? '') ? { display_name: values.display_name?.trim() } : {}),
        ...(changedEmail ? { email: values.email?.trim().toLowerCase() } : {}),
        ...(rolesEditable && JSON.stringify([...values.role_ids].sort()) !== JSON.stringify([...user.roles].sort()) ? { role_ids: values.role_ids } : {}),
        ...(!administrators && departmentsEnabled && !departmentOptions.isLoading && !departmentOptions.isError && values.department_id !== (user.department_id ?? '') ? { department_id: values.department_id } : {}),
        ...(!administrators && postsEnabled && !posts.isLoading && !posts.isError && JSON.stringify([...(values.post_ids ?? [])].sort()) !== JSON.stringify([...(user.post_ids ?? [])].sort()) ? { post_ids: values.post_ids } : {}),
      };
      try {
        if (administrators) await web.updateAdministrator(user.id, input); else await web.updateUser(user.id, input);
        message.success(t('已保存')); onSaved(); onClose();
      } catch (error) { if (error instanceof AppError && error.code === 'ENTITY_CONFLICT') setConflicted(true); else form.applyServerError(error); }
    },
  });
  const saving = form.formState.isSubmitting;
  return <FormDrawer title={t('编辑{{v0}}', { v0: displayLabel(user.display_name, user.username) || user.username })} onClose={onClose} pending={saving}>
    <AppForm form={form} layout="panel"><AppFormBody>
      {conflicted && <Alert variant="danger">{t('记录已被其他人修改，草稿仍保留。请重新读取最新内容后再确认，不能直接覆盖。')}</Alert>}
      {reloadError && <Alert variant="danger">{t(reloadError.message)}</Alert>}
      {conflicted && <Button variant="secondary" onClick={() => setConfirmReload(true)}>{t('重新读取')}</Button>}
      <UserFormSection title={t('基本资料')}>
        <label className="flex flex-col gap-1.5 text-sm"><span className="font-medium text-ink">{t('账号')}</span><Input value={user.username} readOnly aria-readonly="true" aria-label={t('账号')} /></label>
        <AppField name="display_name" label={t('昵称')}><Input maxLength={80} autoComplete="nickname" placeholder={user.username} /></AppField>
        <AppField name="email" label={t('邮箱')} hint={!credentialsEnabled ? t('修改邮箱需要凭据管理权限；管理权限账号仅超级管理员可修改。') : undefined}><Input type="email" maxLength={254} readOnly={!credentialsEnabled} aria-readonly={!credentialsEnabled} /></AppField>
      </UserFormSection>
      {!administrators && <UserFormSection title={t('组织归属')}>
        <AppControllerField name="department_id" label={t('部门')}>{field => <SimpleSelect {...field} aria-label={t('部门')} disabled={!departmentsEnabled || departmentOptions.isLoading || departmentOptions.isError} value={String(field.value ?? '')} onChange={field.onChange} options={[
          { value: '', label: t('未分配') }, ...departmentOptions.items,
          ...(user.department_id && !departmentOptions.items.some(item => item.value === user.department_id) ? [{ value: user.department_id, label: user.department_name || user.department_id }] : []),
        ]} />}</AppControllerField>
        {(!departmentsEnabled || departmentOptions.isError) && <DirectoryNotice allowed={departmentsEnabled} error={departmentOptions.error} retry={() => void departmentOptions.refetch()} />}
        <AppControllerField name="post_ids" label={t('岗位')}>{({ value, onChange, ...field }) => <UserPostSelect field={field} posts={posts.data?.items ?? []} value={(value ?? []) as string[]} retained={user.post_ids} retainedNames={user.post_names} onChange={onChange} disabled={!postsEnabled || posts.isError} loading={postsEnabled && posts.isLoading} />}</AppControllerField>
        {(!postsEnabled || posts.isError) && <DirectoryNotice allowed={postsEnabled} error={posts.error} retry={() => void posts.refetch()} />}
      </UserFormSection>}
      <UserFormSection title={t('角色分配')}>
        <AppControllerField name="role_ids" label={t('角色')} required>{({ value, onChange, ...field }) => <UserRoleSelect field={field} options={options.data?.items ?? []} value={(value ?? []) as string[]} retained={user.roles} retainedNames={user.role_names} onChange={onChange} disabled={!rolesEditable} loading={rolesEditable && options.isLoading} error={rolesEditable ? options.error : undefined} retry={() => void options.refetch()} />}</AppControllerField>
      </UserFormSection>
    </AppFormBody><AppFormFooter>
      <Button variant="secondary" disabled={saving} onClick={onClose}>{t('取消')}</Button>
      <Button type="submit" pending={saving} disabled={conflicted || !form.watch('role_ids')?.length || rolesEditable && (options.isLoading || options.isError)}>{t('保存')}</Button>
    </AppFormFooter></AppForm>
    {confirmReload && <ConfirmDialog title={t('重新读取')} description={t('重新读取会丢弃当前草稿，是否继续？')} confirmLabel={t('重新读取')} cancelLabel={t('取消')} pending={reloading} onCancel={() => setConfirmReload(false)} onConfirm={async () => {
      setReloading(true);
      try {
        const fresh = (await (administrators ? web.administrators(user.username, 1) : web.users(user.username, 1))).items.find(item => item.id === user.id);
        if (!fresh) throw new Error(t('账号已不存在或不在可见范围内'));
        onReloaded(fresh);
      } catch (error) { setReloadError(error as Error); setConfirmReload(false); }
      finally { setReloading(false); }
    }} />}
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

function SpreadsheetDownload({ label, filename, load, menu = false }: { label: string; filename: string; load: () => Promise<Blob>; menu?: boolean }) {
  const download = useMutation({ mutationFn: load, onSuccess: blob => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  return menu ? <DropdownMenuItem disabled={download.isPending} onSelect={() => download.mutate()}>{label}</DropdownMenuItem> : <Button variant="secondary" pending={download.isPending} onClick={() => download.mutate()}>{label}</Button>;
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
