// Archivo .ics para agregar una reserva al calendario del teléfono (RFC 5545).

const fechaIcs = (fecha) => new Date(fecha).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapar = (texto) => String(texto).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** Las líneas no pueden pasar de 75 bytes: lo que sobra sigue en la próxima, con un espacio. */
function plegar(linea) {
  const partes = [];
  let actual = '';
  let bytes = 0;
  for (const letra of linea) {
    const peso = new TextEncoder().encode(letra).length;
    if (bytes + peso > 74) {
      partes.push(actual);
      actual = '';
      bytes = 0;
    }
    actual += letra;
    bytes += peso;
  }
  return [...partes, actual].join('\r\n ');
}

/**
 * @param {{ id:string, inicio:string, fin:string, titulo:string, lugar:string, detalle:string }} evento
 * @returns {string} Contenido del archivo, con un recordatorio 30 minutos antes.
 */
export function crearIcs({ id, inicio, fin, titulo, lugar, detalle }) {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Parkings Together//Reservas//ES',
    'BEGIN:VEVENT',
    `UID:${id}@parkings-together`,
    `DTSTAMP:${fechaIcs(Date.now())}`,
    `DTSTART:${fechaIcs(inicio)}`,
    `DTEND:${fechaIcs(fin)}`,
    `SUMMARY:${escapar(titulo)}`,
    `LOCATION:${escapar(lugar)}`,
    `DESCRIPTION:${escapar(detalle)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapar(titulo)}`,
    'TRIGGER:-PT30M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lineas.map(plegar).join('\r\n')}\r\n`;
}

/** Descarga el evento. En el teléfono se abre directo en el calendario. */
export function agregarAlCalendario(evento) {
  const url = URL.createObjectURL(new Blob([crearIcs(evento)], { type: 'text/calendar;charset=utf-8' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'reserva.ics';
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
