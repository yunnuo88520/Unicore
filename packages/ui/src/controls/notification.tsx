// Author: yunnuo <ymz@ebox.vip>
// Description: Rich floating notifications with caller-owned dismissal, stack positions and an auto-close countdown.
import { Children, forwardRef, useCallback, useEffect, useRef, useState, type ComponentType, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonProps } from '../button';
import { cn } from '../cn';
import { notificationStatusBars, notificationStatusIcons, notificationStatusSurfaces, type NotificationStatus } from '../notification-status';
import { CloseButton } from './actions';
import { useControlI18n } from './messages';

export type NotificationIcon = ComponentType<{ size?: number | string; className?: string }>;
export type NotificationPresence = 'online' | 'busy' | 'away' | 'offline';
export type NotificationAvatar = { src?: string; alt: string; initials?: string; presence?: NotificationPresence };
export type NotificationAction = { id?: string; label: ReactNode; variant?: ButtonProps['variant']; disabled?: boolean; pending?: boolean; onClick?: () => void };
export type NotificationProps = Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'children'> & {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  status?: NotificationStatus;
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
  autoDismissDuration, introDelay = 0, className, style, ...props
}, ref) {
  const { t } = useControlI18n();
  const resolved: NotificationStatus = status ?? (tone ? legacyStatuses[tone] : 'neutral');
  const Icon = icon ?? notificationStatusIcons[resolved];
  const alert = urgent || resolved === 'error' || resolved === 'warning';
  const duration = typeof autoDismissDuration === 'number' && Number.isFinite(autoDismissDuration) && autoDismissDuration > 0 ? autoDismissDuration : 0;
  const delay = typeof introDelay === 'number' && Number.isFinite(introDelay) && introDelay > 0 ? introDelay : 0;
  const hasActions = !!(actions?.length || action);
  const [closing, setClosing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [countdown, setCountdown] = useState(false);
  const closingRef = useRef(false);
  const dismissRef = useRef(onDismiss);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { dismissRef.current = onDismiss; });
  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    exitTimer.current = setTimeout(() => {
      setHidden(true);
      dismissRef.current?.();
    }, 150);
  }, []);
  useEffect(() => {
    if (!duration) return;
    // Let the initial 100% width paint once before switching to 0%, otherwise
    // the first frame already carries the final width and no transition runs.
    // A timer rather than requestAnimationFrame keeps background tabs reliable.
    const start = setTimeout(() => setCountdown(true), delay + 32);
    const deadline = setTimeout(dismiss, delay + duration);
    return () => { clearTimeout(start); clearTimeout(deadline); };
  }, [delay, dismiss, duration]);
  useEffect(() => () => { if (exitTimer.current !== undefined) clearTimeout(exitTimer.current); }, []);
  if (hidden) return null;
  const closeVisible = !!(onDismiss || duration);
  return <div {...props} ref={ref}
    data-notification-status={resolved}
    role={alert ? 'alert' : 'status'}
    aria-atomic="true"
    className={cn('pointer-events-auto relative flex w-full min-w-0 gap-3 overflow-hidden rounded-xl border border-line bg-surface p-4 text-ink shadow-floating outline-none',
      closing ? 'motion-safe:animate-out motion-safe:fade-out-0 motion-safe:zoom-out-95 duration-150' : 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1',
      className)}
    style={{ ...style, animationDelay: closing ? undefined : delay ? `${delay}ms` : undefined }}>
    {avatar ? <NotificationAvatarView avatar={avatar} /> : <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', notificationStatusSurfaces[resolved])} aria-hidden="true"><Icon size={20} /></span>}
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{t(title)}</p>
          {description != null && <p className="mt-1 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{description}</p>}
          {children != null && <div className={cn('text-sm leading-relaxed text-muted [overflow-wrap:anywhere]', description != null && 'mt-1')}>{children}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {timestamp != null && <span className="whitespace-nowrap text-xs font-medium text-subtle">{timestamp}</span>}
          {closeVisible && <CloseButton label={dismissLabel ?? 'Dismiss notification'} onClick={dismiss} className="size-7" />}
        </div>
      </div>
      {hasActions && <div className="mt-3 flex flex-wrap items-center gap-2">
        {actions?.map((entry, index) => <Button key={entry.id ?? index} size="sm" variant={entry.variant ?? 'secondary'} disabled={entry.disabled} pending={entry.pending} onClick={entry.onClick}>{entry.label}</Button>)}
        {action}
      </div>}
    </div>
    {duration > 0 && <span aria-hidden="true" data-notification-countdown="" className={cn('absolute inset-x-0 bottom-0 h-[3px] origin-left transition-[width] ease-linear', notificationStatusBars[resolved])} style={{ width: countdown ? '0%' : '100%', transitionDuration: `${duration}ms` }} />}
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
    className={cn('pointer-events-none fixed z-[70] flex w-[min(430px,calc(100vw-24px))] flex-col gap-3', positionClasses[position], className)}>{children}</div>, document.body);
}
