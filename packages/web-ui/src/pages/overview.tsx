// Author: yunnuo <ymz@ebox.vip>
// Description: Framework overview assembly for applications that provide their own business widgets.
import { useI18n } from '../i18n';
import type { PageProps } from '../router';
import { EntryOverview, Extensions, OverviewColumns, OverviewHeader } from '../components/overview/shared';
import { RecentAnnouncements } from '../components/overview/personal';
import { RuntimeOverview, StandaloneStatus } from '../components/overview/standalone-status';

export function OverviewPage(props: PageProps) {
  const { t } = useI18n();
  const { metadata, client } = props;
  const personal = metadata.profile === 'web-platform' && metadata.current_user && client.web?.announcements;
  const showRuntime = metadata.profile !== 'web-platform' && props.registry.standaloneStatus;
  const runtime = showRuntime ? <StandaloneStatus source={props} className="mx-auto peer-empty:col-span-full" /> : undefined;
  const extensions = <><Extensions {...props} placement="primary" /><EntryOverview metadata={metadata} /><Extensions {...props} /></>;
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    <OverviewHeader description={personal ? undefined : metadata.profile === 'web-platform' ? t('我的工作 · 只汇总属于你的内容') : t('本地工作 · 专注于这台设备上的内容')} />
    {personal ? <>
      <Extensions {...props} placement="primary" />
      <RecentAnnouncements web={client.web!} />
      <Extensions {...props} />
    </> : showRuntime && props.registry.entries().length ? <RuntimeOverview source={props}>{extensions}</RuntimeOverview> : <OverviewColumns side={runtime}>{extensions}</OverviewColumns>}
  </div>;
}
