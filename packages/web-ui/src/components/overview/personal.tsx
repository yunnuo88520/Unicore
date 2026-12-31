// Author: yunnuo <ymz@ebox.vip>
// Description: Recent published announcements for the user workspace, sharing the bell's cache and detail dialog.
import { useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FloatingError } from '@unicore/ui/message';
import { ChevronRight, Megaphone } from 'lucide-react';
import type { WebClient } from '@unicore/sdk';
import { Button, EmptyState, Skeleton } from '@unicore/ui';
import { announcementPage, AnnouncementType, OpenAnnouncement } from '../../announcement-center';
import { useI18n } from '../../i18n';
import { contentSummary } from '../../rich-content';
import { timeText } from './shared';

export function RecentAnnouncements({ web }: { web: WebClient }) {
  const { t } = useI18n();
  const open = useContext(OpenAnnouncement);
  const feed = useQuery({ ...announcementPage(web, 1), staleTime: 30_000 });
  if (feed.isPending) return <div className="grid gap-5" role="status" aria-label={t('正在读取公告…')}>{[0, 1].map(i => <Skeleton key={i} className="h-12" />)}</div>;
  if (feed.isError && !feed.data) return <div role="alert" className="text-sm text-muted">{t('公告暂时无法加载')}<Button variant="ghost" onClick={() => void feed.refetch()}>{t('重试')}</Button></div>;
  const feedback = feed.isError && <FloatingError action={<Button variant="secondary" size="sm" pending={feed.isFetching} onClick={() => void feed.refetch()}>{t('重试')}</Button>}>{t('公告暂时无法加载')}</FloatingError>;
  if (!feed.data.enabled || !feed.data.items.length) return <div className="hidden only:block">
    {feedback}
    <EmptyState icon={Megaphone} title={feed.data.enabled ? t('暂无公告') : t('暂无可用的业务模块。')} />
  </div>;
  return <section aria-label={t('最新公告')} className="min-w-0">
    {feedback}
    <h2 className="border-b border-line pb-3 text-md font-semibold text-ink">{t('最新公告')}</h2>
    <ul className="divide-y divide-line">{feed.data.items.slice(0, 4).map(item => <li key={item.id}>
      <button type="button" onClick={() => open?.current?.(item.id)} className="group flex w-full items-center gap-3 py-5 text-start focus-visible:ring-2 focus-visible:ring-focus">
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <span className="min-w-0 truncate text-base font-semibold text-ink group-hover:text-accent" title={item.title}>{item.title}</span>
            <AnnouncementType type={item.type} />
          </span>
          <span className="line-clamp-2 max-w-3xl break-words text-sm leading-relaxed text-muted">{contentSummary(item.content_html)}</span>
          <time className="text-xs tabular-nums text-muted sm:hidden">{timeText(item.publish_at)}</time>
        </span>
        <time className="text-xs tabular-nums text-muted max-sm:hidden">{timeText(item.publish_at)}</time>
        <ChevronRight size={16} className="shrink-0 text-subtle group-hover:text-accent" aria-hidden="true" />
      </button>
    </li>)}</ul>
  </section>;
}
