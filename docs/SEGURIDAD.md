# Seguridad

Cómo está protegido el sitio, qué depende del panel de Supabase y qué límites se conocen. Para avisar de
una falla: [`SECURITY.md`](../SECURITY.md).

## Qué ve cada persona

| Dato | Quién lo ve |
| --- | --- |
| Dirección y punto exactos de un estacionamiento | Su anfitrión, y el conductor cuando la reserva está confirmada. El resto ve la comuna y un punto a menos de 100 metros |
| Correo, teléfono y vehículos | Solo su dueño |
| Quién reservó | El anfitrión de esa reserva: nombre corto («Paula S.») y patente, si la dejó |
| Mensajes | Las dos personas de la conversación |
| Pagos | Quien pagó. El anfitrión ve si está pagada y cuánto se le descuenta |
| Autor de una reseña | Todos, con nombre corto |
| Fotos de lugares, reseñas y perfil | Cualquiera que tenga su dirección. Se guardan sin los datos de ubicación de la cámara |

## Las capas

**Navegador.** La sesión vive en `localStorage`, así que el riesgo es que se ejecute código ajeno en la
página. La CSP solo permite los scripts que generó el build ([ADR 0003](adr/0003-csp-huellas-y-nonce.md)),
y las imágenes, conexiones y formularios solo van a los sitios de `lib/csp.mjs`.

**API.** Cada ruta comprueba la sesión con Supabase y a quién le pertenece la fila antes de tocarla. Los
montos salen de la base, nunca de lo que envía la pantalla. Las rutas que cuestan o se prestan para
abusar tienen un límite por conexión o por cuenta. Los errores internos van a los registros; la persona
recibe un mensaje sin detalles.

**Base.** Las reglas se repiten en PostgreSQL ([`sql/017`](../sql/017_reglas_en_la_base.sql)). Por su
cuenta, una persona solo puede cambiar su perfil, sus vehículos y sus favoritos. Dos reservas no pueden
compartir plaza y horario aunque se pidan en el mismo instante, y una reserva no puede tener dos pagos.
Por qué está en los dos lados: [ADR 0004](adr/0004-la-base-hace-cumplir-las-reglas.md).

**Pagos.** Los datos de la tarjeta los recibe Transbank. El resultado de un pago lo dice Transbank al
servidor, no el navegador. Ver [PAGOS.md](PAGOS.md).

## Lo que se configura en el panel de Supabase

| Ajuste | Dónde | Por qué |
| --- | --- | --- |
| Rechazar contraseñas filtradas | Authentication → Providers → Email | Compara con listas públicas de contraseñas robadas. Requiere un plan de pago |
| Correo propio (SMTP) | Authentication → Emails | El incluido es solo para pruebas. Sin él no llega la recuperación de contraseña |
| Direcciones de retorno | Authentication → URL Configuration | Solo las del sitio, para que nadie desvíe un enlace de acceso |

Después de cambiar algo en la base, revisa Advisors → Security. Los avisos de funciones `SECURITY
DEFINER` son esperables: son las que revisan quién pide antes de escribir.

## Límites conocidos

- **El correo no se verifica al crear la cuenta.** Alguien puede registrarse con uno ajeno. Se resuelve
  con un SMTP propio y quitando `email_confirm` en `api/auth/signup`.
- **Los límites de uso son por instancia del servidor.** Frenan el abuso simple. Para uno serio hace
  falta un contador compartido, o las reglas del firewall de Vercel.
- **`style-src` permite estilos en línea.** React los necesita, y un estilo no ejecuta código.
