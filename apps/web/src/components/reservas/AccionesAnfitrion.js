'use client';
import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { pesos } from '../../lib/formato';
import { estadoVisible, impedimentoParaTerminar, puedeLlegar } from '../../lib/reservas';
import ui from '../ui/ui.module.css';
import CancelarReserva from './CancelarReserva';
import s from './reservas.module.css';

const ACCIONES = {
  confirmar: { texto: 'Confirmar', icono: 'fa-check', hecho: 'Reserva confirmada.' },
  llegada: { texto: 'Registrar llegada', icono: 'fa-square-parking', hecho: 'Llegada registrada.' },
  completar: { texto: 'Registrar salida', icono: 'fa-flag-checkered', hecho: 'Reserva terminada. La plaza quedó libre.' },
  cobrado: { icono: 'fa-money-bill-wave', hecho: 'Pago en efectivo registrado.' },
};

/** Qué puede hacer el anfitrión ahora, de lo más a lo menos urgente. */
function accionesPosibles(reserva, estado, ahora) {
  const gratis = !(Number(reserva.precio_total) > 0);
  const lista = [];
  if (estado === 'pendiente' && (reserva.pago || gratis)) lista.push('confirmar');
  if (puedeLlegar({ ...reserva, estado }, ahora)) lista.push('llegada');
  if (estado === 'activa' && !impedimentoParaTerminar(reserva, { esAnfitrion: true }, ahora)) lista.push('completar');
  if (reserva.pago === 'efectivo' && ['confirmada', 'activa', 'completada'].includes(estado)) lista.push('cobrado');
  return lista;
}

/**
 * Botones del anfitrión para una reserva recibida. Sirve en su lista y al leer el QR.
 * @param {object} reserva   Con id, estado, fechas, precio_total, pago y medio.
 * @param {Function} onCambio  Hay que volver a leerla.
 */
export default function AccionesAnfitrion({ reserva, ahora, onCambio }) {
  const [enCurso, setEnCurso] = useState(null);
  const [cancelando, setCancelando] = useState(false);
  const estado = estadoVisible(reserva, ahora);
  const posibles = accionesPosibles(reserva, estado, ahora);
  const espera = estado === 'activa' && impedimentoParaTerminar(reserva, { esAnfitrion: true }, ahora);

  async function hacer(accion) {
    setEnCurso(accion);
    const res = await (accion === 'cobrado' ? api.reservas.cobrado(reserva.id, reserva.precio_total) : api.reservas[accion](reserva.id));
    setEnCurso(null);
    if (res.success) toast.success(ACCIONES[accion].hecho);
    else toast.error(mensajeDeError(res));
    onCambio(); // si no se pudo, puede ser porque la reserva cambió
  }

  return (
    <>
      {estado === 'pendiente' && posibles.length === 0 && <p className={s.nota}>Esperando el pago del conductor. Si no paga, la plaza se libera sola.</p>}
      {espera && <p className={s.nota}>{espera}</p>}
      {posibles.map((accion, i) => (
        <button
          key={accion}
          type="button"
          className={`${ui.boton} ${i === 0 ? ui.primario : ui.secundario} ${ui.compacto}`}
          onClick={() => hacer(accion)}
          disabled={enCurso !== null}
        >
          <i className={`fa-solid ${ACCIONES[accion].icono}`} aria-hidden="true"></i>
          {enCurso === accion ? 'Guardando…' : ACCIONES[accion].texto ?? `Recibí los ${pesos(reserva.precio_total)}`}
        </button>
      ))}
      {(estado === 'pendiente' || estado === 'confirmada') && (
        <button type="button" className={`${ui.boton} ${ui.peligro} ${ui.compacto}`} onClick={() => setCancelando(true)} disabled={enCurso !== null}>
          {estado === 'pendiente' ? 'Rechazar' : 'Cancelar'}
        </button>
      )}
      {cancelando && (
        <CancelarReserva
          recibida
          reserva={reserva}
          onCerrar={() => setCancelando(false)}
          onCancelada={(mensaje) => {
            setCancelando(false);
            toast.success(mensaje, { duration: 8000 });
            onCambio();
          }}
        />
      )}
    </>
  );
}
