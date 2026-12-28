// Author: yunnuo <ymz@ebox.vip>
// Description: Rich floating notifications with paused timers, caller-owned dismissal, bounded stacks and accessible live regions.
import { Children, forwardRef, useCallback, useEffect, useId, useRef, useState, type ComponentType, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonProps } from '../button';
import { cn } from '../cn';
import { notificationStatusBars, notificationStatusIcons, notificationStatusSurfaces, type NotificationStatus } from '../notification-status';
import { CloseButton } from './actions';
import { useControlI18n } from './messages';
import './notification.css';

export type NotificationIcon = ComponentType<{ size?: number | string; className?: string }>;
export type NotificationPresence = 'online' | 'busy' | 'away' | 'offline';
export type NotificationAvatar = { src?: string; alt: string; initials?: string; presence?: NotificationPresence };
export type NotificationAction = { id?: string; label: ReactNode; variant?: ButtonProps['variant']; disabled?: boolean; pending?: boolean; onClick?: () => void };
export type NotificationProps = Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'children'> & {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  status?: NotificationStatus;
  /** @deprecated Use status; retained for callers migrating from the previous Notification API. */
  tone?: 'neutral' | 'info' | 'danger';
  icon?: NotificationIcon;
  avatar?: NotificationAvatar;
  timestamp?: ReactNode;
  actions?: NotificationAction[];
  action?: ReactNode;
  urgent?: boolean;
  onDismiss?: () => void;
  dismissLabel?: string;
  autoDismissDuration?: number;
  introDelay?: number;
};

const legacyStatuses = { neutral: 'neutral', info: 'information', danger: 'error' } as const satisfies Record<string, NotificationStatus>;
const presenceTones: Record<NotificationPresence, string> = { online: 'bg-success', busy: 'bg-danger', away: 'bg-warning', offline: 'bg-subtle' };
const presenceLabels: Record<NotificationPresence, string> = { online: 'Online', busy: 'Busy', away: 'Away', offline: 'Offline' };

export const Notification = forwardRef<HTMLDivElement, NotificationProps>(function Notification({
  title, description, children, status, tone, icon, avatar, timestamp, actions, action, urgent, onDismiss, dismissLabel,
  autoDismissDuration, introDelay = 0, className, style, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props
}, ref) {
  const { t } = useControlI18n();
  const titleId = useId();
  const resolved: NotificationStatus = status ?? (tone ? legacyStatuses[tone] : 'neutral');
  const Icon = icon ?? notificationStatusIcons[resolved];
  const alert = urgent || resolved === 'error' || resolved === 'warning';
  const duration = typeof autoDismissDuration === 'number' && Number.isFinite(autoDismissDuration) && autoDismissDuration > 0 ? autoDismissDuration : 0;
  const delay = typeof introDelay === 'number' && Number.isFinite(introDelay) && introDelay > 0 ? introDelay : 0;
  const hasActions = !!(actions?.length || action);
  const [closing, setClosing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [inactive, setInactive] = useState(document.hidden);
  const paused = hovered || focusWithin || inactive;
  const closingRef = useRef(false);
  const dismissRef = useRef(onDismiss);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const deadline = useRef<number | null>(null);
  const total = delay + duration;
  const remaining = useRef(total);
  const previousTotal = useRef(total);
  useEffect(() => { dismissRef.current = onDismiss; });
  useEffect(() => {
    const blur = () => setInactive(true);
    const focus = () => setInactive(document.hidden);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => { window.removeEventListener('blur', blur); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus); };
  }, []);
  useEffect(() => {
    if (previousTotal.current === total) return;
    previousTotal.current = total;
    remaining.current = total;
    deadline.current = null;
  }, [total]);
  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (autoTimer.current !== undefined) { clearTimeout(autoTimer.current); autoTimer.current = undefined; }
    setClosing(true);
    exitTimer.current = setTimeout(() => {
      setHidden(true);
      dismissRef.current?.();
    }, 150);
  }, []);
  useEffect(() => {
    if (!duration) return;
    if (paused) {
      if (deadline.current !== null) remaining.current = Math.max(0, deadline.current - Date.now());
      deadline.current = null;
      return;
    }
    deadline.current = Date.now() + remaining.current;
    autoTimer.current = setTimeout(dismiss, Math.max(0, remaining.current));
    return () => {
      if (autoTimer.current !== undefined) { clearTimeout(autoTimer.current); autoTimer.current = undefined; }
    };
  }, [delay, dismiss, duration, paused]);
  useEffect(() => () => {
    if (autoTimer.current !== undefined) clearTimeout(autoTimer.current);
    if (exitTimer.current !== undefined) clearTimeout(exitTimer.current);
  }, []);
  if (hidden) return null;
  const closeVisible = !!(onDismiss || duration);
  const titleText = typeof title === 'string' || typeof title === 'number' ? String(title) : null;
  const closeLabel = dismissLabel ?? (titleText ? t('Dismiss notification: {{title}}', { title: titleText }) : t('Dismiss notification'));
  return <div {...props} ref={ref}
    data-notification-status={resolved}
    role="group"
    aria-labelledby={titleId}
    className={cn('pointer-events-auto relative flex w-full min-w-0 gap-3 overflow-hidden rounded-xl border border-line bg-surface p-4 text-ink shadow-floating outline-none',
      closing ? 'motion-safe:animate-out motion-safe:fade-out-0 motion-safe:zoom-out-95 duration-150' : 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1',
      className)}
    style={{ ...style, animationDelay: closing ? undefined : delay ? `${delay}ms` : undefined }}
    onPointerEnter={event => { onPointerEnter?.(event); if (duration && event.pointerType !== 'touch') setHovered(true); }}
    onPointerLeave={event => { onPointerLeave?.(event); setHovered(false); }}
    onFocus={event => { onFocus?.(event); if (duration) setFocusWithin(true); }}
    onBlur={event => {
      onBlur?.(event);
      if (!duration) return;
      const next = event.relatedTarget as Node | null;
      if (!next || !event.currentTarget.contains(next)) setFocusWithin(false);
    }}>
    {avatar ? <NotificationAvatarView avatar={avatar} /> : <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', notificationStatusSurfaces[resolved])} aria-hidden="true"><Icon size={20} /></span>}
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div role={alert ? 'alert' : 'status'} aria-atomic="true" className="min-w-0 flex-1">
          <p id={titleId} className="text-sm font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{title}</p>
          {description != null && <p className="mt-1 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{description}</p>}
          {children != null && <div className={cn('text-sm leading-relaxed text-muted [overflow-wrap:anywhere]', description != null && 'mt-1')}>{children}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {timestamp != null && <span className="whitespace-nowrap text-xs font-medium text-subtle">{timestamp}</span>}
          {closeVisible && <CloseButton label={closeLabel} aria-describedby={titleText ? undefined : titleId} onClick={dismiss} className="size-7" />}
        </div>
      </div>
      {hasActions && <div className="mt-3 flex flex-wrap items-center gap-2">
        {actions?.map((entry, index) => <Button key={entry.id ?? index} size="sm" variant={entry.variant ?? 'secondary'} disabled={entry.disabled} pending={entry.pending} onClick={entry.onClick}>{entry.label}</Button>)}
        {action}
      </div>}
    </div>
    {duration > 0 && <span aria-hidden="true" data-notification-countdown="" className={cn('notification-countdown absolute inset-x-0 bottom-0 h-[3px]', notificationStatusBars[resolved])} style={{ animationDuration: `${duration}ms`, animationDelay: `${delay}ms`, animationPlayState: paused ? 'paused' : 'running' }} />}
  </div>;
});

function NotificationAvatarView({ avatar }: { avatar: NotificationAvatar }) {
  const { t } = useControlI18n();
  const [failed, setFailed] = useState(false);
  const initials = avatar.initials ?? avatar.alt.trim().slice(0, 1).toUpperCase();
  return <span className="relative size-10 shrink-0">
    {avatar.src && !failed ? <img src={avatar.src} alt={avatar.alt} className="size-full rounded-full object-cover" onError={() => setFailed(true)} /> :
      <span role="img" aria-label={avatar.alt} className="flex size-full items-center justify-center rounded-full bg-avatar text-xs font-semibold text-avatar-ink">{initials}</span>}
    {avatar.presence && <><span aria-hidden="true" className={cn('absolute bottom-0 end-0 size-3 rounded-full border-2 border-surface', presenceTones[avatar.presence])} /><span className="sr-only">{t(presenceLabels[avatar.presence])}</span></>}
  </span>;
}

export type NotificationPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
export type NotificationViewportProps = { children?: ReactNode; position?: NotificationPosition; label?: string; className?: string };
const positionClasses: Record<NotificationPosition, string> = {
  'top-left': 'top-3 start-3',
  'top-center': 'top-3 left-1/2 -translate-x-1/2',
  'top-right': 'top-3 end-3',
  'bottom-left': 'bottom-3 start-3',
  'bottom-center': 'bottom-3 left-1/2 -translate-x-1/2',
  'bottom-right': 'bottom-3 end-3',
};

export function NotificationViewport({ children, position = 'top-right', label = 'Notifications', className }: NotificationViewportProps) {
  const { t } = useControlI18n();
  if (Children.count(children) === 0) return null;
  return createPortal(<div role="region" aria-label={t(label)} data-notification-position={position}
    className={cn('pointer-events-none fixed z-[65] flex max-h-[calc(100dvh-24px)] w-[min(430px,calc(100vw-24px))] flex-col gap-3 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', positionClasses[position], className)}>{children}</div>, document.body);
}
