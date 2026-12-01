// Author: yunnuo <ymz@ebox.vip>
// Description: HTTP and native overview methods share DTOs and stable error semantics.
import { expect, it, vi } from 'vitest';
import { HttpTransport, WailsTransport } from './index';

it('returns the same owned overview through HTTP and Wails', async () => {
  const data = { days: 30, generated_at: 1796000000, total: 2, open: 1, done: 1, created: 2, previous_created: 0, updated: 1, previous_updated: 0, activity: [], recent: [] };
  const result = { code: 'OK', request_id: 'overview', message: '', data };
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
  const bridge = { Bootstrap: vi.fn(), Execute: vi.fn(), NotesOverview: vi.fn().mockResolvedValue(result) };
  expect(await new HttpTransport('', fetcher).notesOverview(30)).toEqual(data);
  expect(fetcher.mock.calls[0][0]).toBe('/api/v1/notes/overview?days=30');
  expect(await new WailsTransport(() => bridge).notesOverview(30)).toEqual(data);
  expect(bridge.NotesOverview).toHaveBeenCalledExactlyOnceWith(30);
});

it('preserves range errors and reports unavailable native modules', async () => {
  const failure = { code: 'NOTE_INVALID', message: 'Invalid range', request_id: 'invalid' };
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(failure), { status: 400 }));
  const bridge = { Bootstrap: vi.fn(), Execute: vi.fn(), NotesOverview: vi.fn().mockResolvedValue(failure) };
  await expect(new HttpTransport('', fetcher).notesOverview(8)).rejects.toMatchObject({ code: 'NOTE_INVALID', requestId: 'invalid' });
  await expect(new WailsTransport(() => bridge).notesOverview(8)).rejects.toMatchObject({ code: 'NOTE_INVALID', requestId: 'invalid' });
  await expect(new WailsTransport(() => ({ Bootstrap: vi.fn(), Execute: vi.fn() })).notesOverview()).rejects.toMatchObject({ code: 'NOT_AVAILABLE' });
});

it('sends management ranges, literal filters and pages through the contract', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'OK', message: '', request_id: 'admin', data: {} })));
  await new HttpTransport('', fetcher, 'administrator').adminDashboard({ days: 90, status: 'attention', search: '%_!', page: 2 });
  const url = new URL(fetcher.mock.calls[0][0], 'http://localhost');
  expect(url.pathname).toBe('/api/v1/admin/dashboard');
  expect(Object.fromEntries(url.searchParams)).toEqual({ days: '90', status: 'attention', search: '%_!', page: '2' });
});
