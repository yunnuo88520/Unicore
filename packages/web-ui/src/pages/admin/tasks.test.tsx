// Author: yunnuo <ymz@ebox.vip>
// Description: Background task-list failures must preserve an open editor and its draft.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MessageProvider } from '@unicore/ui';
import { expect, it, vi } from 'vitest';
import type { PageProps } from '../../router';
import { AdminTasksPage } from './tasks';

it('keeps the task editor mounted with its draft after a list refresh fails', async () => {
  const listTasks = vi.fn().mockResolvedValue({ items: [], executors: [{ key: 'cleanup', description: 'Cleanup' }] });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props = { client: { web: { listTasks } }, metadata: { current_user: { roles: ['super_admin'] } } } as unknown as PageProps;
  render(<QueryClientProvider client={cache}><MessageProvider><AdminTasksPage {...props} /></MessageProvider></QueryClientProvider>);
  await userEvent.click(await screen.findByRole('button', { name: '新增任务' }));
  const drawer = screen.getByRole('dialog', { name: '新增任务' });
  const input = screen.getByRole('textbox', { name: '任务名' });
  await userEvent.type(input, 'cleanup.draft');
  listTasks.mockRejectedValueOnce(new Error('Tasks offline'));
  await act(() => cache.refetchQueries({ queryKey: ['tasks'] }));
  const feedback = await screen.findByText('Tasks offline');
  expect(feedback.closest('[data-floating-error]')).not.toBeNull();
  expect(drawer).toContainElement(feedback);
  expect(screen.getByRole('dialog', { name: '新增任务' })).toBe(drawer);
  expect(screen.getByRole('textbox', { name: '任务名' })).toBe(input);
  expect(input).toHaveValue('cleanup.draft');
  expect(input).toHaveFocus();
});
