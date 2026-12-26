import Link from 'next/link';
import { hora, pesos, rango } from '../../lib/formato';
import { estadoReserva, momento, textoPago } from '../../lib/estadosReserva';
import { estadoVisible, limiteDePago } from '../../lib/reservas';
import Estrellas from '../ui/Estrellas';
import s from './reservas.module.css';

/**
 * Una reserva, vista por quien la hizo o por el anfitrión que la recibió.
 * @param {object} reserva   Como la entrega /api/reservas/manage.
 * @param {number} ahora     De `useAhora`, para que el tiempo que falta se actualice.
 * @param {boolean} [recibida]   La mira el anfitrión.
 * @param {boolean} [destacada]  Es la próxima: se muestra más grande.
 * @param {*} children       Botones.
 */
export default function TarjetaReserva({ reserva, ahora, recibida = false, destacada = false, children }) {
  const { texto, color, icono } = estadoReserva(estadoVisible(reserva, ahora));
  const { nombre = 'Estacionamiento', comuna, direccion } = reserva.estacionamiento ?? {};
  const falta = momento(reserva, ahora);
  const limite = limiteDePago(reserva);

  return (
    <article className={`${s.tarjeta} ${destacada ? s.destacada : ''}`} style={{ '--estado': color }}>
      <header className={s.encabezado}>
        <h3><Link href={`/estacionamiento/${reserva.estacionamiento_id}`}>{nombre}</Link></h3>
        <span className={s.estado}><i className={`fa-solid ${icono}`} aria-hidden="true"></i> {texto}</span>
      </header>
      {falta && <p className={s.falta}>{falta}</p>}

      <dl className={s.datos}>
        <div><dt>Cuándo</dt><dd>{rango(reserva.fecha_inicio, reserva.fecha_fin)}</dd></div>
        <div><dt>Plaza</dt><dd>{reserva.spot_label ?? 'Por asignar'}</dd></div>
        {recibida && <div><dt>Conductor</dt><dd>{reserva.conductor ?? 'Sin nombre'}</dd></div>}
        {!recibida && (direccion || comuna) && <div><dt>Dónde</dt><dd>{[direccion, comuna].filter(Boolean).join(', ')}</dd></div>}
        {reserva.patente_registrada && <div><dt>Patente</dt><dd>{reserva.patente_registrada}</dd></div>}
        <div><dt>Pago</dt><dd>{Number(reserva.precio_total) > 0 && `${pesos(reserva.precio_total)} · `}{textoPago(reserva)}</dd></div>
        {reserva.calificacion && <div><dt>{recibida ? 'Su nota' : 'Tu nota'}</dt><dd><Estrellas valor={reserva.calificacion} /></dd></div>}
      </dl>

      {limite && !recibida && limite > ahora && <p className={s.limite}>Paga antes de las {hora(limite)}; después se libera la plaza.</p>}
      {children && <div className={s.acciones}>{children}</div>}
    </article>
  );
}
