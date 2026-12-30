// Author: yunnuo <ymz@ebox.vip>
// Description: Use the framework's desktop and touch projects with an independent grader.
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import base from '../../../playwright.config';

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'tickets.spec.ts',
  timeout: 90000,
  workers: 2,
  reporter: process.env.TICKET_EVIDENCE
    ? [['list'], ['json', { outputFile: join(process.env.TICKET_EVIDENCE, 'results.json') }]]
    : 'list',
  outputDir: process.env.TICKET_EVIDENCE,
  use: { ...base.use, trace: 'off', screenshot: 'only-on-failure' },
});
