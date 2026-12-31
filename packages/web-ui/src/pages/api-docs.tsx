// Author: yunnuo <ymz@ebox.vip>
// Description: Instance API reference rendered by the locally bundled Swagger UI, loaded through AppClient with retry and feature-unavailable states.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FloatingError } from '@unicore/ui/message';
import { useI18n } from '../i18n';
import { Button, Card, CardContent, PageHeader, Skeleton } from '@unicore/ui';
import type { PageProps } from '../router';
import { loadSwaggerUI } from '../swagger-ui-loader';
import 'swagger-ui-dist/swagger-ui.css';

function SwaggerReference({ spec }: { spec: Record<string, unknown> }) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    setReady(false);
    setFailed(false);
    // Swagger UI is a plain DOM app without a documented destroy; clearing the host node is the cleanup.
    loadSwaggerUI().then(SwaggerUIBundle => {
      if (disposed || !hostRef.current) return;
      hostRef.current.replaceChildren();
      SwaggerUIBundle({
        domNode: hostRef.current,
        spec,
        // Read-only reference: requests execute nowhere, the external validator is off and nothing is persisted.
        supportedSubmitMethods: [],
        tryItOutEnabled: false,
        persistAuthorization: false,
        validatorUrl: null,
        withCredentials: false,
        deepLinking: true,
      });
      setReady(true);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; host.replaceChildren(); };
  }, [spec, attempt]);
  return <div className="relative">
    <div ref={hostRef} />
    {failed ? <div role="alert" className="flex flex-col items-start gap-3 p-4"><p className="text-sm text-danger">{t('API 文档加载失败，请重试。')}</p><Button variant="secondary" onClick={() => setAttempt(value => value + 1)}>{t('重试')}</Button></div>
      : !ready ? <p role="status" className="py-10 text-center text-sm text-muted">{t('正在加载 API 文档…')}</p> : null}
  </div>;
}

export function ApiDocsPage({ client }: Pick<PageProps, 'client'>) {
  const { t } = useI18n();
  const query = useQuery({ queryKey: ['api-document'], queryFn: () => client.apiDocument!(), enabled: !!client.apiDocument, retry: false });
  return <div className="flex min-w-0 flex-col gap-6">
    <PageHeader title={t('API 文档')} description={t('公开只读接口说明。完整契约中的接口仍受运行形态、登录和权限限制。')} />
    <Card className="overflow-hidden"><CardContent className="flex flex-col gap-4 p-0">
    {query.isError && query.data && <FloatingError action={<Button variant="secondary" size="sm" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button>}>{t('API 文档不可用，请确认实例已启用 API 文档。')}</FloatingError>}
    {!client.apiDocument ? <p className="p-4 text-sm text-muted">{t('当前运行形态不提供 API 文档')}</p>
      : query.isPending ? <div role="status" aria-busy="true" className="flex flex-col gap-3 p-6"><span className="sr-only">{t('正在加载 API 文档…')}</span><Skeleton className="h-7 w-1/3" /><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-2 h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
      : query.isError && !query.data ? <div role="alert" className="flex flex-col items-start gap-3 p-4"><p className="text-sm text-danger">{t('API 文档不可用，请确认实例已启用 API 文档。')}</p><Button variant="secondary" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button></div>
      // Swagger UI 5.x ships light styling only; the fixed light panel keeps the document readable when the shell turns dark.
      : <div className="api-reference min-h-[480px] bg-white">
        <SwaggerReference spec={query.data} />
      </div>}
    </CardContent></Card>
  </div>;
}
