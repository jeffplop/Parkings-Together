import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { useAhora } from '../../hooks/useAhora';
import { useReservas } from '../../hooks/useReservas';
import { api, mensajeDeError } from '../../lib/api';
import { esperaConfirmacion, separarReservas } from '../../lib/estadosReserva';
import { maximoPublicados, nombreDePlan } from '../../lib/planes';
import AccionesAnfitrion from '../reservas/AccionesAnfitrion';
import TarjetaReserva from '../reservas/TarjetaReserva';
import Aviso from '../ui/Aviso';
import Dialogo from '../ui/Dialogo';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import Ingresos from './Ingresos';
import TarjetaLugar from './TarjetaLugar';
import s from './panel.module.css';

const RESERVAS_VISIBLES = 4;
const PUBLICAR = <Link href="/dashboard?publicar=1" className={`${ui.boton} ${ui.primario}`}><i className="fa-solid fa-plus" aria-hidden="true"></i> Publicar un lugar</Link>;

/** Primera vez: qué necesita para publicar. */
function Empezar() {
  return (
    <section className={s.empezar}>
      <h2>Arrienda el espacio que no usas</h2>
      <ol>
        <li><strong>Marca dónde está.</strong> La dirección exacta solo la ve quien reserva.</li>
        <li><strong>Pon tu precio.</strong> Te mostramos cuánto cobran los lugares cercanos.</li>
        <li><strong>Acepta las reservas</strong> que te acomoden. Te pagan con tarjeta o en efectivo.</li>
      </ol>
      {PUBLICAR}
    </section>
  );
}

function ConfirmarEliminar({ lugares, onCerrar, onEliminados }) {
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState(null);

  async function eliminar() {
    setBorrando(true);
    const res = await api.mapas.eliminarEstacionamientos(lugares.map((l) => l.id));
    setBorrando(false);
    if (!res.success) return setError(mensajeDeError(res));
    return onEliminados(res);
  }
  return (
    <Dialogo
      titulo={lugares.length === 1 ? `¿Eliminar ${lugares[0].nombre}?` : `¿Eliminar ${lugares.length} lugares?`}
      onCerrar={onCerrar}
      bloqueado={borrando}
      pie={(
        <>
          <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onCerrar} disabled={borrando}>Volver</button>
          <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={eliminar} disabled={borrando}>{borrando ? 'Eliminando…' : 'Eliminar'}</button>
        </>
      )}
    >
      <p>No se puede deshacer. Si ya recibió reservas no se borra: queda oculto, para que los conductores conserven sus comprobantes.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </Dialogo>
  );
}

function PorAtender({ recibidas, ahora }) {
  const { reservas, error, recargar } = recibidas;
  if (error && !reservas) return <FalloDeCarga texto="No pudimos cargar tus reservas." onReintentar={recargar} />;
  if (!reservas) return <p className={ui.cargando} role="status">Cargando reservas…</p>;
  const { vigentes } = separarReservas(reservas, ahora);
  // Primero las que esperan una respuesta; después, por hora de llegada.
  const lista = [...vigentes].sort((a, b) => esperaConfirmacion(b, ahora) - esperaConfirmacion(a, ahora));

  return (
    <section aria-labelledby="titulo-atender">
      <div className={s.encabezado}>
        <h2 id="titulo-atender">Reservas por atender</h2>
        <Link href="/reservas?recibidas=1">Ver todas</Link>
      </div>
      {lista.length === 0 ? <p className={s.sinDatos}>No tienes reservas pendientes ni próximas.</p> : (
        <ul className={s.reservas}>
          {lista.slice(0, RESERVAS_VISIBLES).map((r) => (
            <li key={r.id}>
              <TarjetaReserva reserva={r} ahora={ahora} recibida><AccionesAnfitrion reserva={r} ahora={ahora} onCambio={recargar} /></TarjetaReserva>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MisLugares({ lugares, plan, cambiar }) {
  const [elegidos, setElegidos] = useState(null); // null: no se están eligiendo varios
  const [eliminar, setEliminar] = useState(null);
  const publicados = lugares.filter((l) => l.activo).length;
  const maximo = maximoPublicados(plan);
  const alternar = (id) => setElegidos((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));

  function eliminados({ hardDeletedIds, softDeletedIds }) {
    for (const id of hardDeletedIds) cambiar(id, null);
    for (const id of softDeletedIds) cambiar(id, { activo: false });
    setEliminar(null);
    setElegidos(null);
    toast.success(softDeletedIds.length > 0 ? 'Los que tenían reservas quedaron ocultos.' : 'Eliminado.');
  }

  return (
    <section aria-labelledby="titulo-lugares">
      <div className={s.encabezado}>
        <h2 id="titulo-lugares">Mis lugares</h2>
        <p>{publicados} de {maximo === Infinity ? 'ilimitados' : maximo} publicados</p>
        {lugares.length > 1 && (
          <button type="button" className={s.enlace} onClick={() => setElegidos(elegidos ? null : [])}>{elegidos ? 'Cancelar' : 'Elegir varios'}</button>
        )}
        {elegidos?.length > 0 && (
          <button type="button" className={`${ui.boton} ${ui.peligro} ${ui.compacto}`} onClick={() => setEliminar(lugares.filter((l) => elegidos.includes(l.id)))}>
            Eliminar {elegidos.length}
          </button>
        )}
      </div>
      <ul className={s.lugares}>
        {lugares.map((l) => (
          <li key={l.id}>
            <TarjetaLugar
              lugar={l} onCambio={(cambios) => cambiar(l.id, cambios)} onEliminar={() => setEliminar([l])}
              seleccion={elegidos && { elegido: elegidos.includes(l.id), alternar: () => alternar(l.id) }}
            />
          </li>
        ))}
      </ul>
      {eliminar && <ConfirmarEliminar lugares={eliminar} onCerrar={() => setEliminar(null)} onEliminados={eliminados} />}
    </section>
  );
}

/** Lo que ve quien arrienda: qué atender ahora, sus lugares y lo que ha recibido. */
export default function Anfitrion({ usuario, perfil, misLugares }) {
  const ahora = useAhora();
  const recibidas = useReservas(usuario.id, 'arrendador');
  const { lugares, fallo, recargar, cambiar } = misLugares;

  if (fallo && !lugares) return <FalloDeCarga texto="No pudimos cargar tus lugares." onReintentar={recargar} />;
  if (!lugares) return <p className={ui.cargando} role="status">Cargando tus lugares…</p>;
  if (lugares.length === 0) return <Empezar />;

  return (
    <div className={s.secciones}>
      <div className={s.barra}>
        {PUBLICAR}
        <p>{nombreDePlan(perfil.plan)}. <Link href="/premium">Ver comisiones</Link></p>
      </div>
      <PorAtender recibidas={recibidas} ahora={ahora} />
      <MisLugares lugares={lugares} plan={perfil.plan} cambiar={cambiar} />
      {recibidas.reservas && <Ingresos reservas={recibidas.reservas} plan={perfil.plan} />}
    </div>
  );
}
