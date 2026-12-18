// Author: yunnuo <ymz@ebox.vip>
// Description: Searchable department tree for assignments, parent changes and directory filters.
import { forwardRef, useId, useImperativeHandle, useMemo, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { Department } from '@unicore/sdk';
import { fieldText, Input, Popover, PopoverContent, PopoverTrigger, selectTriggerVariants } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { TreeView, type TreeNode } from '@unicore/ui/controls';
import { t, useLocale } from '../../i18n';
import { buildDepartmentTree, departmentEffectiveEnabled, filterDepartmentTree, type DepartmentNode } from '../../queries';

type DepartmentSelectProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'onChange'> & {
  items?: readonly Department[];
  label: string;
  value: string;
  onChange: (id: string) => void;
  emptyLabel: string;
  fallbackLabel?: string;
  mode?: 'assignment' | 'parent' | 'filter';
  excludeBranch?: string;
};

export const DepartmentSelect = forwardRef<HTMLButtonElement, DepartmentSelectProps>(function DepartmentSelect({
  items, label, value, onChange, emptyLabel, fallbackLabel, mode = 'assignment', excludeBranch, className, disabled, ...props
}, ref) {
  useLocale();
  const treeId = useId();
  const emptyId = useId();
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useImperativeHandle(ref, () => trigger.current!, []);
  const tree = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string[]>();
  const directory = useMemo(() => {
    const roots = buildDepartmentTree(items ?? []);
    const enabled = departmentEffectiveEnabled(roots);
    let path = '';
    const available = (nodes: DepartmentNode[], parent = ''): DepartmentNode[] => nodes.flatMap(node => {
      if (node.id === excludeBranch) return [];
      const name = parent ? `${parent} / ${node.name}` : node.name;
      if (node.id === value) path = name;
      const children = available(node.children, name);
      // Keep only the existing membership when a whole branch is inactive.
      if (mode === 'assignment' && !enabled.get(node.id) && node.id !== value) return children;
      return [{ ...node, children }];
    });
    return { roots: available(roots), enabled, path };
  }, [items, value, mode, excludeBranch]);
  const display = (name: string, id: string) => directory.enabled.get(id) === false ? t('{{name}}（已停用）', { name }) : name;
  const caption = !value ? emptyLabel : directory.path ? display(directory.path, value) : fallbackLabel || value;
  const branches: string[] = [];
  const selectedId = value || emptyId;
  const check = (id: string) => selectedId === id && <Check aria-hidden="true" size={15} className="shrink-0 text-accent" />;
  const build = (nodes: DepartmentNode[]): TreeNode[] => nodes.map(node => {
    if (node.children.length) branches.push(node.id);
    return { id: node.id, label: display(node.name, node.id), children: build(node.children),
      disabled: !directory.enabled.get(node.id) && mode !== 'filter',
      trailing: <><span className="ms-auto max-w-[35%] truncate font-mono text-sm text-muted" title={node.code}>{node.code}</span>{check(node.id)}</>,
    };
  });
  const nodes = open ? build(filterDepartmentTree(directory.roots, query)) : [];
  if (!query.trim()) nodes.unshift({ id: emptyId, label: emptyLabel, trailing: check(emptyId) });
  const changeOpen = (next: boolean) => { setOpen(next); setQuery(''); setExpanded(undefined); };
  return <Popover open={open && !disabled} onOpenChange={changeOpen}>
    <PopoverTrigger asChild>
      <button {...props} type="button" role="combobox" ref={trigger} aria-label={label} disabled={disabled} title={caption}
        aria-haspopup="tree" aria-expanded={open && !disabled} aria-controls={open ? treeId : undefined}
        className={cn(selectTriggerVariants(), 'min-w-0 text-start', className)}
        // Focus the search after the click: blur validation above can otherwise move the trigger before mouseup.
        onMouseDown={event => { if (event.button === 0) event.preventDefault(); }}
        onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); changeOpen(true); } }}>
        <span className="min-w-0 truncate">{caption}</span><ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted" />
      </button>
    </PopoverTrigger>
    <PopoverContent aria-label={label} className="flex max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] min-w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] flex-col gap-2 p-2"
      onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus(); }}
      onEscapeKeyDown={event => { event.stopPropagation(); restoreFocus.current = true; }}
      onCloseAutoFocus={event => {
        if (!restoreFocus.current) return;
        event.preventDefault(); restoreFocus.current = false;
        trigger.current?.focus({ preventScroll: true });
      }}>
      <Input ref={search} leadingIcon={<Search />} aria-label={t('搜索部门名称 / 编码')} placeholder={t('搜索部门名称 / 编码')} autoComplete="off"
        value={query} onChange={event => { setQuery(event.target.value); setExpanded(undefined); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter') event.preventDefault();
          if (event.key === 'ArrowDown') { event.preventDefault(); tree.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); }
        }} />
      <TreeView ref={tree} id={treeId} label={label} nodes={nodes} translateOptions={false} className={cn(fieldText, 'min-h-0 max-h-64 overflow-y-auto overscroll-contain')}
        expandedIds={expanded ?? branches} onExpandedChange={setExpanded} selectedIds={[selectedId]}
        onSelectionChange={([id]) => { onChange(id === emptyId ? '' : id); changeOpen(false); }} />
      {!nodes.length && <p role="status" className="p-2 text-sm text-muted">{t('未找到匹配的部门')}</p>}
    </PopoverContent>
  </Popover>;
});
