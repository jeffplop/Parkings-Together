import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@parkings/supabase-db';
import { api, mensajeDeError } from '../../lib/api';
import { CUENTA_CERRADA, dia, hora } from '../../lib/formato';
import Aviso from '../ui/Aviso';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import s from './mensajes.module.css';

/** Lo que más se escribe al llegar, para mandarlo con un toque. */
const RAPIDOS = {
  conductor: ['Voy en camino', 'Ya llegué', '¿Cómo entro?'],
  arrendador: ['El portón está abierto', 'Salgo a recibirte', 'Avísame cuando llegues'],
};

function Redactar({ rapidos, onEnviar }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  async function enviar(mensaje) {
    if (!mensaje.trim() || enviando) return false;
    setEnviando(true);
    const fallo = await onEnviar(mensaje.trim());
    setEnviando(false);
    setError(fallo);
    return !fallo;
  }
  const enviarEscrito = async () => {
    if (await enviar(texto)) setTexto(''); // si falló, lo escrito sigue ahí
  };

  return (
    <div className={s.redactar}>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!texto && (
        <div className={s.rapidos}>
          {rapidos.map((r) => <button key={r} type="button" disabled={enviando} onClick={() => enviar(r)}>{r}</button>)}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void enviarEscrito(); }}>
        <textarea
          className={ui.campo} rows={1} maxLength={2000} value={texto} readOnly={enviando} placeholder="Escribe un mensaje" aria-label="Mensaje"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Con teclado, Enter envía y Mayús+Enter baja de línea. En el teléfono se envía con el botón.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia('(pointer: coarse)').matches) return;
            e.preventDefault();
            void enviarEscrito();
          }}
        />
        <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={!texto.trim() || enviando} aria-label="Enviar">
          <i className="fa-solid fa-paper-plane" aria-hidden="true"></i>
        </button>
      </form>
    </div>
  );
}

/** Mensajes de una conversación. Leerlos los marca como vistos. */
export default function Hilo({ conversacion, usuarioId }) {
  const { id, otro_nombre, soy, estacionamiento_id, estacionamiento_nombre, visto } = conversacion;
  const [mensajes, setMensajes] = useState(null);
  const [fallo, setFallo] = useState(false);
  const final = useRef(null);

  const leer = useCallback(
    () =>
      api.chat.mensajes(id).then((res) => {
        setFallo(!res.success);
        if (res.success) setMensajes(res.data);
      }),
    [id],
  );

  useEffect(() => {
    const canal = supabase
      .channel(`hilo-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes', filter: `conversacion_id=eq.${id}` }, leer)
      // Al conectarse, y cada vez que se recupera la conexión, trae lo que pudo faltar.
      .subscribe((estado) => { if (estado === 'SUBSCRIBED') leer(); });
    leer();
    return () => { supabase.removeChannel(canal); };
  }, [id, leer]);

  useEffect(() => {
    final.current?.scrollIntoView({ block: 'end' });
  }, [mensajes?.length]);

  async function enviar(texto) {
    const res = await api.chat.enviar(id, texto);
    if (!res.success) return mensajeDeError(res, 'No se envió tu mensaje. Inténtalo de nuevo.');
    setMensajes((previos) => (previos?.some((m) => m.id === res.data.id) ? previos : [...(previos ?? []), res.data]));
    return null;
  }

  const ultimo = mensajes?.at(-1);
  return (
    <section className={s.hilo} aria-label={`Conversación con ${otro_nombre}`}>
      <header>
        <Link href="/mensajes" className={s.volver} aria-label="Volver a las conversaciones"><i className="fa-solid fa-arrow-left" aria-hidden="true"></i></Link>
        <div>
          <h2>{otro_nombre} <small>{soy === 'conductor' ? 'Anfitrión' : 'Conductor'}</small></h2>
          {estacionamiento_id ? <Link href={`/estacionamiento/${estacionamiento_id}`}>{estacionamiento_nombre}</Link> : <small>{estacionamiento_nombre}</small>}
        </div>
      </header>

      <div className={s.mensajes} role="log" aria-live="polite">
        <p className={s.consejo}><i className="fa-solid fa-shield-halved" aria-hidden="true"></i> Paga siempre desde Parkings Together. Si te piden transferir por fuera, no lo hagas: perderías el reembolso.</p>
        {fallo && !mensajes && <FalloDeCarga texto="No pudimos cargar los mensajes." onReintentar={leer} />}
        {!fallo && !mensajes && <p className={ui.cargando} role="status">Cargando mensajes…</p>}
        {mensajes?.map((m, i) => {
          const fecha = dia(m.created_at);
          return (
            <div key={m.id} className={s.fila}>
              {(i === 0 || dia(mensajes[i - 1].created_at) !== fecha) && <p className={s.dia}>{fecha}</p>}
              <p className={m.sender_id === usuarioId ? s.mio : s.suyo}>
                <span className={ui.soloLector}>{m.sender_id === usuarioId ? 'Tú: ' : `${otro_nombre}: `}</span>
                {m.body}
                <time dateTime={m.created_at}>{hora(m.created_at)}</time>
              </p>
            </div>
          );
        })}
        {visto && ultimo?.sender_id === usuarioId && <p className={s.visto}>Visto</p>}
        <div ref={final}></div>
      </div>

      {otro_nombre === CUENTA_CERRADA
        ? <p className={s.cerrada}>Esta persona cerró su cuenta y ya no recibe mensajes.</p>
        : <Redactar rapidos={RAPIDOS[soy]} onEnviar={enviar} />}
    </section>
  );
}
