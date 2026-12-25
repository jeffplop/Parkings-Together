// Preguntas de la portada. También van en sus datos estructurados para buscadores, y
// public/llms.txt tiene que decir lo mismo (lo comprueba tests/portada.test.js).

import { COMISION_ANFITRION, maximoPublicados } from './planes';
import { MINUTOS_DE_GRACIA, POLITICA_CANCELACION } from './reservas';

export const PREGUNTAS = [
  {
    q: '¿Cuánto cuesta reservar?',
    a: 'Lo que publica cada anfitrión, por hora, por día o por minuto. Ves el total de tu estadía antes de confirmar y no le sumamos ningún cargo.',
  },
  {
    q: '¿Cómo se paga?',
    a: 'Con tarjeta a través de Webpay, y la reserva queda confirmada al instante. También puedes pagar en efectivo al llegar, si el anfitrión acepta tu reserva.',
  },
  { q: '¿Puedo cancelar?', a: `Sí. ${POLITICA_CANCELACION}` },
  {
    q: '¿Cuándo recibo la dirección exacta?',
    a: 'Cuando se confirma tu reserva. Antes ves la comuna y un punto aproximado en el mapa, porque muchos estacionamientos son casas particulares.',
  },
  {
    q: '¿Y si llego y la plaza está ocupada?',
    a: `Escríbele al anfitrión por el chat. Si no lo resuelve, cancela desde Mis reservas: hasta ${MINUTOS_DE_GRACIA} minutos después de tu hora de llegada recuperas todo lo que pagaste con tarjeta.`,
  },
  {
    q: '¿Cuánto cuesta publicar mi estacionamiento?',
    a: `Nada. Descontamos ${COMISION_ANFITRION.free}% de cada reserva pagada con tarjeta, y con el plan gratuito puedes tener hasta ${maximoPublicados('free')} estacionamientos publicados.`,
  },
  {
    q: '¿Hay plazas para personas con movilidad reducida?',
    a: 'Sí. En el mapa puedes ver solo las accesibles y, si lo guardas en tu perfil, el mapa parte siempre con ese filtro.',
  },
];
