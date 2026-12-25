import { useState } from 'react';
import { useAnticipacion } from '../../hooks/useAnticipacion';
import { api, mensajeDeError } from '../../lib/api';
import { paraCampoFecha } from '../../lib/formato';
import { duracionEnMinutos, precioReserva } from '../../lib/reservas';
import PasoHorario, { ventanaDe } from '../reserva/PasoHorario';
import Aviso from '../ui/Aviso';
import Dialogo from '../ui/Dialogo';

/** Mueve una reserva que todavía no empieza. Si ya está pagada, dura lo mismo. */
export default function CambiarHora({ reserva, onCerrar, onCambiada }) {
  const { fecha_inicio, fecha_fin, estacionamiento: lugar, pago, precio_total } = reserva;
  const [horario, setHorario] = useState(() => ({
    cuando: 'despues',
    llegada: paraCampoFecha(fecha_inicio),
    minutos: duracionEnMinutos(fecha_inicio, fecha_fin),
  }));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const dias = useAnticipacion();
  const ventana = ventanaDe(horario);
  const pagada = pago === 'pagada';
  const precio = ventana ? precioReserva(ventana.inicio, ventana.fin, lugar) : 0;

  async function guardar() {
    setEnviando(true);
    setError(null);
    const { inicio, fin } = ventanaDe(horario);
    const res = await api.reservas.reprogramar(reserva.id, inicio, fin);
    setEnviando(false);
    if (!res.success) return setError(mensajeDeError(res, 'No pudimos cambiar la hora. Inténtalo de nuevo.'));
    return onCambiada(res.reserva.estado === 'confirmada' ? 'Listo, cambiamos la hora.' : 'Cambiamos la hora. El anfitrión tiene que volver a confirmarla.');
  }

  return (
    <Dialogo titulo="Cambiar la hora" onCerrar={onCerrar} bloqueado={enviando}>
      {lugar.anfitrion && !pagada && (
        <div style={{ marginBottom: 18 }}><Aviso tipo="info">Después del cambio, {lugar.anfitrion} tiene que volver a confirmarla.</Aviso></div>
      )}
      <PasoHorario
        lugar={lugar}
        horario={horario}
        onCambio={setHorario}
        dias={dias}
        precio={pagada ? Number(precio_total) : precio}
        error={error}
        onSeguir={guardar}
        duracionFija={pagada}
        ocupado={enviando}
        boton={enviando ? 'Guardando…' : 'Cambiar la hora'}
      />
    </Dialogo>
  );
}
