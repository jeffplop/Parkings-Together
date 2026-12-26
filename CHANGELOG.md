# Changelog

Registro de cambios de **Parkings Together**.

Sigue el formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el
versionado de [SemVer](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.

> **Nota histórica.** El proyecto se desarrolló durante un semestre sin etiquetas de
> versión. Las versiones anteriores a la `1.2.0` se **reconstruyeron a posteriori** a
> partir del historial real de git (243 commits, del 17-03-2026 al 25-07-2026),
> agrupando los cambios por hitos funcionales. Cada versión indica el commit en el que
> se cerró, de modo que la reconstrucción es verificable con `git show <hash>`.

---

## [No publicado]

> Contiene **cambios rompientes**: al publicar corresponde la versión `2.0.0`. Cómo publicarla la
> primera vez, y en qué orden, está en [`docs/OPERACION.md`](docs/OPERACION.md#publicar-esta-versión-por-primera-vez).

### Rompe con lo anterior
- **`SUPABASE_SERVICE_ROLE_KEY` es obligatoria** en el servidor web, también en desarrollo.
- Desaparece `POST /api/support/chat` (el chat de soporte con IA).
- `POST /api/pagos` ya no acepta pagos con tarjeta: van por `/api/pagos/webpay/init`.
- `GET /api/mapas/search` ya no entrega la dirección, y de una casa particular da un punto aproximado.
- Las rutas y los datos de cada una están en `/api-docs`.

### Añadido
- **Buscar por destino.** Se escribe una dirección, un lugar o una comuna, y la lista compara el costo
  de toda la estadía y los minutos a pie. Los filtros y el destino quedan en la dirección de la página.
- **Reservar una plaza concreta**, para ahora o para otro día, con el total a la vista en cada paso. La
  plaza elegida queda apartada cinco minutos.
- **Pagar con Webpay o en efectivo al llegar.** El pago queda ligado a su reserva. Si ella cambia
  mientras se paga, no se cobra o se devuelve; y al cancelar se pide la devolución a Transbank. Lo que
  un corte del servidor deje a medias se termina al abrir las reservas.
- **Comprobante con código QR**, que se puede agregar al calendario, compartir o imprimir. Al
  escanearlo, el anfitrión registra la llegada, la salida y el pago en efectivo.
- **Panel para conducir y para arrendar con la misma cuenta**, con ingresos por mes, reservas por
  atender y qué le falta a cada anuncio.
- **Ficha pública de cada estacionamiento**, con su título, imagen y datos para los buscadores.
- Precio sugerido según los lugares cercanos, límites por plan, nivel e insignias del conductor,
  respuestas rápidas en el chat y recuperación de contraseña.
- La hora del estacionamiento, además de la del dispositivo, cuando no son la misma.
- **Privacidad:** descarga de los datos propios, cierre de cuenta, consentimiento con fecha, política de
  privacidad, términos de uso y medición solo con permiso.
- Mapa del sitio, `robots.txt` y `llms.txt`.
- **Pruebas:** la base de datos en un PostgreSQL local (`npm run test:sql`), los recorridos completos y
  la accesibilidad en Chrome (`npm run test:e2e -w web`), y más de 300 pruebas nuevas de lógica y de la API.
- `docs/OPERACION.md`: publicar, volver atrás, cambiar claves y qué falta para cobrar de verdad.

### Cambiado
- **Diseño nuevo en todo el sitio**, con una paleta propia y pensado primero para el teléfono. Cumple el
  contraste y las reglas de WCAG 2.2 AA que se pueden revisar de forma automática.
- **Las fracciones se cobran en proporción**, sin redondear hacia arriba, y quedarse menos nunca cuesta
  más que la hora o el día completo.
- La comisión depende del plan del anfitrión: 15, 8 o 5 %. Es la misma que se publica y la que se cobra.
- El anfitrión registra la llegada desde 15 minutos antes de la hora, y la salida cuando el conductor ya
  no puede cancelar con devolución.
- Se puede cancelar y recuperar todo hasta 15 minutos después de la hora de llegada. Una reserva sin
  pagar libera la plaza a los 20 minutos.
- «Ranking» pasa a llamarse «Mejor evaluados» y solo cuenta reseñas de reservas terminadas.
- Las tipografías y los íconos salen del propio sitio. Los íconos bajan de 257 a 22 KB.
- El contenido no salta mientras carga, y el mapa parte directo en la zona de cada persona.
- **Next.js 16.5.3.** `next` se declara también en la raíz, porque `eslint-config-next` lo busca ahí.
- La página de la API usa `swagger-ui-dist`: `swagger-ui-react` no acepta React 19.
- El mapa usa Esri: CARTO exige una clave desde 2025. La ubicación por IP usa geojs e ipwho.is:
  ip-api no funciona en páginas seguras.
- `ms-reservas`, `ms-mapas` y `auth` quedan marcados como demostración: la web no los usa.

### Corregido
- La búsqueda por radio devolvía estacionamientos de todo el país.
- Dos personas podían reservar la misma plaza en horarios que se cruzaban.
- Al publicar un estacionamiento se perdían las fotos.
- Las reservas terminadas seguían apareciendo como vigentes, y no se podían calificar.
- La nota de un lugar mezclaba datos de ejemplo con reseñas reales.
- Con Webpay en producción, el sitio habría seguido diciendo «modo de prueba».

### Eliminado
- El chat de soporte con IA y el resumen de reseñas con IA. La mensajería entre conductor y anfitrión
  es otra cosa y se mantiene.
- La comparación con otras marcas y las promesas de funciones que no existen. Las que vienen dicen
  «Próximamente».
- Dependencias que nadie usaba: `zod`, `react-hook-form`, `@hookform/resolvers`, `leaflet.heat`, `pg`,
  `@eslint/eslintrc` y `@testing-library/*`.

### Seguridad
- **Las reglas de pagos, precios, planes, cupos y direcciones las hace cumplir la base**
  ([`sql/017`](sql/017_reglas_en_la_base.sql), [ADR 0004](docs/adr/0004-la-base-hace-cumplir-las-reglas.md)),
  y PostGIS sale de la parte que publica la API ([`sql/018`](sql/018_postgis_fuera_de_public.sql)).
- **La dirección y el punto exactos de una casa** solo los recibe quien tiene la reserva confirmada.
- Content-Security-Policy estricta sin perder las páginas estáticas
  ([ADR 0003](docs/adr/0003-csp-huellas-y-nonce.md)).
- Un pago no se puede registrar sobre la reserva de otra persona, ni dos veces sobre la misma.
- Las fotos pierden su ubicación GPS antes de subirse.
- `npm audit`: 0 alertas en lo que se publica. Las 18 de las herramientas están explicadas en
  [`SECURITY.md`](SECURITY.md).

---

## [1.2.0] — 2026-07-25

Versión de **endurecimiento**: sin funcionalidad nueva; corrige la cadena de construcción,
la seguridad de dependencias y la documentación. Es la primera con etiqueta de versión.

### Añadido
- **ESLint 9** (flat config) compartido en el monorepo con `eslint-config-next` 16, más
  configuración heredada por cada aplicación.
- **`SECURITY.md`**: modelo de seguridad, canal de reporte y análisis individual de cada
  alerta de dependencias vigente con su justificación.
- **Registros de decisión de arquitectura** en `docs/adr/`:
  - `0001` — por qué no hay middleware de servidor.
  - `0002` — política de lint: qué bloquea el CI y por qué.
- **Automatización de CI/CD**:
  - Pipeline reescrito en tres trabajos (`quality`, `security`, `gate`) con caché de
    Turborepo, cancelación de ejecuciones obsoletas y publicación de cobertura.
  - Workflow de `release` que valida lint + pruebas + build antes de publicar una etiqueta.
  - `dependabot.yml` con agrupación de dependencias y bloqueo de versiones mayores.
  - Plantillas de pull request e issues.
- Scripts nuevos: `lint`, `lint:fix`, `test:coverage`, `test:watch`, `audit:ci` y `verify`.
- Tareas `lint` y `clean` declaradas en `turbo.json`, con `globalDependencies` para que la
  caché invalide al cambiar la configuración de lint o de pruebas.

### Corregido
- **`npm run lint` nunca había funcionado.** Invocaba `turbo run lint`, pero la tarea no
  estaba declarada en `turbo.json` ni existía script `lint` en ninguna aplicación: fallaba
  con `Could not find task 'lint' in project`. El proyecto jamás había pasado por un linter.
  Al configurarlo aparecieron 63 problemas (41 errores, 22 avisos); los 41 errores están
  corregidos.
- **Builds no reproducibles.** `next`, `react` y `react-dom` estaban declarados como
  `"latest"`: cada `npm install` podía resolver una versión distinta y una versión mayor
  rompiente publicada aguas arriba habría tumbado producción sin cambiar una línea de
  código. Fijados a versiones exactas en las cuatro aplicaciones.
- **Vulnerabilidad alta en Next.js** — *Middleware / Proxy bypass in App Router
  applications* — cerrada al fijar `next@16.2.11`.
- **Documentación de pagos engañosa.** `payments.js` indicaba que para activar Webpay
  había que instalar `@transbank/sdk` y descomentar un bloque, cuando la integración real
  **ya existía** desde la versión 1.0.0 por REST en `src/lib/webpay.js`, en otras rutas y
  con otros nombres de variables de entorno (`TBK_*` en lugar de `TRANSBANK_*`). Habría
  llevado a cualquier desarrollador por el camino equivocado.
- Eliminado código muerto detectado por el linter: seis `catch` que no usaban su variable
  (ahora *optional catch binding*), imports sin usar, constantes calculadas y descartadas,
  y una guarda `if (channel)` que nunca podía ser falsa.
- Corregidas 11 referencias a "Next.js 14" y "React 18" en la documentación, cuando el
  proyecto ejecuta Next.js 16 y React 19.

### Eliminado
- **`apps/web/middleware.js`**: era código muerto (`matcher: []`, no interceptaba ninguna
  ruta) y usaba una convención deprecada en Next.js 16, generando un warning en cada build.
  Su justificación arquitectónica se conserva en el ADR `0001`.
- **`@anthropic-ai/sdk`**: quedó como dependencia de producción sin uso tras la migración
  de las funciones de IA a Gemini en la versión 1.0.0.

### Seguridad
- Alertas de `npm audit` reducidas de 4 advisories raíz a 3, todas documentadas y
  justificadas en `SECURITY.md`. **Vulnerabilidades accionables: 0.**
- Actualizados `swagger-ui-react` (5.32.6 → 5.32.11, que cierra `immutable`, `js-yaml` y
  `dompurify` de una vez), `@babel/core` (7.29.7) y `turbo` (2.10.7).
- Añadidos `overrides` para `brace-expansion@1.1.16` y `js-yaml@3.15.0`.
- Documentado que **no debe ejecutarse `npm audit fix`** en este repositorio: degrada
  `@babel/core` y arrastra la cadena de Jest, elevando el recuento de 9 a 23.

---

## [1.1.0] — 2026-07-12 · `18b853e`

### Añadido
- Cobertura de pruebas de los microservicios: la suite pasa de 77 a **167 pruebas**
  (12 conjuntos) con **91,55 %** de cobertura de sentencias.
- Swagger UI ampliado para documentar las cuatro superficies de la API.
- Informe de la Evaluación Transversal con diagrama de arquitectura y fragmento del
  patrón Saga.

---

## [1.0.0] — 2026-06-22 · `a6ebc88`

Primera versión considerada **completa en funcionalidad**: pagos reales, IA operativa y
mensajería en tiempo real.

### Añadido
- **Webpay Plus (Transbank) real** mediante cliente REST propio, sin SDK
  (`src/lib/webpay.js`), con el flujo completo de redirección: crear transacción →
  pago en Transbank → retorno → confirmación (*commit*). Opera en el ambiente de
  integración con credenciales públicas de prueba.
- **Comisión de plataforma** por pago, documentada en `docs/PAGOS.md`.
- **Mensajería en tiempo real** entre conductor y arrendador, con contador de no leídos
  en la barra de navegación.
- **Sugeridor de precios con IA** para arrendadores.

### Cambiado
- **Las funciones de IA migran de Anthropic (Claude) a Google Gemini**: chat de soporte,
  resumen de reseñas y sugeridor de precios. Se implementa un cliente REST mínimo
  (`src/lib/gemini.js`) sin dependencias adicionales, que descubre el modelo disponible
  con `ListModels` en lugar de fijar uno (evitando los 404 por modelo inexistente).

### Corregido
- Ajustes sucesivos del sugeridor de precios: limpieza de *fences* de markdown, parseo
  tolerante del JSON, guarda de cordura ante valores truncados y ampliación del límite de
  tokens de salida.
- Eliminado el *Toaster* duplicado en premium y auth.
- Corregido el FOUC en premium moviendo los estilos a un CSS importado.
- Evitada una excepción de Realtime al resuscribir el canal de reservas en la barra de
  navegación.
- La comuna se obtiene del geocodificador real y las plazas nuevas dejan de mostrar una
  valoración falsa.

---

## [0.9.0] — 2026-06-15 · `a8f92ae`

### Añadido
- **Swagger UI interactivo** publicado en `/api-docs`, servido desde la propia aplicación.

### Corregido
- Detección temprana de variables de entorno faltantes en el registro de usuarios.
- Suites de pruebas sincronizadas con las rutas de mismo origen.

---

## [0.8.0] — 2026-06-06 · `c828763`

### Añadido
- **Sello "Visita verificada"** en las reseñas, como señal de confianza.
- **Resumen inteligente de reseñas** con IA en la ficha del estacionamiento.

### Corregido
- La portada mostraba una valoración `4.8` fija en el código; ahora usa el promedio real.

---

## [0.7.0] — 2026-06-05 · `67833ff`

### Añadido
- Panel del conductor y vista de reservas según el rol del usuario.
- Página de detalle del estacionamiento.
- **Asistente de soporte con IA**, en sustitución del emparejamiento por palabras clave
  de las preguntas frecuentes.
- Edición de reseñas y panel de opiniones.
- Mejoras de experiencia móvil: llamada a la acción fija, imágenes diferidas.

---

## [0.6.0] — 2026-06-04 · `5b4b6f8`

### Añadido
- **PWA instalable** y ticket digital con código QR.
- Fotografías de estacionamientos y de reseñas, con visor ampliado.
- Panel de analítica para el arrendador.
- **Planes premium** con calculadora de ahorro y ranking por zona.
- Registro en varios pasos con campos específicos por rol.
- Abstracción de pagos, endurecimiento de SEO y estándares web.
- Datos de demostración para la Región Metropolitana y Rancagua.

---

## [0.5.0] — 2026-06-04 · `f81eac3`

### Añadido
- **Selector de plaza específica** con disposición tipo sala de cine.
- Bloqueos temporales de plaza (*locks*), pagos y reseñas.
- Precios dinámicos y soporte para varios tipos de vehículo.
- CRUD completo para el arrendador con **borrado lógico** protegido: un estacionamiento
  con reservas activas se desactiva en lugar de eliminarse.
- Página dedicada de reservas con indicador de notificaciones en tiempo real.

---

## [0.4.0] — 2026-06-03 · `86688e2`

### Añadido
- **Reservas profesionales** con ventana de tiempo (reserva anticipada), además de la
  reserva instantánea.
- Favoritos, valoraciones e historial.
- Búsqueda avanzada en el mapa.

### Corregido
- Migración idempotente para alinear el esquema de `estacionamientos` con el código: la
  base de datos de producción había evolucionado por fuera de los scripts versionados.

---

## [0.3.0] — 2026-05-31 · `a5287c2`

### Añadido
- **Radar de proximidad** en el mapa.
- Tabla `vehiculos` y gestión de estados vacíos en la interfaz.

---

## [0.2.0] — 2026-05-18 · `83d6df9`

### Añadido
- **Refactorización mayor a arquitectura por capas (DDD)** con patrón BFF.
- **Circuit Breaker** en las llamadas entre servicios.
- Primeras pruebas unitarias y pipeline de CI/CD.
- Aislamiento de variables de entorno por microservicio.

---

## [0.1.0] — 2026-03-17 · `8cf5cc3`

### Añadido
- Estructura inicial del monorepo con Turborepo.
- Aplicaciones `web`, `auth`, `ms-mapas` y `ms-reservas`.
- Paquete compartido `@parkings/supabase-db`.

---

## Cómo publicar una versión

1. Actualizar la sección `[No publicado]` de este archivo con los cambios reales.
2. Renombrarla a `[X.Y.Z] — AAAA-MM-DD`.
3. Verificar en local:
   ```bash
   npm run verify   # lint, pruebas, base de datos y build
   ```
4. Confirmar el cambio e integrarlo a `master` con un pull request.
5. Con `master` ya integrado, etiquetar y publicar la etiqueta:
   ```bash
   git switch master && git pull
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

El workflow `.github/workflows/release.yml` repite todas las revisiones y publica la versión en
GitHub, con las notas de su sección en este archivo.

### Criterio de versionado

| Incremento | Cuándo |
|---|---|
| **MAYOR** (`X`) | Cambio rompiente: la API, el esquema de datos o el contrato de configuración dejan de ser compatibles. |
| **MENOR** (`Y`) | Funcionalidad nueva compatible con lo anterior. |
| **PARCHE** (`Z`) | Correcciones, seguridad y documentación, sin funcionalidad nueva. |
