# Operación

Para quien mantiene el sitio. Vercel publica la web y su API; Supabase guarda los datos, las cuentas y
las fotos; Transbank cobra.

- [Publicar un cambio](#publicar-un-cambio)
- [Publicar esta versión por primera vez](#publicar-esta-versión-por-primera-vez)
- [Volver a la versión anterior](#volver-a-la-versión-anterior)
- [Rotar las claves de Supabase](#rotar-las-claves-de-supabase)
- [Revisiones periódicas](#revisiones-periódicas)
- [Si algo falla](#si-algo-falla)
- [Antes de cobrar dinero real](#antes-de-cobrar-dinero-real)

## Publicar un cambio

1. Abre un pull request a `master`. GitHub Actions tiene que quedar en verde y Vercel deja un enlace
   para probar el cambio.
2. Si trae una migración, lee en su encabezado si va antes o después de publicar.
3. Haz el merge. Vercel publica en un par de minutos.
4. Abre el sitio y prueba lo que cambiaste, además de la portada, el mapa y el ingreso.

Las variables se definen en Vercel → Settings → Environment Variables, por separado para Production y
Preview. Están descritas en [`.env.example`](../apps/web/.env.example). Después de cambiar una hay que
volver a publicar: las `NEXT_PUBLIC_*` y `TBK_ENV` se leen al compilar.

## Publicar esta versión por primera vez

El orden importa. La web anterior escribe directo en tablas que 017 cierra, y la nueva funciona con o
sin 017.

1. **Cambia a las claves nuevas de Supabase**, siguiendo los pasos de
   [más abajo](#rotar-las-claves-de-supabase). Supabase retira las antiguas a comienzos de 2027.
2. En Supabase → Authentication → URL Configuration, agrega a Redirect URLs `/auth`, `/auth/callback`
   y `/auth/nueva-clave`, con el dominio delante. Sin eso, el correo para recuperar la contraseña
   lleva a la portada.
3. Publica la web con el merge a `master` y prueba que puedas entrar y ver tus reservas.
4. Respalda la base. Ejecuta [`sql/017_antes`](../sql/017_antes.sql): si no devuelve filas, ejecuta
   [`sql/017`](../sql/017_reglas_en_la_base.sql). Todas las reglas que lista al final deben decir
   «sí». Crea una reserva de prueba y cancélala.
5. Ejecuta [`sql/018`](../sql/018_postgis_fuera_de_public.sql) a una hora con poco uso. Busca por
   cercanía en el mapa.

Haz los pasos 3 y 4 el mismo día: la política de privacidad y los términos describen el sitio con las
reglas de 017 ya puestas.

## Volver a la versión anterior

En Vercel → Deployments, abre la última que funcionaba y elige **Instant Rollback**. Tarda segundos.

Si vuelves a la web de antes de 017, ejecuta también [`sql/017_revertir.sql`](../sql/017_revertir.sql).
Sin eso, nadie podría reservar ni pagar. 018 no hay que deshacerlo.

## Rotar las claves de Supabase

Hazlo si una clave secreta pudo quedar a la vista de alguien. Borrarla del código no sirve: sigue en el
historial de git.

1. En Supabase → Settings → API Keys, crea una clave secreta nueva (`sb_secret_…`).
2. En Vercel, pon esa clave en `SUPABASE_SERVICE_ROLE_KEY` y la publicable (`sb_publishable_…`) en
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, para Production y Preview. Vuelve a publicar.
3. Comprueba en el sitio que puedes entrar y crear una cuenta.
4. En Supabase, borra la clave secreta expuesta y desactiva las antiguas (`anon` y `service_role`). Si
   después algo deja de funcionar, dale una clave nueva: reactivar las antiguas revive también la
   filtrada.
5. La `service_role` antigua es un token firmado, así que falta revocar el secreto que la firma: en
   Settings → JWT Keys, pasa a las claves de firma nuevas y revoca la antigua. Las personas conectadas
   pueden tener que entrar otra vez.
6. Actualiza tu `.env.local`.

El procedimiento oficial está en [Rotate a leaked API key](https://supabase.com/docs/guides/security/rotate-leaked-api-keys).

## Revisiones periódicas

| Cuándo | Qué |
| --- | --- |
| Cada día, si se cobra de verdad | [Devoluciones pendientes y pagos sin respuesta](PAGOS.md#lo-que-hay-que-revisar-cada-día) |
| Cada semana | Un [respaldo de la base](https://supabase.com/docs/guides/platform/backups): el plan gratuito no los hace |
| Cada semana | Los errores en Vercel → Logs, y Supabase → Advisors |
| Cada mes | Los pull requests de Dependabot. Next y React se actualizan juntos y a mano |

Nunca ejecutes `npm audit fix`: baja de versión herramientas y deja más vulnerabilidades que antes.
[`SECURITY.md`](../SECURITY.md) explica cada alerta vigente.

## Si algo falla

| Qué se ve | Causa probable | Qué hacer |
| --- | --- | --- |
| No carga nada del mapa ni de la cuenta | Supabase pausó el proyecto por falta de uso (plan gratuito) | Reactivarlo en el panel de Supabase |
| «No podemos crear cuentas en este momento» | Falta `SUPABASE_SERVICE_ROLE_KEY` en ese ambiente | Definirla y volver a publicar |
| `permission denied` en los registros | La misma clave falta, o se publicó la web antigua con 017 aplicado | Definirla, o ejecutar `017_revertir.sql` |
| No llegan los correos | El servicio de correo incluido en Supabase es solo para pruebas | Configurar un SMTP propio en Authentication → Emails |
| El correo de recuperación lleva a la portada | Falta la dirección en Redirect URLs | Ver el paso 2 de arriba |
| El mapa sale sin calles | El proveedor falla, o se cambió sin volver a publicar | La lista de sitios permitidos se fija al compilar |
| La consola dice «Content Security Policy» | Algo carga desde un sitio que no está permitido | [ADR 0003](adr/0003-csp-huellas-y-nonce.md) |
| Un pago dice «Webpay todavía no responde» | Transbank no contestó | Se le vuelve a preguntar al abrir las reservas. Si sigue igual, [buscar la orden en su portal](PAGOS.md#lo-que-hay-que-revisar-cada-día) |

## Google Analytics

Se activa con `NEXT_PUBLIC_GA_ID` y solo mide a quien acepta. En GA4 → Flujos de datos → Medición
mejorada → Vistas de página, desactiva «Cambios de página basados en eventos del historial del
navegador»: la web ya las envía, sin los datos que van después del `?`.

## Antes de cobrar dinero real

Lo que tiene que estar listo antes de pasar Webpay a producción. Sin los seis primeros no se puede
cobrar; los demás son riesgos.

- [ ] **Comercio en Transbank.** Contratar Webpay Plus, pasar su validación y definir `TBK_ENV`,
      `TBK_COMMERCE_CODE` y `TBK_API_KEY` solo en Production.
- [ ] **Quién responde.** Completar `RESPONSABLE` (nombre, RUT y domicilio) en
      `apps/web/src/lib/sitio.js`. Aparece en los términos y en la política de privacidad.
- [ ] **Cómo se le paga al anfitrión.** No existe: no se piden sus datos bancarios ni se le transfiere.
      Hay que decidirlo, construirlo y explicarlo en `PAGO_AL_ANFITRION`, en el mismo archivo.
      Transbank ofrece Webpay Plus Mall para repartir un pago entre varios comercios.
- [ ] **Correos.** `contacto@parkingstogether.cl` tiene que existir y alguien tiene que leerlo. Las
      solicitudes sobre datos personales se responden en 2 días hábiles (Ley 19.628). Y hace falta un
      SMTP propio.
- [ ] **Revisión de un abogado.** Los textos legales describen lo que hace el sitio, pero nadie los ha
      revisado. En especial: si a la plataforma o al anfitrión se les aplican las
      [reglas de los estacionamientos](https://www.sernac.cl/estacionamientos/) de la Ley del
      Consumidor, que impiden eximirse por robos y daños, y el Reglamento de Comercio Electrónico
      (Decreto 6 de 2021).
- [ ] **Impuestos.** Un contador tiene que definir quién emite boleta por el arriendo y por la
      comisión.
- [ ] **Todos los pasos** de [publicar esta versión](#publicar-esta-versión-por-primera-vez).
- [ ] **Una compra real** de monto bajo, con su devolución.
- [ ] **Planes pagados.** La suscripción no está construida: con Webpay real, contratarlos responde que
      no se puede.
- [ ] **Supabase de pago**, para tener respaldos diarios y que el proyecto no se pause.
- [ ] **Publicaciones de prueba.** Sacar del mapa las que no son reales.
- [ ] **Datos personales.** El 15 de octubre de 2027 empieza a regir la
      [Ley 21.719](https://www.camara.cl/cms/2026/11/05/proteccion-de-datos-comision-aprobo-postergar-entrada-en-vigencia-de-la-ley/),
      con más obligaciones y multas. Revisar antes la política de privacidad.
