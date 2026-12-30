// Author: yunnuo <ymz@ebox.vip>
// Description: Small workspace icon registry; uncommon persisted icons and the picker catalog load on demand.
import { lazy, Suspense } from 'react';
import type { IconComponent } from '@unicore/ui';
import { Circle, Bot, LayoutDashboard, FlaskConical, NotebookPen, FolderOpen, Settings2, Cloud, UserRound, UserCog, Megaphone, ShieldCheck, Mail, Webhook, FileText, Bell, ScrollText, PackageCheck, Network, ListChecks, ListTree, SquarePen, BookOpen, Monitor, Users, Folder, Link, Link2, MousePointerClick, Files, BookMarked, MailCheck, Activity, Radar, Cpu, FileClock, History, KeyRound, KeySquare, UserLock, Wrench } from 'lucide-react';
import { navigationIconCatalog } from './navigation-icon-catalog';

export type NavigationIconCategory =
  | 'recommended'
  | 'layout'
  | 'identity'
  | 'files'
  | 'communication'
  | 'engineering'
  | 'business'
  | 'custom';

/** Derived projects may register either a bare Lucide/SVG component or enrich it with search keywords and category. */
export type NavigationIconSpec =
  | IconComponent
  | {
      icon: IconComponent;
      keywords?: string;
      category?: NavigationIconCategory;
    };

export type NavigationIconEntry = {
  name: string;
  icon: IconComponent;
  keywords: string;
  category: NavigationIconCategory;
  custom?: boolean;
};

export const navigationIcons: Record<string, IconComponent> = { Circle, Bot, LayoutDashboard, FlaskConical, NotebookPen, FolderOpen, Settings2, Cloud, UserRound, UserCog, Megaphone, ShieldCheck, Mail, Webhook, FileText, Bell, ScrollText, PackageCheck, Network, ListChecks, ListTree, SquarePen, BookOpen, Monitor, Users, Folder, Link, Link2, MousePointerClick, Files, BookMarked, MailCheck, Activity, Radar, Cpu, FileClock, History, KeyRound, KeySquare, UserLock, Wrench };
export const navigationIconNames = [...navigationIconCatalog].sort();
export const customIconSpecs = new Map<string, { icon: IconComponent; keywords: string; category: NavigationIconCategory }>();
const listeners = new Set<() => void>();
const knownIcons = new Set(navigationIconCatalog);

/** Register product/module SVGs without loading the icon picker catalog. */
export function registerNavigationIcons(entries: Record<string, NavigationIconSpec>): void {
  for (const [rawName, spec] of Object.entries(entries)) {
    const name = rawName.trim();
    if (!name || name.length > 64) throw new Error(`Invalid navigation icon name: ${rawName}`);
    const normalized = 'icon' in spec
      ? { icon: spec.icon, keywords: spec.keywords ?? '', category: spec.category ?? 'custom' }
      : { icon: spec, keywords: '', category: 'custom' as const };
    navigationIcons[name] = normalized.icon;
    customIconSpecs.set(name, normalized);
    if (!navigationIconNames.includes(name)) navigationIconNames.push(name);
  }
  navigationIconNames.sort();
  listeners.forEach(listener => listener());
}
export function subscribeNavigationIcons(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function resolveNavigationIcon(name: string): IconComponent {
  if (Object.hasOwn(navigationIcons, name)) return navigationIcons[name];
  if (!knownIcons.has(name)) return Circle;
  const Glyph = lazy(() => import('./navigation-icon-library')
    .then(module => ({ default: module.catalogIcons[name as keyof typeof module.catalogIcons] ?? Circle }))
    .catch(() => { delete navigationIcons[name]; return { default: Circle }; }));
  const Icon: IconComponent = props => <Suspense fallback={<Circle {...props} />}><Glyph {...props} /></Suspense>;
  navigationIcons[name] = Icon;
  return Icon;
}
