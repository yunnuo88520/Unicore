// Author: yunnuo <ymz@ebox.vip>
// Description: Minimal account identity and remote single-account selection for department responsibility.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Department, DepartmentLeader, WebClient } from '@unicore/sdk';
import type { ControlledField } from '@unicore/form';
import { Badge, Button } from '@unicore/ui';
import { Combobox, type ComboboxOption } from '@unicore/ui/controls';
import { t, useLocale } from '../../i18n';
import { displayLabel, UserAvatar } from '../../user-avatar';

// UI-only marker; saving it omits the new field and preserves the legacy text.
export const legacyLeaderValue = '__legacy_leader__';

export function DepartmentLeaderIdentity({ department }: { department: Department }) {
  useLocale();
  const leader = department.leader;
  if (!leader && !department.leader_name && !department.leader_user_id) return <>—</>;
  const name = leader ? displayLabel(leader.display_name, leader.username) : department.leader_name || t('账号不可用');
  return <span className="inline-flex min-w-0 items-center gap-2">
    <UserAvatar name={name} className="size-7 text-xs" />
    <span className="min-w-0 break-words"><span className="block">{name}</span>{leader && <span className="block break-all text-xs text-muted">{leader.username}</span>}</span>
    {leader && leader.status !== 'active' && <Badge variant="warning">{t('已停用')}</Badge>}
    {!leader && department.leader_name && <Badge variant="subtle">{t('未关联账号')}</Badge>}
  </span>;
}

export function DepartmentLeaderPicker({ web, field, department, enabled }: {
  web: WebClient; field: ControlledField; department?: Department; enabled: boolean;
}) {
  useLocale();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<DepartmentLeader | undefined>(department?.leader);
  const value = String(field.value ?? '');
  useEffect(() => {
    const timer = setTimeout(() => setKeyword(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const ready = keyword === search.trim();
  const candidates = useQuery({
    queryKey: ['department-leader-options', keyword, page],
    queryFn: () => web.departmentLeaderOptions(keyword, page),
    enabled: enabled && open && ready,
    staleTime: 0,
  });
  const option = (user: DepartmentLeader): ComboboxOption => ({
    value: user.id, label: displayLabel(user.display_name, user.username), description: user.username,
    icon: <UserAvatar name={displayLabel(user.display_name, user.username)} className="size-7 text-xs" />,
  });
  const selectedOption = value === legacyLeaderValue
    ? { value, label: department?.leader_name ?? '', icon: <UserAvatar name={department?.leader_name} className="size-7 text-xs" /> }
    : selected && selected.id === value ? option(selected) : value ? { value, label: t('账号不可用') } : undefined;
  const options = ready ? (candidates.data?.items ?? []).map(option) : [];
  return <div className="min-w-0">
    <Combobox ref={field.ref} id={field.id} name={field.name} onBlur={field.onBlur}
      aria-invalid={field['aria-invalid']} aria-describedby={field['aria-describedby']}
      label={t('负责人')} placeholder={t('搜索姓名或账号，选择负责人')} value={value}
      selectedOption={selectedOption} options={options} translateOptions={false} clearOnSearch={false}
      readOnly={!enabled} clearable={enabled} open={open} onOpenChange={next => {
        setOpen(next);
        if (next && !open) { setSearch(''); setPage(1); }
      }}
      query={search} onQueryChange={query => { setSearch(query); setPage(1); }} maxLength={128}
      onValueChange={id => {
        setSelected(candidates.data?.items.find(user => user.id === id));
        field.onChange(id);
      }}
      loading={!ready || candidates.isFetching} emptyLabel={t('暂无可选账号')}
      error={ready && candidates.isError ? t('无法读取负责人候选账号') : undefined}
      onRetry={() => void candidates.refetch()}
      footer={candidates.data && candidates.data.total > candidates.data.page_size ? <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
        <Button type="button" size="sm" variant="ghost" disabled={page <= 1 || candidates.isFetching} onClick={() => setPage(current => current - 1)}>{t('上一页')}</Button>
        <span className="text-xs text-muted">{t('第 {{page}} 页', { page })}</span>
        <Button type="button" size="sm" variant="ghost" disabled={page * candidates.data.page_size >= candidates.data.total || candidates.isFetching} onClick={() => setPage(current => current + 1)}>{t('下一页')}</Button>
      </div> : undefined} />
    {value === legacyLeaderValue && <p className="mt-1 text-xs text-muted">{t('历史负责人仅保存了姓名，尚未关联账号。可保留、清空或重新选择。')}</p>}
    {value && selected?.status !== 'active' && value !== legacyLeaderValue && <p className="mt-1 text-xs text-muted">{t('当前负责人账号已停用或不可用，可保留或重新选择。')}</p>}
    {!enabled && <p className="mt-1 text-xs text-muted">{t('未获负责人候选账号的读取授权，当前负责人只读。')}</p>}
  </div>;
}
