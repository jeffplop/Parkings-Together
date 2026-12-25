// Qué le falta a un estacionamiento publicado para que un conductor pueda decidir.

const DESCRIPCION_UTIL = 40;

const CONSEJOS = [
  [(l) => l.photos?.length > 0, 'Agrega una foto de la entrada: es lo primero que se busca al llegar.'],
  [(l) => l.direccion, 'Agrega la dirección. Solo la ve quien tiene una reserva confirmada.'],
  [(l) => l.descripcion?.trim().length >= DESCRIPCION_UTIL, 'Explica cómo se entra y qué tan ancho es el acceso.'],
  [(l) => l.price_per_day, 'Define un precio por día para las estadías largas.'],
];

/** Lo que falta, de lo más a lo menos importante. Vacío si el anuncio está completo. */
export const consejosPara = (lugar) => CONSEJOS.filter(([listo]) => !listo(lugar)).map(([, consejo]) => consejo);
