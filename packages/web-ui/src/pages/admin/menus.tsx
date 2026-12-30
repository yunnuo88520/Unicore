// Author: yunnuo <ymz@ebox.vip>
// Description: Single tree-table navigation editor over the one persisted shared navigation tree: region root rows with nested directory/page/link/action rows, one per-row more-actions dropdown (every directory, page and link can add sub-menus), parent picking, full tree drag & drop (same-list reorder, re-parent and cross-region moves through one subtree-rewriting primitive shared with the move dialog), search, bulk expand/collapse and subtree copy; one save derives surfaces from the route registry and submits the whole tree with a version CAS.
import { FloatingError } from '@unicore/ui/message';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, ChevronDown, ChevronRight, Copy, FolderTree, Link2, ListTree,
  MoreHorizontal, MousePointerClick, Pencil, Plus, RotateCcw, Save, ShieldCheck, SquarePen, Trash2, type LucideIcon,
} from 'lucide-react';
import { Accordion } from '@unicore/ui/controls';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, FormDrawer, Input, Modal, SimpleSelect, Skeleton, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableDragHandle, useTableRowDrag, useMessage } from '@unicore/ui';
import { FieldFeedback, AppFormBody, AppFormFooter } from '@unicore/form';
import { AppError, type AppClient, type Bootstrap, type MenuList, type MenuSaveInput, type NavigationNode, type NavigationSection, type RoleList, type WebClient } from '@unicore/sdk';
import {
  buildMenuTree, configuredPageSurfaces, copyMenuNode, defaultNavigation, filterMenuTree, isRegisteredPage, menuNodeLabel, menuNodeTarget,
  newNavigationNode, routeSurfaces, sectionTitle, validNavigationUrl, type MenuTreeNode,
} from '../../navigation';
import { resolveNavigationIcon } from '../../navigation-icons';
import { NavigationIconPicker } from '../../navigation-icon-picker';
import { routes } from '../../routes';
import { navigationStatuses, navigationReasonLabels } from '../../navigation-status';
import { roleDisplayLabel, roleDisplayName } from '../../role-display';
import { invalidateAfter } from '../../queries';
import { defineMessages, t, useLocale } from '../../i18n';
import { ListPageShell } from '../../components/page-shells';
import type { PageProps } from '../../router';

const MAX_DEPTH = 5;
const TYPE_LABELS = defineMessages({ directory: '目录', page: '页面', link: '链接', action: '按钮' });
const TYPE_ICONS: Record<NavigationNode['type'], LucideIcon> = { directory: ListTree, page: SquarePen, link: Link2, action: MousePointerClick };
const BADGE_COLORS = defineMessages({ primary: '主色', success: '成功', warning: '警告', danger: '危险', muted: '中性' });
// Actions attach to pages server-side, so the editor never creates them from scratch.
const CREATABLE_TYPES: NavigationNode['type'][] = ['directory', 'page', 'link'];
const SURFACE_LABELS = defineMessages({ all: '全部工作台', user: '用户工作台', administrator: '管理工作台' });
type SurfaceFilter = keyof typeof SURFACE_LABELS;
function restrictTree(items: MenuTreeNode[], surface: Exclude<SurfaceFilter, 'all'>): MenuTreeNode[] {
  return items.filter(({ node }) => node.surfaces.includes(surface) &&
    (node.type !== 'page' || routeSurfaces(node.route_id ?? '').includes(surface)))
    .map(item => ({ ...item, children: restrictTree(item.children, surface) }));
}
const typeDefaultIcon = (type: NavigationNode['type']): string =>
  type === 'directory' ? 'Folder' : type === 'link' ? 'Link' : type === 'action' ? 'MousePointerClick' : 'Circle';

type Draft = { version: number; sections: NavigationSection[]; nodes: NavigationNode[] };

const nodeIndex = (nodes: NavigationNode[]): Map<string, NavigationNode> => new Map(nodes.map(node => [node.id, node]));
// Action nodes are authorization units managed in the role editor; the menu
// layout tree arranges directories, pages and links only.
function stripActionNodes(items: MenuTreeNode[]): MenuTreeNode[] {
  return items.filter(item => item.node.type !== 'action').map(item => ({ ...item, children: stripActionNodes(item.children) }));
}
function depthOf(nodes: NavigationNode[], id: string): number {
  let depth = 1; let current = nodeIndex(nodes).get(id); const seen = new Set([id]);
  while (current?.parent_id && !seen.has(current.parent_id)) { seen.add(current.parent_id); current = nodeIndex(nodes).get(current.parent_id); depth++; }
  return current ? depth : 1;
}
function heightOf(nodes: NavigationNode[], id: string): number {
  let height = 1;
  for (const child of nodes) if (child.parent_id === id) height = Math.max(height, 1 + heightOf(nodes, child.id));
  return height;
}
function isDescendant(nodes: NavigationNode[], id: string, ancestor: string): boolean {
  let current = nodeIndex(nodes).get(id); const seen = new Set([id]);
  while (current?.parent_id && !seen.has(current.parent_id)) { if (current.parent_id === ancestor) return true; seen.add(current.parent_id); current = nodeIndex(nodes).get(current.parent_id); }
  return false;
}
function randomId(takenIds: string[], prefix: string): string {
  const taken = new Set(takenIds);
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const id = `${prefix}:${Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')}`;
    if (!taken.has(id)) return id;
  }
}
// Dangling parents fall back to their section top; children follow the section of their parent row.
function normalize(nodes: NavigationNode[], sections: NavigationSection[]): NavigationNode[] {
  const ids = new Set(nodes.map(node => node.id));
  const sectionIds = new Set(sections.map(section => section.id));
  return nodes.map(node => ({
    ...node,
    section_id: sectionIds.has(node.section_id) ? node.section_id : sections[0]?.id ?? node.section_id,
    parent_id: node.parent_id && node.parent_id !== node.id && ids.has(node.parent_id) ? node.parent_id : undefined,
  }));
}
function renumber(draft: Draft): NavigationNode[] {
  const tree = buildMenuTree(draft);
  const sorts = new Map<string, number>();
  const walk = (list: MenuTreeNode[]) => list.forEach((item, index) => { sorts.set(item.node.id, (index + 1) * 10); walk(item.children); });
  tree.forEach(({ children }) => walk(children));
  return draft.nodes.map(node => sorts.has(node.id) ? { ...node, sort: sorts.get(node.id)! } : node);
}
function shiftNode(draft: Draft, key: string, direction: -1 | 1): Draft {
  const tree = buildMenuTree(draft);
  const siblings = (list: MenuTreeNode[], id: string): MenuTreeNode[] => {
    if (list.some(item => item.node.id === id)) return list;
    for (const item of list) { const found = siblings(item.children, id); if (found.length) return found; }
    return [];
  };
  // Search each actual sibling list, never a flattened tree spanning regions.
  // Hidden authorization actions do not participate in layout reordering.
  const list = tree.map(({ children }) => siblings(stripActionNodes(children), key)).find(items => items.length) ?? [];
  const index = list.findIndex(item => item.node.id === key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= list.length) return draft;
  const order = list.map(item => item.node.id);
  [order[index], order[target]] = [order[target], order[index]];
  const sorts = new Map(order.map((id, slot) => [id, (slot + 1) * 10]));
  return { ...draft, nodes: draft.nodes.map(node => sorts.has(node.id) ? { ...node, sort: sorts.get(node.id)! } : node) };
}
function removeNode(draft: Draft, key: string): Draft {
  const node = nodeIndex(draft.nodes).get(key);
  if (!node) return draft;
  return { ...draft, nodes: draft.nodes.filter(item => item.id !== key).map(item => item.parent_id === key ? { ...item, parent_id: undefined } : item) };
}

type DropMode = 'before' | 'after' | 'inside';
type DropTarget = { kind: 'node'; id: string } | { kind: 'section'; id: string };
type DropPlacement = { kind: 'before' | 'after'; siblingId: string } | { kind: 'append' };

// One relocation primitive shared by drag & drop and the move dialog: the node
// re-parents, its whole subtree — invisible action descendants included —
// rewrites to the target section so every parent chain stays inside one section
// (the server refuses cross-section chains wholesale), active_menu references
// stranded across the boundary drop, and the sibling lists renumber. Guards
// fail closed: self or descendant landings, action parent rules and depth
// overflow leave the draft untouched.
function moveSubtree(draft: Draft, key: string, sectionId: string, parentId: string | undefined, placement: DropPlacement): Draft {
  const index = nodeIndex(draft.nodes);
  const source = index.get(key);
  if (!source || !draft.sections.some(section => section.id === sectionId) || placement.kind !== 'append' && placement.siblingId === key) return draft;
  if (source.type === 'action' && (!parentId || index.get(parentId)?.type !== 'page')) return draft;
  if (parentId) {
    const parent = index.get(parentId);
    if (!parent || parent.id === key || parent.type === 'action' || isDescendant(draft.nodes, parentId, key)) return draft;
    if (depthOf(draft.nodes, parentId) + heightOf(draft.nodes, key) > MAX_DEPTH) return draft;
  } else if (heightOf(draft.nodes, key) > MAX_DEPTH) return draft;
  const subtree = new Set<string>([key]);
  const collect = (id: string) => { for (const node of draft.nodes) if (node.parent_id === id) { subtree.add(node.id); collect(node.id); } };
  collect(key);
  let nodes = draft.nodes.map(node => subtree.has(node.id)
    ? { ...node, section_id: sectionId, ...(node.id === key ? { parent_id: parentId } : {}) }
    : node);
  // active_menu must reference a same-section non-action node; a cross-section
  // move may strand a reference on either side of the boundary, so drop those.
  const moved = nodeIndex(nodes);
  nodes = nodes.map(node => {
    if (!node.active_menu) return node;
    const target = moved.get(node.active_menu);
    return !target || target.type === 'action' || target.section_id !== node.section_id ? { ...node, active_menu: undefined } : node;
  });
  // Pin the drop position inside the target sibling list before the whole-tree
  // renumber, so a cross-list arrival lands exactly where it was released.
  const siblings = nodes
    .filter(node => parentId ? node.parent_id === parentId : !node.parent_id && node.section_id === sectionId)
    .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
  const ids = siblings.map(item => item.id).filter(id => id !== key);
  let at = ids.length;
  if (placement.kind !== 'append') {
    const anchor = ids.indexOf(placement.siblingId);
    if (anchor < 0) return draft;
    at = placement.kind === 'before' ? anchor : anchor + 1;
  }
  ids.splice(at, 0, key);
  const sorts = new Map(ids.map((id, slot) => [id, (slot + 1) * 10]));
  nodes = nodes.map(node => sorts.has(node.id) ? { ...node, sort: sorts.get(node.id)! } : node);
  return { ...draft, nodes: renumber({ ...draft, nodes }) };
}

// A landing is legal when the target is neither the source nor its descendant,
// the moved subtree still fits MAX_DEPTH at its new depth and actions stay
// page-bound; cross-region landings are legal — the whole subtree rewrites.
function resolveDrop(draft: Draft, sourceId: string, target: DropTarget, mode: DropMode): { sectionId: string; parentId?: string; placement: DropPlacement } | null {
  const index = nodeIndex(draft.nodes);
  const source = index.get(sourceId);
  if (!source || source.type === 'action') return null;
  if (target.kind === 'section') {
    if (!draft.sections.some(section => section.id === target.id) || heightOf(draft.nodes, sourceId) > MAX_DEPTH) return null;
    return { sectionId: target.id, parentId: undefined, placement: { kind: 'append' } };
  }
  if (target.id === sourceId) return null;
  const row = index.get(target.id);
  if (!row || row.type === 'action' || isDescendant(draft.nodes, target.id, sourceId)) return null;
  const height = heightOf(draft.nodes, sourceId);
  if (mode === 'inside') {
    if (depthOf(draft.nodes, target.id) + height > MAX_DEPTH) return null;
    return { sectionId: row.section_id, parentId: target.id, placement: { kind: 'append' } };
  }
  const parentDepth = row.parent_id ? depthOf(draft.nodes, row.parent_id) : 0;
  if (parentDepth + height > MAX_DEPTH) return null;
  return { sectionId: row.section_id, parentId: row.parent_id, placement: { kind: mode, siblingId: target.id } };
}
// Surfaces are never operator-editable: the route registry decides page reach,
// directories aggregate their subtree, links stay shared and actions keep the
// persisted arrays. Deriving on save mirrors the seeded tree without exposing
// any workspace concept in the editor.
function deriveSurfaces(nodes: NavigationNode[]): NavigationNode[] {
  const childrenOf = new Map<string, NavigationNode[]>();
  for (const node of nodes) if (node.parent_id) childrenOf.set(node.parent_id, [...childrenOf.get(node.parent_id) ?? [], node]);
  const surfacesOf = (node: NavigationNode): NavigationNode['surfaces'] => {
    if (node.type === 'page') return routeSurfaces(node.route_id ?? '');
    if (node.type === 'link') return ['user', 'administrator'];
    if (node.type === 'directory') {
      const merged = new Set<'user' | 'administrator'>();
      for (const child of childrenOf.get(node.id) ?? []) if (child.type === 'page' || child.type === 'directory') for (const surface of surfacesOf(child)) merged.add(surface);
      // A childless directory stays reachable in both workspaces until pages land.
      return merged.size ? [...merged] : ['user', 'administrator'];
    }
    return [...node.surfaces];
  };
  return nodes.map(node => ({ ...node, surfaces: surfacesOf(node) }));
}
function loadDraft(data: MenuList, profile: Bootstrap['profile']): Draft {
  const sections = [...data.sections];
  const nodes = [...data.nodes];
  if (!sections.length && !nodes.length) {
    const fallback = defaultNavigation(['user', 'administrator'], profile);
    sections.push(...fallback.sections);
    nodes.push(...fallback.nodes);
  }
  return { version: data.version, sections, nodes: normalize(nodes, sections) };
}

export function AdminMenusPage({ client, metadata }: PageProps) {
  useLocale();
  if (!client.web) return null;
  return <MenuPanel web={client.web} metadata={metadata} />;
}

type NodeDialogState =
  | { mode: 'create'; type: NavigationNode['type']; sectionId: string; parentId?: string }
  | { mode: 'edit'; key: string };

function MenuPanel({ web, metadata }: { web: WebClient; metadata: Bootstrap }) {
  useLocale();
  const message = useMessage();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [nodeDialog, setNodeDialog] = useState<NodeDialogState | null>(null);
  const [moveDialog, setMoveDialog] = useState<string | null>(null);
  const [deleteNode, setDeleteNode] = useState<string | null>(null);
  const [deleteSection, setDeleteSection] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmIsolated, setConfirmIsolated] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');
  const [surface, setSurface] = useState<SurfaceFilter>('administrator');
  const [assigning, setAssigning] = useState<{ node: NavigationNode; version: number } | null>(null);
  const canAssign = !!metadata.current_user?.roles.includes('super_admin');
  const roleList = useQuery({ queryKey: ['roles'], queryFn: () => web.roles(), enabled: canAssign });
  // null keeps the defaults: regions open, directories with children collapsed.
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);

  const config = useQuery<MenuList>({ queryKey: ['menu-config'], queryFn: () => web.menuConfig() });
  const baseline = useMemo(() => (config.data ? loadDraft(config.data, metadata.profile) : null), [config.data, metadata.profile]);
  useEffect(() => { if (config.data && !draft) setDraft(loadDraft(config.data, metadata.profile)); }, [config.data, draft, metadata.profile]);
  const dirty = !!draft && !!baseline && JSON.stringify([draft.sections, draft.nodes]) !== JSON.stringify([baseline.sections, baseline.nodes]);
  const pending = !draft;

  const invalidate = () => {
    void cache.invalidateQueries({ queryKey: ['menu-config'] });
    // Navigation derives from bootstrap.navigation; refresh both realms' shells.
    void cache.invalidateQueries({ queryKey: ['bootstrap'] });
  };
  const save = useMutation({
    mutationFn: (input: MenuSaveInput) => web.saveMenuConfig(input),
    onSuccess: data => {
      message.success(t('菜单配置已保存'));
      // Adopt the server's table (new version) so the editor never resubmits a stale CAS.
      setDraft(loadDraft(data, metadata.profile));
      invalidate();
    },
    onError: error => {
      // A menu save only ever conflicts on the version CAS. The catalogue routes
      // that through ENTITY_CONFLICT ("记录已被修改，请刷新后重试"); answer with the
      // explainer instead of the raw catalogue message and pull the fresh table
      // so a retry targets the new version.
      const conflict = error instanceof AppError && ['ENTITY_CONFLICT', 'ACCOUNT_EXISTS'].includes(error.code);
      message.error(conflict ? t('记录已被修改，请刷新后重试') : t(error.message));
      if (conflict) void cache.invalidateQueries({ queryKey: ['menu-config'] });
    },
  });

  const tree = useMemo(() => (draft ? buildMenuTree(draft) : []), [draft]);
  const statuses = useMemo(() => config.data ? navigationStatuses(metadata, config.data) : undefined, [metadata, config.data]);
  const defaultCollapsed = useMemo(() => draft
    ? new Set(draft.nodes.filter(node => node.type === 'directory' && draft.nodes.some(child => child.parent_id === node.id)).map(node => node.id))
    : new Set<string>(), [draft]);
  const collapsedSet = collapsed ?? defaultCollapsed;
  const toggleCollapse = (id: string) => setCollapsed(current => {
    const next = new Set(current ?? defaultCollapsed);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const expandAll = () => setCollapsed(new Set<string>());
  const collapseAll = () => {
    if (!draft) return;
    const ids = new Set<string>(draft.sections.map(section => section.id));
    for (const node of draft.nodes) if (node.type === 'directory' && draft.nodes.some(child => child.parent_id === node.id)) ids.add(node.id);
    setCollapsed(ids);
  };
  const query = search.trim().toLowerCase();
  const searching = query.length > 0;
  // Action nodes are authorization units managed in the role editor; the
  // layout tree only arranges directories, pages and links. They stay in the
  // draft and ride along in the saved payload.
  const layoutTree = useMemo(() => {
    return tree.filter(({ section }) => surface === 'all' || section.surfaces.includes(surface)).map(({ section, children }) => ({
      section, children: surface === 'all' ? stripActionNodes(children) : restrictTree(stripActionNodes(children), surface),
    }));
  }, [surface, tree]);
  const visibleTree = useMemo(() => searching
    ? filterMenuTree(layoutTree,
        node => menuNodeLabel(node).toLowerCase().includes(query) || menuNodeTarget(node).toLowerCase().includes(query),
        section => sectionTitle(section).toLowerCase().includes(query))
    : layoutTree, [layoutTree, searching, query]);

  const drag = useTableRowDrag<DropTarget>({
    disabled: save.isPending,
    canDrop: (id, target, mode) => !!draft && !!resolveDrop(draft, id, target, mode),
    onDrop: (id, target, mode) => {
      const plan = draft && resolveDrop(draft, id, target, mode);
      if (!plan) return;
      setDraft(current => current && moveSubtree(current, id, plan.sectionId, plan.parentId, plan.placement));
      if (plan.parentId) setCollapsed(current => { const next = new Set(current ?? defaultCollapsed); next.delete(plan.parentId!); return next; });
    },
    onKeyboardMove: (id, direction) => setDraft(current => current && shiftNode(current, id, direction)),
  });
  if (!draft) return <ListPageShell title={t('菜单配置')} description={t('维护菜单层级、顺序与可见性。拖动手柄排序，编辑菜单设置名称、图标和目标。')}
    actions={<><Button variant="secondary" disabled><RotateCcw size={14} />{t('恢复默认')}</Button><Button disabled><Save size={14} />{t('保存菜单配置')}</Button></>}
    toolbar={{ search: { label: t('搜索名称、路由或链接'), placeholder: t('搜索名称、路由或链接'), value: search, onChange: setSearch },
      filters: <SimpleSelect disabled aria-label={t('按工作台筛选')} value={surface} onChange={() => {}} options={(['all', 'user', 'administrator'] as const).map(id => ({ value: id, label: t(SURFACE_LABELS[id]) }))} />,
      actions: <><Button variant="ghost" size="icon" aria-label={t('展开全部')} disabled><ChevronsDown size={15} /></Button><Button variant="ghost" size="icon" aria-label={t('收起全部')} disabled><ChevronsUp size={15} /></Button><Button variant="secondary" size="sm" disabled><Plus size={14} />{t('添加区域')}</Button><Button size="sm" disabled><Plus size={14} />{t('添加页面')}</Button></>,
    }}>
    {config.isError ? <LoadError onRetry={() => void config.refetch()} error={config.error} /> : <MenuTableSkeleton />}
  </ListPageShell>;

  const counts = new Map(layoutTree.map(({ section, children }) => [section.id, countAll(children)]));
  const rows: TreeRow[] = [];
  for (const { section, children } of visibleTree) {
    const open = searching || !collapsedSet.has(section.id);
    rows.push({ kind: 'section', section, count: counts.get(section.id) ?? 0, open });
    if (!open) continue;
    const walk = (items: MenuTreeNode[], depth: number) => items.forEach(item => {
      const expanded = searching || !collapsedSet.has(item.node.id);
      rows.push({ kind: 'node', item, depth, collapsed: !expanded });
      if (expanded) walk(item.children, depth + 1);
    });
    walk(children, 1);
  }

  const patchSection = (id: string, patch: Partial<NavigationSection>) =>
    setDraft(current => current && { ...current, sections: current.sections.map(section => section.id === id ? { ...section, ...patch } : section) });
  const patchNode = (id: string, patch: Partial<NavigationNode>) =>
    setDraft(current => current && { ...current, nodes: current.nodes.map(node => node.id === id ? { ...node, ...patch } : node) });
  const addSection = () => setDraft(current => current && { ...current, sections: [...current.sections, {
    id: randomId([...current.sections.map(section => section.id), ...current.nodes.map(node => node.id)], 'section'),
    surfaces: ['user', 'administrator'], name: '', sort: (current.sections.length + 1) * 10, visible: true, show_title: true }] });
  const addChild = (sectionId: string, parentId?: string) => setNodeDialog({ mode: 'create', type: 'directory', sectionId, parentId });
  const pageSection = layoutTree.find(({ section }) => section.id === 'business')?.section ?? layoutTree[0]?.section;
  const submitNode = (node: NavigationNode, isNew: boolean) => {
    setDraft(current => {
      if (!current) return current;
      if (!isNew) return { ...current, nodes: current.nodes.map(item => item.id === node.id ? node : item) };
      return { ...current, nodes: [...current.nodes, node] };
    });
    // A node added under a collapsed directory must become visible right away.
    if (isNew && node.parent_id) setCollapsed(current => {
      const base = current ?? defaultCollapsed;
      if (!base.has(node.parent_id!)) return current;
      const next = new Set(base); next.delete(node.parent_id!); return next;
    });
  };
  const submitMove = (key: string, sectionId: string, parentId?: string) => {
    setMoveDialog(null);
    // The dialog is the fallback for the same relocation the drag path performs:
    // one primitive, one subtree section rewrite, one ordering semantic.
    setDraft(current => current && moveSubtree(current, key, sectionId, parentId, { kind: 'append' }));
  };
  const copyNode = (key: string) => setDraft(current => current && { ...current, nodes: copyMenuNode(current.nodes, key) });
  const confirmDeleteNode = (key: string) => { setDraft(current => current && { ...current, nodes: renumber(removeNode(current, key)) }); setDeleteNode(null); };
  const confirmDeleteSection = (sectionId: string) => {
    setDraft(current => current && { ...current, sections: current.sections.filter(section => section.id !== sectionId) });
    setDeleteSection(null);
  };
  const submitReset = () => {
    if (!draft) return;
    // reset is whole-tree: the server restores the registered default tree for
    // every workspace together, not only the section being viewed.
    save.mutate({ version: draft.version, sections: [], nodes: [], reset: true });
    setConfirmReset(false);
  };
  // A surface that loses its last reachable page strands every account of that
  // workspace on the no-access terminal state after sign-in. Saving is allowed,
  // but only through an explicit confirmation naming the affected workspaces.
  const saveTree = (bypassIsolated = false) => {
    if (!draft) return;
    const persisted = config.data;
    if (!bypassIsolated && persisted) {
      const before = configuredPageSurfaces(persisted);
      const after = configuredPageSurfaces({ nodes: deriveSurfaces(draft.nodes), sections: draft.sections });
      const losses = before.filter(surface => !after.includes(surface));
      if (losses.length) { setConfirmIsolated(losses); return; }
    }
    setConfirmIsolated(null);
    save.mutate({ version: draft.version, sections: draft.sections, nodes: deriveSurfaces(draft.nodes) });
  };

  const handlers: RowHandlers = {
    draft,
    statuses,
    assignedRoles: roleList.data,
    pages: config.data?.pages ?? [],
    rolesState: roleList.isError ? 'error' : roleList.isPending ? 'loading' : 'success',
    onAssign: canAssign ? key => { if (dirty) { message.error(t('请先保存菜单配置再分配角色')); return; } const node = nodeIndex(draft!.nodes).get(key); if (node) setAssigning({ node, version: draft!.version }); } : undefined,
    onToggleCollapse: toggleCollapse,
    onPatchSection: patchSection,
    onAddChild: addChild,
    onEditNode: key => setNodeDialog({ mode: 'edit', key }),
    onMoveNode: key => setMoveDialog(key),
    onCopyNode: copyNode,
    onShiftNode: (key, direction) => setDraft(current => current && shiftNode(current, key, direction)),
    onVisibleNode: (key, visible) => patchNode(key, { visible }),
    onDeleteNode: key => setDeleteNode(key),
    onDeleteSection: id => setDeleteSection(id),
  };

  return <ListPageShell title={t('菜单配置')} description={t('维护菜单层级、顺序与可见性。拖动手柄排序，编辑菜单设置名称、图标和目标。')}
    actions={<><Button variant="secondary" disabled={pending || save.isPending} onClick={() => setConfirmReset(true)}><RotateCcw size={14} />{t('恢复默认')}</Button>
      <Button pending={save.isPending} disabled={pending} onClick={() => saveTree()}><Save size={14} />{t('保存菜单配置')}</Button></>}
    toolbar={{ search: { label: t('搜索名称、路由或链接'), placeholder: t('搜索名称、路由或链接'), value: search, onChange: setSearch },
      filters: <SimpleSelect aria-label={t('按工作台筛选')} value={surface} onChange={value => setSurface(value as SurfaceFilter)} options={(['all', 'user', 'administrator'] as const).map(id => ({ value: id, label: t(SURFACE_LABELS[id]) }))} />,
      actions: <><Button variant="ghost" size="icon" aria-label={t('展开全部')} disabled={pending} onClick={expandAll}><ChevronsDown size={15} /></Button>
        <Button variant="ghost" size="icon" aria-label={t('收起全部')} disabled={pending} onClick={collapseAll}><ChevronsUp size={15} /></Button>
        <Button variant="secondary" size="sm" disabled={pending} onClick={addSection}><Plus size={14} />{t('添加区域')}</Button>
        <Button size="sm" disabled={!pageSection} onClick={() => { if (pageSection) setNodeDialog({ mode: 'create', type: 'page', sectionId: pageSection.id }); }}><Plus size={14} />{t('添加页面')}</Button></>,
    }}
    beforeTable={<>{config.isFetching && <p role="status" className="text-xs text-muted">{t('正在刷新菜单配置…')}</p>}
      {canAssign && roleList.isError && <FloatingError action={<Button variant="secondary" size="sm" pending={roleList.isFetching} onClick={() => void roleList.refetch()}>{t('重试')}</Button>}>{t(roleList.error.message)}</FloatingError>}
      {canAssign && roleList.isSuccess && !roleList.data.items.some(role => !role.builtin) && <p className="text-xs text-muted">{t('还没有自定义角色')}{' '}<a href="roles" className="text-accent hover:underline" onClick={event => { if (dirty) { event.preventDefault(); message.error(t('请先保存菜单配置再前往角色管理')); } }}>{t('前往角色管理')}</a></p>}</>}
    footer={dirty && <span role="status" className="text-xs text-warning">{t('有未保存的更改')}</span>}
    overlays={<>
    {assigning && config.data && <MenuRolesDialog web={web} node={assigning.node}
      config={{ ...config.data, version: assigning.version }} roles={roleList.data} loading={roleList.isPending} error={roleList.error}
      onRetry={() => void roleList.refetch()} onClose={() => setAssigning(null)} onSaved={() => { message.success(t('角色已更新')); setAssigning(null); void invalidateAfter(cache, 'roles'); }} />}
    {nodeDialog && <NodeDialog state={nodeDialog} draft={draft} pages={config.data?.pages ?? []}
      onClose={() => setNodeDialog(null)} onSubmit={submitNode} />}
    {moveDialog && <MoveDialog draft={draft} node={nodeIndex(draft.nodes).get(moveDialog)!} onClose={() => setMoveDialog(null)} onConfirm={submitMove} />}
    {deleteNode && <ConfirmDialog title={t('删除菜单节点')} danger confirmLabel={t('删除')} cancelLabel={t('取消')}
      description={t('该节点将从导航移除，其子节点回到所在区域顶层；保存菜单配置后生效。')}
      onConfirm={() => confirmDeleteNode(deleteNode)} onCancel={() => setDeleteNode(null)} />}
    {deleteSection && <ConfirmDialog title={t('删除区域')} danger confirmLabel={t('删除')} cancelLabel={t('取消')}
      description={t('仅可删除空区域；请先移除或移动区域内的节点。')}
      onConfirm={() => confirmDeleteSection(deleteSection)} onCancel={() => setDeleteSection(null)} />}
    {confirmReset && <ConfirmDialog title={t('恢复默认菜单配置')} danger confirmLabel={t('恢复默认')} cancelLabel={t('取消')}
      pending={save.isPending}
      description={t('将清空全部自定义区域与节点，立即恢复注册默认导航树。')}
      onConfirm={submitReset} onCancel={() => setConfirmReset(false)} />}
    {confirmIsolated && <ConfirmDialog title={t('保存后部分工作台将没有可达页面？')}
      description={t('本次保存会使{{names}}不再有任何可见页面，这些工作台的账号登录后将直接进入无可访问的终态。', { names: confirmIsolated.map(surface => surface === 'user' ? t('成员端') : t('管理端')).join(', ') })}
      confirmLabel={t('仍然保存')} cancelLabel={t('返回编辑')}
      pending={save.isPending}
      onConfirm={() => saveTree(true)} onCancel={() => setConfirmIsolated(null)} />}
    </>}>
    <MenuTreeTable rows={rows} searching={searching} handlers={handlers} drag={drag} />
  </ListPageShell>;
}

function LoadError({ error, onRetry }: { error: { message: string }; onRetry: () => void }) {
  return <Alert action={<Button variant="secondary" size="sm" onClick={onRetry}>{t('重试')}</Button>}>{t(error.message)}</Alert>;
}

// Keep visible field labels in dialogs; row switches use their column heading and accessible name.
function LabeledSwitch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <label className="inline-flex items-center gap-1.5 text-xs text-muted">
    <span>{label}</span>
    <Switch showStateText={false} aria-label={label} checked={checked} onChange={onChange} disabled={disabled} />
  </label>;
}

function countAll(items: MenuTreeNode[]): number { return items.reduce((sum, item) => sum + 1 + countAll(item.children), 0); }

type TreeRow =
  | { kind: 'section'; section: NavigationSection; count: number; open: boolean }
  | { kind: 'node'; item: MenuTreeNode; depth: number; collapsed: boolean };

type RowHandlers = {
  draft: Draft;
  statuses?: ReturnType<typeof navigationStatuses>;
  assignedRoles?: RoleList;
  pages: MenuList['pages'];
  rolesState: 'loading' | 'error' | 'success';
  onAssign?: (id: string) => void;
  onToggleCollapse: (id: string) => void;
  onPatchSection: (id: string, patch: Partial<NavigationSection>) => void;
  onAddChild: (sectionId: string, parentId?: string) => void;
  onEditNode: (key: string) => void; onMoveNode: (key: string) => void; onCopyNode: (key: string) => void;
  onShiftNode: (key: string, direction: -1 | 1) => void;
  onVisibleNode: (key: string, visible: boolean) => void;
  onDeleteNode: (key: string) => void; onDeleteSection: (id: string) => void;
};

type DragProps = ReturnType<typeof useTableRowDrag<DropTarget>>;

// The whole page is one tree table: region root rows expand into nested
// directory/page/link/action rows, and every row carries one more-actions
// dropdown in the trailing column. Region rows are drop targets too: a
// subtree released anywhere on one joins that region's top level.
function MenuTreeTable({ rows, searching, handlers, drag }: { rows: TreeRow[]; searching: boolean; handlers: RowHandlers; drag: DragProps }) {
  // The ui Table owns the horizontal scroll; min-w-0 keeps this block shrinkable
  // inside the flex column so the table never widens the document itself.
  return <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface">
    <Table className="table-fixed max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
      <MenuTableHeader />
      <TableBody>
        {rows.map(row => row.kind === 'section'
          ? <RegionRow key={row.section.id} row={row} handlers={handlers} drag={drag} />
          : <NodeRow key={row.item.node.id} row={row} handlers={handlers} drag={drag} />)}
      </TableBody>
    </Table>
    {!rows.length && <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-2xs text-subtle">{t('没有匹配的菜单')}</p>}
    {searching && !!rows.length && <p className="mt-1 text-2xs text-subtle">{t('搜索时自动展开匹配路径')}</p>}
  </div>;
}


// Loading and loaded tables share the header so responsive columns stay aligned.
function MenuTableHeader() {
  return <TableHeader><TableRow>
        <TableHead className="w-10 max-sm:w-9"><span className="sr-only">{t('拖拽排序')}</span></TableHead>
        <TableHead>{t('名称')}</TableHead>
        <TableHead className="w-28 max-md:hidden">{t('类型')}</TableHead>
        <TableHead className="w-32 max-xl:hidden">{t('目标')}</TableHead>
        <TableHead className="w-20 max-lg:hidden">{t('排序')}</TableHead>
        <TableHead className="w-28 max-sm:w-16 max-sm:whitespace-normal">{t('允许显示')}</TableHead><TableHead className="w-18 max-xl:hidden">{t('标题')}</TableHead><TableHead className="w-48 max-2xl:hidden">{t('授权与可见性')}</TableHead>
        <TableHead className="w-24 text-end max-sm:w-20">{t('操作')}</TableHead>
      </TableRow></TableHeader>;
}

function MenuTableSkeleton() {
  return <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" role="status" aria-label={t('正在读取菜单配置…')} aria-busy="true">
    <Table className="table-fixed max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
      <MenuTableHeader />
      <TableBody>{Array.from({ length: 6 }, (_, index) => <TableRow key={index}>
        <TableCell><Skeleton className="size-4" /></TableCell>
        <TableCell><div className={index % 3 ? 'flex items-center gap-2 pl-5' : 'flex items-center gap-2'}><Skeleton className="size-4 shrink-0" /><Skeleton className="h-8 w-full max-w-44" /></div></TableCell>
        <TableCell className="max-md:hidden"><Skeleton className="h-5 w-14" /></TableCell>
        <TableCell className="max-xl:hidden"><Skeleton className="h-5 w-20" /></TableCell>
        <TableCell className="max-lg:hidden"><Skeleton className="h-8 w-full" /></TableCell>
        <TableCell><Skeleton className="h-5 w-9 rounded-full" /></TableCell>
        <TableCell className="max-xl:hidden"><Skeleton className="h-5 w-9 rounded-full" /></TableCell>
        <TableCell className="max-2xl:hidden"><Skeleton className="h-5 w-28" /></TableCell>
        <TableCell><Skeleton className="ml-auto size-8" /></TableCell>
      </TableRow>)}</TableBody>
    </Table>
  </div>;
}

function RegionRow({ row, handlers, drag }: { row: Extract<TreeRow, { kind: 'section' }>; handlers: RowHandlers; drag: DragProps }) {
  const { section, count, open } = row;
  // Region rows only receive: a subtree released anywhere on the row joins the
  // region's top level, so the whole row lights up instead of an edge line.
  const dropHint = drag.dragId && drag.dropHint?.id === section.id ? drag.dropHint.mode : null;
  return <TableRow data-region={section.id} aria-label={t(sectionTitle(section))}
    {...drag.rowProps({ kind: 'section', id: section.id }, true)}
    className={dropHint ? 'bg-accent/10' : ''}>
    <TableCell />
    <TableCell>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" aria-expanded={open} aria-label={t('展开或收起 {{name}}', { name: sectionTitle(section) })}
          onClick={() => handlers.onToggleCollapse(section.id)} className="rounded p-0.5 text-subtle hover:bg-surface-hover hover:text-ink">
          <ChevronRight size={15} className={open ? 'rotate-90' : ''} />
        </button>
        <FolderTree size={15} aria-hidden="true" className="shrink-0 text-muted max-sm:hidden" />
        <Input className="h-8 min-w-0 w-full sm:max-w-44" maxLength={40} aria-label={t('区域名称')} placeholder={t(sectionTitle(section))} value={section.name}
          onChange={event => handlers.onPatchSection(section.id, { name: event.target.value })} />
        <span className="rounded-full bg-surface-alt px-1.5 py-0.5 text-2xs tabular-nums text-muted max-sm:hidden" data-count={section.id}>{count}</span>
      </div>
    </TableCell>
    <TableCell className="max-md:hidden"><Badge size="md" variant="subtle"><FolderTree size={11} aria-hidden="true" />{t('区域')}</Badge></TableCell>
    <TableCell className="max-xl:hidden"><span className="text-xs text-subtle">—</span></TableCell>
    <TableCell className="max-lg:hidden"><Input className="h-8 min-w-0 w-full" type="number" aria-label={t('区域排序')} value={section.sort}
      onChange={event => handlers.onPatchSection(section.id, { sort: Number(event.target.value) || 0 })} /></TableCell>
    <TableCell><Switch aria-label={t('允许显示')} showStateText={false} checked={section.visible} onChange={value => handlers.onPatchSection(section.id, { visible: value })} /></TableCell>
    <TableCell className="max-xl:hidden"><Switch aria-label={t('标题')} showStateText={false} checked={section.show_title} onChange={value => handlers.onPatchSection(section.id, { show_title: value })} /></TableCell>
    <TableCell className="max-2xl:hidden"><span className="text-muted">—</span></TableCell>
    <TableCell className="text-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('更多操作：{{name}}', { name: sectionTitle(section) })}>
            <MoreHorizontal size={15} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem onSelect={() => handlers.onAddChild(section.id)}>
            <Plus size={13} aria-hidden="true" />{t('添加子菜单')}
          </DropdownMenuItem>
          <DropdownMenuItem className="xl:hidden" onSelect={event => event.preventDefault()}>
            <LabeledSwitch label={t('标题')} checked={section.show_title} onChange={value => handlers.onPatchSection(section.id, { show_title: value })} />
          </DropdownMenuItem>
          <DropdownMenuItem disabled={count > 0} onSelect={() => handlers.onDeleteSection(section.id)}>
            <Trash2 size={13} aria-hidden="true" />{t('删除区域')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </TableCell>
  </TableRow>;
}

function NodeRow({ row, handlers, drag }: { row: Extract<TreeRow, { kind: 'node' }>; handlers: RowHandlers; drag: DragProps }) {
  const { item, depth, collapsed } = row;
  const { node } = item;
  const open = !collapsed;
  const hasChildren = item.children.length > 0;
  const Icon = resolveNavigationIcon(node.icon);
  const TypeIcon = TYPE_ICONS[node.type];
  const target = menuNodeTarget(node);
  const point = handlers.pages.find(page => page.id === node.route_id)?.permission;
  const reserved = !!point && !!handlers.assignedRoles?.permissions.some(permission => permission.id === point && permission.super_admin);
  const assigned = handlers.assignedRoles?.items.filter(role => role.id !== 'super_admin' && role.menu_ids.includes(node.id)).map(roleDisplayLabel).join(' · ');
  const roleSummary = handlers.assignedRoles
    ? reserved ? t('仅超级管理员') : assigned ? t('显式分配：{{roles}}', { roles: assigned }) : t('未显式分配角色')
    : handlers.rolesState === 'error' ? t('角色加载失败') : t('正在加载角色…');
  const dropHint = drag.dragId && drag.dragId !== node.id && drag.dropHint?.id === node.id ? drag.dropHint.mode : null;
  return <TableRow data-node={node.id} data-node-type={node.type} data-section={node.section_id}
    {...drag.rowProps({ kind: 'node', id: node.id })}
    className={`${drag.dragId === node.id ? 'opacity-40' : ''} ${dropHint === 'before' ? 'border-t-2 border-t-accent' : dropHint === 'after' ? 'border-b-2 border-b-accent' : dropHint === 'inside' ? 'bg-accent/10' : ''}`}>
    <TableCell><TableDragHandle label={t('拖动 {{name}}', { name: menuNodeLabel(node) })} hint={t('拖动以调整层级和顺序；方向键上移或下移')} {...drag.handleProps(node.id)} /></TableCell>
    <TableCell>
      <div className="flex min-w-0 items-center gap-2" style={{ paddingInlineStart: (depth - 1) * 16 }}>
        {hasChildren
          ? <button type="button" aria-expanded={open} aria-label={t('展开或收起 {{name}}', { name: menuNodeLabel(node) })}
              onClick={() => handlers.onToggleCollapse(node.id)} className="rounded p-0.5 text-subtle hover:text-ink">
              <ChevronRight size={14} className={open ? 'rotate-90' : ''} />
            </button>
          : <span aria-hidden="true" className="w-[18px] shrink-0" />}
        <Icon size={15} aria-hidden="true" className="shrink-0 text-muted" />
        <span className="min-w-0">
          <span className="block max-w-64 truncate font-medium max-sm:max-w-full" title={menuNodeLabel(node)}>{menuNodeLabel(node)}</span>

        </span>
        {node.badge_dot && <span className="size-2 rounded-full bg-accent" aria-label={t('圆点标记')} />}
        {!node.badge_dot && node.badge_text && <span className="rounded-full bg-surface-alt px-1.5 text-2xs text-muted">{node.badge_text}</span>}
      </div>
    </TableCell>
    <TableCell className="max-md:hidden"><Badge size="md" variant="subtle"><TypeIcon size={11} aria-hidden="true" />{t(TYPE_LABELS[node.type])}</Badge></TableCell>
    <TableCell className="max-xl:hidden"><span className="block truncate text-sm text-muted" title={target}>{target || '—'}</span></TableCell>
    <TableCell className="max-lg:hidden"><span className="tabular-nums text-muted">{node.sort}</span></TableCell>
    <TableCell><Switch aria-label={t('显示或隐藏 {{name}}', { name: menuNodeLabel(node) })} showStateText={false} checked={node.visible} onChange={value => handlers.onVisibleNode(node.id, value)} /></TableCell>
    <TableCell className="max-xl:hidden"><span className="text-muted">—</span></TableCell>
    <TableCell className="max-2xl:hidden"><div className="text-xs text-muted">
      <span className="block truncate" title={handlers.onAssign ? roleSummary : undefined}>{handlers.onAssign ? roleSummary : null}</span>
      {handlers.statuses?.get(node.id) && <span className="block truncate" title={handlers.statuses.get(node.id)!.reasons.map(reason => t(navigationReasonLabels[reason])).join(' · ')}>
        {handlers.statuses.get(node.id)!.visible ? t('当前账号侧栏：已显示') : t('当前账号侧栏：未显示')}
        {handlers.statuses.get(node.id)!.reasons.map(reason => <span key={reason} className="sr-only">{t(navigationReasonLabels[reason])}</span>)}
      </span>}
      <span className="sr-only">{t('适用工作台：{{surfaces}}', { surfaces: node.surfaces.map(surface => surface === 'user' ? t('用户工作台') : t('管理工作台')).join(' · ') })}</span>
    </div></TableCell>
    <TableCell className="whitespace-nowrap text-end">
      {handlers.onAssign && <Button variant="ghost" size="icon" aria-label={t('分配角色：{{name}}', { name: menuNodeLabel(node) })} title={t('分配角色')} onClick={() => handlers.onAssign?.(node.id)}><ShieldCheck size={15} /></Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('更多操作：{{name}}', { name: menuNodeLabel(node) })}>
            <MoreHorizontal size={15} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          {/* Every directory, page and link can take sub-menus; the depth cap
              only disables the entry once the row already sits at MAX_DEPTH. */}
          <DropdownMenuItem disabled={depthOf(handlers.draft.nodes, node.id) >= MAX_DEPTH}
            title={depthOf(handlers.draft.nodes, node.id) >= MAX_DEPTH ? t('已达最大层级，无法再嵌套子菜单') : undefined}
            onSelect={() => handlers.onAddChild(node.section_id, node.id)}>
            <Plus size={13} aria-hidden="true" />{t('添加子菜单')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handlers.onEditNode(node.id)}><Pencil size={13} aria-hidden="true" />{t('编辑')}</DropdownMenuItem>
          <DropdownMenuItem aria-label={t('上移 {{name}}', { name: menuNodeLabel(node) })} onSelect={() => handlers.onShiftNode(node.id, -1)}><ArrowUp size={13} />{t('上移')}</DropdownMenuItem>
          <DropdownMenuItem aria-label={t('下移 {{name}}', { name: menuNodeLabel(node) })} onSelect={() => handlers.onShiftNode(node.id, 1)}><ArrowDown size={13} />{t('下移')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handlers.onMoveNode(node.id)}><ListTree size={13} aria-hidden="true" />{t('移动…')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handlers.onCopyNode(node.id)}><Copy size={13} aria-hidden="true" />{t('复制')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handlers.onDeleteNode(node.id)}><Trash2 size={13} aria-hidden="true" />{t('删除')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </TableCell>
  </TableRow>;
}

type NodeForm = {
  parentId: string; name: string; icon: string; sort: string; visible: boolean;
  routeId: string; activeMenu: string; url: string; openMode: NavigationNode['open_mode'];
  badgeText: string; badgeColor: string; badgeDot: boolean;
};

// These fields already have stacked labels; remove the combobox's extra top inset
// and center its clear button in the same row as the input.
const nodeField = 'flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink [&>div]:pt-0 [&>div>button]:top-1/2 [&>div>button]:-translate-y-1/2';

// The dialog is the only editor for one layout node: directory, page or link.
// Action nodes are authorization units managed in the role editor, so they
// never open here; their persisted permission and operation grants ride along
// untouched in the draft.
function NodeDialog({ state, draft, pages, onClose, onSubmit }: {
  state: NodeDialogState; draft: Draft; pages: MenuList['pages'];
  onClose: () => void; onSubmit: (node: NavigationNode, isNew: boolean) => void;
}) {
  useLocale();
  const editing = state.mode === 'edit' ? nodeIndex(draft.nodes).get(state.key) : undefined;
  // Create mode picks the type in the dialog itself; edit mode keeps the persisted one.
  const [type, setType] = useState<NavigationNode['type']>(editing ? editing.type : state.mode === 'create' ? state.type : 'page');
  const sections = [...draft.sections].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
  const height = editing ? heightOf(draft.nodes, editing.id) : 1;
  // Any non-action node (directory, page or link) may parent another
  // non-action node; the subtree's own height keeps the choice inside
  // MAX_DEPTH and a node can never move under its own descendant.
  const parents = draft.nodes.filter(node => node.type !== 'action' && sections.some(section => section.id === node.section_id)
    && (!editing || (!isDescendant(draft.nodes, node.id, editing.id) && node.id !== editing.id))
    && depthOf(draft.nodes, node.id) + height <= MAX_DEPTH);
  const usedRoutes = new Set(draft.nodes.filter(node => node.type === 'page' && node.id !== editing?.id && sections.some(section => section.id === node.section_id)).map(node => node.route_id));
  const routeOptions = (pages.length ? pages.map(page => page.id) : Object.keys(routes).filter(isRegisteredPage))
    .filter(isRegisteredPage).filter(id => !usedRoutes.has(id));
  const parentRefOf = (node: NavigationNode): string => {
    if (!node.parent_id) return `top:${node.section_id}`;
    const parent = nodeIndex(draft.nodes).get(node.parent_id);
    return `${parent?.type ?? 'directory'}:${node.parent_id}`;
  };
  const parentRef = editing ? parentRefOf(editing) : state.mode === 'create' && state.parentId ? `${nodeIndex(draft.nodes).get(state.parentId)?.type ?? 'directory'}:${state.parentId}` : state.mode === 'create' ? `top:${state.sectionId}` : 'top:';
  const [form, setForm] = useState<NodeForm>({
    parentId: parentRef,
    name: editing?.label ?? '',
    icon: editing?.icon ?? typeDefaultIcon(state.mode === 'create' ? state.type : 'page'),
    sort: String(editing?.sort ?? 100),
    visible: editing?.visible ?? true,
    routeId: editing?.route_id ?? '',
    activeMenu: editing?.active_menu ?? '',
    url: editing?.url ?? '',
    openMode: editing?.open_mode ?? 'same_tab',
    badgeText: editing?.badge_text ?? '',
    badgeColor: editing?.badge_color || 'primary',
    badgeDot: editing?.badge_dot ?? false,
  });
  const [errors, setErrors] = useState<{ name?: string; url?: string; route?: string }>({});
  const [parentKind, ...parentKey] = form.parentId.split(':');
  const parentID = parentKey.join(':');
  const targetSection = draft.sections.find(section => section.id === (parentKind === 'top' ? parentID : nodeIndex(draft.nodes).get(parentID)?.section_id));
  const fitsSection = (id: string) => !targetSection || routeSurfaces(id).some(surface => targetSection.surfaces.includes(surface));
  const targetOptions = routeOptions.filter(id => id === form.routeId || fitsSection(id)).map(id => ({ value: id, label: t(routes[id].label) }));
  const patch = (value: Partial<NodeForm>) => setForm(current => ({ ...current, ...value }));
  // Parent options: a section top ("作为顶级菜单") or any non-action node,
  // depth-filtered so the moved subtree stays inside MAX_DEPTH.
  const parentOptions = sections.map(section => ({ value: `top:${section.id}`, label: t('顶层 · {{name}}', { name: sectionTitle(section) }) }))
    .concat(parents.map(node => ({ value: `${node.type}:${node.id}`, label: `${'　'.repeat(Math.max(0, depthOf(draft.nodes, node.id) - 1))}${menuNodeLabel(node)}` })));
  if (editing) {
    const current = parentRefOf(editing);
    if (!parentOptions.some(option => option.value === current)) {
      const separator = current.indexOf(':');
      const kind = current.slice(0, separator); const id = current.slice(separator + 1);
      const section = kind === 'top' ? sections.find(item => item.id === id) : undefined;
      const parent = kind !== 'top' ? nodeIndex(draft.nodes).get(id) : undefined;
      parentOptions.unshift({ value: current, label: section ? t('顶层 · {{name}}', { name: sectionTitle(section) }) : parent ? menuNodeLabel(parent) : id });
    }
  }
  const submit = () => {
    const next: typeof errors = {};
    if (!form.name.trim() && type !== 'page') next.name = t('请输入名称');
    if (type === 'page' && !form.routeId) next.route = t('请选择已注册页面');
    else if (type === 'page' && !fitsSection(form.routeId)) next.route = t('页面不适用于所选区域的工作台');
    if (type === 'link' && !validNavigationUrl(form.url)) next.url = t('链接地址需为站内已注册路径或 http(s) 地址');
    setErrors(next);
    if (Object.keys(next).length) return;
    const parentKind = form.parentId.split(':')[0];
    const parentIdValue = form.parentId.slice(parentKind.length + 1);
    // The chosen parent comes from the picker options, so resolve it against the
    // whole node table; the depth-filtered option list may legitimately omit a
    // node's current parent while it stays the selected value.
    const parentRow = parentKind === 'top' ? undefined : nodeIndex(draft.nodes).get(parentIdValue);
    const sectionId = parentRow?.section_id ?? (parentKind === 'top' ? parentIdValue : sections[0].id);
    const parentId = parentKind === 'top' ? undefined : parentIdValue;
    const node: NavigationNode = editing
      ? { ...editing, section_id: sectionId, parent_id: parentId,
          label: form.name.trim(), icon: form.icon, sort: Number(form.sort) || 0, visible: form.visible,
          url: type === 'link' ? form.url.trim() : editing.url, open_mode: form.openMode,
          active_menu: form.activeMenu || undefined,
          badge_text: form.badgeText.trim(), badge_color: form.badgeDot || form.badgeText.trim() ? form.badgeColor : '', badge_dot: form.badgeDot,
          route_id: type === 'page' ? form.routeId : editing.route_id }
      : { ...newNavigationNode(randomId(draft.nodes.map(item => item.id), type), sectionId, type),
          parent_id: parentId,
          label: form.name.trim(), icon: form.icon, sort: Number(form.sort) || 0, visible: form.visible,
          route_id: type === 'page' ? form.routeId : undefined, url: type === 'link' ? form.url.trim() : undefined,
          open_mode: form.openMode, active_menu: form.activeMenu || undefined,
          badge_text: form.badgeText.trim(), badge_color: form.badgeDot || form.badgeText.trim() ? form.badgeColor : '', badge_dot: form.badgeDot };
    onSubmit(node, !editing);
    onClose();
  };
  return <FormDrawer title={editing ? t('编辑节点') : t('添加{{type}}', { type: t(TYPE_LABELS[type]) })} onClose={onClose} size="lg">
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden"><AppFormBody>
    <div className="flex flex-col gap-5">
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        {!editing && <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('菜单类型')}
          <SimpleSelect label={t('菜单类型')} value={type} onChange={value => { setType(value as NavigationNode['type']); setErrors({}); }}
            options={CREATABLE_TYPES.map(candidate => ({ value: candidate, label: t(TYPE_LABELS[candidate]) }))} />
        </label>}
        <label className={`${nodeField}${editing ? ' sm:col-span-2' : ''}`}>{t('上级菜单')}
          <SimpleSelect label={t('上级菜单')} value={form.parentId} onChange={value => patch({ parentId: value })} options={parentOptions} />
        </label>
        {type === 'page' && <label className={`${nodeField} sm:col-span-2`}>{t('目标页面（仅已注册路由）')}
          <SimpleSelect label={t('目标页面（仅已注册路由）')} value={form.routeId} placeholder={targetOptions.length ? t('选择页面') : t('没有可添加的页面')}
            aria-invalid={!!errors.route || undefined} aria-describedby={errors.route ? 'menu-route-error' : undefined}
            onChange={value => patch({ routeId: value })}
            disabled={!targetOptions.length} className="disabled:opacity-100 data-[placeholder]:text-muted" options={targetOptions} />
          {form.routeId && <small className="text-xs font-normal text-muted">{t('适用工作台：{{surfaces}}', { surfaces: routeSurfaces(form.routeId).map(surface => t(SURFACE_LABELS[surface])).join(' · ') })}</small>}
          <FieldFeedback id="menu-route-error" message={errors.route} />
        </label>}
        {type === 'link' && <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink sm:col-span-2">{t('链接地址')}
          <Input value={form.url} maxLength={2048} inputMode="url" aria-label={t('链接地址')} placeholder="https://example.com/help"
            aria-invalid={!!errors.url || undefined} aria-describedby={errors.url ? 'menu-url-error' : undefined} onChange={event => patch({ url: event.target.value })} />
          <FieldFeedback id="menu-url-error" message={errors.url} />
          <small className="text-xs font-normal text-muted">{t('站内地址需指向已注册页面，不能指向任意文件路径。')}</small>
        </label>}
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('显示名称')}
          <Input aria-label={t('显示名称')} value={form.name} maxLength={64} autoComplete="off" placeholder={type === 'page' ? t('留空使用页面默认名称') : t('请输入名称')}
            aria-invalid={!!errors.name || undefined} aria-describedby={errors.name ? 'menu-name-error' : undefined} onChange={event => patch({ name: event.target.value })} />
          <FieldFeedback id="menu-name-error" message={errors.name} />
        </label>
        <NavigationIconPicker value={form.icon} onChange={icon => patch({ icon })} />
        <label className="flex items-center justify-between gap-3 text-sm font-medium text-ink sm:col-span-2">
          {t('允许在导航中显示')}
          <Switch showStateText={false} aria-label={t('允许在导航中显示')} className="shrink-0 whitespace-nowrap" checked={form.visible} onChange={value => patch({ visible: value })} />
        </label>
      </div>
      <Accordion items={[{ id: 'display', title: t('排序与显示选项'), content: <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('排序')}
          <Input type="number" value={form.sort} onChange={event => patch({ sort: event.target.value })} />
        </label>
        {type !== 'directory' && <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('打开方式')}
          <SimpleSelect label={t('打开方式')} value={form.openMode} onChange={value => patch({ openMode: value as NavigationNode['open_mode'] })}
            options={[{ value: 'same_tab', label: t('当前页') }, { value: 'new_tab', label: t('新标签') }]} />
        </label>}
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('角标文字')}
          <Input value={form.badgeText} maxLength={12} onChange={event => patch({ badgeText: event.target.value })} />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{t('角标样式')}
          <SimpleSelect label={t('角标样式')} value={form.badgeColor} onChange={value => patch({ badgeColor: value })}
            options={Object.entries(BADGE_COLORS).map(([value, label]) => ({ value, label: t(label) }))} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm font-medium text-ink sm:col-span-2">
          {t('圆点角标')}
          <Switch showStateText={false} aria-label={t('圆点角标')} className="shrink-0 whitespace-nowrap" checked={form.badgeDot} onChange={value => patch({ badgeDot: value })} />
        </label>
        {type !== 'action' && <label className={`${nodeField} sm:col-span-2`}>{t('高亮菜单（active_menu）')}
          <SimpleSelect label={t('高亮菜单（active_menu）')} value={form.activeMenu} placeholder={t('默认按目标高亮')} onChange={value => patch({ activeMenu: value })}
            options={routeOptions.map(id => ({ value: id, label: t(routes[id].label) }))} />
        </label>}
      </div> }]} />
    </div></AppFormBody><AppFormFooter>
      <Button variant="secondary" onClick={onClose}>{t('取消')}</Button>
      <Button onClick={submit}>{t('确定')}</Button>
    </AppFormFooter></div>
  </FormDrawer>;
}

function MoveDialog({ draft, node, onClose, onConfirm }: {
  draft: Draft; node: NavigationNode; onClose: () => void;
  onConfirm: (key: string, sectionId: string, parentId?: string) => void;
}) {
  useLocale();
  const sections = [...draft.sections].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
  const directories = draft.nodes.filter(item => item.type === 'directory' && item.id !== node.id && !isDescendant(draft.nodes, item.id, node.id)
    && sections.some(section => section.id === item.section_id)
    && depthOf(draft.nodes, item.id) + heightOf(draft.nodes, node.id) <= MAX_DEPTH);
  const [value, setValue] = useState(node.parent_id ? `${nodeIndex(draft.nodes).get(node.parent_id)?.type === 'page' ? 'page' : 'dir'}:${node.parent_id}` : `top:${node.section_id}`);
  // Actions always move onto a page row; everything else moves to a section top or a directory.
  const options = node.type === 'action'
    ? draft.nodes.filter(item => item.type === 'page' && item.id !== node.id && sections.some(section => section.id === item.section_id)
        && depthOf(draft.nodes, item.id) + 1 <= MAX_DEPTH)
        .map(item => ({ value: `page:${item.id}`, label: menuNodeLabel(item) }))
    : sections.map(section => ({ value: `top:${section.id}`, label: t('顶层 · {{name}}', { name: sectionTitle(section) }) }))
        .concat(directories.map(item => ({ value: `dir:${item.id}`, label: `${'　'.repeat(Math.max(0, depthOf(draft.nodes, item.id) - 1))}${menuNodeLabel(item)}` })));
  return <Modal title={t('移动节点')} onClose={onClose} className="flex flex-col gap-3">
    <p className="text-xs text-muted">{t('选择目标区域顶层，或嵌套到其他目录之下；深度最多 {{count}} 层。', { count: MAX_DEPTH })}</p>
    <label className="flex flex-col gap-1 text-xs text-muted">{t('目标位置')}
      <SimpleSelect label={t('目标位置')} value={value} onChange={setValue} options={options} />
    </label>
    <div className="flex shrink-0 justify-end gap-2 border-t border-line pt-3">
      <Button variant="secondary" onClick={onClose}>{t('取消')}</Button>
      <Button onClick={() => {
        const kind = value.split(':')[0];
        const id = value.slice(kind.length + 1);
        const target = kind === 'top' ? undefined : nodeIndex(draft.nodes).get(id);
        onConfirm(node.id, target?.section_id ?? (kind === 'top' ? id : node.section_id), kind === 'top' ? undefined : id);
      }}>{t('移动')}</Button>
    </div>
  </Modal>;
}

// The server patches only this membership against the observed role IDs. Other
// role grants/data scopes are read again inside the transaction and preserved.
function MenuRolesDialog({ loading, error, onRetry, ...props }: {
  web: WebClient; node: NavigationNode; config: MenuList; roles?: RoleList; loading: boolean; error: Error | null;
  onRetry: () => void; onClose: () => void; onSaved: () => void;
}) {
  if (error || loading || !props.roles) return <Modal title={t('分配角色：{{name}}', { name: menuNodeLabel(props.node) })} onClose={props.onClose}>
    {error ? <LoadError error={error} onRetry={onRetry} /> : <p role="status">{t('正在加载角色…')}</p>}
  </Modal>;
  return <LoadedMenuRolesDialog {...props} roles={props.roles} />;
}

function LoadedMenuRolesDialog({ web, node, config, roles, onClose, onSaved }: {
  web: WebClient; node: NavigationNode; config: MenuList; roles: RoleList; onClose: () => void; onSaved: () => void;
}) {
  const [expected] = useState(() => roles.items.filter(role => role.id !== 'super_admin' && role.menu_ids.includes(node.id)).map(role => role.id));
  const [selected, setSelected] = useState(expected);
  const point = config.pages.find(page => page.id === node.route_id)?.permission ?? (node.route_id && isRegisteredPage(node.route_id) ? (routes[node.route_id] as { permission?: string }).permission : undefined);
  const definition = roles.permissions.find(item => item.id === point);
  const reserved = !!definition?.super_admin;
  const cache = useQueryClient();
  const save = useMutation({ mutationFn: () => web.assignMenuRoles(node.id, { version: config.version, expected_role_ids: expected, role_ids: selected }), onSuccess: onSaved, onError: () => { void invalidateAfter(cache, 'roles'); } });
  return <Modal title={t('分配角色：{{name}}', { name: menuNodeLabel(node) })} onClose={onClose} pending={save.isPending}>
    <p className="text-sm text-muted">{t('仅修改当前菜单的角色分配。新增页面包含祖先菜单和浏览接口；取消菜单保留独立按钮与 API 授权。')}</p>
    <p className="text-xs text-muted">{t('显式分配角色不等于最终可访问；适用工作台由路由决定，区域或祖先菜单隐藏、禁用时仍不可见。超级管理员默认访问，但不绕过隐藏与禁用约束。')}</p>
    {reserved && <p className="text-sm text-muted">{t('仅超级管理员')}</p>}
    <p className="text-sm text-muted">{t('适用工作台：{{surfaces}}', { surfaces: node.surfaces.map(surface => surface === 'user' ? t('用户工作台') : t('管理工作台')).join(' · ') })}</p>
    <label className="mt-4 flex items-center gap-2 text-sm"><Checkbox aria-label={roleDisplayName('super_admin')} checked disabled onChange={() => {}} />{roleDisplayName('super_admin')}<span className="text-xs text-muted">{t('默认访问，不可取消')}</span></label>
    {!roles.items.some(role => !role.builtin) && <p className="text-sm text-muted">{t('还没有自定义角色')}{' '}<a href="roles" className="underline">{t('前往角色管理')}</a></p>}
    {save.error && <FloatingError>{t(save.error.message)}</FloatingError>}
    <div className="my-4 flex max-h-80 flex-col gap-3 overflow-y-auto" role="group" aria-label={t('角色')}>
      {roles.items.filter(role => role.id !== 'super_admin').map(role => <label key={role.id} className="flex items-center gap-2 text-sm">
        <Checkbox aria-label={roleDisplayLabel(role)} disabled={save.isPending || (!selected.includes(role.id) && (reserved || (role.id === 'user' && !!definition && !definition.assignable)))}
          checked={selected.includes(role.id)} onChange={checked => setSelected(current => checked ? [...current, role.id] : current.filter(id => id !== role.id))} />
        {roleDisplayLabel(role)}
      </label>)}
    </div>
    <div className="flex justify-end gap-2"><Button variant="secondary" disabled={save.isPending} onClick={onClose}>{t('取消')}</Button><Button pending={save.isPending} onClick={() => save.mutate()}>{t('保存')}</Button></div>
  </Modal>;
}
