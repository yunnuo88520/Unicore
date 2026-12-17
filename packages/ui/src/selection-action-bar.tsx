// Author: yunnuo <ymz@ebox.vip>
// Description: Controlled floating bar for row-selection actions; never occupies list flow and keeps business mutations in the host.
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { Button, type ButtonProps } from './button';
import { Separator } from './misc';
import { Tooltip } from './tooltip';
import { cn } from './cn';
import { defineMessages, t, useLocale } from './i18n';

export type SelectionAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  variant?: ButtonProps['variant'];
  disabled?: boolean;
  pending?: boolean;
  /** Keep the visible label beside the icon; icon-only actions stay compact with a tooltip. */
  showLabel?: boolean;
};

export type SelectionActionBarProps = {
  count: number;
  onClear: () => void;
  actions?: readonly SelectionAction[];
  /** Host-specific controls rendered after the standard action descriptors. */
  extra?: ReactNode;
  busy?: boolean;
  /** Noun phrase beside the count, for example `项已选择`; already-translated host labels are accepted unchanged. */
  label?: string;
  clearLabel?: string;
  regionLabel?: string;
  /** `content` aligns with the workspace content column; `viewport` is the standalone fallback. */
  align?: 'viewport' | 'content';
  className?: string;
};

const messages = defineMessages({
  label: '项已选择',
  clear: '取消选择',
  region: '批量操作',
});

function SelectionActionButton({ action, busy }: { action: SelectionAction; busy: boolean }) {
  const Icon = action.icon;
  const iconOnly = Boolean(Icon && !action.showLabel);
  const button = <Button
    variant={action.variant ?? 'secondary'}
    size={iconOnly ? 'icon' : 'sm'}
    aria-label={action.label}
    disabled={busy || action.disabled}
    pending={action.pending}
    onClick={action.onSelect}
  >
    {Icon && <Icon size={16} aria-hidden="true" />}
    {!iconOnly && action.label}
  </Button>;
  return iconOnly ? <Tooltip label={action.label}>{button}</Tooltip> : button;
}

/** Floating row-selection actions: clear, live count and feature-specific controls with no document-flow height. */
export function SelectionActionBar({
  count,
  onClear,
  actions = [],
  extra,
  busy = false,
  label = messages.label,
  clearLabel = messages.clear,
  regionLabel = messages.region,
  align = 'viewport',
  className,
}: SelectionActionBarProps) {
  useLocale();
  if (count <= 0) return null;
  const hasTrailing = actions.length > 0 || extra != null;
  return <div
    data-slot="selection-action-bar-layer"
    data-align={align}
    className="pointer-events-none fixed inset-x-0 bottom-16 z-20 flex justify-center px-3"
    style={align === 'content' ? { paddingInlineStart: 'calc(var(--spacing, 4px) * 3 + var(--shell-navigation-space, 0px))' } : undefined}
  >
    <div
      data-slot="selection-action-bar"
      role="region"
      aria-label={t(regionLabel)}
      className={cn('pointer-events-auto flex max-w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-1.5 shadow-floating motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2', className)}
    >
      <Button variant="ghost" size="icon" aria-label={t(clearLabel)} disabled={busy} onClick={onClear}>
        <X size={16} aria-hidden="true" />
      </Button>
      <Separator orientation="vertical" className="h-6" />
      <span role="status" aria-live="polite" aria-atomic="true" className="flex min-w-0 items-center gap-2 px-1">
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-ink px-2 py-0.5 text-xs font-semibold tabular-nums text-background">{count}</span>
        <span className="whitespace-nowrap text-sm text-ink">{t(label)}</span>
      </span>
      {hasTrailing && <>
        <Separator orientation="vertical" className="h-6" />
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {actions.map(action => <SelectionActionButton key={action.id} action={action} busy={busy} />)}
          {extra}
        </div>
      </>}
    </div>
  </div>;
}
