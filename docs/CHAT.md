# Mensajes entre conductor y anfitrión

Cada conversación es entre un conductor y el anfitrión de un estacionamiento. Se abre desde la ficha,
desde una reserva o desde el panel, y queda en `/mensajes`. Los lugares sin anfitrión, que son los de
demostración, no tienen chat.

## Cómo viaja un mensaje

1. `POST /api/chat/conversaciones` abre la conversación, o devuelve la que ya existía.
2. `POST /api/chat/mensajes` lo envía. La función `enviar_mensaje` de la base comprueba que la persona
   participa, lo guarda y suma uno a los no leídos de la otra.
3. A la otra persona le llega al instante por Supabase Realtime, que avisa de la fila nueva en
   `mensajes`. La pantalla vuelve a leer la conversación, y al leerla queda como vista.

Cada vez que se recupera la conexión se lee otra vez, por si llegó algo mientras no había internet.

| Dónde | Qué |
| --- | --- |
| `app/api/chat/conversaciones`, `app/api/chat/mensajes` | API |
| `components/mensajes/Mensajes.js`, `Hilo.js` | Lista y conversación |
| `hooks/useAvisos.js` | El número de mensajes sin leer del menú |
| [`sql/017`](../sql/017_reglas_en_la_base.sql), parte 4 | Las funciones `iniciar_conversacion` y `enviar_mensaje` |

## Reglas

- Solo las dos personas ven la conversación. Lo decide la base (RLS), no la pantalla.
- Nadie escribe directo en las tablas: siempre pasa por las funciones.
- Un mensaje tiene hasta 2.000 caracteres. Se pueden enviar 20 por minuto y abrir 20 conversaciones
  por hora.
- Cada una ve el nombre corto de la otra: «Paula S.».
- «Visto» aparece cuando la otra persona abrió la conversación después del último mensaje.
- Si alguien cierra su cuenta, la conversación se conserva sin su nombre y ya no se le puede escribir.
