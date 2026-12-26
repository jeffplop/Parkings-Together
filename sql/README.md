# Base de datos

PostgreSQL 17 en Supabase, con PostGIS para buscar por distancia.

| Archivo | Qué es | Cuándo se ejecuta |
| --- | --- | --- |
| `000_esquema_base.sql` | Tablas, funciones y permisos tal como estaban el 25 de diciembre de 2026 | Solo en una base nueva |
| `011_seed_estacionamientos_v2.sql` | 20 estacionamientos de ejemplo | Solo en una base nueva, si los quieres |
| `017_antes.sql` | Dice si algún dato haría fallar a 017. Solo lee | Justo antes de 017 |
| `017_reglas_en_la_base.sql` | Las reglas de pagos, precios, planes, cupos y direcciones | Después de publicar la web que trae este archivo |
| `018_postgis_fuera_de_public.sql` | Saca PostGIS de la parte que publica la API | Después de 017 |
| `017_revertir.sql` | Devuelve los permisos que usaba la web anterior | Solo si hay que volver a publicarla |
| Los demás | La historia. `000` y `017` ya los incluyen | **Nunca** |

Volver a ejecutar un archivo antiguo repone funciones y permisos que ya se corrigieron. `008` y `APLICAR_TODO`
además borrarían los favoritos de todos: por eso se detienen solos si la tabla ya existe.

## Aplicar un cambio en producción

1. Supabase → SQL Editor → pega el archivo completo → **Run**.
2. Supabase avisa que la consulta tiene «operaciones destructivas». Es esperable: 017 y 018 quitan
   permisos y reemplazan funciones. No borran datos.
3. Lee el resultado. 017 muestra una lista de reglas y todas deben decir «sí»; 018, dónde quedó
   PostGIS y cuántos estacionamientos conservan sus coordenadas.

Si algo falla, no queda nada aplicado a medias. Los dos se pueden repetir.

017 exige que el servidor web tenga `SUPABASE_SERVICE_ROLE_KEY`, también en desarrollo: desde ahí,
solo él puede escribir reservas, pagos y estacionamientos. 018 corta las conexiones abiertas de la
API durante un momento, así que conviene aplicarlo a una hora con poco uso.

## Crear una base nueva

1. Crea un proyecto en Supabase y ejecuta, en orden: `000`, `011` (opcional), `017` y `018`.
2. Copia `apps/web/.env.example` como `apps/web/.env.local` y pon las claves de ese proyecto.
3. En Authentication → URL Configuration agrega `/auth`, `/auth/callback` y `/auth/nueva-clave` de
   tu dominio.
4. Si quieres dos cuentas para probar, una por rol: `node seed.mjs`.

## Pruebas

```bash
npm run test:sql
```

Arman la base en un PostgreSQL que corre dentro de Node: no usan Docker ni tocan ningún servidor.
Cada caso de `ATAQUES`, en [`pruebas/reglas.test.mjs`](pruebas/reglas.test.mjs), tiene que resultar
con el esquema base y fallar después de 017. Así se sabe que la prueba mide algo.

## Agregar un cambio

Crea `019_lo_que_hace.sql` siguiendo el formato de 017: qué cambia, cuándo aplicarlo y cómo
deshacerlo. Que se pueda repetir y que vaya entre `BEGIN` y `COMMIT`. Escribe antes la prueba.
