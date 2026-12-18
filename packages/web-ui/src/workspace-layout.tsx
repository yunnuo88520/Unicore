// Author: yunnuo <ymz@ebox.vip>
// Description: Single structural shell for Web and Wails; pages supply content without owning navigation offsets.
// Geometry variants (data-layout/sidebar) live in shell.css; surfaces share semantic theme utilities.
import { useEffect, useState, type ReactNode } from 'react';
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
  useEffect(() => {
    if (!navigationOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onNavigationClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [navigationOpen, onNavigationClose]);
  return <div data-canvas={canvas} className={`app-shell bg-workspace ${navigationCollapsed ? 'nav-collapsed' : ''}`} dir="ltr">
    <div className="titlebar-strip" aria-hidden="true" />
    <a className="fixed top-[-100px] start-5 z-50 rounded-sm border-2 border-primary bg-surface px-2.5 py-2.5 text-sm focus:top-3" href="#main-content"
      onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>
      {t('跳至主要内容')}
    </a>
    {navigationOpen && <button className="nav-scrim fixed inset-0 z-[29] bg-scrim/80 backdrop-blur-[2px]" aria-label={t('关闭导航')} onClick={onNavigationClose} />}
    <aside id="workspace-navigation" className={`sidebar z-30 flex flex-col gap-4 overflow-hidden bg-surface-soft p-3 ${navigationOpen ? 'is-open' : ''}`} aria-label={t('主导航')}>
      {navigation}
    </aside>
    <div data-canvas={canvas} className="main-shell flex min-h-dvh min-w-0 w-full flex-col bg-workspace">
      <main id="main-content" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col outline-none">
        <header className="topbar sticky top-0 z-20 shrink-0 bg-workspace">
          <div className="workspace-heading mx-auto flex w-full items-center justify-between gap-3 px-3 pt-4 pb-3 max-md:gap-1.5 max-md:px-4 max-md:pt-3 max-md:pb-2">
            {header(<div className="min-w-0" ref={setTitleTarget} />)}
          </div>
        </header>
        {/* Keep one spacing unit below the sticky layer so first-row focus rings stay visible. */}
        <div className={`main-content mx-auto flex min-h-0 w-full min-w-0 flex-1 flex-col px-3 pt-1 max-md:px-4 ${contentClassName}`}>
          <PageTitleTarget.Provider value={titleTarget}>{children}</PageTitleTarget.Provider>
        </div>
      </main>
      {footer && <div className="shrink-0">{footer}</div>}
    </div>
    {overlays}
  </div>;
}
