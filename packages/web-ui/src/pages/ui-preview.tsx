// Author: yunnuo <ymz@ebox.vip>
// Description: DEV-only lazy component catalog; host router gates this module behind import.meta.env.DEV.
import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { sampleLabels } from './ui-preview/frame';
import { Button, Input, PageHeader } from '@unicore/ui';
import { defineMessages, t, useLocale } from '../i18n';
import type { PageProps } from '../router';
import { catalogItems, type CatalogItem } from './ui-preview/catalog';
const Foundations = lazy(() => import('./ui-preview/foundations'));
const Base = lazy(() => import('./ui-preview/base'));
const Charts = lazy(() => import('./ui-preview/charts'));
const Composites = lazy(() => import('./ui-preview/composites'));
const Grid = lazy(() => import('./ui-preview/grid'));
const categories = defineMessages([
  { id: 'foundations', label: '基础样式' }, { id: 'base', label: '基础组件' }, { id: 'chart', label: '图表' }, { id: 'composite', label: '复合组件' }, { id: 'data-grid', label: '数据网格' },
] as const);
type Category = typeof categories[number]['id'];
// Mount inside Suspense so a jump waits for the target category to render.
function JumpToSample({ target }: { target: CatalogItem | null }) {
  useLayoutEffect(() => {
    if (!target) return;
    const sample = document.getElementById(`sample-${target.id}`);
    sample?.focus({ preventScroll: true });
    sample?.scrollIntoView({ block: 'start' });
  }, [target]);
  return null;
}

export function UiPreviewPage(_: PageProps) {
  useLocale();
  const [category, setCategory] = useState<Category>('composite');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<CatalogItem | null>(null);
  const term = query.trim().toLowerCase();
  const entries = term ? catalogItems.filter(item =>
    [item.id, item.implementation, t(sampleLabels[item.id])].some(value => value.toLowerCase().includes(term))) : [];
  function jump(item: CatalogItem) {
    setQuery('');
    setCategory(item.category);
    setTarget(item);
  }
  return <div id="catalog-top" className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <PageHeader title={t('组件预览')} description={t('示例使用本地数据，刷新后重置。')} />
      <div className="w-full min-w-0 sm:max-w-xs">
        <Input type="search" id="catalog-search" leadingIcon={<Search />} aria-label={t('查找组件与实现名称')} placeholder={t('搜索名称、组件 ID 或实现名称')}
          value={query} onChange={event => { setTarget(null); setQuery(event.target.value); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && entries.length) jump(entries[0]);
            if (event.key === 'Escape') setQuery('');
          }} />
      </div>
    </div>
    {term && (entries.length ? <ul className="flex max-h-56 flex-wrap gap-1 overflow-auto rounded-xl border border-line p-2">
      {entries.map(item => <li key={item.id}>
        <Button variant="ghost" className="h-auto min-h-9 flex-wrap whitespace-normal [overflow-wrap:anywhere]" onClick={() => jump(item)}>
          {t(sampleLabels[item.id])}<code className="text-xs text-muted">{item.implementation}</code>
        </Button>
      </li>)}
    </ul> : <p role="status" className="text-sm text-muted">{t('没有匹配的组件')}</p>)}
    <nav aria-label={t('组件分类')} className="flex gap-x-4 overflow-x-auto border-b border-line sm:gap-x-5">
      {categories.map(item => <Button key={item.id} data-testid={`catalog-category-${item.id}`} variant="ghost"
        className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-0 text-base text-muted hover:bg-transparent hover:text-ink aria-pressed:border-accent aria-pressed:text-ink"
        aria-pressed={category === item.id} onClick={() => { setCategory(item.id); setQuery(''); setTarget(null); }}>
        {t(item.label)}<span className="hidden text-sm tabular-nums text-muted sm:inline">{catalogItems.filter(entry => entry.category === item.id).length}</span>
      </Button>)}
    </nav>
    <Suspense fallback={<p role="status">{t('等待中')}</p>}>
      {category === 'foundations' && <Foundations />}
      {category === 'base' && <Base />}
      {category === 'chart' && <Charts />}
      {category === 'composite' && <Composites />}
      {category === 'data-grid' && <Grid />}
      <JumpToSample target={target} />
    </Suspense>
  </div>;
}
