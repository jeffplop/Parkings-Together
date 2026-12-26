# ADR 0004 — La base también hace cumplir las reglas del negocio

- **Estado:** Aceptada
- **Fecha:** 2026-12-25
- **Relacionada con:** [ADR 0001](0001-proteccion-de-rutas-sin-middleware.md)

---

## Contexto

La clave pública de Supabase viaja en la web, así que cualquier persona con cuenta puede hablar con la
base sin pasar por nuestra API. Que la pantalla o el servidor validen algo no alcanza: si la tabla acepta
la escritura, la regla no existe.

El ADR 0001 ya decía que «la autorización vive en la base de datos», y era cierto para *quién* accede a
cada fila. Faltaba el *qué*: el dueño de una fila podía escribir en ella cualquier valor.

## Decisión

1. Con su propia sesión, una persona solo escribe lo que es suyo y no afecta a nadie: su perfil sin el
   plan, sus vehículos y sus favoritos.
2. Todo lo demás lo escribe el servidor con la clave de servicio, **después** de comprobar los permisos
   con el cliente que lleva la sesión de la persona (`sesion.db`).
3. Lo que no puede pasar nunca, ni con un error del servidor, es una restricción de la base: dos reservas
   en la misma plaza y horario, dos pagos para una reserva, un precio negativo.
4. Las columnas que no se publican (dirección y punto exactos) no se pueden leer con la clave pública.

Está en [`sql/017_reglas_en_la_base.sql`](../../sql/017_reglas_en_la_base.sql).

## Consecuencias

**Positivas**

- Dos personas que reservan en el mismo instante no se quedan con la misma plaza.
- Una falla en una ruta de la API no basta para alterar pagos o precios.
- `npm run test:sql` prueba cada regla contra PostgreSQL: el mismo caso tiene que resultar sin 017 y
  fallar con él.

**Negativas / riesgos asumidos**

- El precio se calcula en dos lugares, `lib/pricing.js` y la función `precio_estadia`. Las pruebas
  comparan ambos.
- El servidor necesita `SUPABASE_SERVICE_ROLE_KEY` para casi todo, también en desarrollo.
- Una ruta nueva que use `clienteConfiable` sin comprobar antes de quién es la fila se salta los permisos.
  Es lo primero que hay que mirar al revisar un cambio en `app/api`.

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| Validar solo en la API | Se evita llamando directo a Supabase. |
| Mover todo a funciones de la base | Las reglas quedarían en SQL, lejos del resto del código, y Webpay igual necesita un servidor. |
| Quitar el acceso directo a Supabase desde el navegador | Obliga a rehacer sesión, fotos y mensajes en vivo, sin ganar seguridad sobre lo anterior. |
