// Author: yunnuo <ymz@ebox.vip>
// Description: Single source of page facts (labels, permissions, icons, nav groups); backend authorization remains authoritative.
// Module pages merge in from src/modules; the backend module registry stays authoritative for grants.
import './modules';
import {defineMessages} from './i18n';
import type { Bootstrap } from '@unicore/sdk';
import { pageSurfaces, uiModules, type UiRoute } from './module-registry';
import { Bell, Activity, BookMarked, Bot, Circle, Cloud, Cpu, FileClock, FileText, Files, History, KeyRound, KeySquare, LayoutDashboard, ListChecks, ListTree, Mail, MailCheck, Megaphone, Network, NotebookPen, PackageCheck, Palette, Radar, ScrollText, Settings2, ShieldCheck, UserCog, UserLock, UserRound, Webhook, Wrench, type LucideIcon } from 'lucide-react';

// Dev-only component catalog: define-replaced to false in production builds, so the
// page facts, route and module are tree-shaken out of shipped bundles. Tests assert
// the product route set, so the preview stays out of vitest too.
const devRoutes = import.meta.env.DEV && !import.meta.env.VITEST ? defineMessages({
  'ui-preview': { label: '组件预览', title: '组件预览', description: '开发环境专用的组件一览，自检双主题与双语。', icon: Palette, defaultMenu: false },
}) : {};

const builtinRoutes = defineMessages({
  ...devRoutes,
  overview: { label: '工作台概览', title: '工作台概览', description: '查看当前工作台的数据与待处理内容。', icon: LayoutDashboard, skeleton: 'dashboard' },
  site: { label: '基础设置', title: '基础设置', description: '集中管理站点、品牌与适用的实例配置。', permission: 'settings:read', icon: Settings2, group: 'system', skeleton: 'form', width: 'wide' },
  storage:{label:'对象存储',title:'对象存储',description:'按需切换本地与云存储，让业务只关心文件。',permission:'storage:read',icon:Cloud,group:'system', skeleton: 'detail', width: 'wide'},
  files: { label: '文件管理', title: '文件管理', description: '查看私有文件，管理目录、下载、删除与存储迁移。', icon: Files, group: 'system', skeleton: 'list' },
  users: { label: '用户列表', title: '用户管理', description: '管理账号、角色和状态，权限由服务端逐一校验。', permission: 'users:read', icon: UserRound, group: 'administration', skeleton: 'list' },
  administrators: { label:'管理员列表',title:'管理员管理',description:'具有管理权限的账号，管理整个实例。',permission:'administrators:read',icon:UserCog,group:'administration',defaultMenu:false, skeleton: 'list' },
  announcements:{label:'平台公告',title:'平台公告',description:'发布平台消息，让用户及时了解重要动态。',permission:'announcements:read',icon:Megaphone, skeleton: 'list'},
  'account-policy': {label:'账户安全',title:'账户安全',description:'配置登录保护、会话超时和管理员与用户的两步验证策略。',permission:'settings:read',icon:UserLock,group:'system', skeleton: 'form', width: 'wide'},
  mail: { label:'邮件设置',title:'邮件设置',description:'配置 SMTP、测试投递与账号邮件流程。',permission:'settings:read',icon:Mail,group:'system', skeleton: 'form', width: 'wide' },
  'mail-templates': {label:'邮件模板',title:'邮件模板',description:'自定义邮件主题与内容，让每封通知保持一致。',permission:'settings:read',icon:MailCheck,group:'system', skeleton: 'form', width: 'wide'},
  'notification-channels':{label:'通知渠道',title:'通知渠道',description:'配置企业微信或 Webhook，连接外部通知服务。',permission:'settings:read',icon:Webhook,group:'system', skeleton: 'form', width: 'wide'},
  'notification-templates':{label:'通知模板',title:'通知模板',description:'管理事件通知的纯文本标题、内容和变量。',permission:'settings:read',icon:FileText,group:'system', skeleton: 'form', width: 'wide'},
  'system-notifications':{label:'系统通知',title:'系统通知',description:'按事件和接收对象配置自动通知策略。',permission:'settings:read',icon:Bell,group:'system', skeleton: 'form', width: 'wide'},
  logs: { label:'操作日志',title:'操作日志',description:'查看真实操作与邮件投递记录。',permission:'logs:read',icon:ScrollText,group:'system', skeleton: 'list' },
  edition: { label:__FEATURE_UPDATER__ ? '系统更新' : '应用授权',title:__FEATURE_UPDATER__ ? '系统更新' : '应用授权',description:__FEATURE_UPDATER__ ? '查看版本记录，检查并安装可信的新版本。' : '当前版本',permission:'updates:read',icon:PackageCheck,group:'system', skeleton: 'form', width: 'form' },
  roles: { label: '角色权限', title: '角色权限', description: '维护用户角色的权限点与成员分配。', permission: 'roles:read', icon: ShieldCheck, group: 'administration', skeleton: 'list' },
  posts: { label: '岗位管理', title: '岗位管理', description: '维护岗位目录和成员关系，岗位不隐式授予角色。', permission: 'posts:read', icon: UserCog, group: 'administration', skeleton: 'list' },
  departments: { label: '部门管理', title: '部门管理', description: '维护部门层级，为数据权限提供组织范围。', permission: 'departments:read', icon: Network, group: 'administration', skeleton: 'list' },
  tasks: { label: '定时任务', title: '定时任务', description: '管理后台定时任务：内置任务启停与手动触发，自建任务在已注册执行器上创建、编辑与删除。', permission: 'tasks:read', icon: ListChecks, group: 'administration', skeleton: 'list' },
  menus: { label: '菜单管理', title: '菜单管理', description: '调整用户端导航的顺序、分组与可见性。', permission: 'menus:write', icon: ListTree, group: 'administration', skeleton: 'list' },
  dictionaries: { label: '数据字典', title: '数据字典', description: '维护业务表单可复用的枚举字典。', permission: 'dictionaries:read', icon: BookMarked, group: 'administration', skeleton: 'detail' },
  'access-tokens': { label: '访问令牌管理', title: '访问令牌管理', description: '管理所有用户的令牌、绑定角色与有效期。', permission: 'tokens:read', icon: KeyRound, group: 'administration', skeleton: 'list' },
  // OAuth consent renders outside the workspace chrome; platform accounts only.
  authorize: { label: '授权确认', title: '授权确认', description: '确认外部应用对 MCP 能力的访问授权。', icon: ShieldCheck, skeleton: 'form' },
  monitor: { label: '运行概览', title: '运行监控', description: '查看实例运行状态、版本与核心健康。', permission: 'monitor:read', database: true, group: 'monitor', icon: Activity, skeleton: 'dashboard' },
  'monitor-services': { label: '服务健康', title: '服务健康', description: '检查 HTTP、数据库、存储与后台任务状态。', permission: 'monitor:read', database: true, group: 'monitor', icon: Radar, skeleton: 'cards' },
  'monitor-resources': { label: '资源监控', title: '资源监控', description: '观察主机硬件、进程与 Go Runtime 资源。', permission: 'monitor:read', database: true, group: 'monitor', icon: Cpu, skeleton: 'cards' },
  'monitor-events': { label: '运行事件', title: '运行事件', description: '查看实例自身运行产生的生命周期、健康翻转与任务错误事件。', permission: 'monitor:read', database: true, group: 'monitor', icon: FileClock, skeleton: 'list' },
  'ai-access': { label: '接入配置', title: 'MCP 管理 · 接入配置', description: '启用 MCP 服务、设置调用限制与浏览器来源白名单。', permission: 'mcp:read', icon: Bot, group: 'ai', skeleton: 'form', width: 'form' },
  'ai-tools': { label: '工具目录', title: 'MCP 管理 · 工具目录', description: '审查并开放经代码注册的 MCP 业务工具。', permission: 'mcp:read', icon: Wrench, group: 'ai', skeleton: 'list' },
  'ai-calls': { label: '调用记录', title: 'MCP 管理 · 调用记录', description: '查询 MCP 调用的元数据、结果与耗时。', permission: 'mcp:logs:read', icon: History, group: 'ai', skeleton: 'list' },
  'ai-oauth': { label: 'OAuth 接入', title: 'MCP 管理 · OAuth 接入', description: '预注册通过授权码 + PKCE 接入 MCP 的外部应用并管理其授权。', permission: 'mcp:clients:read', icon: KeySquare, group: 'ai', skeleton: 'list' },
  'not-found': { label: '页面不存在', title: '页面不存在', description: '这个地址尚未注册，请通过导航进入已有页面。', icon: Circle },
} as const);
export type Page = keyof typeof builtinRoutes | (string & {});

/** A live view keeps existing route consumers in sync with modules registered after import. */
function registeredRoutes(): Record<string, UiRoute & { icon: LucideIcon }> {
  const merged: Record<string, UiRoute> = Object.assign({}, ...uiModules().map(module => module.routes), builtinRoutes);
  return Object.fromEntries(Object.entries(merged).map(([id, route]) => [id, { ...route, icon: route.icon ?? Circle }]));
}
export const routes = new Proxy({} as Record<Page, UiRoute & { icon: LucideIcon }>, {
  get: (_target, key) => {
    const current = registeredRoutes();
    return typeof key === 'string' && Object.hasOwn(current, key) ? current[key] : undefined;
  },
  has: (_target, key) => Object.hasOwn(registeredRoutes(), key),
  ownKeys: () => Object.keys(registeredRoutes()),
  getOwnPropertyDescriptor: (_target, key) => {
    const current = registeredRoutes();
    return Object.hasOwn(current, key) ? { configurable: true, enumerable: true, value: current[key as string] } : undefined;
  },
});

const pageHeadingOwners = new Set<string>([
  'overview', 'users', 'administrators', 'roles', 'departments', 'announcements', 'posts',
  'tasks', 'menus', 'access-tokens', 'dictionaries',
  'monitor', 'monitor-services', 'monitor-resources', 'monitor-events', 'files', 'ui-preview', 'not-found',
  'ai-access', 'ai-tools', 'ai-calls', 'ai-oauth',
  'site', 'account-policy', 'mail', 'storage', 'mail-templates', 'notification-channels', 'notification-templates', 'system-notifications', 'logs',
]);

/** Pages with their own PageHeader must not receive a second shell heading. */
export function pageOwnsHeading(page: string): boolean {
  return pageHeadingOwners.has(page);
}

export function pageFromHash(hash: string): Page {
  const path = hash.replace(/^#/, '').split('?')[0];
  if (path === 'settings') return 'site';
 if (path === 'admin') return 'overview';
  if (!path || /^oidc=(success|failed|link_required)$/.test(path) || path === 'verify-email' || path === 'reset-password') return 'overview';
  return Object.hasOwn(routes, path) ? path as Page : 'not-found';
}
// isAdminRealm marks any signed-in administrator-realm operator (super or a
// restricted custom admin role); super_admin semantics stay in isAdministrator.
export function isAdminRealm(metadata?: Bootstrap): boolean {
  return metadata?.profile === 'web-platform' && metadata.identity_realm === 'administrator';
}
export function isAdministrator(metadata?: Bootstrap): boolean {
  return isAdminRealm(metadata) && !!metadata?.current_user?.roles.includes('super_admin');
}
export function canAccess(page: Page, metadata?: Bootstrap): boolean {
  if (!Object.hasOwn(routes, page)) return false;
  if (page === 'files') return metadata?.profile === 'web-platform' && isAdministrator(metadata);
  if ((page === 'notes' || page === 'note-management') && (!__FEATURE_NOTES__ || !metadata?.capabilities.features?.notes)) return false;
  if (page === 'access-tokens') return isAdministrator(metadata);
  // Registration bounds both menu visibility and deep links, including super
  // administrators and persisted menus from an older build.
  if (metadata?.profile === 'web-platform' && page !== 'authorize' && page !== 'not-found' &&
      !pageSurfaces(page, routes[page]).includes(isAdminRealm(metadata) ? 'administrator' : 'user')) return false;
  if (metadata?.profile === 'web-platform' && metadata.current_user &&
    !metadata.current_user.roles.includes('super_admin')) {
    const navigation = metadata.navigation;
    const realm = metadata.identity_realm ?? 'user';
    const sections = new Set(navigation?.sections.filter(section => section.visible &&
      !!section.surfaces?.includes(realm as 'user' | 'administrator')).map(section => section.id));
    const nodes = navigation?.nodes.filter(node => sections.has(node.section_id) &&
      !!node.surfaces?.includes(realm as 'user' | 'administrator')) ?? [];
    const visible = (node: typeof nodes[number]) => {
      const seen = new Set<string>();
      let current: typeof node | undefined = node;
      while (current) {
        if (!current.visible || current.disabled || seen.has(current.id) ||
          !metadata.current_user?.menu_ids?.includes(current.id)) return false;
        seen.add(current.id);
        if (!current.parent_id) return true;
        current = nodes.find(parent => parent.id === current!.parent_id && parent.section_id === node.section_id);
      }
      return false;
    };
    if (!nodes.some(node => node.type === 'page' && node.route_id === page && visible(node))) return false;
  }

  if (!metadata) return false;
  // OAuth consent is a personal platform flow, never a workspace menu page.
  if (page === 'authorize') return metadata.profile === 'web-platform' && !!metadata.current_user;
  // Updates stay super-only: restricted operators never reach the update panel.
  if (page === 'edition') return metadata.profile==='web-platform' ? isAdministrator(metadata) && ((__FEATURE_UPDATER__ && metadata.capabilities.updater) || (__FEATURE_LICENSE__ && metadata.capabilities.license)) : __FEATURE_UPDATER__ && metadata.capabilities.updater;
  if (page === 'site') return metadata.capabilities.settings && isAdminRealm(metadata) && !!metadata.current_user;
  const route = routes[page];
  // Module pages flagged local exist in every database profile: standalone and
  // desktop keep the capability check, web-platform gates on the role grant.
  if ('local' in route && route.local) {
    if ('database' in route && route.database && !metadata.capabilities.database) return false;
    if (metadata.profile !== 'web-platform') return true;
    return !!metadata.current_user && 'permission' in route && !!route.permission && metadata.current_user.permissions.includes(route.permission);
  }
  if (metadata.profile !== 'web-platform') return !('permission' in route) && !('authenticated' in route);
  if (!metadata.current_user) return false;
  const permission = 'permission' in route ? route.permission : null;
  // Page permissions remain the upper bound in addition to menu grants.
  if (permission && !metadata.current_user.permissions.includes(permission)) return false;
  if ((route as { group?: string }).group === 'administration' && !isAdminRealm(metadata)) return false;
  return true;
}
