'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAhora } from '../../hooks/useAhora';
import { useReservas } from '../../hooks/useReservas';
import { useUsuario } from '../../hooks/useUsuario';
import { ESTADOS_ACTIVOS, estadoVisible } from '../../lib/reservas';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import AccionesAnfitrion from './AccionesAnfitrion';
import AccionesConductor from './AccionesConductor';
import TarjetaReserva from './TarjetaReserva';
import s from './reservas.module.css';

const HISTORIAL_VISIBLE = 5;

/** Separa lo que viene (lo más próximo primero) de lo que ya pasó. */
function ordenar(reservas, ahora) {
  const vigentes = [];
  const historial = [];
  for (const r of reservas) (ESTADOS_ACTIVOS.includes(estadoVisible(r, ahora)) ? vigentes : historial).push(r);
  vigentes.sort((a, b) => Date.parse(a.fecha_inicio) - Date.parse(b.fecha_inicio));
  return { vigentes, historial };
}

function Lista({ reservas, ahora, recibidas, usuario, abrir, onCambio }) {
  const [todo, setTodo] = useState(false);
  const { vigentes, historial } = ordenar(reservas, ahora);
  const tarjeta = (r, destacada) => (
    <li key={r.id}>
      <TarjetaReserva reserva={r} ahora={ahora} recibida={recibidas} destacada={destacada}>
        {recibidas
          ? <AccionesAnfitrion reserva={r} ahora={ahora} onCambio={onCambio} />
          : <AccionesConductor reserva={r} ahora={ahora} usuario={usuario} onCambio={onCambio} conComprobante={abrir === r.id} />}
      </TarjetaReserva>
    </li>
  );

  return (
    <>
      <section aria-labelledby="titulo-vigentes">
        <h2 id="titulo-vigentes" className={s.subtitulo}>Próximas y en curso</h2>
        {vigentes.length > 0 ? (
          <ul className={s.lista}>{vigentes.map((r, i) => tarjeta(r, !recibidas && i === 0))}</ul>
        ) : (
          <div className={s.vacio}>
            <i className="fa-solid fa-calendar" aria-hidden="true"></i>
            <p>{recibidas ? 'No tienes reservas por atender.' : 'No tienes reservas próximas.'}</p>
            {!recibidas && <Link href="/mapa" className={`${ui.boton} ${ui.primario}`}>Buscar estacionamiento</Link>}
          </div>
        )}
      </section>
      {historial.length > 0 && (
        <section aria-labelledby="titulo-historial">
          <h2 id="titulo-historial" className={s.subtitulo}>Historial ({historial.length})</h2>
          <ul className={s.lista}>{(todo ? historial : historial.slice(0, HISTORIAL_VISIBLE)).map((r) => tarjeta(r, false))}</ul>
          {!todo && historial.length > HISTORIAL_VISIBLE && (
            <button type="button" className={`${ui.boton} ${ui.secundario} ${s.mas}`} onClick={() => setTodo(true)}>Ver las {historial.length}</button>
          )}
        </section>
      )}
    </>
  );
}

/** Reservas que la persona hizo y, si es anfitrión, las que recibió. `?ver=<id>` abre un comprobante. */
export default function MisReservas() {
  const router = useRouter();
  const abrir = useSearchParams().get('ver');
  const usuario = useUsuario();
  const ahora = useAhora();
  const hechas = useReservas(usuario?.id, 'conductor');
  const recibidas = useReservas(usuario?.id, 'arrendador');
  const [verRecibidas, setVerRecibidas] = useState(false);

  useEffect(() => {
    if (usuario === null) router.replace('/auth?redirectTo=/reservas');
  }, [usuario, router]);

  const actual = verRecibidas ? recibidas : hechas;
  const porAtender = recibidas.reservas?.filter((r) => estadoVisible(r, ahora) === 'pendiente' && r.pago).length ?? 0;

  return (
    <div className={ui.pagina}>
      <h1 className={ui.titulo}>Mis reservas</h1>
      <p className={ui.bajada}>Comprobantes, pagos y cambios de tus estacionamientos.</p>

      {recibidas.estacionamientos > 0 && (
        <div className={ui.pestanas}>
          <button type="button" className={ui.pestana} aria-pressed={!verRecibidas} onClick={() => setVerRecibidas(false)}>Las que hice</button>
          <button type="button" className={ui.pestana} aria-pressed={verRecibidas} onClick={() => setVerRecibidas(true)}>
            Las que recibí {porAtender > 0 && <span aria-label={`${porAtender} por confirmar`}>{porAtender}</span>}
          </button>
        </div>
      )}

      {actual.reservas === null && !actual.error && <p className={ui.cargando} role="status">Cargando tus reservas…</p>}
      {actual.error && <FalloDeCarga texto="No pudimos cargar tus reservas." onReintentar={actual.recargar} />}
      {actual.reservas && (
        <Lista key={verRecibidas} reservas={actual.reservas} ahora={ahora} recibidas={verRecibidas} usuario={usuario} abrir={abrir} onCambio={actual.recargar} />
      )}
    </div>
  );
}
