import { defineConfig, devices } from '@playwright/test';

// Pruebas en un navegador real contra el build de producción: `npm run test:e2e`.
//
// Usan el Chrome instalado y no tocan ningún servicio real. e2e/supabase.mjs responde lo que
// pide el servidor web, y e2e/apoyo.js, lo que pide el navegador.
// Con E2E_SIN_COMPILAR=1 usan el último build, si se hizo con estas mismas variables.

const PUERTO = 3210;
const PUERTO_SUPABASE = 3211;

const env = {
  NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${PUERTO_SUPABASE}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'clave-publica-de-prueba',
  SUPABASE_SERVICE_ROLE_KEY: 'clave-de-servicio-de-prueba',
  NEXT_PUBLIC_GA_ID: 'G-PRUEBA',
  TBK_ENV: 'integration',
};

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
    baseURL: `http://localhost:${PUERTO}`,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'movil', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: [
    { command: 'node e2e/supabase.mjs', port: PUERTO_SUPABASE, env: { PORT: String(PUERTO_SUPABASE) } },
    {
      command: `${process.env.E2E_SIN_COMPILAR ? '' : 'npm run build && '}npx next start -p ${PUERTO}`,
      url: `http://localhost:${PUERTO}/robots.txt`,
      env,
      timeout: 300_000,
    },
  ],
});
