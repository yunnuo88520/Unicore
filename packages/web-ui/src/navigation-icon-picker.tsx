// Author: yunnuo <ymz@ebox.vip>
// Description: Categorized, searchable icon picker over the curated Lucide catalog plus module-registered custom icons.
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { defineMessages, useI18n } from './i18n';
import {
  resolveNavigationIcon,
  subscribeNavigationIcons,
  type NavigationIconCategory,
  type NavigationIconEntry,
} from './navigation-icons';

import { navigationIconEntries } from './navigation-icon-library';

const INITIAL_VISIBLE_LIMIT = 140;

const CATEGORY_LABELS = defineMessages({
  all: '全部',
  recommended: '常用',
  custom: '扩展',
  layout: '导航',
  identity: '身份',
  files: '文件',
  communication: '协作',
  engineering: '运维',
  business: '商业',
});

type CategoryFilter = 'all' | NavigationIconCategory;

const BASE_CATEGORIES: readonly CategoryFilter[] = [
  'all',
  'recommended',
  'layout',
  'identity',
  'files',
  'communication',
  'engineering',
  'business',
];

function matchesQuery(entry: NavigationIconEntry, terms: readonly string[]): boolean {
  if (!terms.length) return true;
  const spacedName = entry.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const haystack = `${entry.name.toLowerCase()} ${spacedName} ${entry.keywords.toLowerCase()}`;
  return terms.every(term => haystack.includes(term));
}

// The menu editor's icon picker: categorized + multi-term searchable grid over
// both the curated Lucide catalog and any product/module-contributed icons.
export function NavigationIconPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [showAll, setShowAll] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => subscribeNavigationIcons(() => setVersion(v => v + 1)), []);

  const entries = useMemo(() => navigationIconEntries(), [version]);
  const hasCustom = useMemo(() => entries.some(entry => entry.custom), [entries]);
  const categories = useMemo<readonly CategoryFilter[]>(
    () => (hasCustom ? ['all', 'custom', ...BASE_CATEGORIES.slice(1)] : BASE_CATEGORIES),
    [hasCustom],
  );

  const terms = useMemo(
    () => search.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [search],
  );

  const matches = useMemo(
    () => entries.filter(entry => (category === 'all' || (category === 'custom' ? entry.custom : entry.category === category)) && matchesQuery(entry, terms)),
    [entries, category, terms],
  );

  const bounded = !terms.length && category === 'all' && !showAll && matches.length > INITIAL_VISIBLE_LIMIT;
  const visible = bounded ? matches.slice(0, INITIAL_VISIBLE_LIMIT) : matches;

  const Current = resolveNavigationIcon(value);
  const currentEntry = useMemo(() => (value ? entries.find(entry => entry.name === value) : undefined), [entries, value]);
  const select = (icon: string) => { onChange(icon); setOpen(false); };

  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) { setSearch(''); setCategory('all'); setShowAll(false); } }}>
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-ink">{t('图标')}</span>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" aria-label={t('选择图标')} className="w-full justify-start">
          <Current size={16} aria-hidden="true" className="text-accent" />
          <span className="min-w-0 flex-1 truncate text-start">{value || t('默认图标')}</span>
          <ChevronDown size={14} aria-hidden="true" className={cn('text-muted transition-transform duration-150', open && 'rotate-180')} />
        </Button>
      </PopoverTrigger>
    </div>
    <PopoverContent aria-label={t('图标选择器')} className="w-[min(24rem,calc(100vw-2rem))]">
      <div className="flex flex-col gap-2.5">
        <Input aria-label={t('搜索图标名称或用途')} placeholder={t('搜索图标名称或用途')} value={search} autoComplete="off"
          onChange={event => { setSearch(event.target.value); setShowAll(false); }} />
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]" aria-label={t('图标分类')}>
          {categories.map(item => (
            <button
              key={item}
              type="button"
              aria-pressed={category === item}
              onClick={() => { setCategory(item); setShowAll(false); }}
              className={cn(
                'shrink-0 rounded-md px-2 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus',
                category === item ? 'bg-primary-soft text-accent' : 'text-muted hover:bg-surface-hover hover:text-ink',
              )}
            >
              {t(CATEGORY_LABELS[item])}
            </button>
          ))}
        </div>
        <div role="group" aria-label={t('图标选择器')} className="grid max-h-[min(14rem,34dvh)] grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] justify-items-center gap-1 overflow-y-auto rounded-lg border border-line bg-surface-soft/40 p-1.5">
          {visible.map(({ name, icon: Glyph, keywords }) => (
            <Button key={name} type="button" size="icon" variant={name === value ? 'primary' : 'ghost'}
              aria-label={name} aria-pressed={name === value} title={keywords ? `${name} · ${keywords}` : name} onClick={() => select(name)}>
              <Glyph size={16} aria-hidden="true" />
            </Button>
          ))}
          {bounded && (
            <Button type="button" variant="ghost" size="sm" className="col-span-full mt-1 w-full text-xs text-muted" onClick={() => setShowAll(true)}>
              {t('显示全部 {{count}} 个图标', { count: matches.length })}
            </Button>
          )}
          {!matches.length && <p className="col-span-full py-6 text-center text-sm text-muted">{t('没有匹配的图标')}</p>}
        </div>
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="min-w-0 truncate">
            {currentEntry ? `${currentEntry.name}${currentEntry.keywords ? ` · ${currentEntry.keywords.split(' ').slice(0, 2).join(' / ')}` : ''}` : t('未指定时跟随路由默认图标')}
          </span>
          {value && <Button type="button" variant="ghost" size="sm" className="ms-auto" onClick={() => select('')}>{t('使用默认图标')}</Button>}
        </div>
      </div>
    </PopoverContent>
  </Popover>;
}
