import { defineConfig, devices } from '@playwright/test';

// Pruebas en un navegador real contra el build de producción:
//   npm run build && npm run test:e2e
// Usan el Chrome instalado (no descargan otro navegador) y no tocan servicios
// reales: e2e/apoyo.js responde por Supabase, los mapas y los demás externos.

const puerto = Number(process.env.E2E_PORT ?? 3210);

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.resultados',
  timeout: 30_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${puerto}`,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'movil', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    command: `npx next start -p ${puerto}`,
    url: `http://localhost:${puerto}/robots.txt`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
