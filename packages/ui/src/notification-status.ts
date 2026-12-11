// Author: yunnuo <ymz@ebox.vip>
// Description: Shared notification status tones, icons and progress colors.
import { Bell, CheckCircle2, CircleAlert, Info, TriangleAlert, type LucideIcon } from 'lucide-react';

export type NotificationStatus = 'neutral' | 'information' | 'success' | 'warning' | 'error';

export const notificationStatusIcons: Record<NotificationStatus, LucideIcon> = {
  neutral: Bell,
  information: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  error: CircleAlert,
};

export const notificationStatusSurfaces: Record<NotificationStatus, string> = {
  neutral: 'bg-surface-alt text-muted',
  information: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  error: 'bg-danger-soft text-danger',
};

export const notificationStatusBars: Record<NotificationStatus, string> = {
  neutral: 'bg-subtle',
  information: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-danger',
};
