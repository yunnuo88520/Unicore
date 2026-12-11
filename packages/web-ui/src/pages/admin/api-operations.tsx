// Author: yunnuo <ymz@ebox.vip>
// Description: Contract-derived API selector for advanced role authorization with compact filters and readable endpoint rows.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ListFilter, Search } from 'lucide-react';
import { Badge, Button, Checkbox, Input, SimpleSelect } from '@unicore/ui';
import { t, useLocale } from '../../i18n';
import type { WebClient } from '@unicore/sdk';

type Operation = Awaited<ReturnType<WebClient['apiOperations']>>['items'][number];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export function filterOperations(items: readonly Operation[], filters: Record<string, string>) {
  return items.filter(item => Object.entries(filters).every(([key, value]) => {
    const source = key === 'module' ? item.tags.join(' ') : key === 'name' ? `${item.operation_id} ${item.summary}` : key === 'permission' ? item.permissions.join(' ') : item[key as 'method' | 'path'];
    return String(source).toLowerCase().includes(value.trim().toLowerCase());
  }));
}

export function OperationCatalogue({ web, selected, onChange, permissions, disabled = false, businessOnly = false, assignablePermissions = [], permissionLabels = {} }: {
  web: WebClient; selected?: string[]; onChange?: (ids: string[]) => void; permissions?: string[]; disabled?: boolean; businessOnly?: boolean; assignablePermissions?: string[]; permissionLabels?: Record<string, string>;
}) {
  useLocale();
  const [filters, setFilters] = useState({ module: '', method: '', path: '', name: '', permission: '' });
  const [more, setMore] = useState(false);
  const list = useQuery({ queryKey: ['api-operations'], queryFn: () => web.apiOperations() });
  const items = filterOperations((list.data?.items ?? []).filter(item => !onChange || (item.grantable && !item.super_admin)), filters);
  const extraFilters = [filters.module, filters.path, filters.permission].filter(Boolean).length;
  return <div className="flex min-w-0 flex-col gap-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="min-w-[12rem] flex-1">
        <Input appearance="search" leadingIcon={<Search size={15} />} aria-label={t('按名称筛选')} placeholder={t('搜索名称、接口或路径')} value={filters.name}
          onChange={event => setFilters(current => ({ ...current, name: event.target.value }))} />
      </div>
      <SimpleSelect aria-label={t('按方法筛选')} className="w-32" value={filters.method}
        onChange={value => setFilters(current => ({ ...current, method: value }))}
        options={[{ value: '', label: t('全部方法') }, ...METHODS.map(method => ({ value: method, label: method }))]} />
      <Button type="button" variant={more || extraFilters ? 'secondary' : 'ghost'} aria-expanded={more}
        onClick={() => setMore(value => !value)}>
        <ListFilter size={14} aria-hidden="true" />
        {t('更多筛选')}
        {extraFilters > 0 && <Badge variant="primary">{extraFilters}</Badge>}
      </Button>
    </div>
    {more && <div className="grid min-w-0 gap-2 rounded-lg border border-primary-line bg-primary-soft/30 p-3 sm:grid-cols-3">
      <Input aria-label={t('按模块筛选')} placeholder={t('按模块筛选')} value={filters.module}
        onChange={event => setFilters(current => ({ ...current, module: event.target.value }))} />
      <Input aria-label={t('按路径筛选')} placeholder={t('按路径筛选')} value={filters.path}
        onChange={event => setFilters(current => ({ ...current, path: event.target.value }))} />
      <Input aria-label={t('按权限筛选')} placeholder={t('按权限筛选')} value={filters.permission}
        onChange={event => setFilters(current => ({ ...current, permission: event.target.value }))} />
    </div>}
    <div className="flex items-center justify-between gap-2 text-xs text-muted">
      <span>{t('{{count}} 个可授权 API', { count: items.length })}</span>
      <span className="hidden sm:inline">{t('勾选接口会并入其所需权限点。')}</span>
    </div>
    {list.isError && <div role="alert" className="text-sm text-danger">{t(list.error.message)} <Button variant="secondary" onClick={() => void list.refetch()}>{t('重试')}</Button></div>}
    <div className="flex max-h-[420px] min-w-0 flex-col overflow-y-auto overscroll-contain rounded-xl border border-primary-line/60 bg-surface">
      {items.map(item => {
        const permitted = permissions === undefined || (item.permission_mode === 'any' ? item.permissions.some(p => permissions.includes(p)) : item.permissions.every(p => permissions.includes(p)));
        const grantable = item.grantable && !item.super_admin && (item.permission_mode !== 'any' || permitted) && (!businessOnly || item.permissions.some(point => assignablePermissions.includes(point)) && (item.permission_mode === 'any' || item.permissions.every(point => assignablePermissions.includes(point))));
        const checked = selected?.includes(item.operation_id) ?? false;
        const tags = item.tags.filter(tag => tag !== item.operation_id && tag !== item.summary);
        return <label key={item.operation_id}
          className={`flex min-w-0 items-start gap-2.5 border-b border-line px-3 py-3 text-sm transition-colors last:border-b-0 ${checked ? 'bg-primary-soft/50' : 'hover:bg-primary-soft/25'}`}>
          <Checkbox className="mt-0.5 shrink-0" aria-label={item.operation_id} checked={checked} disabled={!onChange || disabled || (!grantable && !checked)}
            onChange={checkedValue => onChange?.(checkedValue ? [...(selected ?? []), item.operation_id] : (selected ?? []).filter(id => id !== item.operation_id))} />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-start gap-2">
              <span className="mt-0.5 shrink-0 rounded-md border border-primary-line bg-primary-soft px-1.5 py-0.5 font-mono text-2xs font-semibold uppercase text-accent">{item.method}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span className={grantable || checked ? 'min-w-0 truncate text-sm font-medium text-ink' : 'min-w-0 truncate text-sm font-medium text-muted'}>{item.summary || item.operation_id}</span>
                {item.summary !== item.operation_id && <code className="min-w-0 truncate font-mono text-2xs text-subtle" title={item.operation_id}>{item.operation_id}</code>}
              </span>
            </span>
            <code className="truncate font-mono text-xs text-muted" title={item.path}>{item.path}</code>
            <span className="flex min-w-0 flex-wrap items-center gap-1">
              {tags.map(tag => <span key={tag} className="rounded-full border border-line px-2 py-0.5 text-2xs text-muted">{tag}</span>)}
              {item.permissions.length ? item.permissions.map(permission => <span key={permission} className="rounded-full border border-primary-line bg-surface px-2 py-0.5 text-2xs font-medium text-accent" title={permission}>{permissionLabels[permission] ?? permission}</span>) : <span className="text-2xs text-subtle">{t('无需权限点')}</span>}
            </span>
            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-2xs text-muted">
              <span>{item.realm === 'administrator' ? t('管理工作台') : t('用户工作台')}</span>
              <span aria-hidden="true">·</span>
              <span>{item.permission_mode === 'any' ? t('任一权限点') : t('全部权限点')}</span>
              {item.csrf && <><span aria-hidden="true">·</span><span>{t('需 CSRF')}</span></>}
              {!grantable && !checked && <><span aria-hidden="true">·</span><span className="font-medium">{t('需先选择所需权限点')}</span></>}
            </span>
          </span>
        </label>;
      })}
      {!items.length && <p className="px-3 py-6 text-center text-xs text-muted">{list.isPending ? t('正在加载…') : t('没有匹配的 API')}</p>}
    </div>
  </div>;
}
