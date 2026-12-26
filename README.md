# Parkings Together

Estacionamientos entre particulares en Chile. Quien tiene una plaza la publica y la arrienda por
minuto, hora o día; quien maneja la encuentra en el mapa, la reserva, la paga y muestra un código al
llegar.

En producción: **https://parkings-web.vercel.app**. Webpay está en modo de prueba: no se cobra
dinero real.

| Como conductor | Como anfitrión |
| --- | --- |
| Busca por dirección, comuna o cercanía | Publica con dirección, fotos y tarifas |
| Compara lo que cuesta su estadía completa | Ve qué recibiría antes de publicar |
| Reserva plaza y horario, y paga con Webpay o en efectivo | Confirma reservas y registra la llegada y el cobro |
| Mueve o cancela, sabiendo antes qué se le devuelve | Revisa sus ingresos por mes y los descarga |

Una misma cuenta sirve para las dos cosas, y conductor y anfitrión pueden escribirse.

## Empezar

Necesitas Node 22.12 o superior y un proyecto propio de Supabase. No desarrolles con las claves de
producción: [`sql/README.md`](sql/README.md) explica cómo crear una base igual en unos minutos.

```bash
git clone https://github.com/jeffplop/Parkings-Together.git
cd Parkings-Together
npm install
cp apps/web/.env.example apps/web/.env.local   # completa las claves de tu proyecto
npm run dev -w web                             # http://localhost:3000
```

## Qué hay en cada carpeta

| Carpeta | Contenido |
| --- | --- |
| [`apps/web`](apps/web/README.md) | La aplicación: páginas, API y pagos. Es lo único que se publica |
| [`sql`](sql/README.md) | El esquema de la base, sus reglas y sus pruebas |
| `packages/supabase-db` | El cliente de Supabase que comparten las aplicaciones |
| [`docs`](docs) | Decisiones y guías. El índice está más abajo |
| `apps/ms-mapas`, `apps/ms-reservas`, `apps/auth` | Microservicios de demostración, hechos para un ramo. La web no los usa y no están publicados |
| `ENTREGA_PARCIAL3`, `INFORME_*.md`, `repositorios.txt` | Entregas académicas. Describen el proyecto en su momento |

## Comandos

Desde la raíz:

| Comando | Qué hace |
| --- | --- |
| `npm run dev -w web` | Levanta la aplicación en desarrollo |
| `npm run lint` | Revisa el código. Se exigen 0 errores |
| `npm test` | Pruebas de lógica y de la API, con la base y Transbank en memoria |
| `npm run test:sql` | Ejecuta las migraciones en un PostgreSQL local y prueba los permisos |
| `npm run test:e2e -w web` | Compila y recorre el sitio en Chrome: flujos, accesibilidad y CSP |
| `npm run build` | Compila todo |

GitHub Actions corre lo mismo en cada pull request. Un merge a `master` publica en Vercel.

## Documentación

| Para | Lee |
| --- | --- |
| Entender la aplicación y cambiarla | [`apps/web/README.md`](apps/web/README.md) |
| Publicar, aplicar migraciones, rotar claves o resolver un problema | [`docs/OPERACION.md`](docs/OPERACION.md) |
| Saber qué falta para cobrar dinero real | [`docs/OPERACION.md`](docs/OPERACION.md#antes-de-cobrar-dinero-real) |
| Las reglas de reservas y pagos | [`docs/RESERVAS-PRO.md`](docs/RESERVAS-PRO.md) y [`docs/PAGOS.md`](docs/PAGOS.md) |
| La seguridad y cómo avisar de una falla | [`SECURITY.md`](SECURITY.md) |
| Por qué se decidió algo | [`docs/adr`](docs/adr) |
| La API | `/api-docs` en el sitio, o [`apps/web/public/openapi.yaml`](apps/web/public/openapi.yaml) |
| Qué cambió | [`CHANGELOG.md`](CHANGELOG.md) |

Los demás archivos de `docs` son historia del proyecto y lo dicen al comienzo.
