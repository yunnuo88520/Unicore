// Author: yunnuo <ymz@ebox.vip>
// Description: Snapshot presentation shared by the local overview and the administrator console.
import { defineMessages, t } from './i18n';

export const STATUS_LABELS = defineMessages({ healthy: '运行正常', degraded: '部分异常', unavailable: '不可用' });

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} ${t('天')} ${hours} ${t('小时')}`;
  if (hours > 0) return `${hours} ${t('小时')} ${minutes} ${t('分钟')}`;
  if (minutes > 0) return `${minutes} ${t('分钟')}`;
  return `${seconds} ${t('秒')}`;
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const magnitude = Math.abs(value);
  if (magnitude >= 1024 ** 4) return `${(value / 1024 ** 4).toFixed(1)} TB`;
  if (magnitude >= 1073741824) return `${(value / 1073741824).toFixed(1)} GB`;
  if (magnitude >= 1048576) return `${(value / 1048576).toFixed(1)} MB`;
  if (magnitude >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  // Sub-kilobyte rates need the decimal, or a 0.4 B/s axis tick reads "0 B".
  if (magnitude < 10) return `${value.toFixed(1)} B`;
  return `${Math.round(value)} B`;
}
