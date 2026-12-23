// Author: yunnuo <ymz@ebox.vip>
// Description: The developer entry needs no workspace session and disables online execution.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppClient } from '@unicore/sdk';

const swagger = vi.hoisted(() => vi.fn());
vi.mock('swagger-ui-dist/swagger-ui-bundle.js?url', () => ({ default: '/assets/swagger-ui-bundle.test.js' }));

beforeEach(() => {
  // The loader memoizes its promise at module scope; every test gets a fresh registry and global.
  vi.resetModules();
  delete (window as { SwaggerUIBundle?: unknown }).SwaggerUIBundle;
});

// The local asset loader injects a script tag; jsdom never loads it, so each test settles the injection by hand.
async function injectedScript(): Promise<HTMLScriptElement> {
  await waitFor(() => expect(document.head.querySelector('script')).toBeTruthy());
  const script = document.head.querySelector('script')!;
  expect(script.getAttribute('src')).toBe('/assets/swagger-ui-bundle.test.js');
  return script;
}

it('loads a public read-only contract without bootstrap, login or workspace navigation', async () => {
  const { ApiDocsApp } = await import('./api-docs-app');
  const bootstrap = vi.fn();
  const apiDocument = vi.fn().mockResolvedValue({ openapi: '3.1.0', paths: {} });
  (window as { SwaggerUIBundle?: unknown }).SwaggerUIBundle = swagger;
  render(<ApiDocsApp client={{ apiDocument, bootstrap } as unknown as AppClient} />);
  (await injectedScript()).dispatchEvent(new Event('load'));
  await waitFor(() => expect(swagger).toHaveBeenCalled());
  expect(bootstrap).not.toHaveBeenCalled();
  expect(apiDocument).toHaveBeenCalledTimes(1);
  expect(swagger.mock.calls[0][0]).toMatchObject({ supportedSubmitMethods: [], tryItOutEnabled: false, persistAuthorization: false, validatorUrl: null, withCredentials: false });
  expect(screen.getByRole('heading', { name: 'API 文档' })).toBeTruthy();
  expect(document.querySelector('.sidebar')).toBeNull();
});

it('recovers from a failed bundle load through the retry action', async () => {
  const { ApiDocsApp } = await import('./api-docs-app');
  const user = userEvent.setup();
  const apiDocument = vi.fn().mockResolvedValue({ openapi: '3.1.0', paths: {} });
  render(<ApiDocsApp client={{ apiDocument } as unknown as AppClient} />);
  (await injectedScript()).dispatchEvent(new Event('error'));
  expect(await screen.findByRole('alert')).toHaveTextContent('API 文档加载失败');
  await user.click(screen.getByRole('button', { name: '重试' }));
  (window as { SwaggerUIBundle?: unknown }).SwaggerUIBundle = swagger;
  (await injectedScript()).dispatchEvent(new Event('load'));
  await waitFor(() => expect(swagger).toHaveBeenCalled());
});
