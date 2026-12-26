import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: 'test', testMatch: '*.spec.ts', timeout: 20_000, fullyParallel: true });
