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
   reserva siga en pie, valga lo mismo y no se haya pagado por otra vía. Si algo cambió, no se
   confirma y no hay cobro.
4. Se guarda el resultado y la persona ve `/pago/resultado?pago=<id>`. La página lo lee de la base:
   nadie puede fabricar un «pago aprobado» escribiendo la dirección a mano.

Si la persona cierra la ventana al volver, el pago queda `pending`. Se le vuelve a preguntar a
Transbank cuando ella mira sus reservas, cancela o intenta pagar otra vez: ningún pago se da por
perdido sin esa respuesta, y no se puede pagar dos veces. Si resulta que el banco cobró y la reserva
ya no acepta ese pago, el dinero se devuelve.

Un pago con tarjeta confirma la reserva al instante. El anfitrión todavía puede cancelarla, y en ese
caso se devuelve todo.

El efectivo se anota cuando el anfitrión lo recibe, por el monto que decía su botón. Si la reserva ya vale
otra cosa, porque el conductor la alargó mientras tanto, no se anota y se le dice cuánto vale ahora.

Una persona puede pagar en una pestaña y mover la reserva en otra, justo cuando el anfitrión recibe
el efectivo. Cada pedido guarda lo suyo y después llama a `conciliar`, que aplica siempre la misma
regla: queda un solo pago, por lo que la reserva vale ahora, y los demás se devuelven. Se prefiere el
efectivo, porque no se puede devolver desde aquí; si se recibió por el precio anterior, vuelve a
quedar por cobrar.

Al mover una reserva, el horario, el precio y el estado se guardan de una sola vez, y solo si nadie la
cambió desde que se leyó. Si alguien la cambió, la persona recibe un aviso y lo intenta de nuevo.

Si el servidor se corta después de guardar un pago o una cancelación, `terminarPendientes` hace lo
que faltaba cuando el conductor o el anfitrión abren su lista de reservas.

| `payments.status` | Significa |
| --- | --- |
| `pending` | Falta saber el resultado, o se paga en efectivo al llegar |
| `completed` | Pagado |
| `failed` | No se pagó: lo rechazó el banco, la persona lo anuló o la reserva ya no lo aceptaba |
| `expired` | No se pagó: se acabó el tiempo en Webpay o se canceló la reserva |
| `refunded` | Se devolvió el dinero |

En `metadata.motivo` queda por qué no se aceptó: `anulado`, `vencido`, `monto_cambiado`,
`reserva_no_vigente`, `reserva_ya_pagada`, `reserva_cancelada` o `cerrado_antes` (otra ventana cerró
primero ese pago). Si lo rechazó el banco no hay motivo, sino el `response_code` de Transbank.

`metadata.devolucion_pendiente` marca, con su fecha, un cobro que se debe devolver. Es una decisión
definitiva: ese pago ya no puede pagar la reserva.

## Devoluciones

Al cancelar una reserva pagada con tarjeta se le pide la devolución a Transbank en el momento. Si
Transbank no responde o la rechaza, la reserva se cancela igual y el pago queda marcado. La persona ve
que su devolución está pendiente, y se vuelve a pedir cada vez que abre sus reservas o la página de
ese pago. Qué se devuelve en cada caso está en [RESERVAS-PRO.md](RESERVAS-PRO.md#cancelar).

### Lo que hay que revisar cada día

Lo que se debe devolver:

```sql
SELECT id, provider, amount, metadata ->> 'buy_order' AS orden, metadata ->> 'devolucion_pendiente' AS desde
FROM payments
WHERE metadata ? 'devolucion_pendiente' AND status <> 'refunded'
ORDER BY desde;
```

- **`webpay`:** se reintentan solas, pero solo cuando la persona vuelve a entrar. Si una lleva más de
  dos días en la lista, se busca por su orden en el portal de Transbank y se devuelve ahí.
- **`efectivo`:** las devuelve el anfitrión en persona. Hay que confirmarlo con él.

Las que se resuelven a mano se marcan, con el `id` de la lista:

```sql
UPDATE payments SET status = 'refunded' WHERE id = '…';
```

Los pagos de los que no se sabe cómo terminaron:

```sql
SELECT id, amount, metadata ->> 'buy_order' AS orden, created_at
FROM payments
WHERE status = 'pending' AND metadata ? 'volvio' AND NOT metadata ? 'devolucion_pendiente'
  AND created_at < now() - interval '1 day'
ORDER BY created_at;
```

Hay que buscar cada orden en el portal: Transbank informa el estado por la API
[solo durante 7 días](https://www.transbankdevelopers.cl/referencia/webpay). Si no se cobró, se marca
`failed`; si se cobró, se devuelve y se marca `refunded`.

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
| `apps/web/tests/cruces.test.js` | Dos pedidos a la vez, en todos los órdenes en que se pueden mezclar |
