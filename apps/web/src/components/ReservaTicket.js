import { useState } from 'react';
import { agregarAlCalendario } from '../lib/calendario';
import { estadoReserva, textoPago } from '../lib/estadosReserva';
import { fechaHora, pesos, rango } from '../lib/formato';
import { estadoVisible } from '../lib/reservas';
import QRCode from './QRCode';
import s from './reservas/reservas.module.css';
import Aviso from './ui/Aviso';
import Dialogo from './ui/Dialogo';
import ui from './ui/ui.module.css';

const SECUNDARIO = `${ui.boton} ${ui.secundario}`;

/** Comprobante de la reserva: el QR que lee el anfitrión, y todo lo que hace falta al llegar. */
export default function ReservaTicket({ reserva, onClose }) {
  const [copia, setCopia] = useState(''); // un aviso flotante quedaría detrás del diálogo
  const lugar = reserva.estacionamiento ?? {};
  const codigo = reserva.id.replace(/-/g, '').slice(0, 8).toUpperCase();
  const enlace = `${window.location.origin}/verificar?r=${reserva.id}`;
  const direccion = [lugar.direccion, lugar.comuna].filter(Boolean).join(', ');
  const { texto } = estadoReserva(estadoVisible(reserva));

  async function compartir() {
    const mensaje = `Reserva en ${lugar.nombre}, ${rango(reserva.fecha_inicio, reserva.fecha_fin)}. Código ${codigo}.`;
    if (navigator.share) {
      await navigator.share({ title: 'Reserva de estacionamiento', text: mensaje, url: enlace }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(`${mensaje} ${enlace}`).then(
      () => setCopia('Copiado. Pégalo donde quieras enviarlo.'),
      () => setCopia('Tu navegador no dejó copiar el comprobante. Puedes imprimirlo o guardarlo en PDF.'),
    );
  }

  return (
    <Dialogo titulo="Comprobante de reserva" onCerrar={onClose} ancho="480px">
      <div className={s.comprobante}>
        <div className={s.codigo}>
          <QRCode value={enlace} titulo={`Código QR de la reserva ${codigo}`} />
          <div>
            Código <strong>{codigo}</strong>
            <p>{lugar.anfitrion ? `Muéstraselo a ${lugar.anfitrion} al llegar.` : 'Tenlo a mano al llegar.'}</p>
          </div>
        </div>
        {reserva.estado === 'pendiente' && <Aviso tipo="atencion">Todavía falta que el anfitrión confirme esta reserva.</Aviso>}

        <dl className={s.datos}>
          <div><dt>Estacionamiento</dt><dd>{lugar.nombre}</dd></div>
          <div><dt>Plaza</dt><dd>{reserva.spot_label ?? 'Por asignar'}</dd></div>
          <div><dt>Llegada</dt><dd>{fechaHora(reserva.fecha_inicio)}</dd></div>
          <div><dt>Salida</dt><dd>{fechaHora(reserva.fecha_fin)}</dd></div>
          {direccion && <div><dt>Dónde</dt><dd>{direccion}</dd></div>}
          {reserva.patente_registrada && <div><dt>Patente</dt><dd>{reserva.patente_registrada}</dd></div>}
          <div><dt>Estado</dt><dd>{texto}</dd></div>
          <div><dt>Pago</dt><dd>{Number(reserva.precio_total) > 0 && `${pesos(reserva.precio_total)} · `}{textoPago(reserva)}</dd></div>
        </dl>

        <div className={`${s.acciones} no-imprimir`}>
          <button
            type="button"
            className={SECUNDARIO}
            onClick={() => agregarAlCalendario({
              id: reserva.id,
              inicio: reserva.fecha_inicio,
              fin: reserva.fecha_fin,
              titulo: `Estacionar en ${lugar.nombre}`,
              lugar: direccion || lugar.nombre,
              detalle: `Plaza ${reserva.spot_label ?? 'por asignar'}. Código ${codigo}.\n${enlace}`,
            })}
          >
            <i className="fa-solid fa-calendar" aria-hidden="true"></i> Agregar al calendario
          </button>
          <button type="button" className={SECUNDARIO} onClick={compartir}><i className="fa-solid fa-share-nodes" aria-hidden="true"></i> Compartir</button>
          <button type="button" className={SECUNDARIO} onClick={() => window.print()}><i className="fa-solid fa-print" aria-hidden="true"></i> Imprimir</button>
        </div>
        <p className={`${ui.ayuda} no-imprimir`} role="status">{copia}</p>
      </div>
    </Dialogo>
  );
}
