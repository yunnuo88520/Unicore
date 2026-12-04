// Author: yunnuo <ymz@ebox.vip>
// Description: Framework overview assembly for applications that provide their own business widgets.
import { useI18n } from '../i18n';
import { canAccess } from '../routes';
import type { PageProps } from '../router';
import { EntryOverview, Extensions, OverviewHeader, OverviewLoading } from '../components/overview/shared';

export function OverviewPage(props: PageProps) {
  const { t } = useI18n();
  const { metadata, client } = props;
  const description = metadata.profile === 'web-platform' ? t('我的工作 · 只汇总属于你的内容') : t('本地工作 · 专注于这台设备上的内容');
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    <OverviewHeader description={description} /><EntryOverview metadata={metadata} />
    <Extensions {...props} />
  </div>;
}
