/** Author: yunnuo <ymz@ebox.vip>
 * Description: Dictionary consumption gates the read on web-platform and maps active items into select options.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { Bootstrap, WebClient } from '@unicore/sdk';
import { supportsDictionaries, useDictionaryOptions } from './dictionaries';

const platform = { profile: 'web-platform', identity_realm: 'user', capabilities: {} } as unknown as Bootstrap;
const standalone = { profile: 'web-standalone', capabilities: { database: true } } as unknown as Bootstrap;
const desktop = { profile: 'desktop', capabilities: { database: true } } as unknown as Bootstrap;

const detail = {
  id: 'd1', code: 'industries', name: '行业', description: '', revision: 'r1',
  items: [
    { id: 'i1', value: 'tech', label: '科技', remark: '', sort: 0, status: 'active' },
    { id: 'i2', value: 'edu', label: '教育', remark: '', sort: 1, status: 'active' },
  ],
};

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

it('gates dictionary availability on the web-platform profile', () => {
  expect(supportsDictionaries(undefined)).toBe(false);
  expect(supportsDictionaries(platform)).toBe(true);
  expect(supportsDictionaries(standalone)).toBe(false);
  expect(supportsDictionaries(desktop)).toBe(false);
});

it('skips the read on non-platform profiles where the operation is not declared', () => {
  const web = { dictionaryByCode: vi.fn() } as unknown as WebClient;
  const { result } = renderHook(() => useDictionaryOptions(standalone, web, 'industries'), { wrapper: wrapper() });
  expect(web.dictionaryByCode).not.toHaveBeenCalled();
  expect(result.current.options).toEqual([]);
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toBeNull();
});

it('maps active items into select options on web-platform', async () => {
  const web = { dictionaryByCode: vi.fn().mockResolvedValue(detail) } as unknown as WebClient;
  const { result } = renderHook(() => useDictionaryOptions(platform, web, 'industries'), { wrapper: wrapper() });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(web.dictionaryByCode).toHaveBeenCalledWith('industries');
  expect(result.current.options).toEqual([{ value: 'tech', label: '科技' }, { value: 'edu', label: '教育' }]);
  expect(result.current.error).toBeNull();
});

it('stays idle without a code or client', () => {
  const web = { dictionaryByCode: vi.fn() } as unknown as WebClient;
  const withoutCode = renderHook(() => useDictionaryOptions(platform, web, undefined), { wrapper: wrapper() });
  const withoutClient = renderHook(() => useDictionaryOptions(platform, undefined, 'industries'), { wrapper: wrapper() });
  expect(web.dictionaryByCode).not.toHaveBeenCalled();
  expect(withoutCode.result.current.options).toEqual([]);
  expect(withoutClient.result.current.options).toEqual([]);
});
