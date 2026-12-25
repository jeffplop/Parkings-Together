# Aplicación web

Next.js 16 con App Router. Las páginas y la API viven en el mismo proyecto y se publican juntas en
Vercel. JavaScript, sin TypeScript; estilos en módulos CSS.

## Cómo está armada

```
app/
  <ruta>/page.js      Página: metadatos y poco más. El contenido está en src/components
  api/                API. La consume el navegador a través de src/lib/api.js
src/
  components/ui       Piezas que se repiten: diálogo, campo, aviso, fotos, reseñas
  components/<área>   inicio, mapa, lugar, reserva, reservas, panel, cuenta, mensajes…
  hooks               Datos con estado: useReservas, useMapRadar, usePerfil…
  lib                 Reglas y cálculos, sin interfaz. Es lo que cubren las pruebas
  iconos, letras      Íconos y tipografías propios. La paleta está en app/globals.css
tests/                Pruebas de lógica y de la API (Jest)
e2e/                  Pruebas en navegador (Playwright)
```

El navegador habla con `/api` y, para la sesión, las fotos, los avisos en vivo y el perfil, directo
con Supabase. El servidor habla con Supabase, Transbank y el buscador de direcciones de
OpenStreetMap.

### Quién puede hacer qué

Cada ruta de la API identifica a la persona con su token (`lib/sesion.js`) y trabaja con dos
clientes de la base:

- `sesion.db` lleva ese token: la base devuelve solo lo que esa persona puede ver.
- `clienteConfiable(db)` usa la clave de servicio, que lo ve todo. Se usa después de comprobar a
  quién le pertenece la fila, para escribir lo que nadie puede escribir por su cuenta (pagos, cupos,
  planes) o leer lo que no se publica (la dirección exacta de una casa).

La base repite las reglas importantes por si algo falla aquí: ver [`sql/README.md`](../../sql/README.md).

### Dónde está cada regla

| Regla | Archivo |
| --- | --- |
| Cuánto cuesta una estadía | `lib/pricing.js` (la base calcula lo mismo) |
| Comisión y planes | `lib/fees.js`, `lib/planes.js` |
| Duración, anticipación, cancelación y devolución | `lib/reservas.js` |
| Qué plazas están libres | `lib/disponibilidad.js` |
| Cobrar, devolver y no cobrar dos veces | `lib/cobros.js`, `lib/webpay.js` |
| Qué se publica de un estacionamiento | `lib/lugares.js` (`publico`) |
| Contraseñas y datos de una cuenta nueva | `lib/acceso.js` |
| Quién es responsable del sitio, para los textos legales | `lib/sitio.js` |
| Qué sitios externos puede usar el navegador | `lib/csp.mjs` |

## Variables de entorno

[`.env.example`](.env.example) las describe. Las únicas obligatorias son las tres de Supabase.
`SUPABASE_SERVICE_ROLE_KEY` es secreta: solo en el servidor, nunca con el prefijo `NEXT_PUBLIC_`.

## Convenciones

- Los textos van en español de Chile, tuteando, y dicen qué pasó y qué hacer. Los errores de la API
  llegan en `error` y se muestran tal cual, así que nunca llevan detalles internos.
- Un color nuevo se agrega a la paleta de `app/globals.css`. `tests/paleta.test.js` revisa el
  contraste.
- Los íconos son un subconjunto de Font Awesome que se sirve desde el sitio. Si usas uno nuevo,
  corre `npm run iconos`; `tests/iconos.test.js` avisa si falta.
- El tiempo de espera de la API es de 8 segundos para leer y 20 para escribir. Al escribir, si no
  hay respuesta se dice que puede haber quedado hecho, para que nadie pague dos veces.
- Las páginas son estáticas y llevan su política de seguridad desde el build. Una ruta que se genere
  en cada visita se suma al `matcher` de `middleware.js` ([ADR 0003](../../docs/adr/0003-csp-huellas-y-nonce.md)).

## Pruebas

```bash
npx jest                    # desde la raíz: lógica y API
npm run test:e2e -w web     # compila y recorre el sitio en Chrome
```

Las de la API ejecutan las rutas reales contra una base y un Transbank en memoria (`tests/apoyo`).
Miran cómo quedan las tablas, no solo la respuesta.

Las de navegador no tocan ningún servicio real y corren en tamaño de escritorio y de teléfono. Si
una falla, queda el recorrido grabado: `npx playwright show-trace e2e/.resultados/<prueba>/trace.zip`.
