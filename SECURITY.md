# Política de seguridad

## Avisar de una falla

Si encuentras un problema de seguridad, **no abras un issue público**. Escríbenos con un
[aviso privado de GitHub](https://github.com/jeffplop/Parkings-Together/security/advisories/new).
Confirmamos que lo recibimos en 72 horas y damos un primer diagnóstico en 7 días.

## Cómo está protegido

| Capa | Qué la protege |
|---|---|
| **Sesión** | Supabase Auth. El token viaja en `Authorization: Bearer <token>` |
| **Permisos** | Cada ruta de la API comprueba de quién es la fila antes de tocarla, y las políticas RLS de PostgreSQL lo repiten |
| **Reglas del negocio** | Las hace cumplir la base: nadie se anota un pago, cambia el precio de su reserva ni reserva una plaza ocupada ([`sql/017`](sql/017_reglas_en_la_base.sql)) |
| **Clave de servicio** | La usa solo el servidor, después de comprobar los permisos con la sesión de la persona. Nunca llega al navegador |
| **Navegador** | Una Content-Security-Policy que solo ejecuta los scripts que generó el build ([ADR 0003](docs/adr/0003-csp-huellas-y-nonce.md)) |
| **Datos que llegan** | Cada ruta los valida y toma los montos de la base, no de la pantalla. Las que se prestan para abusar tienen un límite de uso |
| **Secretos** | `.gitignore` deja fuera todos los archivos `.env`, salvo la plantilla `.env.example` |

Qué dato ve cada persona, qué se configura en Supabase y los límites conocidos están en
[`docs/SEGURIDAD.md`](docs/SEGURIDAD.md).

## Dependencias

Revisado el 25 de diciembre de 2026.

- **En el sitio publicado: 0 alertas** (`npm audit --omit=dev`).
- **En las herramientas de desarrollo: 18 moderadas**, todas por dos paquetes que usa Jest para medir la
  cobertura: `glob` y `minimatch`
  ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
  [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c),
  [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249),
  [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)). Podrían colgar el
  proceso con un patrón de búsqueda malicioso, y los únicos patrones que reciben son los nuestros. La
  solución que propone npm es bajar Jest a 30.4; esperamos a que Jest actualice.

**No ejecutes `npm audit fix`.** Baja de versión `@babel/core` y la cadena de Jest, y deja más alertas
que antes. Las correcciones se hacen paquete por paquete, o con `overrides` en `package.json`:

| `overrides` | Por qué |
|---|---|
| `brace-expansion` 1.1.22 | ESLint 9 no funciona con la versión 5, y las anteriores a esta tienen alertas |
| `js-yaml` 3.15.3, solo para quien pide la 3 | La usa la medición de cobertura, que no acepta la 4 |

GitHub Actions falla si aparece una alerta alta en lo que se publica, o una crítica en las herramientas.

## Si una clave quedó a la vista

Una vez `apps/web/.env.local` se guardó en git con la clave de servicio de Supabase. Se retiró, y desde
entonces `.gitignore` cubre todos los `.env`. Pero sacar un archivo de git no lo borra del historial:
una clave que estuvo ahí se da por perdida y se cambia.

Cómo cambiarla, paso a paso: [`docs/OPERACION.md`](docs/OPERACION.md#rotar-las-claves-de-supabase).
