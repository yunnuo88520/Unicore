/** Author: yunnuo <ymz@ebox.vip>
 * Description: Frontend module registry: modules contribute routes, mounts, order and icons without touching the core registries.
 */
import type { InboxEntry } from '@unicore/sdk';
import type { PageContainerProps } from '@unicore/ui';
import type { NotificationStatus } from '@unicore/ui/composites';
import type { LucideIcon } from 'lucide-react';
import { registerNavigationIcons, type NavigationIconSpec } from './navigation-icons';
import type { PageSkeletonVariant } from './components/page-loader';
import type { PageProps } from './router';

export { registerNavigationIcons, resolveNavigationIcon, type NavigationIconCategory, type NavigationIconEntry, type NavigationIconSpec } from './navigation-icons';
export type { PageSkeletonVariant } from './components/page-loader';

export type PageComponent = (props: PageProps) => React.ReactNode;

export interface UiRoute {
  label: string;
  title: string;
  description: string;
  permission?: string;
  icon?: LucideIcon;
  group?: string;
  defaultMenu?: boolean;
  /** The page needs the database capability; local profiles keep it usable. */
  database?: boolean;
  /** The page is available to signed-in local profiles without a platform grant. */
  local?: boolean;
  /** Route-level skeleton prototype shown while the page chunk loads. Defaults to 'detail'. */
  skeleton?: PageSkeletonVariant;
  /** PageContainer width preset mirrored by the route skeleton to prevent layout shift. */
  width?: NonNullable<PageContainerProps['width']>;
  /**
   * Workspace reach for a business page. Business pages default to the user
   * workspace only; declare `['user', 'administrator']` when the requirement
   * explicitly places a business page in the administrator console too, and keep
   * the declaration identical to the module's backend `NavigationPage.Surfaces` —
   * the backend refuses menu payloads that exceed the registration.
   */
  surfaces?: ('user' | 'administrator')[];
}

/** Shared by the navigation seed and direct-route guard; role grants cannot widen workspace reach. */
export function pageSurfaces(id: string, route?: Partial<UiRoute>): ('user' | 'administrator')[] {
  if (id === 'overview') return ['user', 'administrator'];
  if (['system', 'administration', 'monitor', 'ai'].includes(route?.group ?? '') ||
      ['announcements', 'site'].includes(id)) return ['administrator'];
  return route?.surfaces?.length ? [...route.surfaces] : ['user'];
}

export type MountOptions = { adminEligible?: boolean; search?: Record<string, unknown>; skeleton?: PageSkeletonVariant };
export type MountFn = (path: string, loader: () => Promise<{ default: PageComponent }>, options?: MountOptions) => void;

/** Optional display overrides for a persisted inbox entry; no data or action changes. */
export interface InboxMeta {
  status?: NotificationStatus;
  icon?: LucideIcon;
  title?: string;
  description?: string;
}

export interface UiModule<R extends Record<string, UiRoute> = Record<string, UiRoute>> {
  slug: string;
  routes: R;
  /** Optional read-only destination when a message of this type is activated. */
  inboxLinks?: Record<string, (entry: InboxEntry) => string | undefined>;
  /** Pure presentation callbacks evaluated during render, including after locale changes. */
  inboxMeta?: Record<string, (entry: InboxEntry) => InboxMeta | undefined>;
  /** Lazy route loaders appended to the workspace router. */
  mounts?: ((mount: MountFn) => void)[];
  /** Page ids in the module's preferred default order. */
  order?: string[];
  /** Default icon names keyed by page id (mirrors navigation.go). */
  icons?: Record<string, string>;
  /**
   * Optional custom Lucide or product SVG icon components contributed by this module.
   * Registered automatically into the workspace sidebar resolver and menu icon picker
   * without touching framework icon catalog files.
   */
  iconComponents?: Record<string, NavigationIconSpec>;
}

const modules: UiModule[] = [];

export function registerUiModule(...items: UiModule<any>[]): void {
  for (const item of items) {
    if (modules.some(existing => existing.slug === item.slug)) throw new Error(`Duplicate ui module: ${item.slug}`);
    for (const type of Object.keys(item.inboxLinks ?? {})) {
      if (modules.some(existing => Object.hasOwn(existing.inboxLinks ?? {}, type))) throw new Error(`Duplicate inbox link: ${type}`);
    }
    for (const type of Object.keys(item.inboxMeta ?? {})) {
      if (modules.some(existing => Object.hasOwn(existing.inboxMeta ?? {}, type))) throw new Error(`Duplicate inbox metadata: ${type}`);
    }
    if (item.iconComponents) {
      registerNavigationIcons(item.iconComponents);
    }
    modules.push(item);
  }
}

export function uiModules(): readonly UiModule[] {
  return modules;
}

/** Destinations are explicit; an arbitrary action never becomes the default. */
export function inboxPresentation(entry: InboxEntry) {
  const owner = modules.find(module => Object.hasOwn(module.inboxLinks ?? {}, entry.type));
  const href = owner?.inboxLinks?.[entry.type](entry);
  const presenter = modules.find(module => Object.hasOwn(module.inboxMeta ?? {}, entry.type));
  const meta = presenter?.inboxMeta?.[entry.type](entry);
  // Existing deliveries may contain a button for the same destination. Keep
  // other contextual actions independent, including a single action-only notice.
  return { ...meta, href, actions: (entry.actions ?? []).filter(action => !href || action.href !== href) };
}
