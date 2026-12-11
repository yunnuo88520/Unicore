// Author: yunnuo <ymz@ebox.vip>
// Description: Account assignment fields composed from the shared searchable multi-select.
import type { ReactNode } from 'react';
import type { Post } from '@unicore/sdk';
import type { ControlledField } from '@unicore/form';
import { MultiSelect } from '@unicore/ui/controls';
import { t, useLocale } from '../../i18n';
import { roleDisplayLabel } from '../../role-display';

type RoleOption = { id: string; name: string; assignable: boolean };
export function UserFormSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="flex min-w-0 flex-col gap-4 border-t border-line pt-4 first:border-t-0 first:pt-0">
    <h3 className="text-sm font-medium text-ink">{title}</h3>{children}
  </section>;
}

type FieldProps = Omit<ControlledField, 'value' | 'onChange'>;
export function UserRoleSelect({ options, value, retained = [], retainedNames, onChange, disabled, loading, error, retry, field }: {
  options: RoleOption[]; value: string[]; retained?: string[]; retainedNames?: string[]; onChange: (value: string[]) => void;
  disabled?: boolean; loading?: boolean; error?: Error | null; retry?: () => void;
  field?: FieldProps;
}) {
  useLocale();
  const available = [...options, ...retained.filter(id => !options.some(option => option.id === id)).map(id => ({ id, name: retainedNames?.[retained.indexOf(id)] ?? id, assignable: false }))];
  return <div className="flex min-w-0 flex-col gap-2">
    <MultiSelect {...field} label={t('角色')} options={available.map(option => ({
      value: option.id, label: roleDisplayLabel(option), disabled: !option.assignable && !retained.includes(option.id),
      ...(!option.assignable ? { description: t('已停用') } : {}),
    }))} value={value} onValueChange={onChange} placeholder={t('选择角色')} disabled={disabled} loading={loading} error={error ? t(error.message) : undefined} onRetry={retry} />
    <p className="text-xs text-muted">{disabled ? t('角色由超级管理员调整。') : t('可选择多个角色，至少保留一个。')}</p>
  </div>;
}

export function UserPostSelect({ posts, value, retained = [], retainedNames, onChange, disabled, loading, error, retry, field }: {
  posts: Post[]; value: string[]; retained?: string[]; retainedNames?: string[]; onChange: (value: string[]) => void;
  disabled?: boolean; loading?: boolean; error?: Error | null; retry?: () => void;
  field?: FieldProps;
}) {
  useLocale();
  const options = posts.map(post => ({ value: post.id, label: post.name, description: post.enabled ? post.code : t('已停用'), disabled: !post.enabled && !retained.includes(post.id) }));
  for (const id of retained) if (!options.some(option => option.value === id)) options.push({ value: id, label: retainedNames?.[retained.indexOf(id)] ?? id, description: '', disabled: false });
  return <MultiSelect {...field} label={t('岗位')} options={options} value={value} onValueChange={onChange} placeholder={t('选择岗位（可多选）')}
    disabled={disabled} loading={loading} error={error ? t(error.message) : undefined} onRetry={retry} />;
}
