// Author: yunnuo <ymz@ebox.vip>
// Description: Framework overview assembly; the optional Notes demo is omitted from disabled builds.
import { lazy, Suspense } from 'react';
import { useI18n } from '../i18n';
import { canAccess } from '../routes';
import type { PageProps } from '../router';
import { EntryOverview, Extensions, OverviewHeader, OverviewLoading } from '../components/overview/shared';
import { RecentAnnouncements } from '../components/overview/personal';

const NotesOverview = __FEATURE_NOTES__ ? lazy(() => import('../modules/notes/overview').then(module => ({ default: module.NotesOverview }))) : null;

export function OverviewPage(props: PageProps) {
  const { t } = useI18n();
  const { metadata, client } = props;
  const available = NotesOverview && canAccess('notes', metadata) && !!client.notes?.notesOverview && metadata.identity_realm !== 'administrator';
  const permitted = metadata.profile !== 'web-platform' || !!metadata.current_user?.roles.includes('super_admin') || !!metadata.current_user?.operation_ids?.includes('notesOverview');
  const personal = metadata.profile === 'web-platform' && metadata.current_user && client.web?.announcements;
  return <div className="overview-panel flex min-w-0 flex-col gap-5">
    <OverviewHeader description={personal ? undefined : metadata.profile === 'web-platform' ? t('我的工作 · 只汇总属于你的内容') : t('本地工作 · 专注于这台设备上的内容')} />
    <div className="flex min-w-0 flex-col gap-5">
      <Extensions {...props} placement="primary" />
      {personal && <RecentAnnouncements web={client.web!} />}
      {available && permitted ? <Suspense fallback={<OverviewLoading variant="personal" />}><NotesOverview {...props} /></Suspense> :
        !personal && <EntryOverview metadata={metadata} />}
      <Extensions {...props} />
    </div>
  </div>;
}
