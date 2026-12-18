// Author: yunnuo <ymz@ebox.vip>
// Description: Confirm a bounded batch, execute each item once and retain per-item failures for review.
import { useState } from 'react';
import { fieldErrorText, Alert, Button, Modal } from '@unicore/ui';
import { t, useLocale } from '../i18n';

export type BulkActionItem<T> = { id: string; label: string; value: T; skipReason?: string };
type Result = { id: string; label: string; status: 'success' | 'skipped' | 'failed'; reason?: string };

export function BulkActionDialog<T>({ title, description, items, actionLabel, danger, run, onApplied, onClose }: {
  title: string; description: string; items: readonly BulkActionItem<T>[]; actionLabel: string; danger?: boolean;
  run: (item: T) => Promise<unknown>; onApplied: (ids: string[]) => void; onClose: () => void;
}) {
  useLocale();
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const execute = async () => {
    if (pending || results) return;
    setPending(true);
    const outcomes: Result[] = [];
    for (const item of items) {
      if (item.skipReason) { outcomes.push({ ...item, status: 'skipped', reason: item.skipReason }); continue; }
      try { await run(item.value); outcomes.push({ id: item.id, label: item.label, status: 'success' }); }
      catch (error) { outcomes.push({ id: item.id, label: item.label, status: 'failed', reason: error instanceof Error ? t(error.message) : t('操作失败') }); }
    }
    setResults(outcomes);
    setPending(false);
    onApplied(outcomes.filter(item => item.status === 'success').map(item => item.id));
  };
  const rows = results ?? items.map(item => ({ ...item, status: item.skipReason ? 'skipped' as const : undefined, reason: item.skipReason }));
  return <Modal title={title} onClose={onClose} pending={pending}>
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-sm leading-6 text-muted">{description}</p>
      {results && <Alert>{t('成功 {{success}} 项，跳过 {{skipped}} 项，失败 {{failed}} 项。', {
        success: results.filter(item => item.status === 'success').length,
        skipped: results.filter(item => item.status === 'skipped').length,
        failed: results.filter(item => item.status === 'failed').length,
      })}</Alert>}
      <ul className="max-h-64 overflow-y-auto divide-y divide-line rounded-lg border border-line">
        {rows.map(item => <li key={item.id} className="flex min-w-0 flex-col gap-1 px-3 py-2.5 text-sm">
          <span className="break-words font-medium">{item.label}</span>
          {item.status && <span className={item.status === 'failed' ? fieldErrorText : 'text-sm text-muted'}>
            {item.status === 'success' ? t('已完成') : item.status === 'skipped' ? t('已跳过：{{reason}}', { reason: item.reason ?? '' }) : item.reason}
          </span>}
        </li>)}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={pending} onClick={onClose}>{results ? t('关闭') : t('取消')}</Button>
        {!results && <Button variant={danger ? 'danger' : 'primary'} pending={pending} disabled={!items.some(item => !item.skipReason)} onClick={() => void execute()}>{actionLabel}</Button>}
      </div>
    </div>
  </Modal>;
}
