/** Author: yunnuo <ymz@ebox.vip>
 * Description: Administrator-only entry composition; the router basepath follows the configured admin path.
 * Products can override any administration page through the administratorPage injection point.
 */
import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { Workspace, type PageProps } from './App';
import { hasActiveBootSplash } from './boot-splash';
import { PageLoader, pageSkeletonForPage, pageWidthForPage } from './components/page-loader';
import { t, useLocale } from './i18n';
import { DashboardWidgetRegistry } from './registry';
import type { PageComponent, PageLoaderMap } from './router';
import type { Page } from './routes';

const resolvedAdminPages = new Map<Page, PageComponent>();
const lazyAdminPages = new Map<Page, ComponentType<PageProps>>();

function registerAdminLoader(page: Page, loader: () => Promise<{ default: PageComponent }>) {
  return async () => {
    const existing = resolvedAdminPages.get(page);
    if (existing) return { default: existing };
    const loaded = await loader();
    resolvedAdminPages.set(page, loaded.default);
    return loaded;
  };
}

const settingsLoader = () => import('./pages/appearance').then(m => ({ default: m.AdminMailSettingsPage }));
const notificationsLoader = () => import('./pages/admin/notifications').then(m => ({ default: m.AdminNotificationsPage }));

// Shared loader table: the workspace router preloads the real administrator chunk
// during navigation, and AdministrationPage renders synchronously once settled.
export const adminPageLoaders: PageLoaderMap = {
  overview: registerAdminLoader('overview', () => import('./pages/admin/overview').then(m => ({ default: m.AdminOverviewPage }))),
  ...( __FEATURE_NOTES__ ? { 'note-management': registerAdminLoader('note-management', () => import('./modules/notes/management')) } : {}),
  site: registerAdminLoader('site', settingsLoader),
  mail: registerAdminLoader('mail', settingsLoader),
  'account-policy': registerAdminLoader('account-policy', settingsLoader),
  storage: registerAdminLoader('storage', () => import('./pages/admin/storage').then(m => ({ default: m.AdminStoragePage }))),
  files: registerAdminLoader('files', () => import('./pages/admin/files').then(m => ({ default: m.AdminFilesPage }))),
  users: registerAdminLoader('users', () => import('./pages/admin/users').then(m => ({ default: m.AdminUsersPage }))),
  administrators: registerAdminLoader('administrators', () => import('./pages/admin/users').then(m => ({ default: m.AdminAdministratorsPage }))),
  roles: registerAdminLoader('roles', () => import('./pages/admin/roles').then(m => ({ default: m.AdminRolesPage }))),
  departments: registerAdminLoader('departments', () => import('./pages/admin/departments').then(m => ({ default: m.AdminDepartmentsPage }))),
  'access-tokens': registerAdminLoader('access-tokens', () => import('./pages/admin/access-tokens').then(m => ({ default: m.AdminAccessTokensPage }))),
  posts: registerAdminLoader('posts', () => import('./pages/admin/posts').then(m => ({ default: m.AdminPostsPage }))),
  menus: registerAdminLoader('menus', () => import('./pages/admin/menus').then(m => ({ default: m.AdminMenusPage }))),
  dictionaries: registerAdminLoader('dictionaries', () => import('./pages/admin/dictionaries').then(m => ({ default: m.AdminDictionariesPage }))),
  'notification-channels': registerAdminLoader('notification-channels', notificationsLoader),
  'notification-templates': registerAdminLoader('notification-templates', notificationsLoader),
  'system-notifications': registerAdminLoader('system-notifications', notificationsLoader),
  'mail-templates': registerAdminLoader('mail-templates', () => import('./pages/admin/mail-templates').then(m => ({ default: m.AdminMailTemplatesPage }))),
  announcements: registerAdminLoader('announcements', () => import('./pages/admin/announcements').then(m => ({ default: m.AdminAnnouncementsPage }))),
  logs: registerAdminLoader('logs', () => import('./pages/admin/logs').then(m => ({ default: m.AdminLogsPage }))),
  tasks: registerAdminLoader('tasks', () => import('./pages/admin/tasks').then(m => ({ default: m.AdminTasksPage }))),
  edition: registerAdminLoader('edition', () => import('./pages/edition').then(m => ({ default: m.AdminEditionPage }))),
  monitor: registerAdminLoader('monitor', () => import('./pages/monitor').then(m => ({ default: m.AdminMonitorPage }))),
  'monitor-services': registerAdminLoader('monitor-services', () => import('./pages/monitor').then(m => ({ default: m.AdminMonitorServicesPage }))),
  'monitor-resources': registerAdminLoader('monitor-resources', () => import('./pages/monitor').then(m => ({ default: m.AdminMonitorResourcesPage }))),
  'monitor-events': registerAdminLoader('monitor-events', () => import('./pages/monitor').then(m => ({ default: m.AdminMonitorEventsPage }))),
  'ai-access': registerAdminLoader('ai-access', () => import('./pages/admin/ai/access').then(m => ({ default: m.AdminAiAccessPage }))),
  'ai-tools': registerAdminLoader('ai-tools', () => import('./pages/admin/ai/tools').then(m => ({ default: m.AdminAiToolsPage }))),
  'ai-calls': registerAdminLoader('ai-calls', () => import('./pages/admin/ai/calls').then(m => ({ default: m.AdminAiCallsPage }))),
  'ai-oauth': registerAdminLoader('ai-oauth', () => import('./pages/admin/ai/oauth').then(m => ({ default: m.AdminAiOauthPage }))),
};

function lazyFallbackFor(page: Page): ComponentType<PageProps> | null {
  const loader = adminPageLoaders[page];
  if (!loader) return null;
  const cached = lazyAdminPages.get(page);
  if (cached) return cached;
  const component = lazy(loader);
  lazyAdminPages.set(page, component);
  return component;
}

export function AdministrationPage(props: PageProps) {
  useLocale();
  if (!props.client.web) return null;
  if (props.page === 'storage' && !props.client.storage) return null;
  if (props.page === 'files' && !props.client.fileCatalog) return null;
  if (props.page === 'note-management' && !__FEATURE_NOTES__) return null;
  const resolved = resolvedAdminPages.get(props.page);
  if (resolved) return <>{resolved(props)}</>;
  const LazyComponent = lazyFallbackFor(props.page);
  if (!LazyComponent) return null;
  return <Suspense fallback={<PageLoader variant={pageSkeletonForPage(props.page)} width={pageWidthForPage(props.page)} showHeading={false} />}>
    <LazyComponent {...props} />
  </Suspense>;
}

export function AdminWorkspace({ client, registry }: { client: AppClient; registry?: DashboardWidgetRegistry }) {
  useLocale();
  const [boot, setBoot] = useState<{ adminPath: string; initial?: Bootstrap } | null>(null);
  useEffect(() => {
    let alive = true;
    client.bootstrap().then(
      data => { if (alive) setBoot({ adminPath: data.admin_path || '/admin', initial: data }); },
      () => { if (alive) setBoot({ adminPath: '/admin' }); },
    );
    return () => { alive = false; };
  }, [client]);
  if (!boot) {
    if (hasActiveBootSplash()) return null;
    return <div className="flex min-h-dvh flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_46%,color-mix(in_srgb,var(--brand-accent)_7%,transparent),transparent_48%)] bg-background p-6 text-[13px] tracking-[0.03em] text-muted" role="status">
      <span className="ui-bounce-dots-lg" aria-hidden="true"><span /><span /><span /><span /></span>
      <span className="mt-5">{t('正在加载…')}</span>
    </div>;
  }
  return <Workspace
    client={client}
    registry={registry}
    administratorPage={AdministrationPage}
    adminLoaders={adminPageLoaders}
    basepath={boot.adminPath}
    initialBootstrap={boot.initial}
  />;
}
