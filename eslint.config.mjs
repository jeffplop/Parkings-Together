// Configuración ESLint (flat config) compartida por todo el monorepo.
// Cada app la hereda vía `apps/*/eslint.config.mjs`, que solo la reexporta.
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

const config = [
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/dist/**',
      '**/build/**',
      'ENTREGA_PARCIAL3/**',
      '.claude/**',
    ],
  },

  // Reglas oficiales de Next.js: Core Web Vitals + errores comunes de React/hooks.
  ...(Array.isArray(nextCoreWebVitals) ? nextCoreWebVitals : [nextCoreWebVitals]),

  {
    rules: {
      // ── Correctitud (error: bloquea el CI) ──
      'no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      }],
      'no-const-assign': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      eqeqeq: ['error', 'smart'],

      // ── Higiene (warning: visible, no bloquea) ──
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'warn',
    },
  },

  // Los tests corren en Node con los globals de Jest.
  {
    files: ['**/tests/**/*.js', '**/*.test.js'],
    languageOptions: {
      globals: {
        describe: 'readonly', it: 'readonly', test: 'readonly', expect: 'readonly',
        beforeEach: 'readonly', afterEach: 'readonly',
        beforeAll: 'readonly', afterAll: 'readonly', jest: 'readonly',
      },
    },
    rules: { 'no-console': 'off' },
  },

  // Scripts y configuración de Node.
  {
    files: ['*.js', '*.mjs', '**/scripts/**'],
    rules: { 'no-console': 'off' },
  },

  // Ya no lo usa nadie (la reserva está en components/reserva): un aviso no bloquea el CI.
  {
    files: ['apps/web/src/components/ParkingSelector.js'],
    rules: { 'react-hooks/immutability': 'warn' },
  },
];

export default config;
