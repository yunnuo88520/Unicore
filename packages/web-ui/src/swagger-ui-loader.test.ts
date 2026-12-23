// Author: yunnuo <ymz@ebox.vip>
// Description: Shared loads, failed-attempt cleanup and retry behavior for the local Swagger UI asset loader.
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('swagger-ui-dist/swagger-ui-bundle.js?url', () => ({ default: '/assets/swagger-ui-bundle.test.js' }));

const scripts = () => [...document.head.querySelectorAll('script')];

beforeEach(async () => {
  // Fresh module state and global per test: the loader memoizes its promise across mounts.
  vi.resetModules();
  delete (window as { SwaggerUIBundle?: unknown }).SwaggerUIBundle;
});

it('loads the local asset once and shares the factory with concurrent mounts', async () => {
  const { loadSwaggerUI } = await import('./swagger-ui-loader');
  const bundle = vi.fn();
  const first = loadSwaggerUI();
  const second = loadSwaggerUI();
  expect(scripts()).toHaveLength(1);
  expect(scripts()[0].getAttribute('src')).toBe('/assets/swagger-ui-bundle.test.js');
  window.SwaggerUIBundle = bundle;
  scripts()[0].dispatchEvent(new Event('load'));
  expect(await first).toBe(bundle);
  expect(await second).toBe(bundle);
  expect(scripts()).toHaveLength(0);
});

it('removes a failed script so the next mount retries with a fresh injection', async () => {
  const { loadSwaggerUI } = await import('./swagger-ui-loader');
  const failed = loadSwaggerUI();
  const failedScript = scripts()[0];
  failedScript.dispatchEvent(new Event('error'));
  await expect(failed).rejects.toThrow('failed to load');
  expect(scripts()).toHaveLength(0);
  const retry = loadSwaggerUI();
  expect(scripts()).toHaveLength(1);
  expect(scripts()[0]).not.toBe(failedScript);
  window.SwaggerUIBundle = vi.fn();
  scripts()[0].dispatchEvent(new Event('load'));
  await expect(retry).resolves.toBeDefined();
});

it('treats a load without the global factory as a retryable failure', async () => {
  const { loadSwaggerUI } = await import('./swagger-ui-loader');
  const first = loadSwaggerUI();
  scripts()[0].dispatchEvent(new Event('load'));
  await expect(first).rejects.toThrow('without its global factory');
  expect(scripts()).toHaveLength(0);
  const retry = loadSwaggerUI();
  expect(scripts()).toHaveLength(1);
  window.SwaggerUIBundle = vi.fn();
  scripts()[0].dispatchEvent(new Event('load'));
  await expect(retry).resolves.toBeDefined();
});
