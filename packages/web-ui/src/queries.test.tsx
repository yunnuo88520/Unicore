// Author: yunnuo <ymz@ebox.vip>
// Description: Account changes refresh mounted department responsibility and candidate projections.
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { Department, DepartmentLeader, WebClient } from '@unicore/sdk';
import { expect, it, vi } from 'vitest';
import { invalidateAfter, useDepartmentsQuery } from './queries';

it('refreshes linked names, statuses and candidate availability after account edits', async () => {
  let account: DepartmentLeader = { id: 'owner', username: 'owner.account', display_name: 'Original leader', status: 'active' };
  const web = {
    listDepartments: vi.fn(async () => ({ items: [{ id: 'dept', leader_user_id: account.id, leader: { ...account }, leader_name: account.display_name } as Department], total: 1 })),
    departmentLeaderOptions: vi.fn(async () => ({ items: account.status === 'active' ? [{ ...account }] : [], total: account.status === 'active' ? 1 : 0, page: 1, page_size: 20 })),
  } as unknown as WebClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  function Projections() {
    const departments = useDepartmentsQuery(web);
    const candidates = useQuery({ queryKey: ['department-leader-options', '', 1], queryFn: () => web.departmentLeaderOptions('', 1) });
    const leader = departments.data?.items[0].leader;
    return <>
      <output aria-label="Current leader">{leader ? `${leader.id}: ${leader.display_name} (${leader.status})` : ''}</output>
      <output aria-label="Available candidate">{candidates.data?.items[0]?.display_name ?? 'No candidate'}</output>
    </>;
  }
  render(<QueryClientProvider client={cache}><Projections /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByLabelText('Current leader')).toHaveTextContent('owner: Original leader (active)'));
  expect(screen.getByLabelText('Available candidate')).toHaveTextContent('Original leader');
  await act(async () => {
    account = { ...account, display_name: 'Renamed leader' };
    await invalidateAfter(cache, 'users');
  });
  await waitFor(() => expect(screen.getByLabelText('Current leader')).toHaveTextContent('owner: Renamed leader (active)'));
  expect(screen.getByLabelText('Available candidate')).toHaveTextContent('Renamed leader');
  await act(async () => {
    account = { ...account, status: 'disabled' };
    await invalidateAfter(cache, 'users');
  });
  await waitFor(() => expect(screen.getByLabelText('Current leader')).toHaveTextContent('owner: Renamed leader (disabled)'));
  expect(screen.getByLabelText('Available candidate')).toHaveTextContent('No candidate');
});
