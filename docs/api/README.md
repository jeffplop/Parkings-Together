# API

Hay dos conjuntos de rutas, cada uno con su descripción en formato OpenAPI:

| Qué | Descripción | Cómo verla |
| --- | --- | --- |
| **La API del sitio**, la que se usa | [`apps/web/public/openapi.yaml`](../../apps/web/public/openapi.yaml) | `/api-docs` en el sitio |
| Microservicios de demostración: `auth`, `ms-mapas` y `ms-reservas` | [`openapi.yaml`](openapi.yaml) | [`index.html`](index.html) |

Los microservicios no están desplegados y el sitio no los usa. Muestran la separación en capas y
el patrón Saga.

La descripción del sitio no puede quedar atrás del código: `apps/web/tests/openapi.test.js`
falla si una ruta o un método está en un lado y no en el otro.

## Ver la de los microservicios

El navegador no deja que `index.html` lea el archivo `.yaml` si se abre con doble clic. Hay que
servir la carpeta:

```bash
npx http-server docs/api -a 127.0.0.1 -p 8088
```

Después, abre <http://127.0.0.1:8088/>.

## Probar con Postman

Importa [`postman_collection.json`](postman_collection.json). También puedes importar cualquiera
de los dos archivos OpenAPI.

1. En las variables de la colección, completa `supabase_url` y `clave_publica` (están en Supabase,
   en **Project Settings → API Keys**), y tu `correo` y `clave`.
2. Ejecuta **Cuenta → Ingresar**. Guarda el token para las demás.

Usa el sitio en local con una base de prueba: las peticiones que crean o cambian algo lo hacen de
verdad.
