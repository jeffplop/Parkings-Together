import Link from 'next/link';
import { pesos, rango } from '../../lib/formato';
import { MINUTOS_PARA_PAGAR } from '../../lib/reservas';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import s from './reserva.module.css';

/** Qué quedó hecho y qué falta. Nunca dice "pagado" si no se pagó. */
export default function Resultado({ reserva, medio, motivo, lugar, ocupado, onPagar, onCerrar }) {
  const total = pesos(reserva.precio_total);
  const confirmada = reserva.estado === 'confirmada';
  const listo = Boolean(medio);

  return (
    <div className={s.paso}>
      <div className={s.cierre}>
        <i className={`fa-solid ${listo ? 'fa-circle-check' : 'fa-clock'}`} style={{ color: listo ? '#34d399' : '#fbbf24' }} aria-hidden="true"></i>
        <h3>{listo ? (confirmada ? 'Reserva confirmada' : 'Reserva enviada') : 'Falta el pago'}</h3>
        <p>
          {listo && confirmada && 'Tu plaza está lista para tu llegada.'}
          {listo && !confirmada && 'El anfitrión tiene que confirmarla. Verás la respuesta en Mis reservas.'}
          {!listo && `Te guardamos la plaza ${MINUTOS_PARA_PAGAR} minutos mientras pagas.`}
        </p>
      </div>
      {motivo && <Aviso tipo="error">{motivo}</Aviso>}

      <dl className={s.resumen}>
        <div><dt>Dónde</dt><dd>{lugar.nombre}</dd></div>
        <div><dt>Cuándo</dt><dd>{rango(reserva.fecha_inicio, reserva.fecha_fin)}</dd></div>
        <div><dt>Plaza</dt><dd>{reserva.spot_label}</dd></div>
        <div className={s.total}>
          <dt>{medio === 'webpay' ? 'Pagado' : medio === 'efectivo' ? 'Pagas al llegar' : 'Total'}</dt>
          <dd>{medio === 'gratis' ? 'Gratis' : total}</dd>
        </div>
      </dl>

      {listo ? (
        <div className={s.botones}>
          <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onCerrar}>Volver al mapa</button>
          <Link href="/reservas" className={`${ui.boton} ${ui.primario}`}>Ver mis reservas</Link>
        </div>
      ) : (
        <div className={s.botones}>
          <button type="button" className={`${ui.boton} ${ui.primario}`} disabled={ocupado} onClick={() => onPagar('webpay')}>
            {ocupado ? 'Conectando…' : `Pagar ${total} con Webpay`}
          </button>
          <button type="button" className={`${ui.boton} ${ui.secundario}`} disabled={ocupado} onClick={() => onPagar('efectivo')}>Pagar en efectivo al llegar</button>
          <Link href="/reservas" className={`${ui.boton} ${ui.secundario}`}>Pagar más tarde</Link>
        </div>
      )}
    </div>
  );
}
