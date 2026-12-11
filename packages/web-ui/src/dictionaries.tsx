// Author: yunnuo <ymz@ebox.vip>
// Description: Contract-bound business dictionary consumption for Platform forms; profile-gated reads and select options.
import { useQuery } from '@tanstack/react-query';
import { forwardRef } from 'react';
import { AppError, type Bootstrap, type WebClient } from '@unicore/sdk';
import { SimpleSelect } from '@unicore/ui';
import { t } from './i18n';

// The dictionary read operation is declared for web-platform only; other
// profiles never call it because server policy would reject the route.
export function supportsDictionaries(metadata: Bootstrap | undefined): boolean {
  return metadata?.profile === 'web-platform';
}

export type DictionaryOption = { value: string; label: string };

// useDictionaryOptions loads the active items of one business dictionary for
// form selects. Item labels are administrator data and stay outside the
// translation catalog; errors surface through `error` so pages decide how to
// degrade, and a missing dictionary simply yields no options.
export function useDictionaryOptions(metadata: Bootstrap | undefined, web: WebClient | undefined, code: string | undefined, enabled = true) {
  const query = useQuery({
    queryKey: ['dictionary', code],
    enabled: enabled && supportsDictionaries(metadata) && !!code && !!web,
    queryFn: () => web!.dictionaryByCode(code!),
    staleTime: 5 * 60 * 1000,
  });
  const options: DictionaryOption[] = (query.data?.items ?? []).map(item => ({ value: item.value, label: item.label }));
  return { options, loading: query.isPending && query.fetchStatus === 'fetching', error: query.error as AppError | null };
}

type DictionarySelectProps = {
  metadata: Bootstrap | undefined;
  web: WebClient | undefined;
  code: string | undefined;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  label?: string;
  name?: string;
  id?: string;
  className?: string;
  width?: 'full' | 'auto';
  presentation?: 'auto' | 'dropdown' | 'combobox';
};

// DictionarySelect renders one dictionary as a controlled single-choice
// select. It stays inert while options load and when the dictionary has no
// active items; only Platform pages should mount it (see the consumption
// matrix in docs/03-runbooks/frontend-foundations.md).
export const DictionarySelect = forwardRef<HTMLElement, DictionarySelectProps>(function DictionarySelect(
  { metadata, web, code, value, onChange, placeholder, disabled, label, name, id, className, width, presentation }, ref,
) {
  const { options, loading } = useDictionaryOptions(metadata, web, code);
  return <SimpleSelect
    ref={ref}
    id={id}
    name={name}
    label={label}
    className={className}
    width={width}
    presentation={presentation}
    value={value}
    onChange={onChange}
    options={options}
    disabled={disabled || loading || options.length === 0}
    placeholder={placeholder ?? (loading ? t('字典选项加载中…') : t('暂无启用项'))}
  />;
});
