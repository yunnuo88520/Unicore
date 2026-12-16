// Author: yunnuo <ymz@ebox.vip>
// Description: Framework overview assembly for applications that provide their own business widgets.
import { useI18n } from '../i18n';
import type { PageProps } from '../router';
import { EntryOverview, Extensions, OverviewHeader } from '../components/overview/shared';
import { RecentAnnouncements } from '../components/overview/personal';

export function OverviewPage(props: PageProps) {
  const { t } = useI18n();
  const { metadata, client } = props;
  const personal = metadata.profile === 'web-platform' && metadata.current_user && client.web?.announcements;
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    <OverviewHeader description={personal ? undefined : metadata.profile === 'web-platform' ? t('我的工作 · 只汇总属于你的内容') : t('本地工作 · 专注于这台设备上的内容')} />
    <div className="flex min-w-0 flex-col gap-5">
      <Extensions {...props} placement="primary" />
      {personal && <RecentAnnouncements web={client.web!} />}
      {!personal && <EntryOverview metadata={metadata} />}
      <Extensions {...props} />
    </div>
  </div>;
}
