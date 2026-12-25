# Pagos

El conductor paga el total a Parkings Together, que es un único comercio de Webpay Plus (Transbank).
De ahí sale la comisión de la plataforma, y el resto se le debe al anfitrión. También se puede pagar
en efectivo al llegar: ese dinero lo recibe el anfitrión y no lleva comisión.

> Hoy Webpay está en el **ambiente de integración**: el recorrido es real, pero no se cobra dinero.
> Lo que falta para cobrar de verdad está en [OPERACION.md](OPERACION.md#antes-de-cobrar-dinero-real).

## Pagar con tarjeta

1. `POST /api/pagos/webpay/init` comprueba que la reserva sea de quien paga y siga vigente, toma el
   monto **de la reserva** y crea la transacción en Transbank. Guarda el pago como `pending`.
2. El navegador envía a la persona al formulario de Transbank. Los datos de la tarjeta nunca pasan
   por nuestro servidor.
3. Transbank la devuelve a `/api/pagos/webpay/return`. Antes de confirmar el cobro se revisa que la
   reserva no se haya cancelado ni pagado por otra vía mientras tanto. Si algo cambió, no se
   confirma y no hay cobro.
4. Se guarda el resultado y la persona ve `/pago/resultado?pago=<id>`. La página lo lee de la base:
   nadie puede fabricar un «pago aprobado» escribiendo la dirección a mano.

Si la persona cierra la ventana al volver, el pago queda `pending`. Se le vuelve a preguntar a
Transbank cuando ella mira sus reservas o intenta pagar otra vez, así que no puede pagar dos veces.

Un pago con tarjeta confirma la reserva al instante. El anfitrión todavía puede cancelarla, y en ese
caso se devuelve todo.

| `payments.status` | Significa |
| --- | --- |
| `pending` | Falta saber el resultado, o se paga en efectivo al llegar |
| `completed` | Pagado |
| `failed` | El banco lo rechazó |
| `cancelled` | La persona anuló el pago en Webpay |
| `expired` | La reserva se canceló sin que se hubiera pagado |
| `refunded` | Se devolvió el dinero |

## Devoluciones

Al cancelar una reserva pagada con tarjeta se le pide la devolución a Transbank en el momento. Si
Transbank no responde o la rechaza, la reserva se cancela igual, la persona ve que su devolución está
pendiente y el pago queda marcado para resolverlo a mano. Conviene revisar esta lista a diario:

```sql
SELECT id, reserva_id, amount, transaction_id, metadata, created_at
FROM payments
WHERE status = 'completed' AND metadata ? 'devolucion_pendiente'
ORDER BY created_at;
```

Qué se devuelve en cada caso está en [RESERVAS-PRO.md](RESERVAS-PRO.md#cancelar).

## Comisión

Depende del plan del anfitrión: 15 % en el gratuito, 8 % en Plus y 5 % en Premium. Los porcentajes
viven en `COMISION_ANFITRION` (`apps/web/src/lib/planes.js`), de donde los toman la página de planes,
el panel y el cobro. No hay una variable de entorno para cambiarlos.

Cada pago guarda en `metadata` la comisión que se le aplicó (`fee_pct`, `platform_fee` y
`owner_payout`). Si el anfitrión cambia de plan, los pagos anteriores no cambian.

**Todavía no existe la transferencia a los anfitriones.** Transbank deposita el total en la cuenta
del comercio, y esta consulta dice cuánto se le debe a cada uno:

```sql
SELECT e.user_id AS anfitrion,
       count(*) AS pagos,
       sum(p.amount) AS cobrado,
       sum((p.metadata->>'platform_fee')::numeric) AS comision,
       sum((p.metadata->>'owner_payout')::numeric) AS por_transferir
FROM payments p
JOIN reservas r ON r.id = p.reserva_id
JOIN estacionamientos e ON e.id = r.estacionamiento_id
WHERE p.status = 'completed' AND p.provider = 'webpay' AND NOT p.metadata ? 'devolucion_pendiente'
GROUP BY e.user_id;
```

## Configuración

| Variable | Sin ella |
| --- | --- |
| `TBK_ENV` | `integration`. Con `production` se cobra dinero real |
| `TBK_COMMERCE_CODE` | El código público de prueba de Transbank |
| `TBK_API_KEY` | La clave pública de prueba de Transbank |

`TBK_ENV` también se lee al compilar, para avisar en pantalla que no se cobra dinero real: después de
cambiarla hay que volver a publicar.

Tarjeta de prueba que aprueba: VISA `4051 8856 0044 6623`, CVV `123`, cualquier fecha futura. En la
pantalla del banco, RUT `11.111.111-1` y clave `123`. La MASTERCARD `5186 0595 5959 0568` rechaza.

## Planes pagados

Con Webpay en prueba, `/premium` permite cambiar de plan sin pagar. Con `TBK_ENV=production` la API
responde 409 a los planes pagados: **la suscripción todavía no está construida**, y así nadie recibe
un plan gratis.

## Dónde está

| Archivo | Qué hace |
| --- | --- |
| `apps/web/src/lib/cobros.js` | Las reglas: quién paga, cuánto, qué pasa al volver y al cancelar |
| `apps/web/src/lib/webpay.js` | Las llamadas a Transbank |
| `apps/web/src/lib/payments.js` | Los medios de pago disponibles |
| `apps/web/tests/cobros.test.js` | El recorrido completo, con un Transbank falso |
