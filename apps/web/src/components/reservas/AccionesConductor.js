'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { paraCampoFecha, pesos } from '../../lib/formato';
import { pagarConWebpay } from '../../lib/pagarConWebpay';
import { estadoVisible } from '../../lib/reservas';
import ReservaTicket from '../ReservaTicket';
import ReviewModal from '../ReviewModal';
import { guardarBorrador } from '../reserva/borrador';
import ui from '../ui/ui.module.css';
import CambiarHora from './CambiarHora';
import CancelarReserva from './CancelarReserva';

const SECUNDARIO = `${ui.boton} ${ui.secundario} ${ui.compacto}`;
const PRIMARIO = `${ui.boton} ${ui.primario} ${ui.compacto}`;

/**
 * Lo que puede hacer quien reservó, según el estado de la reserva.
 * @param {Function} onCambio         Hay que volver a leer las reservas.
 * @param {boolean} [conComprobante]  Abre el comprobante de entrada.
 */
export default function AccionesConductor({ reserva, ahora, usuario, onCambio, conComprobante = false }) {
  const router = useRouter();
  const [dialogo, setDialogo] = useState(conComprobante ? 'comprobante' : null);
  const [ocupado, setOcupado] = useState(false);

  const estado = estadoVisible(reserva, ahora);
  const lugar = reserva.estacionamiento;
  const vigente = ['pendiente', 'confirmada', 'activa'].includes(estado);
  const faltaPagar = vigente && !reserva.pago && Number(reserva.precio_total) > 0;
  const empezo = Date.parse(reserva.fecha_inicio) <= ahora;
  const cerrar = () => setDialogo(null);
  const listo = (mensaje) => {
    cerrar();
    toast.success(mensaje, { duration: 8000 });
    onCambio();
  };

  async function pagar() {
    setOcupado(true);
    const pago = await pagarConWebpay(reserva.id, Number(reserva.precio_total));
    if (pago.ok) return; // el navegador ya va camino a Webpay
    setOcupado(false);
    if (pago.pagada) listo('Esta reserva ya estaba pagada.');
    else toast.error(pago.error);
  }

  async function pagarAlLlegar() {
    setOcupado(true);
    const res = await api.pagos.efectivo(reserva.id);
    setOcupado(false);
    if (res.success) listo('Listo: le pagas al anfitrión cuando llegues.');
    else toast.error(mensajeDeError(res));
  }

  async function escribir() {
    setOcupado(true);
    const res = await api.chat.iniciar(reserva.estacionamiento_id);
    if (res.success) return router.push(`/mensajes?c=${res.data.id}`);
    setOcupado(false);
    return toast.error(mensajeDeError(res, 'No pudimos abrir la conversación. Inténtalo de nuevo.'));
  }

  /** Otra reserva a continuación, en la misma plaza: se paga solo el tiempo extra. */
  function seguir() {
    const desde = Math.ceil(Date.parse(reserva.fecha_fin) / 60_000) * 60_000;
    guardarBorrador(reserva.estacionamiento_id, {
      paso: 'horario',
      plaza: reserva.spot_label,
      horario: { cuando: 'despues', llegada: paraCampoFecha(desde), minutos: 60 },
    });
    router.push(`/mapa?id=${reserva.estacionamiento_id}&reservar=1`);
  }

  return (
    <>
      {faltaPagar && (
        <>
          <button type="button" className={PRIMARIO} onClick={pagar} disabled={ocupado}>
            {ocupado ? 'Un momento…' : `Pagar ${pesos(reserva.precio_total)}`}
          </button>
          <button type="button" className={SECUNDARIO} onClick={pagarAlLlegar} disabled={ocupado}>Pagar en efectivo al llegar</button>
        </>
      )}
      {vigente && !faltaPagar && (
        <button type="button" className={PRIMARIO} onClick={() => setDialogo('comprobante')}>
          <i className="fa-solid fa-qrcode" aria-hidden="true"></i> Comprobante y QR
        </button>
      )}
      {estado === 'completada' && (
        <button type="button" className={reserva.calificacion ? SECUNDARIO : PRIMARIO} onClick={() => setDialogo('resena')}>
          <i className="fa-solid fa-star" aria-hidden="true"></i> {reserva.calificacion ? 'Editar reseña' : 'Calificar'}
        </button>
      )}

      {(estado === 'confirmada' || estado === 'activa') && lugar && (
        <a className={SECUNDARIO} href={`https://www.google.com/maps/dir/?api=1&destination=${lugar.lat},${lugar.lng}`} target="_blank" rel="noopener noreferrer">
          <i className="fa-solid fa-diamond-turn-right" aria-hidden="true"></i> Cómo llegar
        </a>
      )}
      {vigente && lugar?.anfitrion && (
        <button type="button" className={SECUNDARIO} onClick={escribir} disabled={ocupado}>
          <i className="fa-solid fa-comment" aria-hidden="true"></i> Escribir a {lugar.anfitrion}
        </button>
      )}
      {vigente && !faltaPagar && empezo && (
        <button type="button" className={SECUNDARIO} onClick={seguir}>
          <i className="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Quedarme más tiempo
        </button>
      )}
      {(estado === 'pendiente' || estado === 'confirmada') && !empezo && lugar && (
        <button type="button" className={SECUNDARIO} onClick={() => setDialogo('hora')}>
          <i className="fa-solid fa-calendar" aria-hidden="true"></i> Cambiar hora
        </button>
      )}
      {(estado === 'pendiente' || estado === 'confirmada') && (
        <button type="button" className={`${ui.boton} ${ui.peligro} ${ui.compacto}`} onClick={() => setDialogo('cancelar')}>Cancelar</button>
      )}

      {estado === 'completada' && <button type="button" className={SECUNDARIO} onClick={() => setDialogo('comprobante')}>Comprobante</button>}
      {!vigente && (
        <button type="button" className={SECUNDARIO} onClick={() => router.push(`/mapa?id=${reserva.estacionamiento_id}&reservar=1`)}>
          <i className="fa-solid fa-rotate-right" aria-hidden="true"></i> Reservar de nuevo
        </button>
      )}

      {dialogo === 'comprobante' && <ReservaTicket reserva={reserva} onClose={cerrar} />}
      {dialogo === 'cancelar' && <CancelarReserva reserva={reserva} onCerrar={cerrar} onCancelada={listo} />}
      {dialogo === 'hora' && <CambiarHora reserva={reserva} onCerrar={cerrar} onCambiada={listo} />}
      {dialogo === 'resena' && <ReviewModal reserva={reserva} usuarioId={usuario.id} onClose={cerrar} onSubmit={listo} />}
    </>
  );
}
