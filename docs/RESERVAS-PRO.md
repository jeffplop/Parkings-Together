# Reservas

Una reserva es una plaza, en un horario. Las reglas están en `apps/web/src/lib/reservas.js`; la base
las repite en [`sql/017`](../sql/017_reglas_en_la_base.sql) para que nadie pueda saltárselas.

## Del inicio al final

```
pendiente ──▶ confirmada ──▶ activa ──▶ completada
    │              │
    └──────────────┴──▶ cancelada
```

| Estado | Qué significa | Cómo se llega |
| --- | --- | --- |
| `pendiente` | Falta el pago, o que el anfitrión la acepte | Al reservar |
| `confirmada` | La plaza es de esa persona | La acepta el anfitrión, o se paga con tarjeta. Si el lugar no tiene anfitrión, al reservar |
| `activa` | El auto está ahí | El anfitrión registra la llegada, desde 15 minutos antes |
| `completada` | Terminó | El anfitrión registra la salida, cuando ya no se puede cancelar con devolución; o pasó la hora de término |
| `cancelada` | Se canceló | Cualquiera de los dos, antes de que empiece a usarse |

La base no cambia sola el estado cuando pasa la hora. Al consultar la lista, las que ya terminaron se
cierran; y en pantalla, una pendiente cuya hora pasó aparece como «Vencida».

## Límites

| | |
| --- | --- |
| Duración | Hasta 31 días. Se ajusta de a 30 minutos, de a 15 si el lugar cobra por minuto, o por días si solo tiene precio por día |
| Anticipación | 7 días, o 30 con Conductor Pro |
| Sin pagar | La plaza se libera a los 20 minutos |
| Por confirmar a la vez | 5 por persona, para que nadie acapare |
| Mientras se reserva | La plaza elegida queda apartada 5 minutos |

Las horas se muestran con el reloj del dispositivo. Si no es el del estacionamiento, porque está en
Isla de Pascua o porque alguien reserva desde otro país, la pantalla dice también la hora de allá.

## Precio

Se cobra lo que se usa, en proporción: 90 minutos a $1.500 la hora son $2.250. La fracción de una
hora nunca cuesta más que la hora completa, ni las horas más que el día. No se redondea hacia arriba:
para los estacionamientos que cobran por tiempo, la ley chilena lo prohíbe (artículo 15 A de la Ley
del Consumidor).

El precio se calcula en el servidor. Si el anfitrión cambió la tarifa mientras alguien reservaba, no
se cobra: se le muestra el total nuevo y decide.

## Cancelar

| Quién cancela | Cuándo | Se devuelve |
| --- | --- | --- |
| El conductor | Hasta 15 minutos después de la hora de llegada | Todo |
| El conductor | Más tarde | Nada |
| El anfitrión | Siempre | Todo |

Antes de confirmar, la pantalla dice cuánto se devuelve. Lo pagado en efectivo se devuelve en persona.

## Mover

El conductor puede mover una reserva que no ha empezado si la plaza está libre en el horario nuevo.
Si ya la pagó cambia la hora, pero no la duración ni el precio. Sin pagar, se cobra la tarifa de hoy y
vuelve a quedar por confirmar. Si además pasaron los 20 minutos para pagarla, tiene que pagarla antes:
al quedar por confirmar se liberaría sola.

## Qué ve cada uno

El conductor recibe la dirección exacta y el punto en el mapa **cuando la reserva está confirmada**.
Antes ve la comuna y un punto a menos de 100 metros. El anfitrión ve el nombre corto de quien reservó
(«Paula S.») y la patente, si la dejó.

El comprobante lleva un código QR que abre `/verificar`: ahí el anfitrión registra la llegada, la
salida y el pago en efectivo.

## La API

| Ruta | Qué hace |
| --- | --- |
| `GET /api/reservas/plazas` | Plazas de un lugar y cuáles están libres en un horario |
| `POST /api/mapas/locks` | Aparta una plaza por 5 minutos |
| `POST /api/reservas/reserve` | Crea la reserva |
| `GET /api/reservas/manage?scope=conductor\|arrendador` | Las que hice, o las que recibí |
| `PATCH /api/reservas/manage` | `confirmar`, `llegada`, `cobrado`, `completar`, `cancelar`, `reprogramar`, `calificar` |
| `GET /api/reservas/verificar?r=` | Lo que muestra el QR, según quién lo lee |
