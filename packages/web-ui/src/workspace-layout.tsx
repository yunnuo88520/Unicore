// Author: yunnuo <ymz@ebox.vip>
// Description: Single structural shell for Web and Wails; pages supply content without owning navigation offsets.
// Geometry variants (data-layout/sidebar) live in shell.css; surfaces share semantic theme utilities.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { PageTitleTarget } from '@unicore/ui';
import { useI18n } from './i18n';
import './shell.css';

type WorkspaceLayoutProps = {
  navigation: ReactNode; header: (title: ReactNode) => ReactNode; children: ReactNode; footer?: ReactNode; overlays?: ReactNode;
  navigationOpen: boolean; onNavigationClose: () => void; contentClassName?: string; navigationCollapsed?: boolean; canvas?: 'default' | 'overview';
};
export function WorkspaceLayout({ navigation, header, children, footer, overlays, navigationOpen, onNavigationClose, contentClassName = '', navigationCollapsed = false, canvas = 'default' }: WorkspaceLayoutProps) {
  const { t } = useI18n();
  const [titleTarget, setTitleTarget] = useState<HTMLDivElement | null>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onNavigationClose);
  useEffect(() => { closeRef.current = onNavigationClose; }, [onNavigationClose]);
  useEffect(() => {
    const drawer = navigationRef.current;
    if (!navigationOpen || !drawer) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const controls = () => Array.from(drawer.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]'))
      .filter(element => element.tabIndex >= 0 && !element.closest('[hidden], [inert], [aria-hidden="true"]') && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden');
    // Shared menus and dialogs portal outside the sidebar and own their focus
    // scope while open. Resume the drawer scope when that foreground layer closes.
    const hasForegroundLayer = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]'))
      .some(element => !drawer.contains(element) && !element.closest('.main-shell'));
    const focusFirst = () => (controls()[0] ?? drawer).focus({ preventScroll: true });
    focusFirst();
    const foregroundKeys = new WeakSet<KeyboardEvent>();
    const capture = (event: KeyboardEvent) => { if (hasForegroundLayer()) foregroundKeys.add(event); };
    const trap = (event: KeyboardEvent) => {
      if (foregroundKeys.has(event) || hasForegroundLayer()) return;
      // A closing Radix layer may still prevent Escape during its exit motion;
      // once no foreground layer is open, the next Escape belongs to navigation.
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); }
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const items = controls();
      const first = items[0] ?? drawer;
      const last = items.at(-1) ?? drawer;
      if (!drawer.contains(document.activeElement) || document.activeElement === drawer ||
          (!event.shiftKey && document.activeElement === last) || (event.shiftKey && document.activeElement === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    const containFocus = () => { if (!drawer.contains(document.activeElement) && !hasForegroundLayer()) focusFirst(); };
    // Removing a portalled layer can leave focus on body without a focusin event.
    const layers = new MutationObserver(containFocus);
    layers.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state'] });
    window.addEventListener('keydown', capture, true);
    window.addEventListener('keydown', trap);
    document.addEventListener('focusin', containFocus);
    return () => {
      window.removeEventListener('keydown', capture, true);
      window.removeEventListener('keydown', trap);
      document.removeEventListener('focusin', containFocus);
      layers.disconnect();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [navigationOpen]);
  return <div data-canvas={canvas} className={`app-shell bg-workspace ${navigationCollapsed ? 'nav-collapsed' : ''}`} dir="ltr">
    <div className="titlebar-strip" aria-hidden="true" />
    <a className="fixed top-[-100px] start-5 z-50 rounded-sm border-2 border-primary bg-surface px-2.5 py-2.5 text-sm focus:top-3" href="#main-content"
      onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>
      {t('跳至主要内容')}
    </a>
    {navigationOpen && <div aria-hidden="true" className="nav-scrim fixed inset-0 z-[29] bg-scrim/80 backdrop-blur-[2px]" onClick={onNavigationClose} />}
    <aside ref={navigationRef} id="workspace-navigation" tabIndex={-1} role={navigationOpen ? 'dialog' : undefined} aria-modal={navigationOpen || undefined} aria-label={navigationOpen ? t('主导航') : undefined} className={`sidebar z-30 flex flex-col gap-4 overflow-hidden bg-surface-soft p-3 ${navigationOpen ? 'is-open' : ''}`}>
      {navigationOpen && <button type="button" className="flex size-8 shrink-0 items-center justify-center self-end rounded-md text-muted outline-none hover:bg-surface-inset focus-visible:ring-2 focus-visible:ring-focus" aria-label={t('关闭导航')} onClick={onNavigationClose}><X size={18} aria-hidden="true" /></button>}
      {navigation}
    </aside>
    <div inert={navigationOpen} data-canvas={canvas} className="main-shell flex min-h-dvh min-w-0 w-full flex-col bg-workspace">
      <header className="topbar sticky top-0 z-20 shrink-0 bg-workspace">
        <div className="workspace-heading mx-auto flex w-full items-center justify-between gap-3 px-3 py-4 max-md:gap-1.5 max-md:px-4 max-md:py-3">
          {header(<div className="min-w-0" ref={setTitleTarget} />)}
        </div>
      </header>
      <main id="main-content" inert={navigationOpen} tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col outline-none">
        <div className={`main-content mx-auto flex min-h-0 w-full min-w-0 flex-1 flex-col px-3 max-md:px-4 ${contentClassName}`}>
          <PageTitleTarget.Provider value={titleTarget}>{children}</PageTitleTarget.Provider>
        </div>
      </main>
      {footer && <div className="shrink-0">{footer}</div>}
    </div>
    {overlays}
  </div>;
}
