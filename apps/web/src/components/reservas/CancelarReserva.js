import { useState } from 'react';
import { api, mensajeDeError } from '../../lib/api';
import { pesos, rango } from '../../lib/formato';
import { MINUTOS_DE_GRACIA, correspondeDevolucion } from '../../lib/reservas';
import Aviso from '../ui/Aviso';
import Dialogo from '../ui/Dialogo';
import ui from '../ui/ui.module.css';

/** Qué pasa con el dinero si se cancela ahora. */
function consecuencia({ pago, medio, precio_total, ...reserva }, recibida) {
  const monto = pesos(precio_total);
  if (pago !== 'pagada') return 'No hay ningún cobro hecho, así que no hay dinero que devolver.';
  if (!correspondeDevolucion(reserva, { cancelaElConductor: !recibida })) {
    return `Pasaron más de ${MINUTOS_DE_GRACIA} minutos desde la hora de llegada: si cancelas ahora, no recuperas los ${monto}.`;
  }
  if (medio === 'efectivo') return recibida ? `Tienes que devolverle ${monto} en efectivo al conductor.` : `El anfitrión tiene que devolverte ${monto} en efectivo.`;
  return recibida ? `Le devolveremos ${monto} al conductor.` : `Te devolveremos ${monto} al mismo medio de pago. Cuánto demora depende de tu banco.`;
}

function resultado(devolucion, { pago, medio, precio_total }) {
  const monto = pesos(precio_total);
  if (devolucion === 'devuelta') return `Reserva cancelada. Se devolvieron ${monto}.`;
  if (devolucion !== 'pendiente') return 'Reserva cancelada.';
  if (pago !== 'pagada') return 'Reserva cancelada. Había un pago con tarjeta en curso: si se alcanzó a cobrar, se devuelve.';
  return medio === 'efectivo'
    ? `Reserva cancelada. Los ${monto} se devuelven en persona.`
    : `Reserva cancelada. La devolución de ${monto} quedó pendiente: en Mis reservas verás cuándo se hizo.`;
}

/** Pide confirmación antes de cancelar y dice qué pasa con el dinero. */
export default function CancelarReserva({ reserva, recibida = false, onCerrar, onCancelada }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  async function cancelar() {
    setEnviando(true);
    setError(null);
    const res = await api.reservas.cancelar(reserva.id);
    setEnviando(false);
    if (res.success) onCancelada(resultado(res.devolucion, reserva));
    else setError(mensajeDeError(res, 'No pudimos cancelar la reserva. Inténtalo de nuevo.'));
  }

  return (
    <Dialogo
      titulo="¿Cancelar esta reserva?"
      onCerrar={onCerrar}
      bloqueado={enviando}
      ancho="440px"
      pie={(
        <>
          <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onCerrar} disabled={enviando}>No, mantenerla</button>
          <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={cancelar} disabled={enviando}>{enviando ? 'Cancelando…' : 'Sí, cancelar'}</button>
        </>
      )}
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <p>{reserva.estacionamiento?.nombre && <><strong>{reserva.estacionamiento.nombre}</strong><br /></>}{rango(reserva.fecha_inicio, reserva.fecha_fin)}</p>
        <Aviso tipo="atencion">{consecuencia(reserva, recibida)}</Aviso>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </Dialogo>
  );
}
