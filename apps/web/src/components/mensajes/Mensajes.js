'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@parkings/supabase-db';
import { useUsuario } from '../../hooks/useUsuario';
import { api } from '../../lib/api';
import { dia, hora } from '../../lib/formato';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import Hilo from './Hilo';
import s from './mensajes.module.css';

/** Conversaciones de la persona, al día. `conversaciones` es null hasta la primera respuesta. */
function useConversaciones(usuarioId) {
  const [estado, setEstado] = useState({ conversaciones: null, fallo: false });

  const recargar = useCallback(
    () =>
      api.chat.conversaciones().then((res) => {
        setEstado((previo) => (res.success ? { conversaciones: res.data, fallo: false } : { ...previo, fallo: true }));
      }),
    [],
  );

  useEffect(() => {
    if (!usuarioId) return undefined;
    const canal = supabase
      .channel('conversaciones')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversaciones' }, recargar)
      .subscribe();
    recargar();
    return () => { supabase.removeChannel(canal); };
  }, [usuarioId, recargar]);

  return { ...estado, recargar };
}

/** Hoy muestra la hora; antes, el día. */
const cuando = (fecha) => (new Date(fecha).toDateString() === new Date().toDateString() ? hora(fecha) : dia(fecha));

function Lista({ conversaciones, activa }) {
  return (
    <ul>
      {conversaciones.map((c) => (
        <li key={c.id}>
          <Link href={`/mensajes?c=${c.id}`} className={s.conversacion} aria-current={c.id === activa ? 'true' : undefined}>
            <span className={s.inicial} aria-hidden="true">{c.otro_nombre.charAt(0).toUpperCase()}</span>
            <span className={s.resumen}>
              <strong>{c.otro_nombre}</strong>
              <span>{c.last_message || 'Todavía no hay mensajes'}</span>
              <small>{c.estacionamiento_nombre}</small>
            </span>
            <span className={s.lado}>
              {c.last_message_at && <time dateTime={c.last_message_at}>{cuando(c.last_message_at)}</time>}
              {c.unread > 0 && <span className={s.sinLeer}>{c.unread}<span className={ui.soloLector}> sin leer</span></span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Chat entre conductores y anfitriones. `?c=<id>` abre una conversación. */
export default function Mensajes() {
  const router = useRouter();
  const activa = useSearchParams().get('c');
  const usuario = useUsuario();
  const { conversaciones, fallo, recargar } = useConversaciones(usuario?.id);
  const abierta = conversaciones?.find((c) => c.id === activa);

  useEffect(() => {
    if (usuario === null) router.replace(`/auth?redirectTo=${encodeURIComponent(`/mensajes${activa ? `?c=${activa}` : ''}`)}`);
  }, [usuario, activa, router]);

  return (
    <div className={`pantalla-completa ${s.pagina} ${abierta ? s.enHilo : ''}`}>
      <section className={s.lista} aria-label="Conversaciones">
        <h1>Mensajes</h1>
        {fallo && !conversaciones && <FalloDeCarga texto="No pudimos cargar tus conversaciones." onReintentar={recargar} />}
        {!fallo && !conversaciones && <p className={ui.cargando} role="status">Cargando…</p>}
        {conversaciones?.length === 0 && (
          <div className={s.vacio}>
            <i className="fa-solid fa-comments" aria-hidden="true"></i>
            <p>Aquí verás tus conversaciones. Para empezar una, abre un estacionamiento y toca “Escribir al anfitrión”.</p>
            <Link href="/mapa" className={`${ui.boton} ${ui.primario}`}>Buscar estacionamiento</Link>
          </div>
        )}
        {conversaciones?.length > 0 && <Lista conversaciones={conversaciones} activa={activa} />}
      </section>

      {abierta ? (
        <Hilo key={abierta.id} conversacion={abierta} usuarioId={usuario?.id} />
      ) : (
        <div className={s.sinElegir}>
          <p>{activa && conversaciones ? 'No encontramos esa conversación.' : 'Elige una conversación para leerla.'}</p>
        </div>
      )}
    </div>
  );
}
