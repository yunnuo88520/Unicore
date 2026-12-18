// Author: yunnuo <ymz@ebox.vip>
// Description: Separate role profile and authorization drawers with versioned saves and independent grants.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Circle, FileText, FolderTree, Link2, ListChecks, Lock, Search, ShieldCheck } from 'lucide-react';
import { AppError, operations } from '@unicore/sdk';
import { roleDisplayLabel } from '../../role-display';
import { OperationCatalogue } from './api-operations';
import type { NavigationNode, PermissionDefinition, Role, RoleSaveInput, WebClient } from '@unicore/sdk';
import { defineMessages, t, useLocale } from '../../i18n';
import { buildMenuTree, directoryTitle, isRegisteredPage, sectionTitle, type MenuTreeNode } from '../../navigation';
import { routes } from '../../routes';
import { buildDepartmentTree, departmentEffectiveEnabled, flattenDepartmentTree, useDepartmentsQuery } from '../../queries';
import { operationPermissionsAllow } from '../../permissions';
import { Label, FormDrawerCancel, Alert, Badge, Button, Checkbox, ConfirmDialog, FormDrawer, Input, SimpleSelect, Switch, TabsPrimitive, Textarea, useMessage } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { FieldFeedback, AppFormBody, AppFormFooter } from '@unicore/form';

// Data scopes apply to the resource permissions held by each role.
const dataScopeLabels = defineMessages({ self: '仅本人', dept: '本部门', dept_and_below: '本部门及以下', custom: '自定义', all: '全部' });
const dataScopeDescriptions = defineMessages({
  all: '可访问全部账号与业务数据',
  dept_and_below: '可访问所属部门及全部下级部门的数据',
  dept: '可访问所属部门内的数据',
  self: '仅可访问本人创建或负责的数据',
  custom: '手动选择角色可访问的部门范围',
});
// Broad to narrow is easier to scan than the historical select order.
const DATA_SCOPES: (keyof typeof dataScopeLabels)[] = ['all', 'dept_and_below', 'dept', 'self', 'custom'];

export function dataScopeText(role: Pick<Role, 'data_scope' | 'department_ids'>): string {
  // The backend fails closed to self, so unknown values render as self too.
  return role.data_scope === 'custom'
    ? t('自定义 · {{count}} 个部门', { count: role.department_ids?.length ?? 0 })
    : t(dataScopeLabels[role.data_scope] ?? dataScopeLabels.self);
}

// Same display fallback as the navigation projection: the node's own label
// first, then the registered page's route label, then localized directory
// titles for the seeded empty-label directories. Raw ids stay the last resort
// so unnamed nodes in tests and E2E remain locatable.
function nodeLabel(node: NavigationNode): string {
  if (node.label) return t(node.label);
  if (node.route_id && isRegisteredPage(node.route_id)) return t(routes[node.route_id].label);
  if (node.type === 'directory') return t(directoryTitle(node.id));
  return t(node.id);
}

// Reserved metadata is supplied by the backend, including module contributions.
function lockedReason(permission: PermissionDefinition): string | null {
  return permission.super_admin ? t('仅超级管理员') : null;
}

type CatalogOperation = { id: string; uiPage?: string; method: string; path: string; permissions: readonly string[]; permissionMode?: string; identityRealm?: string };
const catalogOperations: CatalogOperation[] = Object.entries(operations)
  .filter(([, op]) => !op.superAdmin && op.permissions.length > 0
    && ['session', 'authenticated', 'platform-session'].includes(op.access)
    && !/\/auth\/|\/account|\/bootstrap$/.test(op.path))
  .map(([id, op]) => ({ id, ...op }));
const operationMeta = (id: string) => catalogOperations.find(op => op.id === id);

const routePermission = (routeId: string | undefined): string | undefined =>
  routeId && isRegisteredPage(routeId) ? (routes[routeId] as { permission?: string }).permission : undefined;

// Submission permissions are one union: manual grants from the advanced
// catalogue plus everything the current selection implies — route points of
// granted pages, points of granted action nodes and of checked API operations.
// The backend stays the enforcement point; this only keeps the payload valid.
function derivePermissions(nodes: NavigationNode[], menus: readonly string[], actions: readonly string[], operationIds: readonly string[], manual: readonly string[]): string[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const points = new Set(manual);
  for (const id of menus) { const permission = routePermission(byId.get(id)?.route_id); if (permission) points.add(permission); }
  for (const id of actions) { const permission = byId.get(id)?.permission; if (permission) points.add(permission); }
  for (const id of operationIds) { const op = operationMeta(id); if (op?.permissionMode !== 'any') for (const permission of op?.permissions ?? []) points.add(permission); }
  return [...points];
}

// The payload the current selection saves: the derived point union plus the
// operations and actions it actually legitimizes. Shared by the submit handler
// and the change handlers so the tree never shows a grant the save would
// silently drop — an unchecked operation or revoked point takes its dependent
// buttons with it instead of failing only at submit time.
function effectiveSelection(nodes: NavigationNode[], menus: readonly string[], actions: readonly string[], operationIds: readonly string[], manual: readonly string[]): { permissions: string[]; operations: string[]; actions: string[] } {
  const permissions = derivePermissions(nodes, menus, actions, operationIds, manual);
  const operations = operationIds.filter(id => operationPermissionsAllow(permissions, id));
  const byId = new Map(nodes.map(node => [node.id, node]));
  const granted = new Set(operations);
  return {
    permissions,
    operations,
    actions: actions.filter(id => {
      const node = byId.get(id);
      return !!node?.permission && permissions.includes(node.permission) && node.operation_ids.every(op => granted.has(op));
    }),
  };
}

type ActionGroup = { key: string; label: string; hint: string; ids: string[]; nodes: NavigationNode[] };

function SectionHeading({ icon, title, description, aside }: { icon: ReactNode; title: string; description: string; aside?: ReactNode }) {
  return <div className="flex min-w-0 items-start gap-3">
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary-line bg-primary-soft text-accent" aria-hidden="true">{icon}</span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      <p className="mt-0.5 text-sm leading-5 text-muted">{description}</p>
    </div>
  </div>;
}

export function RoleEditor({ web, realm, role, source, permissions, mode = 'profile', onClose, onSaved }: {
  web: WebClient; realm: Role['realm']; role?: Role; source?: Role; mode?: 'profile' | 'authorization'; permissions: PermissionDefinition[]; onClose: () => void; onSaved: () => void;
}) {
  useLocale();
  const message = useMessage();
  const authorizing = mode === 'authorization';
  // Edits mutate the role itself; copies start from the source's grants but
  // always create a new role, so the strict create-time validation applies.
  // The builtin user role's data scope is an ordinary operator decision; its
  // code and status stay locked while super_admin never opens this editor.
  const baseline = role ?? source;
  const [storedName, setStoredName] = useState(role?.name ?? '');
  const [version, setVersion] = useState(role?.version);
  const [conflicted, setConflicted] = useState(false);
  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const disableConfirmed = useRef(false);
  const [confirmNoPages, setConfirmNoPages] = useState(false);
  const noPagesBypass = useRef(false);
  const [name, setName] = useState(role ? roleDisplayLabel(role) : (source ? t('{{name}} 副本', { name: roleDisplayLabel(source) }) : ''));
  const [nameEdited, setNameEdited] = useState(false);
  const [nameError, setNameError] = useState('');
  // Copies never reuse the source code: the create path generates one when the
  // field stays empty, so the unique catalog code cannot collide.
  const [code, setCode] = useState(role?.code ?? '');
  const [codeError, setCodeError] = useState('');
  const [description, setDescription] = useState(baseline?.description ?? '');
  const [sort, setSort] = useState(baseline?.sort ?? 0);
  const [sortError, setSortError] = useState('');
  const [enabled, setEnabled] = useState(role?.enabled ?? true);
  const [grants, setGrants] = useState<string[]>(baseline?.permissions ?? []);
  const [dataScope, setDataScope] = useState<Role['data_scope']>(baseline?.data_scope ?? 'self');
  const [departmentIds, setDepartmentIds] = useState<string[]>(baseline?.department_ids ?? []);
  const [departmentSearch, setDepartmentSearch] = useState('');
  const [menuIds, setMenuIds] = useState<string[]>(baseline?.menu_ids ?? []);
  const [actionIds, setActionIds] = useState<string[]>(baseline?.action_ids ?? []);
  const [operationIds, setOperationIds] = useState<string[]>(baseline?.operation_ids ?? []);
  const draft = JSON.stringify([name, code, description, sort, enabled, grants, dataScope, departmentIds, menuIds, actionIds, operationIds]);
  const original = useRef(draft);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [accessTab, setAccessTab] = useState<'pages' | 'advanced'>('pages');
  const [search, setSearch] = useState('');
  const navigation = useQuery({ queryKey: ['menu-config'], queryFn: () => web.menuConfig(), enabled: authorizing });
  const sections = navigation.data?.sections ?? [];
  const nodes = navigation.data?.nodes ?? [];
  const byId = useMemo(() => new Map(nodes.map(node => [node.id, node])), [nodes]);
  const tree = useMemo(() => buildMenuTree({ sections, nodes }), [sections, nodes]);
  // Derived button nodes ride their owning page: one disclosure per page keeps
  // the tree scannable while the grants stay per action node.
  const actionsByParent = useMemo(() => {
    const map = new Map<string, NavigationNode[]>();
    for (const node of nodes) {
      if (node.type !== 'action' || !node.parent_id) continue;
      const bucket = map.get(node.parent_id) ?? [];
      bucket.push(node);
      map.set(node.parent_id, bucket);
    }
    return map;
  }, [nodes]);
  // Checking a node collects its whole non-action subtree AND its ancestor
  // chain: the navigation projection only renders pages whose ancestors are
  // granted, so a child checked without its directory would stay invisible.
  const descendants = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return []; seen.add(id);
    return [id, ...nodes.filter(child => child.parent_id === id && child.type !== 'action').flatMap(child => descendants(child.id, seen))];
  };
  const ancestorsOf = (id: string): string[] => {
    const chain: string[] = [];
    const seen = new Set<string>([id]);
    let cursor = nodes.find(node => node.id === id)?.parent_id;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const parent = nodes.find(node => node.id === cursor);
      if (!parent) break;
      if (parent.type !== 'action') chain.push(parent.id);
      cursor = parent.parent_id;
    }
    return chain;
  };
  // Workspace surfaces describe the page, never the role's historical category.
  const pageOperations = (pageId: string): CatalogOperation[] => {
    const page = byId.get(pageId);
    return catalogOperations.filter(op => op.uiPage === page?.route_id
      && (!op.identityRealm || page?.surfaces.includes(op.identityRealm as 'user' | 'administrator')));
  };
  const reservedNode = (node: NavigationNode) => permissions.some(point => point.id === routePermission(node.route_id) && (point.super_admin || (role?.id === 'user' && !point.assignable)));
  const operationLocked = (op: CatalogOperation) => {
    const permittedPoint = (point: string) => permissions.some(definition => definition.id === point && !definition.super_admin && (role?.id !== 'user' || definition.assignable));
    return op.permissionMode === 'any' ? !op.permissions.some(permittedPoint) : !op.permissions.every(permittedPoint);
  };
  const selectableMenu = (node: NavigationNode) => !node.disabled && !reservedNode(node)
    && ancestorsOf(node.id).every(id => { const parent = byId.get(id); return !!parent && !parent.disabled && !reservedNode(parent); });
  const toggleMenu = (node: NavigationNode, checked: boolean) => {
    const ids = [...descendants(node.id), ...(checked ? ancestorsOf(node.id) : [])].filter(id => !checked || selectableMenu(byId.get(id)!));
    setMenuIds(current => checked ? [...new Set([...current, ...ids])] : current.filter(id => !ids.includes(id)));
    // Page selection is read-only by default; writes/buttons are explicit.
    if (checked) {
      const points = derivePermissions(nodes, [...menuIds, ...ids], actionIds, operationIds, grants);
      setOperationIds(current => [...new Set([...current, ...ids.flatMap(id => pageOperations(id).filter(op => op.method === 'GET' && operationPermissionsAllow(points, op.id) && (!op.identityRealm || op.identityRealm === (byId.get(id)?.surfaces.includes('user') ? 'user' : 'administrator'))).map(op => op.id))])]);
    }
  };
  const selectAllPages = () => {
    const ids = nodes.filter(node => node.type !== 'action' && selectableMenu(node)).map(node => node.id);
    const nextMenus = [...new Set([...menuIds, ...ids])];
    const points = derivePermissions(nodes, nextMenus, actionIds, operationIds, grants);
    setMenuIds(nextMenus);
    setOperationIds(current => [...new Set([...current, ...ids.flatMap(id => pageOperations(id)
      .filter(op => op.method === 'GET' && !operationLocked(op) && operationPermissionsAllow(points, op.id) && (!op.identityRealm || op.identityRealm === (byId.get(id)?.surfaces.includes('user') ? 'user' : 'administrator')))
      .map(op => op.id))])]);
  };
  const clearAuthorization = () => { setMenuIds([]); setActionIds([]); setOperationIds([]); setGrants([]); };
  const selectOperations = (next: string[]) => {
    const selection = effectiveSelection(nodes, menuIds, actionIds, next, grants);
    setOperationIds(selection.operations);
    setActionIds(selection.actions);
  };
  const departments = useDepartmentsQuery(web, { enabled: !authorizing && dataScope === 'custom' });
  const departmentTree = useMemo(() => buildDepartmentTree(departments.data?.items ?? []), [departments.data]);
  const departmentStatus = useMemo(() => departmentEffectiveEnabled(departmentTree), [departmentTree]);
  const departmentItems = useMemo(() => flattenDepartmentTree(departmentTree).filter(({ department }) => {
    const enabled = departmentStatus.get(department.id) ?? department.enabled;
    return enabled || departmentIds.includes(department.id);
  }), [departmentTree, departmentStatus, departmentIds]);
  const filteredDepartments = useMemo(() => {
    const needle = departmentSearch.trim().toLowerCase();
    if (!needle) return departmentItems;
    return departmentItems.filter(({ department }) => `${department.name} ${department.code}`.toLowerCase().includes(needle));
  }, [departmentItems, departmentSearch]);
  const groups = useMemo(() => {
    const result: { group: string; items: PermissionDefinition[] }[] = [];
    for (const permission of permissions) {
      const bucket = result.find(entry => entry.group === permission.group);
      if (bucket) bucket.items.push(permission);
      else result.push({ group: permission.group, items: [permission] });
    }
    return result;
  }, [permissions]);
  const effectivePermissions = useMemo(() => derivePermissions(nodes, menuIds, actionIds, operationIds, grants), [nodes, menuIds, actionIds, operationIds, grants]);
  const selectedPages = useMemo(() => menuIds.filter(id => byId.get(id)?.type === 'page').length, [menuIds, byId]);
  const selectedPoints = useMemo(() => groups.reduce((count, group) => count + group.items.filter(permission => effectivePermissions.includes(permission.id)).length, 0), [groups, effectivePermissions]);
  const save = useMutation({
    mutationFn: (input: RoleSaveInput) => (role ? web.updateRole(role.id, input) : web.createRole(input)),
    onSuccess: () => { message.success(t(authorizing ? '角色权限已更新' : role ? '角色已更新' : '角色已创建')); onSaved(); },
    onError: error => {
      if (role && error instanceof AppError && ['ENTITY_CONFLICT', 'VERSION_CONFLICT'].includes(error.code)) setConflicted(true);
      message.error(t(error.message));
    },
  });
  // Refresh is explicit and discards the draft only after confirmation. Never
  // replace its version and replay a rejected update automatically.
  const reload = useMutation({
    mutationFn: () => web.roles(),
    onSuccess: data => {
      const fresh = data.items.find(item => item.id === role?.id);
      if (!fresh) { message.error(t('角色已不存在，请关闭后重新选择')); return; }
      setVersion(fresh.version);
      original.current = JSON.stringify([roleDisplayLabel(fresh), fresh.code ?? '', fresh.description ?? '', fresh.sort ?? 0, fresh.enabled !== false, fresh.permissions, fresh.data_scope, fresh.department_ids ?? [], fresh.menu_ids, fresh.action_ids, fresh.operation_ids]);
      setStoredName(fresh.name);
      setName(roleDisplayLabel(fresh));
      setNameEdited(false);
      setCode(fresh.code ?? '');
      setDescription(fresh.description ?? '');
      setSort(fresh.sort ?? 0);
      setSortError('');
      setEnabled(fresh.enabled !== false);
      setGrants(fresh.permissions);
      setDataScope(fresh.data_scope);
      setDepartmentIds(fresh.department_ids ?? []);
      setMenuIds(fresh.menu_ids); setActionIds(fresh.action_ids); setOperationIds(fresh.operation_ids);
      setConflicted(false); setConfirmRefresh(false); save.reset();
    },
  });
  const pending = save.isPending || reload.isPending;
  const toggle = (id: string, checked: boolean) => {
    setGrants(current => checked ? [...current, id] : current.filter(value => value !== id));
    if (checked) return;
    // Revoke dependants before deriving the remaining union, otherwise the
    // selected API/action would immediately put the point back.
    const nextMenus = menuIds.filter(menu => routePermission(byId.get(menu)?.route_id) !== id);
    const nextActions = actionIds.filter(action => byId.get(action)?.permission !== id);
    const nextOperations = operationIds.filter(operation => {
      const op = operationMeta(operation);
      return op?.permissionMode === 'any'
        ? operationPermissionsAllow(effectivePermissions.filter(point => point !== id), operation)
        : !op?.permissions.includes(id);
    });
    const nextPoints = derivePermissions(nodes, nextMenus, nextActions, nextOperations, grants.filter(value => value !== id)).filter(point => point !== id);
    const selection = effectiveSelection(nodes, nextMenus, nextActions, nextOperations, nextPoints);
    setMenuIds(nextMenus);
    setOperationIds(selection.operations);
    setActionIds(selection.actions);
  };
  const toggleDepartment = (id: string, checked: boolean) => setDepartmentIds(current => checked ? [...current, id] : current.filter(value => value !== id));
  const selectAllDepartments = () => {
    // Only enabled departments are newly selectable. An existing stopped
    // assignment stays removable so the operation never silently drops it.
    const enabled = departmentItems.filter(({ department }) => departmentStatus.get(department.id) ?? department.enabled).map(({ department }) => department.id);
    const stopped = departmentIds.filter(id => departmentItems.some(({ department }) => department.id === id && !(departmentStatus.get(id) ?? department.enabled)));
    setDepartmentIds([...new Set([...stopped, ...enabled])]);
  };
  const clearDepartments = () => setDepartmentIds([]);
  const submit = () => {
    if (conflicted || pending || (role && version === undefined) || (authorizing && (!role || navigation.isPending || navigation.isError))) return;
    const trimmed = name.trim();
    if (!trimmed) { setNameError(t('请输入角色名称')); return; }
    if (trimmed.length > 80) { setNameError(t('最多 {{count}} 个字符', { count: 80 })); return; }
    setNameError('');
    const normalizedCode = code.trim().toUpperCase();
    if (normalizedCode && (!/^[A-Z0-9][A-Z0-9_-]*$/.test(normalizedCode) || normalizedCode.length > 64)) {
      setCodeError(t('编码需以字母或数字开头，仅使用大写字母、数字、下划线或连字符，最多 64 个字符。'));
      return;
    }
    if (!Number.isInteger(sort) || sort < 0) {
      setSortError(t('排序需为不小于 0 的整数。'));
      return;
    }
    setCodeError(''); setSortError('');
    const profile = {
      ...(normalizedCode ? { code: normalizedCode } : {}),
      description: description.trim(),
      sort,
      enabled,
      data_scope: dataScope,
      department_ids: dataScope === 'custom' ? departmentIds : [],
    };
    let input: RoleSaveInput;
    if (authorizing && role) {
      const selection = effectiveSelection(nodes, menuIds, actionIds, operationIds, grants);
      // Only authorization fields are replaced. Metadata stays on the server.
      input = { name: storedName, version, permissions: selection.permissions,
        menu_ids: menuIds, action_ids: selection.actions, operation_ids: selection.operations };
      if (!noPagesBypass.current && !menuIds.some(id => byId.get(id)?.type === 'page')) {
        setConfirmNoPages(true); return;
      }
    } else {
      // Profile edits must never derive or replace the stored grant sets.
      input = role
        ? { name: nameEdited ? trimmed : storedName, version, permissions: grants, ...profile }
        : { name: trimmed, realm, permissions: baseline?.permissions ?? [], ...profile,
            menu_ids: baseline?.menu_ids ?? [], action_ids: baseline?.action_ids ?? [],
            operation_ids: baseline?.operation_ids ?? [] };
      if (role?.enabled && !enabled && !disableConfirmed.current) { setConfirmDisable(true); return; }
    }
    disableConfirmed.current = false; noPagesBypass.current = false;
    save.mutate(input);
  };
  const needle = search.trim().toLowerCase();
  // Buttons and linked operations of a page participate in the search haystack
  // so a hit opens the page's detail panel instead of hiding the row.
  const detailHaystack = (parentId: string) => [
    ...(actionsByParent.get(parentId) ?? []).map(node => `${nodeLabel(node)} ${node.permission ?? ''} ${node.operation_ids.join(' ')}`),
    ...pageOperations(parentId).map(op => `${op.id} ${op.method} ${op.path}`),
  ].join(' ').toLowerCase();
  const matches = (node: NavigationNode) => !needle
    || `${nodeLabel(node)} ${node.permission ?? ''} ${node.operation_ids.join(' ')}`.toLowerCase().includes(needle)
    || detailHaystack(node.id).includes(needle);
  // While searching, ancestors of a match stay visible so hits keep context;
  // matching parents keep all of their children as plain context.
  const filterTree = (items: MenuTreeNode[]): MenuTreeNode[] | null => {
    const kept: MenuTreeNode[] = [];
    for (const item of items) {
      const children = filterTree(item.children.filter(child => child.node.type !== 'action'));
      if (matches(item.node) || children) kept.push(children ? { node: item.node, children } : item);
    }
    return kept.length ? kept : null;
  };
  const actionGroups = (parentId: string): ActionGroup[] => {
    const result: ActionGroup[] = [];
    for (const node of actionsByParent.get(parentId) ?? []) {
      const branch = node.operation_ids.some(id => operationMeta(id)?.permissionMode === 'any') ? permissions.find(point => point.id === node.permission) : undefined;
      const name = nodeLabel(node);
      const branchName = branch ? t(branch.name) : '';
      // A branch label only disambiguates a differently named permission
      // point; repeating the button name adds scannable noise, not context.
      const title = branchName && branchName !== name ? `${name} · ${branchName}` : name;
      const managementVariant = byId.get(parentId)?.surfaces.includes('user') && node.operation_ids.length > 0 && node.operation_ids.every(id => operationMeta(id)?.identityRealm === 'administrator');
      const label = managementVariant && !title.includes(t('管理工作台')) ? t('{{name}} · 管理工作台', { name: title }) : title;
      const bucket = result.find(item => item.label === label);
      if (bucket) {
        bucket.ids.push(node.id);
        bucket.nodes.push(node);
        if (node.permission && !bucket.hint.includes(node.permission)) bucket.hint = `${bucket.hint} / ${node.permission}`;
        for (const operation of node.operation_ids) if (!bucket.hint.includes(operation)) bucket.hint = `${bucket.hint} · ${operation}`;
      } else {
        result.push({ key: node.id, label, hint: [node.permission, ...node.operation_ids].filter(Boolean).join(' · '), ids: [node.id], nodes: [node] });
      }
    }
    return result;
  };
  const actionLocked = (node: NavigationNode) => !node.permission || permissions.some(point => point.id === node.permission && (point.super_admin || (role?.id === 'user' && !point.assignable)));
  const expandEverything = () => {
    setCollapsed(new Set());
    setExpanded(new Set(nodes.filter(node => node.type === 'page' && ((actionsByParent.get(node.id)?.length ?? 0) > 0 || pageOperations(node.id).length > 0)).map(node => node.id)));
  };
  const collapseEverything = () => {
    setCollapsed(new Set(nodes.filter(node => node.type !== 'action' && nodes.some(child => child.parent_id === node.id)).map(node => node.id)));
    setExpanded(new Set());
  };
  const renderRow = (item: MenuTreeNode, depth: number): ReactNode => {
    const { node } = item;
    const menuChildren = item.children.filter(child => child.node.type !== 'action');
    const groups = actionGroups(node.id);
    const pageOps = node.type === 'page' ? pageOperations(node.id) : [];
    const hasChildren = menuChildren.length > 0;
    const hasDetail = groups.length > 0 || pageOps.length > 0;
    const detailOpen = (!!needle && (groups.some(group => `${group.label} ${group.hint}`.toLowerCase().includes(needle)) || pageOps.some(op => `${op.id} ${op.method} ${op.path}`.toLowerCase().includes(needle)))) || expanded.has(node.id);
    const open = hasChildren ? !!needle || !collapsed.has(node.id) : detailOpen;
    const selectedSelf = menuIds.includes(node.id);
    const NodeIcon = node.type === 'directory' ? FolderTree : node.type === 'link' ? Link2 : node.type === 'page' ? FileText : Circle;
    // Implied permission points: the page's route point once granted plus the
    // points of every checked action and operation underneath it.
    const implied: string[] = [];
    const imply = (point?: string) => { if (point && !implied.includes(point)) implied.push(point); };
    if (selectedSelf) imply(routePermission(node.route_id));
    for (const group of groups) for (const action of group.nodes) if (actionIds.includes(action.id)) imply(action.permission);
    for (const op of pageOps) if (operationIds.includes(op.id)) for (const point of op.permissions) imply(point);
    return <div key={node.id} className="flex min-w-0 flex-col">
      <div className={cn('flex min-h-9 items-center gap-1.5 rounded-md px-1.5 transition-colors hover:bg-surface-hover', selectedSelf && 'bg-surface-hover')}
        style={{ paddingInlineStart: `${depth * 16 + 6}px` }}>
        {hasChildren || hasDetail
          ? <Button variant="ghost" size="icon" className="size-6 shrink-0" aria-label={t('展开或收起 {{name}}', { name: nodeLabel(node) })} aria-expanded={open} disabled={pending}
              onClick={() => {
                if (hasChildren) setCollapsed(current => { const next = new Set(current); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; });
                if (hasDetail) setExpanded(current => { const next = new Set(current); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; });
              }}>
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </Button>
          : <span className="size-6 shrink-0" aria-hidden="true" />}
        <Checkbox aria-label={nodeLabel(node)} disabled={pending || node.disabled || (!selectedSelf && !selectableMenu(node))}
          checked={(() => { const ids = descendants(node.id).filter(id => menuIds.includes(id) || selectableMenu(byId.get(id)!)); const selected = ids.filter(id => menuIds.includes(id)).length; return ids.length > 0 && selected === ids.length ? true : selected ? 'indeterminate' : false; })()}
          onChange={checked => toggleMenu(node, checked)} />
        <NodeIcon size={14} className={cn('shrink-0', selectedSelf ? 'text-accent' : 'text-subtle')} aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn('truncate text-sm', selectedSelf ? 'font-medium text-ink' : 'text-ink')}>{nodeLabel(node)}</span>
          {node.type === 'page' && routePermission(node.route_id) && <span className="sr-only">{routePermission(node.route_id)}</span>}
        </span>
        {node.disabled && <Badge variant="warning">{t('已禁用')}</Badge>}
      </div>
      {hasDetail && detailOpen && <div className="mb-2 mt-1 flex flex-col gap-2 border-s border-line ps-3 pe-1" style={{ marginInlineStart: `${(depth + 1) * 16 + 28}px` }}>
        {groups.length > 0 && <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <small className="text-2xs font-semibold text-ink">{t('按钮')}</small>
            <small className={cn('text-2xs', groups.some(group => group.ids.some(id => actionIds.includes(id))) ? 'font-medium text-accent' : 'text-subtle')}>{t('已选 {{selected}}/{{total}}', { selected: groups.reduce((count, group) => count + group.ids.filter(id => actionIds.includes(id)).length, 0), total: groups.reduce((count, group) => count + group.ids.length, 0) })}</small>
          </div>
          <div className="flex flex-col gap-1">
            {groups.map(group => {
              const selected = group.ids.filter(id => actionIds.includes(id)).length;
              return <label key={group.key} className={cn('flex min-h-8 items-center gap-2 rounded-md px-2 transition-colors hover:bg-surface-hover', selected && 'bg-surface-hover')} title={group.hint}>
                <Checkbox aria-label={group.label} disabled={pending || group.nodes.some(node => node.disabled) || (!selected && group.nodes.some(node => actionLocked(node)))}
                  checked={selected === group.ids.length ? true : selected ? 'indeterminate' : false}
                  onChange={checked => {
                    setActionIds(current => checked ? [...new Set([...current, ...group.ids])] : current.filter(id => !group.ids.includes(id)));
                    if (checked) {
                      setGrants(current => [...new Set([...current, ...group.nodes.flatMap(node => node.permission ? [node.permission] : [])])]);
                      setOperationIds(current => [...new Set([...current, ...group.nodes.flatMap(node => node.operation_ids)])]);
                    }
                  }} />
                <span className={cn('min-w-0 flex-1 truncate text-sm', selected ? 'font-medium text-accent' : 'text-ink')}>{group.label}</span>
                {group.ids.length > 1 && <span className="shrink-0 text-2xs text-subtle">×{group.ids.length}</span>}
              </label>;
            })}
          </div>
        </div>}
        {pageOps.length > 0 && <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <small className="text-2xs font-semibold text-ink">{t('API 操作')}</small>
            <small className={cn('text-2xs', pageOps.some(op => operationIds.includes(op.id)) ? 'font-medium text-accent' : 'text-subtle')}>{t('已选 {{selected}}/{{total}}', { selected: pageOps.filter(op => operationIds.includes(op.id)).length, total: pageOps.length })}</small>
          </div>
          <div className="flex flex-col gap-1">
            {pageOps.map(op => <label key={op.id} className={cn('flex min-h-8 items-center gap-1.5 rounded-md border px-2 py-1 transition-colors', operationIds.includes(op.id) ? 'border-primary-line bg-primary-soft/40' : 'border-line bg-surface hover:border-primary-line hover:bg-primary-soft/30')}
              title={`${op.method} ${op.path} · ${op.permissions.join(', ')}`}>
              <Checkbox aria-label={op.id} disabled={pending || (!operationIds.includes(op.id) && (operationLocked(op) || (op.permissionMode === 'any' && !operationPermissionsAllow(effectivePermissions, op.id))))}
                checked={operationIds.includes(op.id)} onChange={checked => {
                  // Unchecking an operation stops its buttons from riding along:
                  // the visible tree keeps matching what the save will keep.
                  const nextOperations = checked ? [...new Set([...operationIds, op.id])] : operationIds.filter(id => id !== op.id);
                  const selection = effectiveSelection(nodes, menuIds, actionIds, nextOperations, grants);
                  setOperationIds(nextOperations);
                  setActionIds(selection.actions);
                }} />
              <span className="shrink-0 rounded-md border border-primary-line bg-primary-soft px-1.5 py-0.5 font-mono text-2xs font-semibold text-accent">{op.method}</span>
              <code className="min-w-0 flex-1 truncate font-mono text-sm text-muted">{op.id}</code>
            </label>)}
          </div>
        </div>}
        {implied.length > 0 && <div className="flex flex-wrap items-center gap-1 border-t border-primary-line/60 pt-1.5">
          <small className="text-2xs text-muted">{t('权限点')}</small>
          {implied.map(point => {
            const definition = permissions.find(item => item.id === point);
            return <span key={point} className="rounded-full border border-primary-line bg-surface px-2 py-0.5 text-2xs font-medium text-accent" title={point}>{definition ? t(definition.name) : point}</span>;
          })}
        </div>}
      </div>}
      {(!!needle || !collapsed.has(node.id)) && hasChildren && menuChildren.map(child => renderRow(child, depth + 1))}
    </div>;
  };
  return <FormDrawer dirty={draft !== original.current} title={authorizing && role ? t('分配权限：{{name}}', { name: roleDisplayLabel({ ...role, name: storedName }) }) : t(role ? '编辑角色' : '新建角色')} onClose={onClose} pending={pending} size={authorizing ? 'lg' : 'md'}>
    <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={event => { event.preventDefault(); submit(); }}>
      {(save.error || conflicted || reload.error) && <div className="flex shrink-0 flex-col gap-2 px-5 pt-4 sm:px-6">
        {/* Guarded saves (403 PERMISSION_DENIED, version conflicts) render inside
          * the dialog: the modal marks outside toasts aria-hidden, so an inline
          * alert is the only reliably reachable feedback while editing. */}
        {save.error && <Alert variant="danger">{t(save.error.message)}</Alert>}
        {conflicted && <Alert action={<Button variant="secondary" onClick={() => setConfirmRefresh(true)}>{t('刷新角色并重新确认')}</Button>}>{t('角色已被修改，草稿已保留。请刷新最新角色并重新确认后保存。')}</Alert>}
        {reload.error && <Alert variant="danger">{t(reload.error.message)}</Alert>}
      </div>}
      {confirmRefresh && <ConfirmDialog title={t('刷新角色并重新确认')} description={t('刷新会丢弃当前草稿并载入最新角色，不会自动提交。')} confirmLabel={t('确认刷新')} cancelLabel={t('保留草稿')} pending={reload.isPending} onConfirm={() => reload.mutate()} onCancel={() => setConfirmRefresh(false)} />}
      {confirmDisable && role && <ConfirmDialog danger title={t('停用角色')}
        description={t('停用角色「{{name}}」后，该角色不再提供权限，{{count}} 位成员的登录会话将失效；角色配置与成员关系会保留。', { name: roleDisplayLabel(role), count: role.user_count })}
        confirmLabel={t('确认停用')} cancelLabel={t('返回编辑')} pending={save.isPending} onCancel={() => setConfirmDisable(false)} onConfirm={() => { disableConfirmed.current = true; setConfirmDisable(false); submit(); }} />}
      {confirmNoPages && <ConfirmDialog title={t('保存无页面授权的角色？')} description={t('该角色没有勾选任何页面，成员登录后将直接进入无可访问工作台的终态，只能退出登录或等待授权变更。')} confirmLabel={t('仍然保存')} cancelLabel={t('返回编辑')} pending={save.isPending} onConfirm={() => { noPagesBypass.current = true; setConfirmNoPages(false); submit(); }} onCancel={() => { disableConfirmed.current = false; setConfirmNoPages(false); }} />}
      <AppFormBody className="gap-4 pe-5 sm:pe-6">
        {authorizing && effectivePermissions.includes('users:update') && (!effectivePermissions.includes('departments:read') || !operationIds.includes('listDepartments') || !effectivePermissions.includes('posts:read') || !operationIds.includes('listPosts')) && <Alert>{t('用户编辑依赖目录读取：缺少部门或岗位的查看权限及对应 API 时，当前归属将只读，不会自动补授权。')}</Alert>}
        {!authorizing && <div className="flex min-w-0 flex-col gap-4">
          <section aria-label={t('角色信息')} className="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
            <SectionHeading icon={<ShieldCheck size={16} />} title={t('角色信息')} description={t('名称、编码与显示顺序。')}
              aside={role?.builtin ? <Badge variant="primary">{t('内置角色')}</Badge> : undefined} />
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <Input label={t('角色名称')} id="role-editor-name" aria-describedby={nameError ? 'role-editor-name-error' : undefined} required maxLength={80} autoComplete="off" value={name} aria-invalid={!!nameError}
                  disabled={pending} placeholder={t('例如 运营')}
                  onChange={event => { setName(event.target.value); setNameEdited(true); setNameError(''); }} />
                <FieldFeedback id="role-editor-name" message={nameError} />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Input label={t('角色编码')} id="role-editor-code" aria-describedby={codeError ? 'role-editor-code-error' : undefined} maxLength={64} autoComplete="off" value={code} aria-invalid={!!codeError}
                  disabled={pending || !!role?.builtin} placeholder={role ? t('留空保留现有编码') : t('留空自动生成')}
                  onChange={event => { setCode(event.target.value.toUpperCase()); setCodeError(''); }} />
                <FieldFeedback id="role-editor-code" message={codeError} />
              </div>
            </div>
            <Textarea label={t('角色说明')} id="role-editor-description" rows={3} maxLength={500} value={description}
              disabled={pending} placeholder={t('角色职责、适用范围等补充说明（可选）')}
              onChange={event => setDescription(event.target.value)} />
            <div className="grid min-w-0 items-start gap-3 sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)]">
              <div className="flex min-w-0 flex-col gap-1">
                <Input label={t('排序')} id="role-editor-sort" aria-describedby={sortError ? 'role-editor-sort-error' : undefined} aria-invalid={!!sortError} type="number" min={0} max={2147483647} step={1} value={sort}
                  disabled={pending} onChange={event => { setSort(Math.max(0, Number(event.target.value) || 0)); setSortError(''); }} />
                <FieldFeedback id="role-editor-sort" message={sortError} />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="role-enabled">{t('状态')}</Label>
                <div className="flex min-h-9 items-center gap-2.5 px-1">
                  <Switch id="role-enabled" aria-label={t('角色状态')} checked={enabled} disabled={pending || !!role?.builtin} showStateText={false}
                    onChange={checked => setEnabled(checked)} />
                  <span className={cn('text-sm font-medium', enabled ? 'text-accent' : 'text-muted')}>{enabled ? t('已启用') : t('已停用')}</span>
                </div>
              </div>
            </div>
            {role?.builtin && <p className="text-sm leading-5 text-muted">{t('内置角色的编码与状态由系统维护。')}</p>}
          </section>
          <section className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="role-data-scope">{t('数据范围')}</Label>
            <SimpleSelect id="role-data-scope" aria-describedby="role-data-scope-description" label={t('数据范围')} name="role-data-scope" presentation="dropdown" disabled={pending}
              value={dataScope} onChange={value => setDataScope(value as Role['data_scope'])}
              options={DATA_SCOPES.map(scope => ({ value: scope, label: t(dataScopeLabels[scope]) }))} />
            <p id="role-data-scope-description" className="text-sm leading-5 text-muted">{t(dataScopeDescriptions[dataScope])}</p>
            {role?.id === 'user' && <p className="text-sm leading-5 text-muted">{t('该角色是公开注册账号的默认角色；放宽数据范围会让注册成员看到所选范围内的资源。')}</p>}

            {dataScope === 'custom' && <div className="flex flex-col gap-2 rounded-lg border border-primary-line bg-primary-soft/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <h3 className="text-sm font-semibold text-accent">{t('自定义部门')}</h3>
                  <span className={cn('text-sm', departmentIds.length ? 'font-medium text-accent' : 'text-muted')}>{t('已选 {{count}} 个部门', { count: departmentIds.length })}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="secondary" disabled={pending || !departmentItems.length} onClick={selectAllDepartments}>{t('选择全部')}</Button>
                  <Button size="sm" variant="ghost" disabled={pending || !departmentIds.length} onClick={clearDepartments}>{t('清空选择')}</Button>
                </div>
              </div>
              <Input type="search" leadingIcon={<Search size={16} />} aria-label={t('搜索部门名称 / 编码')} placeholder={t('搜索部门名称 / 编码')}
                autoComplete="off" value={departmentSearch} disabled={pending} onChange={event => setDepartmentSearch(event.target.value)} />
              {departments.isError
                ? <p role="alert" className="text-sm text-danger">{t(departments.error.message)} <Button variant="secondary" onClick={() => void departments.refetch()}>{t('重试')}</Button></p>
                : <div role="group" aria-label={t('自定义部门范围')} className="flex max-h-56 flex-col gap-0.5 overflow-y-auto overscroll-contain">
                    {filteredDepartments.length
                      ? filteredDepartments.map(({ department, depth }) => {
                          const assigned = departmentIds.includes(department.id);
                          const enabled = departmentStatus.get(department.id) ?? department.enabled;
                          return <Label key={department.id} className="flex min-h-8 items-center gap-2 rounded-md px-1.5 hover:bg-primary-soft/60" style={{ paddingInlineStart: `${depth * 16 + 6}px` }}>
                            <Checkbox aria-label={department.name} checked={assigned} disabled={pending || (!enabled && !assigned)}
                              onChange={checked => toggleDepartment(department.id, checked)} />
                            <span className="min-w-0 flex-1 truncate">
                              <span className={enabled ? 'text-ink' : 'text-muted'}>{department.name}</span>
                              <code className="ms-2 font-mono text-2xs text-subtle">{department.code}</code>
                            </span>
                            {!enabled && <Badge variant="warning">{t('已停用')}</Badge>}
                          </Label>;
                        })
                      : <p className="py-2 text-center text-sm text-muted">{departments.isPending ? t('部门目录加载中…') : departmentSearch.trim() ? t('没有匹配的部门') : t('暂无可选部门')}</p>}
                  </div>}
            </div>}
          </section>
        </div>}
        {authorizing && <section aria-label={t('访问授权')} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface">
          <div className="flex min-w-0 flex-wrap items-start gap-3 border-b border-line px-4 py-4">
            <SectionHeading icon={<ListChecks size={16} />} title={t('访问授权')} description={t('页面、按钮与 API 授权相互独立；页面默认授予浏览接口。')}
              aside={<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span className={selectedPages > 0 ? 'font-medium text-accent' : undefined}>{t('已选 {{count}} 个页面', { count: selectedPages })}</span>
                <span aria-hidden="true" className="text-subtle">·</span>
                <span className={actionIds.length > 0 ? 'font-medium text-accent' : undefined}>{t('已选 {{count}} 个按钮', { count: actionIds.length })}</span>
                <span aria-hidden="true" className="text-subtle">·</span>
                <span className={operationIds.length > 0 ? 'font-medium text-accent' : undefined}>{t('已选 {{count}} 个 API', { count: operationIds.length })}</span>
              </div>} />
          </div>
          <div className="flex min-w-0 flex-col gap-3 p-4">
            <TabsPrimitive.Root value={accessTab} onValueChange={value => setAccessTab(value as 'pages' | 'advanced')}>
              <TabsPrimitive.List aria-label={t('授权视图')}>
                <TabsPrimitive.Trigger value="pages" disabled={pending}>{t('页面与操作')}</TabsPrimitive.Trigger>
                <TabsPrimitive.Trigger value="advanced" disabled={pending}>{t('高级授权')}</TabsPrimitive.Trigger>
              </TabsPrimitive.List>
              <TabsPrimitive.Content value="pages" className="mt-3 flex min-w-0 flex-col gap-3 outline-none focus-visible:ring-2 focus-visible:ring-focus">
                <div role="search" className="flex min-w-0 flex-wrap items-center gap-2">
                  <div className="min-w-[12rem] flex-1">
                    <Input type="search" leadingIcon={<Search size={16} />} aria-label={t('搜索菜单或按钮')} placeholder={t('搜索菜单或按钮')}
                      autoComplete="off" value={search} disabled={pending} onChange={event => setSearch(event.target.value)} />
                  </div>
                  <Button size="sm" variant="ghost" disabled={pending || navigation.isPending || navigation.isError} onClick={selectAllPages}>{t('选择全部页面')}</Button>
                  <Button size="sm" variant="ghost" disabled={pending || !(menuIds.length || actionIds.length || operationIds.length || grants.length)} onClick={clearAuthorization}>{t('清空授权')}</Button>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={expandEverything}>{t('全部展开')}</Button>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={collapseEverything}>{t('全部折叠')}</Button>
                </div>
                {navigation.isError && <p role="alert" className="text-sm text-danger">{t(navigation.error.message)} <Button variant="secondary" onClick={() => void navigation.refetch()}>{t('重试')}</Button></p>}
                <div className="flex min-w-0 flex-col gap-4">
                  {tree.map(({ section, children }) => {
                    const label = t(sectionTitle(section));
                    const visible = needle ? filterTree(children) : children;
                    const menuable = nodes.filter(node => node.section_id === section.id && node.type !== 'action');
                    const selected = menuable.filter(node => menuIds.includes(node.id)).length;
                    return <section key={section.id} aria-label={label} className="flex min-w-0 flex-col">
                      <div className="flex items-center gap-2 px-1.5 pb-1">
                        <h3 className="text-sm font-semibold text-ink">{label}</h3>
                        <small className={cn('ms-auto text-2xs', selected > 0 ? 'font-medium text-accent' : 'text-subtle')}>{t('已选 {{count}}', { count: selected })}</small>
                      </div>
                      {visible
                        ? <div className="flex min-w-0 flex-col">{visible.map(item => renderRow(item, 0))}</div>
                        : <p className="py-3 text-center text-sm text-muted">{navigation.isPending ? t('正在加载…') : t('没有匹配的菜单')}</p>}
                    </section>;
                  })}
                  {!sections.length && <p className="py-3 text-center text-sm text-muted">{navigation.isPending ? t('正在加载…') : t('没有可授权的菜单')}</p>}
                </div>
                <p className="text-sm leading-5 text-muted">{t('勾选页面默认授予浏览接口；写入操作需单独勾选按钮或 API。取消菜单或按钮不撤销独立 API 授权。')}</p>
              </TabsPrimitive.Content>
              <TabsPrimitive.Content value="advanced" className="mt-3 flex min-w-0 flex-col gap-4 outline-none focus-visible:ring-2 focus-visible:ring-focus">
                <p className="rounded-lg border border-primary-line bg-primary-soft px-3 py-2 text-sm leading-5 text-muted">{t('高级授权用于没有页面入口的 API 角色，或对已有页面授权做精细补充；与页面、按钮授权相互独立。')}</p>
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2"><h3 className="text-sm font-semibold text-ink">{t('API 授权')}</h3>
                      <span className={cn('text-sm', operationIds.length ? 'font-medium text-accent' : 'text-muted')}>{t('已选 {{count}}', { count: operationIds.length })}</span>
                    </div>
                    <p className="text-sm text-muted">{t('选择 API 自动补齐全部匹配所需的权限点；任一匹配的 API 请先选择一个权限点。')}</p>
                  </div>
                  <OperationCatalogue web={web} selected={operationIds} onChange={selectOperations} permissions={effectivePermissions} disabled={pending} businessOnly={role?.id === 'user'} assignablePermissions={permissions.filter(point => point.assignable).map(point => point.id)} permissionLabels={Object.fromEntries(permissions.map(point => [point.id, t(point.name)]))} />
                </div>
                <div className="flex min-w-0 flex-col gap-2 border-t border-line pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{t('权限点')}</h3>
                    <small className="text-sm text-muted">{t('页面与操作勾选后自动并入所需权限点；此处可直接为纯 API 角色授权。')}</small>
                  </div>
                  <div role="group" aria-label={t('权限点')} className="flex flex-col gap-3">
                    {groups.map(group => {
                      const selected = group.items.filter(permission => effectivePermissions.includes(permission.id)).length;
                      return <section key={group.group} className="overflow-hidden rounded-lg border border-primary-line/60 bg-surface">
                        <div className="flex items-center justify-between gap-2 border-b border-primary-line/60 px-3 py-2">
                          <h3 className="text-sm font-semibold text-ink">{t(group.group)}</h3>
                          <small className={cn('text-2xs', selected > 0 ? 'font-medium text-accent' : 'text-subtle')}>{t('已选 {{selected}}/{{total}}', { selected, total: group.items.length })}</small>
                        </div>
                        <div className="grid gap-1.5 p-2 sm:grid-cols-2">
                          {group.items.map(permission => {
                            const locked = role?.id === 'user' && !permission.assignable ? t('仅业务权限') : lockedReason(permission);
                            return locked
                              ? <div key={permission.id} className="flex min-h-12 items-start justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-sm">
                                  <span className="min-w-0">
                                    <span className="block font-medium text-muted">{t(permission.name)}</span>
                                    <small className="text-2xs text-subtle">{t(permission.description)}</small>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1 text-2xs text-muted"><Lock size={11} aria-hidden="true" />{locked}</span>
                                </div>
                              : <label key={permission.id} className={cn('flex min-h-12 items-start gap-2 rounded-lg border px-2.5 py-2 text-sm transition-colors', effectivePermissions.includes(permission.id) ? 'border-primary-line bg-primary-soft/40' : 'border-line bg-surface hover:border-primary-line hover:bg-primary-soft/25')}>
                                  <Checkbox className="mt-0.5" aria-label={t(permission.name)} checked={effectivePermissions.includes(permission.id)}
                                    disabled={pending} onChange={checked => toggle(permission.id, checked)} />
                                  <span className="flex min-w-0 flex-col">
                                    <span className="font-medium text-ink">{t(permission.name)}</span>
                                    <small className="text-2xs text-muted">{t(permission.description)}</small>
                                  </span>
                                </label>;
                          })}
                        </div>
                      </section>;
                    })}
                    {!groups.length && <p className="py-3 text-center text-sm text-muted">{t('权限目录加载中…')}</p>}
                  </div>
                </div>
              </TabsPrimitive.Content>
            </TabsPrimitive.Root>
          </div>
        </section>}
      </AppFormBody>
      <AppFormFooter>
        {authorizing && <p className="me-auto hidden max-w-[34rem] text-sm leading-5 text-muted sm:block">{t('{{pages}} 个页面 · {{actions}} 个按钮 · {{apis}} 个 API', { pages: selectedPages, actions: actionIds.length, apis: operationIds.length })}{role && role.user_count > 0 ? ` · ${t('保存会撤销 {{count}} 位成员的会话。', { count: role.user_count })}` : ''}</p>}
        <FormDrawerCancel disabled={pending} />
        <Button type="submit" pending={pending} disabled={(authorizing && (navigation.isPending || navigation.isError)) || conflicted || (!!role && version === undefined)}>{pending ? t('处理中…') : t(authorizing ? '保存权限' : '保存')}</Button>
      </AppFormFooter>
    </form>
  </FormDrawer>;
}
