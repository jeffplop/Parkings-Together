'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAhora } from '../../hooks/useAhora';
import { useUsuario } from '../../hooks/useUsuario';
import { api, mensajeDeError } from '../../lib/api';
import { estadoReserva, momento, textoPago } from '../../lib/estadosReserva';
import { rango } from '../../lib/formato';
import { estadoVisible } from '../../lib/reservas';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import AccionesAnfitrion from './AccionesAnfitrion';
import s from './reservas.module.css';

const VALIDEZ = {
  pendiente: { titulo: 'Falta la confirmación del anfitrión', texto: 'Esta reserva existe, pero todavía no está confirmada.' },
  confirmada: { titulo: 'Reserva válida', texto: 'Puede estacionar en el horario indicado.' },
  activa: { titulo: 'Reserva válida, ya llegó', texto: 'El vehículo está registrado en su plaza.' },
  completada: { titulo: 'Esta reserva ya terminó', texto: 'No sirve para estacionar.' },
  cancelada: { titulo: 'Esta reserva está cancelada', texto: 'No sirve para estacionar.' },
  vencida: { titulo: 'Esta reserva venció sin confirmarse', texto: 'No sirve para estacionar.' },
};

/**
 * Página a la que lleva el QR del comprobante (`?r=<id>`). Dice si la reserva vale, para
 * cuándo y en qué plaza. Si la abre el anfitrión con su cuenta, puede registrar la llegada.
 */
export default function VerificarReserva() {
  const id = useSearchParams().get('r') ?? '';
  const usuario = useUsuario();
  const ahora = useAhora();
  const [respuesta, setRespuesta] = useState(null);
  const [lectura, setLectura] = useState(1);
  const leer = () => setLectura((n) => n + 1);

  useEffect(() => {
    // Con sesión, la respuesta trae lo que ve el anfitrión: hay que saber primero si la hay.
    if (usuario !== undefined) void api.reservas.verificar(id).then(setRespuesta);
  }, [usuario, id, lectura]);

  if (!respuesta) return <p className={ui.cargando} role="status">Revisando la reserva…</p>;

  if (!respuesta.success) {
    const noExiste = respuesta.status === 404;
    return (
      <div className={s.centrado}>
        <div className={s.panel} style={{ '--estado': '#f87171' }}>
          {noExiste ? (
            <>
              <div className={s.cabeza}>
                <i className="fa-solid fa-circle-xmark" aria-hidden="true"></i>
                <h1>Código no válido</h1>
                <p>{respuesta.error}</p>
              </div>
              <Link href="/" className={`${ui.boton} ${ui.secundario} ${ui.ancho}`}>Volver al inicio</Link>
            </>
          ) : (
            <FalloDeCarga texto={mensajeDeError(respuesta, 'No pudimos revisar esta reserva.')} onReintentar={leer} />
          )}
        </div>
      </div>
    );
  }

  const { data } = respuesta;
  const reserva = { ...data, id, fecha_inicio: data.inicio, fecha_fin: data.fin };
  const estado = estadoVisible(reserva, ahora);
  const { color, icono } = estadoReserva(estado);

  return (
    <div className={s.centrado}>
      <div className={s.panel} style={{ '--estado': color }}>
        <div className={s.cabeza} role="status">
          <i className={`fa-solid ${icono}`} aria-hidden="true"></i>
          <h1>{VALIDEZ[estado].titulo}</h1>
          <p>{momento(reserva, ahora) ?? VALIDEZ[estado].texto}</p>
        </div>
        <dl className={s.datos}>
          <div><dt>Estacionamiento</dt><dd>{[data.estacionamiento, data.comuna].filter(Boolean).join(', ')}</dd></div>
          <div><dt>Plaza</dt><dd>{data.plaza ?? 'Por asignar'}</dd></div>
          <div><dt>Horario</dt><dd>{rango(data.inicio, data.fin)}</dd></div>
          <div><dt>Código</dt><dd>{data.codigo}</dd></div>
          <div><dt>Pago</dt><dd>{textoPago(data)}</dd></div>
          {data.patente && <div><dt>Patente</dt><dd>{data.patente}</dd></div>}
        </dl>
        <div className={s.apilados}>
          {data.anfitrion && <AccionesAnfitrion reserva={reserva} ahora={ahora} onCambio={leer} />}
          {usuario === null && (
            <Link className={`${ui.boton} ${ui.secundario}`} href={`/auth?redirectTo=${encodeURIComponent(`/verificar?r=${id}`)}`}>¿Eres el anfitrión? Inicia sesión</Link>
          )}
          {usuario && <Link className={`${ui.boton} ${ui.secundario}`} href="/reservas">Ir a Mis reservas</Link>}
        </div>
      </div>
    </div>
  );
}
